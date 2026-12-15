# SQLite store

Two SQLite files, read through Node's built-in `node:sqlite` (no native modules):

- `server/db/ev.db`: the data. Committed, so a clone or pull runs without seeding. The API opens it read-only.
- `server/db/state.db`: the AI's running state (spend ledger, answer cache, conversations). Git-ignored and created on first use, so pulls never conflict and each machine keeps its own spend under the cap.

The pipeline still writes JSON to `client/public/data/`; the seed loads that JSON into `ev.db`, plus six reference CSVs from `data/raw` (BEE EV tariff and policy list, e-bus allocation, tourist visits, population projections, Overture place counts). The Decisions tool `state_facts` reads them.

- Schema: `server/prisma/schema.prisma` is the source of truth. `npm run db:sql` regenerates `server/db/schema.sql` from it.
- Store: `server/src/db/sqlite.ts` (`sqliteStore`) implements the same `Store` interface as `jsonStore` in `server/src/store.ts`.
- Location: `DATABASE_URL` and `STATE_DATABASE_URL` (`file:/path/to.db`) override the default paths.

## Design

One table per dataset, kept flat. Columns exist only for what the API or the Decisions tools filter or rank on; every row also keeps its full record in `data` (JSON text), so the API returns exactly what the pipeline exported. Documents that are always read whole share one `Dataset` table.

| Table | Holds | Indexed on |
|---|---|---|
| Dataset | national, meta, scenarios, validation, geo, substations, context, powerplants, chargerSources, and `_source` (hash of the export it was built from) | name |
| State | states.json rows | lower-case name (case-insensitive lookup), file order |
| District | districts.json rows | state, name, gap band, file order |
| Charger | chargers.json rows, without the station name | district, state |
| Site | sites.json rows | district, file order |
| Corridor | corridors.json rows | file order |
| City | cities.json rows | file order |
| Reference | state-level public facts from six raw CSVs under `data/raw`; `category` is the folder (policy, ebus, tourism, projections, economy), `state` is the canonical state name or null for India-level rows | category + state, dataset |
| Conversation, Turn (state.db) | Decisions conversations; each turn keeps a compact memory for follow-ups | conversation + turn number |
| AnswerCache (state.db) | first-question answers by question + screen, replayed free | key |
| AiLedger (state.db) | lifetime AI spend, one row | id |

Station names are dropped at seed time: they never reach the database, the API or the model.

## Seed

```
npm run seed                 # rebuild ev.db from client/public/data
npm run seed -- --if-stale   # only if ev.db is missing or built from a different export (runs before dev and start)
```

`seed.ts` (repo root):

1. Moves AI tables out of an older `ev.db` into `state.db`, once.
2. In one transaction, drops and refills the data tables from `server/db/schema.sql` and records the export's hash.
3. Proves the copy is lossless: every `Store` method is called on the JSON store and the SQLite store (every dataset, every state in two letter cases, every band, every district's record, chargers and sites, and unknown ids) and the results must be deeply equal. Any difference rolls the transaction back.
4. Loads the reference CSVs, matching state spellings ("&", "(UT)", merged UTs) to the State table, and reads every row back to prove it unchanged. The source hash covers these files too.
5. Compacts the file (`VACUUM`, no `-wal` beside it), ready to commit.

After the pipeline changes the export, run `npm run seed` and commit `server/db/ev.db` with it.
