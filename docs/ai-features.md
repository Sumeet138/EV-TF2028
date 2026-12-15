# AI features: plan

Branch `ai-features`. Status: **Decisions** (feature 1, "Ask the map") is built and tested end to end. Features 2 and 3 are planned.

## What is built

- **Map:** a floating Decisions bar at the foot of the Map screen. A question streams its tool steps, then a short answer, up to two charts or tables, and a figure check; the map flies to the place analysed, with a link to plan it.
- **Server:** `POST /api/decisions` (server/src/ai/route.ts), server-sent events: `step`, then `answer` or `error`.
- **Tools:** 9 deterministic tools with Zod input schemas (server/src/ai/tools.ts). The model sees the JSON Schema generated from each Zod object; arguments are validated before a tool runs. Station neighbours and place centres are precomputed once at start.
- **Visuals:** built by code from tool results (server/src/ai/visuals.ts): bars for rankings, columns for yearly trends, a table for corridors, figure tiles for one place. The model never draws or picks chart numbers.
- **Figure check:** every number in an answer is matched against the tool results at the precision written (server/src/ai/verify.ts). Unmatched figures are marked in the answer. On the 8 demo questions, 55 of 56 figures traced.
- **Guards:** Zod-validated body (question 3 to 300 characters, no unknown fields), 2 kB body limit, 6 questions a minute and 60 a day per IP, 3 at once, $1 lifetime cap, 30 s model timeout, off-topic and prompt-injection refusal in the rules, no station names reach the model.
- **Replays:** answers are kept by question and screen in `server/.cache/answers.json` (git-ignored); a repeat is served free and marked "replayed". The demo questions are pre-run, so they work without a network.
- **Gates:** `npm run check` (types and build; never calls the model). The repository keeps no test files; end-to-end runs are done against a live server before a demo.

## Disclosure

Decisions uses Qwen 3.8 27B (Alibaba, open weights) served by Cerebras through OpenRouter. It only phrases answers: every figure comes from the deterministic tools above, over the project's own data.

## The rule everything follows

**Code computes, the model narrates.** The model never sees station rows, names or coordinates. It calls analysis tools that run over the same `Store` as `/api`, gets back small summaries, and may only quote numbers from those summaries. This keeps the honesty contract (docs/CONTRACT.md), keeps context small (a tool result is 200 to 600 bytes, not a 1.6 MB file), and makes every answer checkable.

## Model and route

- `qwen/qwen3.8-27b` on OpenRouter, pinned to the **Cerebras** route (fp16, 64k context, tools and reasoning), no fallbacks. $0.99 per million tokens in, $1.49 out.
- Key: `OPENROUTER_API_KEY` in the git-ignored root `.env`. Server only; the browser never holds it.
- **Hard cap $1.00, all calls ever**, in `server/.cache/ai-spend.json`. Each call reserves its worst case before it is sent and settles to OpenRouter's reported cost after; one call at a time touches the ledger. `AI_BUDGET_USD` can lower the cap, never raise it. Over the cap the call fails with `BudgetError`.

Measured on 3 questions, 14 model calls: 1.6 to 2.4 s per answer including 2 tool rounds, $0.003 to $0.005 per answer. $1 is roughly 250 questions.

## Live, offline, or both

**Live inference with a recorded fallback.** Not offline-first.

- In-browser models (WebLLM and similar) cost a 1 to 4 GB download and do tool calling poorly. They would make the demo slower and less reliable, not more.
- Cerebras answers in about 2 s, fast enough to stream the work as it happens.
- Venue Wi-Fi is the risk. Every answer is saved with its tool steps (question + screen state as the key). The scripted demo questions are pre-run and ship as `ai-replays.json`; with no network the UI plays the saved run and says "replayed, recorded <date>". No silent fakes.

## Showing the reasoning

Show **the work**, not the raw chain of thought.

- The raw reasoning tokens are drafts: they contain numbers the model later corrects. Shown verbatim they would put wrong figures on screen beside right ones.
- What we stream instead is the trace: each tool call as a step ("Measuring spacing between 2,299 stations in Pune... 4 ms"), its key result, then the answer. That is the honest version of "watch it think", and it is what judges can audit.
- The raw reasoning stays one click away behind "Model's notes (unchecked)", so nothing is hidden.

## Three features

### 1. Ask the map (headline feature)

A command bar (⌘K, and a button in the nav) on every working screen. Ask in plain words; get a short answer, the trace, and a map action.

- **User impact:** a district officer gets "how far apart are chargers in Amravati" without learning the filters.
- **Judging impact:** live, grounded, every step visible, and it touches the map (fly to, highlight the districts it named).
- **Project impact:** reuses the Store and API; each new tool also becomes a plain API route.

