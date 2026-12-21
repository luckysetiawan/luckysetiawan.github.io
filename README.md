# [Lucky Setiawan](https://luckysetiawan.github.io/)

Personal portfolio with a scroll-controlled portrait intro. No build step required.

- **Preview** — Serve the repository on `localhost` to test H.264 with WebCodecs. Direct file previews use WebP frames.
- **Publish** — In [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site), select **Deploy from a branch**, choose the branch and `/(root)`, then save.

## Playback

The intro runs at 24 fps for 96 frames (3.96 seconds). The portrait fades in from black and the name appears at frame 25. After the final pose, scroll or swipe through **Coming Soon**, **First Look** and **Contact**. Scroll back through the same stops or select the corner logo to replay.

On touchscreens and trackpads, the section follows your fingers. A quick flick can advance one section in 28 CSS pixels. A slow drag needs 14% of the viewport height, bounded between 72 and 160 CSS pixels. The threshold decreases smoothly as release speed rises from 150 to 600 CSS pixels per second.

The player measures the last 100 ms of movement. Pause or pull back before lifting to cancel a short flick. If the swipe falls short, the section returns to its starting position.

The snap carries your release speed toward the destination and eases to a stop. A full screen takes 460 ms from rest or 240 ms at 1,200 CSS pixels per second and above. Shorter distances take as little as 160 ms. Adjust `maxSnapSpeed` and `snapDuration()` in [js/section-scroll.js](js/section-scroll.js) to tune the timing independently of the swipe threshold.

Trackpad scrolling ends when the browser signals momentum, the input tapers off after a flick, or no input arrives for 90 ms. The idle delay is excluded from the speed calculation. Browsers send [wheel events](https://developer.mozilla.org/en-US/docs/Web/API/WheelEvent) for both devices, so `isTrackpad()` estimates the source from the units, size and frequency of the scroll steps. A high-resolution mouse or a trackpad configured to send wheel notches can behave like the other device.

Mouse wheel steps must add up to 60 CSS pixels in one direction, with a 180 ms pause separating gestures. Arrow keys, Page Up, Page Down, Space and Shift+Space also step between sections. These slides take 540 ms. Reduced motion switches sections instantly on release. Tall content and pinch zoom keep native scrolling.

- Background tabs preload the intro. Switching tabs or apps pauses playback. Returning resumes at the same frame unless you scrolled the visible window while it was unfocused.
- The HD still blends in over the last quarter-second. If it arrives late, the same blend runs over the last motion frame without delaying startup.
- Scrolling takes control. Playback resumes after 0.5 seconds of inactivity. Reduced motion shows only the final still.
- Direct links to `#closing-title`, `#work-title` and `#contact` open the corresponding section.

## Editing

| File | Controls |
| --- | --- |
| [index.html](index.html) | Copy, contact links, mobile breakpoint, frame count, frame rate and reveal cue |
| [css/portfolio.css](css/portfolio.css) | Layout, colors and typography |
| [js/contact.js](js/contact.js) | Copy the address when the email text or copy icon is pressed. Only the arrow opens the mail app. |
| [js/intro.js](js/intro.js) | Scroll mapping, fades and logo movement |
| [js/playback.js](js/playback.js) | Autoplay, resume delay and 12-second loading timeout |
| [js/section-scroll.js](js/section-scroll.js) | Section stops, gesture thresholds and slide duration |
| [js/frame-sequence.js](js/frame-sequence.js) | Frame loading, caching and WebP fallback |

The contact icons are bundled locally in [assets/icons](assets/icons/) from [Bootstrap Icons v1.11.3](https://github.com/twbs/icons/tree/v1.11.3) under the [MIT license](assets/icons/LICENSE.txt).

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
