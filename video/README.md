# Backup demo video

The finale's backup demo video (spec story 50), made with [Remotion](https://github.com/remotion-dev/remotion) from real screens of the app. It follows `docs/demo-script.md` in order: the question, the five objectives on Maharashtra (Pune against Amravati, NH 27), and the limits and roadmap.

This folder is its own npm package. It is not part of the app build, so the app keeps its no-new-packages rule.

## Make it

1. In the repo root: `npm run build`, then `npm start` (serves the app on http://localhost:5000).
2. Here: `npm install`, then `npx remotion browser ensure` once (downloads the headless Chrome used for capture and render).
3. `npm run capture` (or `node scripts/capture.mjs http://localhost:<port>`) saves 21 screens as 1920x1080 PNGs in `public/shots/` and writes `src/shots.json`: for each screen, the box the camera zooms to and spotlights, and the points the cursor clicks.
4. `npm run studio` to preview, `npm run render` to write `out/ev-infra-map-demo.mp4` (1080p, 30 fps, about 4 min 47 s).

Re-run steps 3 and 4 after any change to the app or its data; captions with figures live in `src/scenes.ts` and must be updated by hand to match.

## How it is built

- `scripts/capture.mjs`: drives the running app with puppeteer-core in Remotion's headless Chrome. Clicks, hovers and slider moves happen in the real app; the brief is captured with print media at A4 size.
- `src/scenes.ts`: the scene list and captions, one block per section of the demo script. Caption time follows word count.
- `src/Demo.tsx`: the camera (zoom in on the part being discussed, zoom out after), the spotlight that greys out the rest of the screen, the animated cursor with click ripples, captions, the objective bar, and the title, chapter, brief and end cards. Palette and type (Anek Latin, Hind) match the app.

No voice-over: captions carry the script, so a presenter can talk over it or play it silent.

## Licence

Remotion is free for individuals and for companies of up to 3 people (see `node_modules/remotion/LICENSE.md`); a larger for-profit team needs a company licence.
