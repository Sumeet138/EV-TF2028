# Decisions (AI)

An ask bar at the foot of the Map, Insights and Corridors screens. Ask in plain words; get a short answer, the tool steps behind it, up to two charts or tables, a figure check, and the map or Insights scope moved to the place analysed.

## The rule

**Code computes, the model narrates.** The model never sees station rows, names or coordinates. It calls deterministic tools over the same `Store` as `/api` (the SQLite data in `server/db/ev.db`), gets small summaries back, and may quote only numbers from them.

## Model and spend

- `qwen/qwen3.8-27b` on OpenRouter, pinned to the Cerebras route, no fallbacks. About 2 s and $0.006 per answer.
- Key: `OPENROUTER_API_KEY` in the git-ignored root `.env`. Server only. Without it `POST /api/decisions` returns 503 and the rest of the app works.
- **Hard cap $1.00 for all calls ever**, kept in `server/db/state.db`. Each call reserves its worst case in one atomic update before it is sent and settles to the reported cost after. `AI_BUDGET_USD` can lower the cap, never raise it.

## Request

`POST /api/decisions`, server-sent events: `step`, then `answer` or `error`. Body (Zod, strict, 2 kB):

- `question`: 3 to 300 characters.
- `context`: what the screen shows: `view`, `d` (district), `s` (state), and the page options (`colour`, `layers` on the map; `by`, `band` on Insights; `c`, `cby` on Corridors). The server turns it into an "On screen now" line, so "what is this?" and "here" resolve without asking.
- `conversationId`: for a follow-up. Each turn keeps a compact memory (facts and numbers); the last 4 are sent, up to 12 turns.

Guards: 6 questions a minute and 60 a day per IP, 3 at once, 30 s model timeout, off-topic and prompt-injection refusal in the rules.

## Tools

`server/src/ai/tools.ts`, each with a Zod input schema:

| Tool | Answers |
|---|---|
| `area_profile` | Headline figures and gap reasons for a district, state or India |
| `station_spacing` | Nearest-neighbour distance between stations in an area |
| `compare_places` | Two places side by side, drawn as a table |
| `distance_between` | Distance between two places |
| `stations_near` | Station count around a place |
| `rank_districts`, `rank_states` | Rankings by gap score, EVs per charger, EVs, chargers, 2030 need, growth |
| `ev_trend` | New EVs per year and growth; official station counts for India |
| `corridor_gaps` | Longest gaps on national highways, optionally in one state |
| `recommended_sites` | Candidate sites in an area |
| `state_facts` | Public facts: EV tariff and policy (BEE), e-bus allocation, tourist visits, population projections, fleet mix, oil-company uptime, common place types |

## Checks

- **Figures:** every number in an answer is matched against that answer's tool results (and earlier turns' memory) at the precision written (`server/src/ai/verify.ts`). Unmatched figures are marked.
- **Visuals** are built by code from tool results (`server/src/ai/visuals.ts`); the model never picks chart numbers.
- **Reasoning:** the trace of tool steps is shown; the model's raw notes sit behind "Model's notes (unchecked)".
- **Replays:** first questions are cached by question and screen in `state.db` and replayed free, marked "replayed". Ask the demo questions once before a demo.

## Known traps

- District growth is not real: district yearly EVs are a fixed share of the state series. Growth is ranked by state only.
- Charger rows have no install date, so station trends exist only for India's official counts.
- Say which figures are measured and which are modelled; the tools label them.
