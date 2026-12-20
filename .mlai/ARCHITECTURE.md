# Architecture

## Studio (`/dashboard`, `src/components/studio/StudioClient.tsx`, `src/app/studio.css`)

- One page, two labelled sections: **Main stage** (`Preview & clips`) holds the Preview panel and Your clips panel; **Setup & extras** (`Footage, captions & exports`) holds Footage & settings, Captions and Export queue.
- DOM order matches visual order: Preview, Your clips, Footage & settings, Captions, Exports. Do not reorder panels with CSS `order`; relayout by moving markup.
- Headings: page `h1` -> group `h2` -> panel `h3` (`h2/h3` in CSS selectors) -> stage-state `h4`.
- Desktop grid: `.studio-workspace__grid` is 2 columns from 1080px (Preview 1.38fr, Clips 1fr); `.studio-secondary__grid` is 2 columns from 800px (Footage & settings | Captions + Exports side column).
- Main actions live in the Preview panel as well as in the panels they belong to: empty state has "Choose a video" and "Try the sample reel"; ready state has "Find my clips".
- `.sample-card` is always stacked (title, text, button); never make it a row.
