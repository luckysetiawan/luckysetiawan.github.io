(() => {
  "use strict";

  const opening = document.querySelector(".opening");
  const stage = opening.querySelector(".stage");
  const portrait = opening.querySelector(".portrait");
  const canvas = portrait.querySelector("canvas");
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
  const cue = Math.min(count, Math.max(1, parseInt(opening.dataset.cueFrame, 10) || count));
  const scrubFraction = .9;
  const clamp = value => Math.min(1, Math.max(0, value));
  const poster = new Image();
  poster.className = "poster";
  poster.alt = "Lucky in a dark shirt against a woven wall.";
  poster.fetchPriority = "high";
  poster.draggable = false;
  portrait.prepend(poster);

  const playback = new IntroPlayback(reduced, scheduleRender);
  let layout;
  let sequence;
  let posterSource;
  let lastY = window.scrollY;
  let renderId = 0;
  let lastLogoProgress;

  function measureLayout() {
    name.classList.toggle("is-mobile", mobile.matches);
    const orientation = vertical.matches ? "portrait" : "landscape";
    const variant = mobile.matches ? `mobile-${orientation}` : "desktop";
    const corner = getComputedStyle(name);
    const fullWidth = parseFloat(getComputedStyle(nameLink).width);
    const start = opening.getBoundingClientRect().top + window.scrollY;
    const end = start + opening.offsetHeight;
    return {
      width: window.innerWidth,
      variant,
      frameURL: index => `./assets/frames/${variant}/portrait-${String(index).padStart(3, "0")}.webp`,
      start, end,
      distance: Math.max(1, (opening.offsetHeight - stage.offsetHeight) * scrubFraction),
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
    lastLogoProgress = undefined;
    if (previous && (previous.width !== layout.width || previous.variant !== layout.variant)) {
      playback.cancel();
      window.scrollTo(0, Math.round(restorePosition(previous)));
    }
    cancelAnimationFrame(renderId);
    render();
  }

  function releaseSequence() {
    sequence?.dispose();
    sequence = null;
  }

  function renderPortrait(index) {
    const { frameURL } = layout;
    const still = reduced.matches || !context;
    const source = frameURL(still ? count : 1);
    if (posterSource !== source) {
      releaseSequence();
      canvas.hidden = true;
      posterSource = source;
      poster.onerror = () => {
        poster.onerror = null;
        playback.cancel("fallback");
        poster.src = frameURL(still ? 1 : count);
      };
      poster.src = source;
    }

    const auto = playback.phase === "playing" || playback.phase === "waiting";
    // Use the same fade in both directions, even while a requested frame decodes.
    const showStill = still || playback.phase === "fallback";
    portrait.style.opacity = showStill || cue === 1 ? 1 : clamp((index - 1) / (cue - 1));
    if (still || (!auto && index === 1)) {
      if (sequence) releaseSequence();
      canvas.hidden = true;
      return index;
    }

    sequence ??= new FrameSequence(context, poster, count, frameURL, scheduleRender);
    sequence.draw(index);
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
    const travel = clamp((lastY - Math.round(layout.start + layout.distance)) / layout.distance);
    if (lastY >= layout.end - 1) {
      // Keep the painted canvas for reverse scroll, but release the image cache.
      if (sequence) releaseSequence();
      name.classList.add("is-visible");
    } else {
      const displayed = renderPortrait(index);
      // Hide on rewind immediately, even if the canvas is still decoding the earlier frame.
      const reachedCue = index >= cue && displayed >= cue;
      name.classList.toggle("is-visible", travel > 0 || (progress > 0 && reachedCue));
    }
    moveLogo(reduced.matches && travel > 0 ? 1 : travel);
  }

  function scheduleRender() {
    if (!renderId) renderId = requestAnimationFrame(render);
  }

  function onLoad() {
    if (playback.phase !== "waiting") return;
    if (!sequence || window.scrollY !== 0 || count === 1) {
      playback.cancel("fallback");
      return;
    }
    const startup = Promise.all([sequence.prepare(), name.querySelector("img").decode()]).then(() => {
      if (playback.phase === "waiting") sequence.prefetch();
    });
    playback.start(startup, () => layout.start + layout.distance);
  }

  window.addEventListener("resize", measure);
  reduced.addEventListener("change", () => {
    playback.cancel();
    releaseSequence();
    measure();
  });

  measure();
  if (document.readyState === "complete") onLoad();
  else window.addEventListener("load", onLoad, { once: true });
})();
