# Design

The brief asked for funky. This is an Operate surface, so the funk comes from four things only: type, palette, density and one signature move. Navigation, tabs, tables, selects and sliders stay standard.

## World: Indian highway, truck art

Painted lorries and roadside milestones. Confident type, one loud colour, and the yellow-capped National Highway milestone that every Indian traveller reads without thinking.

## Colour

Light mode only. Three colours: ink, marigold, rani. Tokens live in `client/src/styles/tokens.css`; use tokens only, never raw hex.

- `--ink` for text and outlines, `--marigold` for action, selection and the milestone cap, `--rani` for gaps and critical state.
- `--chalk` page ground, `--white` surfaces, `--line` hairlines.
- Gap scale: one hue, pale to deep rani, `--gap-1` to `--gap-5`. No-data is `--gap-none` with a hatch on the map.
- Bivariate map (`--biv-*`): EVs pale to rani, chargers per EV pale to blue, both high to deep ink. Joshua Stevens' 3x3 method, lightness-separated along the diagonal and checked under colour-blind simulation. Every cell has a plain name (`lib/bivariate.ts`).
- Map points (`--cat-1` to `--cat-3`): three categorical hues, the most a map can tell apart. Highway gap stretches are marigold cased in ink, never rani.
- Older token names (peacock, parrot, sindoor, indigo-dye) stay as aliases of these values.

## Type

- One family: **Geist** variable for display, body and UI, loaded once in `tokens.css`. Headings run 650 to 700 with tight tracking (-0.02em to -0.045em); body is 400, labels 500 to 600.
- Numbers: Geist with `font-variant-numeric: tabular-nums`. No monospace costume; monospace is for API routes only.
- Scale: 12, 13, 14, 16, 20, 28, 40, 56 px. Nothing under 12 px.
- Indian number grouping everywhere: 1,08,00,000 and "1.08 crore". Use `formatIN` from `client/src/lib/format.ts`.

## Shape and depth

Radius 4 for controls, 8 for panels, 999 for small chips. Flat: panels and overlays use a `--line` border. A light shadow only where a map overlay must lift off the map.

## Signature move: the milestone

The NH milestone is the one place the world becomes literal: a white stone with a rounded marigold cap. `<Milestone>` is the selected district's readout on the map, and the ranked "next stops" in the planner. The cap holds the code, for example `MH 12`. The body holds the distance-style reading, for example `1,240 EVs per charger`. Crisp CSS or SVG geometry, with no texture. It appears nowhere else. No truck-art florals, no "Horn OK Please" costume on working screens, except one line of wit in an empty state.

## Motion

Motion only explains state: a loading shimmer, progress, and a press response. No hover rules, no keyframe flourishes or pulses. Light mode only (`color-scheme: light`). Buttons (`.btn`) are marigold and press in on `:active`: scale 0.97, a small inset shadow and a darker tint, 140ms `cubic-bezier(0.4, 0, 0.2, 1)` on colour, background, border, shadow and transform only. Focus is one ring (`--ring`). Radii: controls 8px, chips 6px, panels 14px.

One orchestrated sequence, for selecting a district on the map, from one timing system (`--dur-camera`, `--delay-panel`, `--dur-3`, `--dur-crossfade` in tokens.css, mirrored in `client/src/lib/motion.ts`): the camera flies first (800 ms, ease-out), the docked sheet slides 16 px and fades in as it settles, then its key numbers count up with a 70 ms stagger. Colour-mode and 3D switches crossfade over 400 ms. Under `prefers-reduced-motion` every change is instant, delays included.

## Landing page

`client/src/landing/` is the one place that steps outside the rules above, because it is a front door and not a working screen. Everything else in this file still applies to it: light only, tokens only, ruled bands in place of cards, Indian number grouping, modelled values labelled, and every figure read from the loaded data.

- **Type.** The same Geist as the app, weight 650 for headings with tight tracking, tabular figures in ledgers. Display sizes run above the scale: the headline up to 84 px, section titles up to 48 px.
- **Layout.** One column of 1168 px with 32 px gutters (16 px on phones). Sections sit 128 px apart, 96 px under 900 px and 80 px under 640 px.
- **The cover.** `Engraving.tsx` draws a palace at the end of a highway, with an EV on charge beside it, as an ink halftone on canvas. No image asset: the scene is painted in greys off screen and every 3 px cell becomes one dot. The car, the charging post and the milestone (lettered "Mumbai 4 KM") also get a crisp ink line layer over the dots, so small detail stays sharp. The greys use gradients as shading; nothing on the page itself has a gradient. Ink only, with marigold kept for the lane marks, the milestone cap, the charger screen and the headlight. On wide screens it runs edge to edge behind the words, with the horizon under the buttons so nothing dark sits behind text. Under 900 px it becomes its own block below them.
- **Motion.** Here motion may decorate. The cover arrives outward from the gate, then three things keep moving and nothing else: windows brighten and dim, lane marks run to the gate, and birds hang over the dome. Sections lift in once on scroll (Motion), the method drawings draw themselves, and the film (`Film.tsx`, Remotion Player) plays while on screen. All of it rests off screen and is still under `prefers-reduced-motion`.

## Refuse

No inline styles except values computed at runtime. No gradients of any kind, eyebrow labels, dark shells, glass panels, side-stripe cards, nested cards, identical KPI card grids, the hero-metric template, emoji or glyphs as icons. Icons come from `lucide-react`.

Avoid em dashes in UI copy. Theme selection, focus rings and scrollbars from the palette.

## Navigation and page types

One navbar (`client/src/SiteNav.tsx`) sits on every route: brand, Demo, Data, Method; in the demo, Demo gives way to the four view tabs. It is 64 px tall (`--nav-h`), holds the 1168 px column (`--page-w`) on the landing and reading pages, and runs full width over the working screens. The current page carries a marigold underline. Demo returns to the working screen last open, with its selection.

- **Working screens** (Map, Scorecard, Planner, Corridors): there is no side rail. The four sit as tabs in the navbar, right of the brand, and the coverage share sits at its right edge. Under 720 px the tabs become a bar along the bottom edge. The views fill the window under the nav.
- **Reading pages** (Data, Method): `client/src/views/Doc.tsx` gives the title, a lead, one ruled band of four figures, a contents list on the left that follows the scroll, and ruled sections. Long tables stay folded. Under 900 px the contents become one scrolling row under the nav. A section is addressed as `?sec=<id>` because the app is hash-routed.
- An address that names no view goes to the landing page. Each route sets the tab title, and a change of route starts at the top.

## Data in the interface

No figure, year, label of a source or example id is written into a component. Counts and dates come from the datasets; forecast years from `forecastYears()`; the planning year from `PLAN_YEAR` in `client/src/lib/horizon.ts`; dataset vintages from `sourceVintage()` in `client/src/lib/sources.ts`; chart events from `meta.events`. Every read goes through `loadDataset()` in `client/src/lib/source.ts`.

## Decisions bar

A floating ask bar at the foot of the Map screen, 640 px wide at most (`--ask-h` on `.mapview` keeps the legend, sheet and attribution clear of it). The answer card opens above it: question, headline, bullet points, an optional "Next" line in a marigold-ruled box, up to two visuals, the figure check, and folds for the steps and the model's notes. Figures that do not match a tool result carry a wavy rani underline. Charts use ink; values are always printed. The district sheet opens compact, with "More details" to expand.
