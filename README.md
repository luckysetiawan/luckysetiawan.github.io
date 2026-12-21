# [Lucky Setiawan](https://luckysetiawan.github.io/)

Personal portfolio with a scroll-controlled portrait intro. No build step required.

- **Preview** — Serve the repository on `localhost` to test H.264 with WebCodecs. Direct file previews use WebP frames.
- **Publish** — In [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site), select **Deploy from a branch**, choose the branch and `/(root)`, then save.

## Playback

The intro runs at 24 fps for 96 frames (3.96 seconds). The portrait fades in from black and the name appears at frame 25. Scroll past the final pose to dock the logo. Select it to replay.

- Background tabs preload the intro. Switching tabs or apps pauses playback. Returning resumes at the same frame unless you scrolled the visible window while it was unfocused.
- The HD still blends in over the last quarter-second. If it arrives late, the same blend runs over the last motion frame without delaying startup.
- Scrolling takes control. Playback resumes after 0.5 seconds of inactivity. Reduced motion shows only the final still.
- Direct links to `#closing-title` and `#work-title` place the heading below the fixed logo and its gradient.

## Editing

| File | Controls |
| --- | --- |
| [index.html](index.html) | Copy, mobile breakpoint, frame count, frame rate and reveal cue |
| [css/portfolio.css](css/portfolio.css) | Layout, colors and typography |
| [js/intro.js](js/intro.js) | Scroll mapping, fades and logo movement |
| [js/playback.js](js/playback.js) | Autoplay, resume delay and 12-second loading timeout |
| [js/frame-sequence.js](js/frame-sequence.js) | Frame loading, caching and WebP fallback |

<details>
<summary>Artwork and frame exports</summary>

Replace `assets/intro-name.svg` and `assets/intro-name-mobile.svg` for the wordmark. Each folder below contains `portrait-001.webp` through `portrait-096.webp`.

| Folder in `assets/frames/` | Motion | Final still | H.264 + stills | WebP fallback |
| --- | --- | --- | --- | --- |
| `desktop/` | 1920 × 1080 | 3840 × 2160 | 2.45 MiB | 6.46 MiB |
| `mobile-portrait/` | 880 × 1912 | 994 × 2160 | 1.58 MiB | 4.52 MiB |
| `mobile-landscape/` | 1280 × 720 | 1920 × 1080 | 1.26 MiB | 3.54 MiB |

When replacing frames, regenerate each `motion.h264` or remove `data-motion-file` from `index.html`. Clips cover frames 2–95. Use H.264 Annex B, one access unit delimiter per frame, no B-frames and six-frame groups starting with a keyframe. Match the full-range BT.709 and sRGB settings in [js/motion-clip.js](js/motion-clip.js).

To reproduce the sequence from `Web Portfolio.mp4`, take frames 38–157 (zero-based) and skip indices divisible by five.

</details>
