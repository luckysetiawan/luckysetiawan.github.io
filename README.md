# [Lucky Setiawan](https://luckysetiawan.github.io/)

Personal portfolio with a scroll-controlled portrait intro, smooth transitions and responsive layouts for desktop and mobile. Built with plain HTML, CSS and JavaScript. No build step required.

- **Preview** - From the project root, run `python -m http.server 8000 --bind 127.0.0.1` and open [the local site](http://127.0.0.1:8000/) to test H.264 with WebCodecs. Opening `index.html` directly uses WebP frames.
- **Publish** - In [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site), select **Deploy from a branch**, choose the branch and `/(root)`, then save.

## Playback

The 96-frame intro plays at 24 fps. The name appears at frame 25, and the portrait blends into an HD still at the end. Scroll to move through the frames. Playback resumes after 0.5 seconds of inactivity and pauses when you switch tabs or apps.

- **Navigation** - Scroll or swipe through **Coming Soon** (`#closing-title`), **First Look** (`#work-title`) and **Contact** (`#contact`). Select the corner logo to replay the intro.
- **Keyboard** - Use the Up and Down arrows, Page Up, Page Down, Space or Shift+Space to move between sections.
- **Transitions** - Mouse and keyboard slides take 800 ms. Touch and trackpad slides follow your fingers and ease to a stop based on release speed and distance remaining.
- **Reduced motion** - The intro shows only the final still, and sections switch instantly.

## Shared layout

The opening block of [css/portfolio.css](css/portfolio.css) contains the reusable width variables, stable scrollbar gutter and `.shared-container` rule. Copy that block into each tool's stylesheet. Apply the class once per full-width region inside a page with no body margin. Keep narrower reading widths on individual elements.

The content grids stack at 960px. Contact keeps two columns on screens 480–960px wide and under 520px tall so all six actions fit in one scroll stop. The portrait and wordmark use their own sizing.

## Editing

| File | Controls |
| --- | --- |
| [index.html](index.html) | Copy, contact links, portrait breakpoint, frame count, frame rate and reveal cue |
| [css/portfolio.css](css/portfolio.css) | Layout, colors and typography |
| [js/contact.js](js/contact.js) | Email copying and confirmation |
| [js/intro.js](js/intro.js) | Scroll mapping, fades and logo movement |
| [js/playback.js](js/playback.js) | Autoplay, resume delay and 12-second loading timeout |
| [js/section-scroll.js](js/section-scroll.js) | Section stops, gesture thresholds and slide duration |
| [js/frame-sequence.js](js/frame-sequence.js) | Frame loading, caching and WebP fallback |
| [js/motion-clip.js](js/motion-clip.js) | H.264 decoding with WebCodecs |

The contact icons are bundled locally in [assets/icons](assets/icons/) from [Bootstrap Icons v1.11.3](https://github.com/twbs/icons/tree/v1.11.3) under the [MIT license](assets/icons/LICENSE.txt).

<details>
<summary>Artwork and frame exports</summary>

The wordmarks are `assets/intro-name.svg` and `assets/intro-name-mobile.svg`. Export `assets/favicon.svg` at 32 x 32 for browsers and 180 x 180 on an opaque dark background for iPhone.

For `assets/social-preview.jpg`, capture the final desktop pose at 1200 x 630. If the site moves, update the canonical and social URLs in `index.html`.

Each folder below contains `portrait-001.webp` through `portrait-096.webp`.

| Folder in `assets/frames/` | Motion | Final still | H.264 + stills | WebP fallback |
| --- | --- | --- | --- | --- |
| `desktop/` | 1920 x 1080 | 3840 x 2160 | 2.45 MiB | 6.46 MiB |
| `mobile-portrait/` | 880 x 1912 | 994 x 2160 | 1.58 MiB | 4.52 MiB |
| `mobile-landscape/` | 1280 x 720 | 1920 x 1080 | 1.26 MiB | 3.54 MiB |

When replacing frames, regenerate each `motion.h264` or remove `data-motion-file` from `index.html`. Clips cover frames 2-95. Use H.264 Annex B, one access unit delimiter per frame, no B-frames and six-frame groups starting with a keyframe. Match the full-range BT.709 and sRGB settings in [js/motion-clip.js](js/motion-clip.js).

To reproduce the sequence, export frames 38-157 (zero-based) from `intro-portrait.mp4`, skipping indices divisible by five. The source video is not included.

</details>
