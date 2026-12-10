(() => {
  "use strict";

  const holdMs = 500;
  const travelMs = 2500;
  const scrubFraction = .9;
  const opening = document.querySelector(".opening");
  const stage = opening.querySelector(".stage");
  const name = opening.querySelector(".name");
  const nameLink = name.querySelector("a");
  const count = Math.max(1, Number.parseInt(opening.dataset.frameCount, 10) || 1);
  const cue = Math.min(count, Math.max(1, Number.parseInt(opening.dataset.cueFrame, 10) || count));
  const poster = opening.querySelector(".poster");
  const canvas = opening.querySelector("canvas");
  const variants = Array.from(opening.querySelectorAll(".portrait source:not([data-still])"));
  let sequence;
  let pageLoaded = false;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const navigation = performance.getEntriesByType("navigation")[0];
  let eligible = window.scrollY === 0 && !location.hash && !document.hidden &&
    !reduced.matches && navigation?.type !== "back_forward";
  let startY = 0;
  let distance = 1;
  let lastScrollRatio = 0;
  let renderId = 0;
  let travelId = 0;
  let commandedY = null;
  let wanted = 0;
  let loadGeneration = 0;
  let completed = false;
  let revealFallback = false;

  function cancelAuto() {
    eligible = false;
    cancelAnimationFrame(travelId);
    commandedY = null;
  }

  function measure() {
    // Each source names one poster, in the same priority order as <picture>.
    const variant = variants.find(source => matchMedia(source.media).matches);
    const url = new URL(variant ? variant.srcset : poster.src, document.baseURI).href;
    const keepMoment = sequence && sequence.source !== url && !reduced.matches &&
      lastScrollRatio >= 0 && lastScrollRatio <= 2;
    if (sequence?.source !== url) {
      if (sequence) cancelAuto();
      canvas.hidden = true;
      sequence = new FrameSequence(url, canvas, count);
      wanted = 0;
      if (pageLoaded) prepareFrames();
    }
    startY = opening.getBoundingClientRect().top + window.scrollY;
    // Keep a short hold on the final frame before the sticky stage releases.
    distance = Math.max(1, (opening.offsetHeight - stage.offsetHeight) * scrubFraction);
    // Preserve progress through both the frame sequence and the logo movement on rotation.
    if (keepMoment) window.scrollTo(0, Math.round(startY + lastScrollRatio * distance));
    scheduleRender();
  }

  function render() {
    renderId = 0;
    lastScrollRatio = (window.scrollY - startY) / distance;
    const progress = Math.min(1, Math.max(0, lastScrollRatio));
    const index = 1 + Math.round(progress * (count - 1));

    if (reduced.matches || !sequence.context) {
      canvas.hidden = true;
    } else {
      if (wanted !== index) {
        wanted = index;
        sequence.seek(index, scheduleRender);
      }
      sequence.draw(index);
    }

    const still = reduced.matches || !sequence.context;
    const reveal = Math.min(1, Math.max(0, (sequence.drawn - 1) / Math.max(1, cue - 1)));
    const opacity = still || revealFallback || cue === 1 ? 1 : reveal;
    stage.style.setProperty("--portrait-opacity", opacity);
    const displayedFrame = still || revealFallback ? index : sequence.drawn;
    // Autoplay ends on the final frame. Further scrolling moves the name into the corner.
    const scrollAfterLastFrame = window.scrollY - Math.round(startY + distance);
    const travel = Math.min(1, Math.max(0, scrollAfterLastFrame / distance));
    const logoProgress = reduced.matches && travel > 0 ? 1 : travel;
    opening.style.setProperty("--logo-progress", logoProgress);
    const isLogo = logoProgress === 1;
    name.classList.toggle("is-visible", travel > 0 || (displayedFrame >= cue && (progress > 0 || completed)));
    if (isLogo !== name.classList.contains("is-logo")) {
      name.classList.toggle("is-logo", isLogo);
      if (isLogo) nameLink.setAttribute("href", "#top");
      else nameLink.removeAttribute("href");
    }
  }

  function scheduleRender() {
    if (!renderId) renderId = requestAnimationFrame(render);
  }

  function play() {
    if (!eligible || window.scrollY !== 0 || reduced.matches) return;
    const beginning = performance.now();
    function tick(now) {
      if (!eligible) return;
      const elapsed = Math.min(1, (now - beginning) / travelMs);
      const eased = (1 - Math.cos(elapsed * Math.PI)) / 2;
      commandedY = count === 1 ? 0 : Math.round(startY + distance * eased);
      window.scrollTo(0, commandedY);
      if (elapsed < 1 && count > 1) {
        travelId = requestAnimationFrame(tick);
      } else {
        completed = true;
        eligible = false;
        commandedY = null;
      }
      scheduleRender();
    }
    travelId = requestAnimationFrame(tick);
  }

  function prepareFrames() {
    const generation = ++loadGeneration;
    revealFallback = false;
    if (reduced.matches || !sequence.context) return Promise.resolve(false);
    const current = () => generation === loadGeneration && !reduced.matches;
    return sequence.preload(1, count, scheduleRender, current).then(ready => {
      if (!current()) return false;
      revealFallback = !ready;
      scheduleRender();
      return ready;
    });
  }

  function onLoad() {
    measure();
    pageLoaded = true;
    const hold = new Promise(resolve => setTimeout(resolve, holdMs));
    const art = name.querySelector("img").decode().then(() => true, () => false);
    Promise.all([hold, prepareFrames(), art]).then(([, framesReady, artReady]) => {
      if (framesReady && artReady) play();
      if (!artReady) {
        revealFallback = true;
        scheduleRender();
      }
    });
  }

  for (const event of ["wheel", "touchstart", "pointerdown", "keydown"]) {
    window.addEventListener(event, cancelAuto, { capture: true, passive: true });
  }
  window.addEventListener("scroll", () => {
    // Native scrolling (including a scrollbar drag) always wins.
    if (eligible && Math.abs(window.scrollY - (commandedY ?? 0)) > 1) cancelAuto();
    scheduleRender();
  }, { passive: true });
  window.addEventListener("resize", measure);
  window.addEventListener("pagehide", cancelAuto);
  document.addEventListener("visibilitychange", () => { if (document.hidden) cancelAuto(); });
  reduced.addEventListener("change", () => {
    cancelAuto();
    wanted = 0;
    sequence.drawn = 0;
    sequence.frames.clear();
    if (pageLoaded) prepareFrames();
    scheduleRender();
  });

  measure();
  if (document.readyState === "complete") onLoad();
  else window.addEventListener("load", onLoad, { once: true });
})();
