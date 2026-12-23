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
  const touchFirst = matchMedia("(pointer: coarse)");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const count = Math.max(1, parseInt(opening.dataset.frameCount, 10) || 1);
  const frameRate = Math.max(1, parseFloat(opening.dataset.frameRate) || 24);
  const motionFile = opening.dataset.motionFile;
  const blendMs = 250;
  const blendFrames = Math.min(count - 2, Math.round(frameRate * blendMs / 1000));
  const cue = Math.min(count, Math.max(1, parseInt(opening.dataset.cueFrame, 10) || count));
  const scrubFraction = .9;
  const idleTrimMs = 30000;
  const contentTrimMs = 5000;
  const clamp = value => Math.min(1, Math.max(0, value));
  const frameAt = progress => 1 + Math.round(progress * (count - 1));
  const poster = new Image();
  poster.className = "poster";
  poster.alt = "Lucky in a dark shirt against a woven wall.";
  poster.fetchPriority = "high";
  poster.draggable = false;
  portrait.prepend(poster);

  let layout;
  // A visible phone tab can report no focus until the first tap.
  const inForeground = () => !document.hidden && (touchFirst.matches || document.hasFocus());
  let active = inForeground();
  let resumeFrame = null;
  let scrolledWhileBlurred = false;
  const playback = new IntroPlayback({
    reduced, scheduleRender, renderNow, onInactiveScroll, frameRate, count,
    isActive: () => active && !document.hidden,
    prepare: preparePlayback,
    destination: () => context && count > 1 ? layout.revealY : 0
  });
  const sectionScroll = new SectionScroll(playback);
  let sequence;
  let posterSource;
  let cleanupTimer;
  let inContent = false;
  let lastIndex;
  let lastOpacity;
  let lastPhase;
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
        x: (stage.clientWidth - fullWidth) / 2 - parseFloat(corner.left),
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
    if (lastY <= previous.revealY) {
      return layout.start + (lastY - previous.start) * layout.distance / previous.distance;
    }
    // Browser bars can resize the slide independently of the portrait scrub.
    const travel = (lastY - previous.revealY) / (previous.end - previous.revealY);
    return layout.revealY + travel * (layout.end - layout.revealY);
  }

  function measure() {
    // The first render starts the downloads and primes frame 1, even in a background tab.
    if (!active && layout) return;
    const previous = layout;
    layout = measureLayout();
    const slideTarget = sectionScroll.update(layout);
    lastIndex = undefined;
    lastLogoProgress = undefined;
    const variantChanged = previous && previous.variant !== layout.variant;
    const atStop = previous && (lastY === previous.revealY ||
      previous.sections.some(section => Math.abs(lastY - section.top) <= 1));
    const waiting = playback.phase === "waiting" && window.scrollY === 0;
    const switchingClip = variantChanged && playback.phase === "playing";
    if (variantChanged) releaseSequence(!inContent);
    if (slideTarget !== null) {
      playback.scrollTo(slideTarget);
    } else if (scrolledWhileBlurred) {
      // Keep the visitor's new position, including a jump straight to the content.
      resumeFrame = null;
    } else if (resumeFrame !== null) {
      let offset = Math.round((lastY - previous.start) * layout.distance / previous.distance);
      // A resized viewport can round the saved scroll offset into an adjacent frame.
      if (frameAt(offset / layout.distance) !== resumeFrame) {
        offset = Math.round((resumeFrame - 1) * layout.distance / (count - 1));
      }
      playback.scrollTo(layout.start + offset);
      resumeFrame = null;
    } else if (previous && playback.phase === "playing") {
      // A resize keeps the timeline running unless the next crop needs decoding.
      if (switchingClip) playback.cancel("paused");
      playback.scrollTo(Math.round(restorePosition(previous)));
    } else if (previous && !waiting && (previous.width !== layout.width || variantChanged || atStop)) {
      window.scrollTo(0, Math.round(restorePosition(previous)));
      // Resizing at frame 1 can restore the same scroll position without a scroll event.
      playback.interrupt();
    }
    renderNow();
    // Resume a replacement clip as soon as it is ready, without the input delay.
    if (switchingClip || (waiting && (!previous || variantChanged))) playback.start();
  }

  function scheduleTrim(delay) {
    clearTimeout(cleanupTimer);
    if (sequence) cleanupTimer = setTimeout(() => sequence.trim(), delay);
  }

  function releaseSequence(keepPortrait = false) {
    clearTimeout(cleanupTimer);
    // Hold the last visible pose until the replacement crop paints its first frame.
    if (!keepPortrait) {
      canvas.hidden = true;
    } else if (!finalStill.hidden && finalStill.naturalWidth) {
      context.drawImage(finalStill, 0, 0, canvas.width, canvas.height);
      canvas.hidden = false;
    }
    sequence?.dispose();
    sequence = null;
    finalStill.hidden = true;
    finalStill.removeAttribute("src");
    poster.onerror = null;
    if (!keepPortrait) poster.removeAttribute("src");
    posterSource = null;
  }

  function frameReady() {
    // The scroll position may be unchanged when a pending bitmap becomes available.
    lastIndex = undefined;
    scheduleRender();
  }

  function renderPortrait(index) {
    const phase = playback.phase;
    // A press can pause playback without changing the frame.
    if (lastIndex === index && lastPhase === phase) return sequence?.drawn ?? index;
    lastIndex = index;
    lastPhase = phase;
    const fallback = phase === "fallback";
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
    if (index === count || phase !== "playing") {
      scheduleTrim(idleTrimMs);
    } else if (cleanupTimer) {
      clearTimeout(cleanupTimer);
      cleanupTimer = undefined;
    }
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
    const index = frameAt(progress);
    const pastOpening = lastY >= layout.end - 1;
    const travel = pastOpening ? 1 : clamp((lastY - layout.revealY) / (layout.end - layout.revealY));
    if (inContent !== pastOpening) {
      inContent = pastOpening;
      lastIndex = undefined;
      if (inContent) {
        name.classList.add("is-visible");
        // A brief visit to the content shouldn't discard the frames for a reverse scroll.
        scheduleTrim(contentTrimMs);
      }
    }
    if (!inContent) {
      const displayed = renderPortrait(index);
      // Update between frame boundaries too, in either scroll direction.
      if (sequence?.blendStill(progress, blendFrames, blendMs)) scheduleRender();
      // Hide on rewind immediately, even if the canvas is still decoding the earlier frame.
      const reachedCue = index >= cue && (displayed >= cue || name.classList.contains("is-visible"));
      name.classList.toggle("is-visible", travel > 0 || (progress > 0 && reachedCue));
    }
    // Ease the wordmark into the corner over the whole first slide. Tying it
    // to the scroll position keeps the same path when reversing a drag.
    const logoProgress = travel * (3 - travel * travel) / 2;
    moveLogo(reduced.matches && travel > 0 ? 1 : logoProgress);
  }

  function renderNow() {
    if (renderId) cancelAnimationFrame(renderId);
    render();
  }

  function scheduleRender() {
    if (!renderId && (active || (scrolledWhileBlurred && !document.hidden))) {
      renderId = requestAnimationFrame(render);
    }
  }

  function preparePlayback() {
    if (!sequence) throw new Error("No motion sequence");
    return Promise.all([sequence.prepare(), name.querySelector("img").decode()]);
  }

  function suspend() {
    if (!active) return;
    active = false;
    if (sequence && playback.phase === "playing") {
      // Decoding can lag behind the requested scroll position.
      resumeFrame = sequence.drawn;
    } else if (sequence && playback.phase === "paused") {
      resumeFrame = frameAt(clamp((lastY - layout.start) / layout.distance));
    }
    playback.suspend();
    if (!inContent) scheduleTrim(idleTrimMs);
    cancelAnimationFrame(renderId);
    renderId = 0;
  }

  function onInactiveScroll() {
    // A visible window can receive wheel input without gaining focus.
    if (document.hidden || window.scrollY === lastY) return;
    scrolledWhileBlurred = true;
    scheduleRender();
  }

  function activate() {
    if (active || !inForeground()) return;
    // Focus can arrive before the browser dispatches the last scroll event.
    if (layout.width === window.innerWidth) onInactiveScroll();
    active = true;
    measure();
    if (scrolledWhileBlurred) {
      scrolledWhileBlurred = false;
      playback.cancel();
      playback.scheduleReturn();
    } else if (playback.phase === "paused") {
      playback.start();
    }
  }

  window.addEventListener("pagehide", suspend);
  window.addEventListener("pageshow", activate);
  document.addEventListener("freeze", suspend);
  document.addEventListener("resume", activate);
  // A browser window can stay visible while another application has focus.
  window.addEventListener("blur", suspend);
  window.addEventListener("focus", activate);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) suspend();
    else activate();
  });
  window.addEventListener("resize", measure);
  reduced.addEventListener("change", () => {
    playback.cancel();
    releaseSequence();
    measure();
  });

  measure();
})();
