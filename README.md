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

On a fresh visit at the top, the introduction starts scrolling once 0.5 seconds have passed after page load and the SVG and portrait sequence are ready. It then scrolls for about 2.6 seconds. Wheel, touch, pointer, and keyboard input hand control to the visitor immediately. Scrolling back rewinds the sequence and hides the name before the cue.

Reduced motion displays the final portrait from the start and loads just that still. Visitors can scroll to the name and the closing section at their own pace. If a required frame fails to load, the automatic scroll stays off.

`css/portfolio.css` controls layout and the name's visibility. `js/intro.js` controls timing, source selection, and scroll mapping. `js/frame-sequence.js` loads the frames and keeps a small decoded window around the playhead.