Answer shape (JSON schema, enforced):
`{ headline, body, figures: [{ label, value, tool, modelled }], mapAction: { kind: "fly" | "highlight", ids }, caveats, followUps: [3] }`

### 2. Brief writer (on the Planner)

One button on the Planner: "Write the brief". It turns the current scope and scenario into a one-page funding note: the need, how many of which charger type, where (the recommended sites), the grid readiness, the range and the known limits, each assumption cited by its `Meta.assumptions` id. Printable, using the existing print styles.

- **User impact:** the planner's job ends in a document they must defend; this writes the first draft from figures they can trace.
- **Judging impact:** a tangible output from the existing Planner.

### 3. Challenge this number

Any figure marked Modelled gets a small "Why?" link. The answer explains how that number was made, from the methodology section, the assumptions and the validation results, and states its limit plainly (for example, that the RTO check shares its placement with the model).

- **Judging impact:** pre-empts the hard questions in the judges' own words.
- **Project impact:** the honesty contract becomes interactive.

## The analysis tools

Built and tested (server/src/ai/tools.ts):

| Tool | What it computes |
|---|---|
| `station_spacing` | Nearest-neighbour distance for every mapped station (searched across India, so border stations are right): median, 90th percentile, stations with none within 10 or 25 km |
| `rank_districts` | Districts by gap score, EVs per charger, EVs, chargers or 2030 need |
| `rank_states` | States by the same, plus coverage of the official count and 3-year EV growth |
| `area_profile` | Headline figures and gap reasons for a district, state or India |
| `ev_trend` | New EVs per year and compound growth; official station counts for India |

Next:

- `corridor_gaps`: the longest gaps on a named highway and the stations needed.
- `sites_near`: recommended sites in an area with type, EVs covered and grid distance.
- `whatif`: rerun the estimator (`client/src/lib/estimator.ts`, shared) with a changed scenario input.
- `coverage_reach`: share of an area's EVs within 3 km of a station.
- `explain`: methodology section, assumptions and validation for one figure (feature 3).

## Context engineering

The prompt is built in layers, smallest first:

1. **Rules** (fixed): quote only tool numbers; label modelled figures; quote coverage exactly; no station names; lakh and crore; 90 words; wit in the headline only.
2. **Data dictionary** (fixed, about 1 kB): what each metric means, its unit, and whether it is measured or modelled. Generated from `types.ts` comments and `Meta.assumptions`, not hand-written.
3. **Known traps** (fixed): facts the data cannot support. See below.
4. **Screen state** (per question): view, selected district or state, scenario. "Here" and "this district" resolve without asking.
5. **Tool results** (per question): compact JSON, top-N only, each carrying its own caveat.

Known traps we found by testing:

- **District growth is not real.** District yearly EVs are a fixed share of the state series, so every Maharashtra district grows at exactly 25.1%. The first test ranked "fastest-growing districts" from this. Growth is now ranked by state only, and `ev_trend` warns at district level.
- **No station install dates.** Charger rows carry no year, so "trend of charging spots" exists only for India's official counts. The tool says so.
- **Measured vs modelled.** The model labelled Assam's state EVs (measured, VAHAN) as modelled until the tool output named which fields are which.
- **Ungrounded qualitative claims.** "West Bengal's growth is from a small base" came from no tool.

## Guardrails

- **Number check:** every figure in `figures` must equal a value in a tool result of that answer (after rounding and lakh/crore formatting). A figure that fails is struck out in the UI and logged.
- **Claim check:** a second, cheap call lists any statement in the body that no tool result supports; the UI marks those sentences "unverified". (Addresses the West Bengal case.)
- **Eval set:** 30 questions with the expected tool calls and figures, in `server/src/ai/evals.ts`, run before each demo. Fails on a wrong tool, a wrong figure or a missing caveat.

## UI

- A nav button "Ask" with ⌘K. The panel slides from the right over the map (DESIGN.md: one panel motion, 180 ms).
- The answer card is a milestone: the headline as the reading on the stone, the figures below it, each with a Modelled tag where due.
- The trace runs as road markers passing the stone, one per tool step, with its time.
- Three suggested questions per screen, from the screen state ("How far apart are chargers in Amravati?").
- Tone: dry and short. Example headline from the test: "Pune's chargers are neighbours; Amravati's are pen-pals."

## Build order

1. Engine and tools. **Done.**
2. `POST /api/decisions`, streamed, with guards. **Done.**
3. Decisions bar with trace, answer, charts, map focus and Planner link. **Done.**
4. Figure check **done**; claim check and a 30-question eval set to do.
5. Replays for the demo questions. **Done.**
6. Brief writer, then Challenge this number.

## Open decisions

- Whether the hosted demo calls the model live or plays replays only (a public URL spends the $1 quickly).
- Whether the raw reasoning is shown at all, even behind a fold.
