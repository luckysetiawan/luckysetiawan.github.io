# luckysetiawan.github.io

## My Personal Website
This is my personal website. You can visit my website by clicking the link below

[![https://luckysetiawan.github.io/](https://img.shields.io/badge/website-000000?style=for-the-badge&logo=About.me&logoColor=white)](https://luckysetiawan.github.io/)

## Screen variants

Desktop uses the wide shot. Portrait phones hold a fixed crop on the final pose, so Lucky enters from the right. Phones in landscape use a lighter wide sequence. Rotating the phone preserves the current moment in the opening.

| Folder under `assets/frames/` | Motion frames | Final still | Intro download | WebP fallback |
| --- | --- | --- | --- | --- |
| `desktop/` | 1920 x 1080 | 3840 x 2160 | 2.45 MiB | 6.46 MiB |
| `mobile-portrait/` | 880 x 1912 | 994 x 2160 | 1.58 MiB | 4.52 MiB |
| `mobile-landscape/` | 1280 x 720 | 1920 x 1080 | 1.26 MiB | 3.54 MiB |

The portrait export provides two image pixels per CSS pixel at 440 x 956. The sticky stage fills the visible browser viewport as mobile toolbars change height.

## Publish on GitHub Pages

Commit these files to your repository with `index.html` at the root. In **Settings --> Pages**, choose **Deploy from a branch**, select your branch and **/(root)**, then save. Local asset links are relative, so the site works under `username.github.io/repo-name/`. [GitHub Pages instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Playback

On a fresh visit, the screen stays black while the active variant loads. On GitHub Pages, browsers with compatible WebCodecs support download three portrait assets. The poster and sharp final still are the original WebPs. A silent H.264 clip contains frames 2–95. Playback starts once the motion download is complete and the poster, opening frames and name have decoded. The full-resolution still downloads separately after the motion data arrives, or sooner if you scroll straight to the end.

Direct `file:` previews, unsupported browsers and missing clips use the individual WebPs. To test the faster path locally, serve the folder on `localhost`. A failed preload or a 12-second startup timeout shows the poster and leaves scrolling under manual control.

The sequence uses frames 38 through 157 of `Web Portfolio.mp4` (zero-based). The 30 fps recording repeats every fifth image in this range, so the export skips source indices divisible by five. The 96 distinct images play at 24 fps. The final pose arrives after 95 intervals, about 3.96 seconds. The name appears one second in, on frame 25, as Lucky starts folding his arms.

Further scrolling moves the logo into the corner. Scrolling back brings it to the center and hides it below frame 25. Selecting the corner logo returns to the black opening. Opening or reloading the page at `#top` also starts the intro. If you pause above the final pose for 0.5 seconds, playback resumes from your position at the original speed.

The intro preloads even when opened in a background tab. On touch-first devices, playback starts as soon as the page is visible and the assets are ready, without a tap. On desktop, the browser window must also have focus. Switching apps or tabs, or minimizing the browser, pauses playback while downloads continue. Returning resumes from the same frame, even if the window was resized or the phone rotated. Tapping during loading keeps autoplay queued. Scrolling takes control immediately.

The portrait fades from black at frame 1 to full opacity at frame 25 and follows the same curve in reverse. Reduced motion loads only the final still and skips all automatic scrolling. Rotating in the content sections preserves the reading position and defers the new portrait sequence until the opening comes back into view.

The motion canvas stays at one resolution. Over the last quarter-second (frames 90–95), the full-resolution still fades in over the opaque canvas. The blend follows scroll position in both directions. Frame 96 shows only the original still. If the still arrives late, the last motion frame stays visible until the still is ready.

During fast manual jumps the player can briefly show a smaller preview from a previously painted frame while it decodes the requested frame. After 30 seconds of inactivity in the intro or five seconds in the content, it releases the decoder, decoded motion frames and previews. The painted canvas, compressed data and final still remain available for resume and replay.

## Editing the intro

- **Artwork and breakpoints.** Replace `assets/intro-name.svg` and `assets/intro-name-mobile.svg`. The name's `source` media query in `index.html` selects the mobile artwork, logo sizing, and portrait variant. Layout and colors live in `css/portfolio.css`.
- **Portrait and reveal.** Use matching `portrait-001.webp` through `portrait-096.webp` files in each frame folder. Set `data-frame-count`, `data-frame-rate` and `data-cue-frame` on the opening header in `index.html`. The cue uses the exported frame number starting at 1. The frame count also selects the reduced-motion still.
- **Replacing the motion clips.** Remove `data-motion-file` when changing portraits unless you also replace each `motion.h264`. The optional clips use H.264 Annex B with one access unit delimiter per image, no B-frames and an independent group every six pictures. Each clip excludes the poster and final still. To match the still, export with full range, BT.709 primaries and matrix, and the sRGB transfer function. Keep the clip headers and decoder settings in `js/motion-clip.js` in sync.
- **Motion.** Set `returnDelayMs` and `loadTimeoutMs` in `js/playback.js`. The player derives duration from frame count and frame rate and limits each automatic step to one frame interval after a browser stall. The scroll mapping and logo movement live in `js/intro.js`. The frame loader and decode queue live in `js/frame-sequence.js`.
