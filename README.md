# luckysetiawan.github.io

## My Personal Website
This is my personal website. You can visit my website by clicking the link below

[![https://luckysetiawan.github.io/](https://img.shields.io/badge/website-000000?style=for-the-badge&logo=About.me&logoColor=white)](https://luckysetiawan.github.io/)

## Screen variants

Desktop uses the wide shot. Portrait phones hold a fixed crop on the final pose, so Lucky enters from the right. Phones in landscape use a lighter wide sequence. Rotating the phone preserves the current moment in the opening.

| Frame folder under `assets/frames/` | Motion frames | Final still | Full sequence |
| --- | --- | --- | --- |
| `desktop/` | 1920 x 1080 | 3840 x 2160 | 4.12 MiB |
| `mobile-portrait/` | 880 x 1912 | 994 x 2160 | 2.83 MiB |
| `mobile-landscape/` | 1280 x 720 | 1920 x 1080 | 2.22 MiB |

The portrait export provides two image pixels per CSS pixel at 440 x 956. The sticky stage fills the visible browser viewport as mobile toolbars change height.

## Publish on GitHub Pages

Commit these files to your repository with `index.html` at the root. In **Settings --> Pages**, choose **Deploy from a branch**, select your branch and **/(root)**, then save. Local asset links are relative, so the site works under `username.github.io/repo-name/`. [GitHub Pages instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Playback

On a fresh visit, the screen stays black for at least 0.5 seconds after page load. Playback waits for all 59 files in the active screen variant to download and for the first five frames, the sharp final still and the name to decode. A missing file or a 12-second startup timeout shows the poster and leaves scrolling under manual control.

The automatic scroll takes 2.5 seconds. The name appears on frame 17 as Lucky starts folding his arms. Further scrolling moves the logo into the corner. Scrolling back brings the name to the center, then hides it as the portrait rewinds from frame 17 to 16. Selecting the corner logo returns to the black opening.

If you scroll back above frame 59 and pause for 0.5 seconds, the opening resumes from your position at the original speed and stops on frame 59. Returning to the top replays the full 2.5 seconds. Scrolling past the final pose leaves you in control of the rest of the page.

Wheel, touch, pointer, and keyboard input take over immediately, even during loading. The portrait fades from black at frame 1 to full opacity at frame 17 and follows the same curve in reverse. Reduced motion loads only the final still and skips all automatic scrolling. Rotating in the content sections preserves the reading position and defers the new portrait sequence until the opening comes back into view.

The motion canvas stays at one resolution. Frame 59 uses a separate image layer. During fast scrubbing the player can display a nearby decoded frame while the requested frame is pending. It runs up to two motion decodes at once and drops cached motion bitmaps after five seconds in the content. The compressed files and final still remain available for replays. Direct file previews use the browser's image loader.

## Editing the intro

- **Artwork and breakpoints.** Replace `assets/intro-name.svg` and `assets/intro-name-mobile.svg`. The name's `source` media query in `index.html` selects the mobile artwork, logo sizing, and portrait variant. Layout and colors live in `css/portfolio.css`.
- **Portrait and reveal.** Use matching `portrait-001.webp` through `portrait-059.webp` files in each frame folder. Set `data-frame-count` and `data-cue-frame` on the opening header in `index.html`. The frame count also selects the reduced-motion still.
- **Motion.** Set `holdMs`, `travelMs` and `loadTimeoutMs` in `js/playback.js`. The scroll mapping and logo movement live in `js/intro.js`. The frame loader and decode queue live in `js/frame-sequence.js`.
