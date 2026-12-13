(() => {
  "use strict";

  const opening = document.querySelector(".opening");
  const stage = opening.querySelector(".stage");
  const portrait = opening.querySelector(".portrait");
  const canvas = portrait.querySelector("canvas");
  const finalStill = portrait.querySelector(".final-still");
  const context = canvas.getContext("2d", { alpha: false });
  const name = opening.querySelector(".name");
  const nameLink = name.querySelector("a");
  const backdrop = opening.querySelector(".logo-backdrop");
  const sections = Array.from(document.querySelectorAll(".closing"));

  // The SVG source in index.html defines the mobile breakpoint for all artwork.
  const mobile = matchMedia(name.querySelector("source").media);
  const vertical = matchMedia("(orientation: portrait)");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const count = Math.max(1, parseInt(opening.dataset.frameCount, 10) || 1);
  const frameRate = Math.max(1, parseFloat(opening.dataset.frameRate) || 24);
  const motionFile = opening.dataset.motionFile;
  const blendFrames = Math.min(count - 2, Math.round(frameRate * .25));
  const cue = Math.min(count, Math.max(1, parseInt(opening.dataset.cueFrame, 10) || count));
  const scrubFraction = .9;
  const clamp = value => Math.min(1, Math.max(0, value));
  const poster = new Image();
  poster.className = "poster";
  poster.alt = "Lucky in a dark shirt against a woven wall.";
  poster.fetchPriority = "high";
  poster.draggable = false;
  portrait.prepend(poster);

  let layout;
  const playback = new IntroPlayback({
    reduced, scheduleRender, renderNow, frameRate, count,
    prepare: preparePlayback,
    destination: () => context && count > 1 ? layout.revealY : 0
  });
  let sequence;
  let posterSource;
  let cleanupTimer;
  let inContent = false;
  let lastIndex;
  let lastOpacity;
  let lastFallback;
  let lastY = window.scrollY;
  let renderId = 0;
  let lastLogoProgress;

  function measureLayout() {
    name.classList.toggle("is-mobile", mobile.matches);
    const orientation = vertical.matches ? "portrait" : "landscape";
    const variant = mobile.matches ? `mobile-${orientation}` : "desktop";
    const folder = `./assets/frames/${variant}/`;
    const corner = getComputedStyle(name);
    const fullWidth = parseFloat(getComputedStyle(nameLink).width);
    const start = opening.getBoundingClientRect().top + window.scrollY;
    const end = start + opening.offsetHeight;
    const distance = Math.max(1, Math.round((opening.offsetHeight - stage.offsetHeight) * scrubFraction));
    return {
      width: window.innerWidth,
      variant,
      frameURL: index => `${folder}portrait-${String(index).padStart(3, "0")}.webp`,
      motionURL: motionFile && folder + motionFile,
      start, end, distance,
      revealY: Math.round(start + distance),
      sections: sections.map(section => ({ top: section.offsetTop, height: section.offsetHeight })),
      logo: {
        x: (document.documentElement.clientWidth - fullWidth) / 2 - parseFloat(corner.left),
        y: window.innerHeight / 2 - parseFloat(corner.top),
        scale: parseFloat(corner.width) / fullWidth
      }
    };
  }

  function restorePosition(previous) {
    // Use the last rendered position. A resize can clamp scrollY before this runs.
    const section = previous.sections.findLastIndex(item => lastY >= item.top - 1);
    if (section !== -1) {
      const from = previous.sections[section];
      const to = layout.sections[section];
      return to.top + clamp((lastY - from.top) / from.height) * to.height;
    }
    const ratio = (lastY - previous.start) / previous.distance;
    if (ratio <= 2) return layout.start + ratio * layout.distance;
    // Between the docked logo and the first section, preserve the distance to the edge.
    return layout.end - (previous.end - lastY) * layout.distance / previous.distance;
  }

  function measure() {
    const previous = layout;
    layout = measureLayout();
    lastIndex = undefined;
    lastLogoProgress = undefined;
    const variantChanged = previous && previous.variant !== layout.variant;
    const waiting = playback.phase === "waiting" && window.scrollY === 0;
    if (variantChanged) releaseSequence();
    if (previous && !waiting && (previous.width !== layout.width || variantChanged)) {
      playback.cancel();
      window.scrollTo(0, Math.round(restorePosition(previous)));
    }
    renderNow();
    // Rotating during the initial black screen replaces the entire pending preload.
    if (waiting && (!previous || variantChanged)) playback.start();
  }

  function releaseSequence() {
    clearTimeout(cleanupTimer);
    sequence?.dispose();
    sequence = null;
    canvas.hidden = true;
    finalStill.hidden = true;
    finalStill.removeAttribute("src");
    posterSource = null;
  }

  function frameReady() {
    // The scroll position may be unchanged when a pending bitmap becomes available.
    lastIndex = undefined;
    scheduleRender();
  }

  function renderPortrait(index) {
    const fallback = playback.phase === "fallback";
    if (lastIndex === index && lastFallback === fallback) return sequence?.drawn ?? index;
    lastIndex = index;
    lastFallback = fallback;
    const { frameURL } = layout;
    const still = reduced.matches || !context || count === 1;
    const source = frameURL(still ? count : 1);
    if (posterSource !== source) {
      posterSource = source;
      poster.onerror = () => {
        poster.onerror = null;
        playback.cancel("fallback");
        poster.src = frameURL(still ? 1 : count);
      };
      poster.src = source;
    }

    // Use the same fade in both directions, even while a requested frame decodes.
    const opacity = still || fallback || cue === 1 ? 1 : clamp((index - 1) / (cue - 1));
    if (opacity !== lastOpacity) {
      portrait.style.opacity = opacity;
      lastOpacity = opacity;
    }
    if (still) return index;

    sequence ??= new FrameSequence(context, poster, finalStill, count, frameURL, frameReady, layout.motionURL);
    const missingPoster = fallback && index === 1 && !poster.naturalWidth;
    sequence.draw(missingPoster ? count : index);
    return sequence.drawn;
  }

  function moveLogo(progress) {
    if (progress === lastLogoProgress) return;
    lastLogoProgress = progress;
    const { x, y, scale } = layout.logo;
    const center = 1 - progress;
    const size = center + scale * progress;
    // The original vertical offset was relative to the shrinking artwork's height.
    const translateY = `calc(${y * center}px - ${50 * center * size}%)`;
    nameLink.style.transform = `translate(${x * center}px, ${translateY}) scale(${size})`;
    backdrop.style.opacity = progress;

    const docked = progress === 1;
    if (name.classList.contains("is-logo") !== docked) {
      name.classList.toggle("is-logo", docked);
      if (docked) nameLink.href = "#top";
      else nameLink.removeAttribute("href");
    }
  }

  function render() {
    renderId = 0;
    lastY = window.scrollY;
    const progress = clamp((lastY - layout.start) / layout.distance);
    const index = 1 + Math.round(progress * (count - 1));
    const travel = clamp((lastY - layout.revealY) / layout.distance);
    const pastOpening = lastY >= layout.end - 1;
    if (inContent !== pastOpening) {
      inContent = pastOpening;
      lastIndex = undefined;
      clearTimeout(cleanupTimer);
      if (inContent) {
        name.classList.add("is-visible");
        // A brief visit to the content shouldn't discard the frames for a reverse scroll.
        if (sequence) cleanupTimer = setTimeout(() => sequence?.trim(), 5000);
      }
    }
    if (!inContent) {
      const displayed = renderPortrait(index);
      // Update between frame boundaries too, in either scroll direction.
      sequence?.blendStill(progress, blendFrames);
      // Hide on rewind immediately, even if the canvas is still decoding the earlier frame.
      const reachedCue = index >= cue && displayed >= cue;
      name.classList.toggle("is-visible", travel > 0 || (progress > 0 && reachedCue));
    }
    moveLogo(reduced.matches && travel > 0 ? 1 : travel);
  }

  function renderNow() {
    if (renderId) cancelAnimationFrame(renderId);
    render();
  }

  function scheduleRender() {
    if (!renderId) renderId = requestAnimationFrame(render);
  }

  function preparePlayback() {
    if (!sequence) throw new Error("No motion sequence");
    return Promise.all([sequence.prepare(), name.querySelector("img").decode()]);
  }

  window.addEventListener("resize", measure);
  reduced.addEventListener("change", () => {
    playback.cancel();
    releaseSequence();
    measure();
  });

  measure();
})();
