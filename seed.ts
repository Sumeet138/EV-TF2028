// Seed the data database (server/db/ev.db) from the pipeline's export (client/public/data/*.json).
//
//   npm run seed                 rebuild it, prove nothing was lost, write one compact file ready to commit
//   npm run seed -- --if-stale   do nothing when it exists and matches the export (dev and start run this)
//
// ev.db is committed, so a fresh clone runs without seeding. It holds data only; the AI's running state lives in
// the git-ignored server/db/state.db (see server/src/db/sqlite.ts). Before committing, every Store query runs against
// both the JSON files and the new tables and is compared value by value; any difference leaves the old file as it was.
import { deepStrictEqual } from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { AI_TABLES, DATA_DIR, DB_PATH, openState, schemaFor, seededHash, sourceHash, sqliteStore } from './server/src/db/sqlite.ts';
import { DATASETS, jsonStore, OPERATOR_SOURCES, type Dataset, type Store } from './server/src/store.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA_TABLES = ['Charger', 'Site', 'District', 'State', 'Corridor', 'City', 'Dataset', 'Reference']; // children first
const DOCUMENTS: Dataset[] = ['national', 'meta', 'scenarios', 'validation', 'geo', 'substations', 'context', 'powerplants'];
const REFERENCE_FILES = ['policy/bee_state_ev_tariff.csv', 'policy/state_ev_policies/index.csv', 'ebus/ebus_allocation_by_state_2026-07-22.csv',
  'tourism/state_tourist_visits_2024_2025.csv', 'projections/state_population_projections_2011-2036.csv', 'economy/overture_places_counts_2026-11-18.csv'];

// What the database is built from: the pipeline export plus the reference CSVs. --if-stale reseeds when either changes.
const REFERENCES = REFERENCE_FILES.map((file) => ({ category: file.split('/')[0], file })); // the folder is the category
const RAW = path.join(ROOT, 'data/raw');
const hash = `${sourceHash()}.${createHash('sha256').update(REFERENCE_FILES.map((f) => fs.existsSync(path.join(RAW, f)) ? fs.readFileSync(path.join(RAW, f), 'utf8') : f).join('|')).digest('hex').slice(0, 8)}`;
if (process.argv.includes('--if-stale')) {
  const was = seededHash();
  if (was === hash) process.exit(0);
  console.log(was ? 'Data export changed since the last seed; reseeding.' : 'No seeded database yet; seeding.');
}

const t0 = Date.now();
const read = (name: Dataset) => JSON.parse(fs.readFileSync(path.join(DATA_DIR, DATASETS[name]), 'utf8'));
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = DELETE; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;'); // one self-contained file, no -wal beside it

moveAiState(db); // older databases kept the AI tables here

db.exec('BEGIN');
try {
  for (const t of DATA_TABLES) db.exec(`DROP TABLE IF EXISTS "${t}"`);
  for (const sql of schemaFor(DATA_TABLES)) db.exec(sql);

  const ins = (table: string, row: Row) => {
    const cols = Object.keys(row);
    db.prepare(`INSERT INTO "${table}" (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`)
      .run(...cols.map((c) => row[c]));
  };
  const json = (v: unknown) => JSON.stringify(v);

  for (const name of DOCUMENTS) ins('Dataset', { name, data: json(read(name)) });
  const chargersFile = read('chargers') as { sources: string[]; rows: [number, number, number, string | null, number][] };
  const { rows: _rows, ...chargerSources } = chargersFile; // eslint-disable-line @typescript-eslint/no-unused-vars
  ins('Dataset', { name: 'chargerSources', data: json(chargerSources) });

  const states = read('states') as Row[];
  states.forEach((s, ord) => ins('State', {
    name: s.name, key: s.name.toLowerCase(), ord, evs: s.evs, chargers: s.chargers, evsPerCharger: s.evsPerCharger,
    coverageShare: s.coverageFactor, gapBand: s.gapBand, chargersToAdd2030: s.chargersToAdd2030, data: json(s),
  }));
  const districts = read('districts') as Row[];
  districts.forEach((d, ord) => ins('District', {
    id: d.id, ord, name: d.name, stateName: d.state, lat: d.lat, lon: d.lon, evs: d.evs, chargers: d.chargers,
    evsPerCharger: d.evsPerCharger, gapScore: d.gapScore, gapBand: d.gapBand, chargersToAdd2030: d.forecast?.['2030']?.chargersToAdd ?? null, data: json(d),
  }));
  // Column 3 of a charger row is the station name. It is read here only to be dropped.
  const charger = db.prepare('INSERT INTO "Charger" (ord, lat, lon, sourceIdx, source, operator, districtId, stateName) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  chargersFile.rows.forEach(([lat, lon, si, , di], ord) => {
    const source = chargersFile.sources[si], d = districts[di];
    charger.run(ord, lat, lon, si, source, OPERATOR_SOURCES.has(source) ? source : '', d.id, d.state);
  });
  (read('sites') as Row[]).forEach((s, ord) => ins('Site', { id: s.id, ord, districtId: s.districtId, data: json(s) }));
  (read('corridors') as Row[]).forEach((c, ord) => ins('Corridor', { id: c.id, ord, name: c.name, data: json(c) }));
  (read('cities') as Row[]).forEach((c, ord) => ins('City', { id: c.id, ord, name: c.name, data: json(c) }));
  const refs = seedReferences(db, states.map((s) => s.name as string));
  ins('Dataset', { name: '_source', data: hash }); // what this file was built from; --if-stale compares it

  await prove(jsonStore(DATA_DIR), sqliteStore(db), districts, states);
  proveReferences(db, refs);
  db.exec('COMMIT');
} catch (e) {
  try { db.exec('ROLLBACK'); } catch { /* already rolled back */ }
  console.error(`Seed failed, database unchanged: ${(e as Error).message.split('\n').slice(0, 12).join('\n')}`);
  process.exit(1);
}

try { db.exec('VACUUM'); } catch (e) { // compact, so the committed file is as small as it can be
  console.error(`Seeded, but compacting failed: ${(e as Error).message}`);
  process.exit(1);
}
const count = (t: string) => (db.prepare(`SELECT COUNT(*) AS n FROM "${t}"`).get() as Row).n;
console.log(`Seeded ${path.relative(ROOT, DB_PATH)} in ${Date.now() - t0} ms (${(fs.statSync(DB_PATH).size / 1e6).toFixed(1)} MB): ${DATA_TABLES.slice().reverse().map((t) => `${count(t)} ${t}`).join(', ')}.`);
db.close();

/* ---------- Reference facts (data/raw/<category>/*.csv) ---------- */

/** Public state-level sources, by category. Each file's rows are stored whole; the state column is matched to ours. */

/** RFC 4180 CSV: quoted fields, doubled quotes, commas and newlines inside quotes. */
function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (c === '"') quoted = false; else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((f) => f !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); if (row.some((f) => f !== '')) rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

/** Source spellings to our state names: "&" for "and", "(UT)" tags, and the merged Dadra/Daman territory. */
function stateMatcher(names: string[]) {
  const norm = (x: string) => x.toLowerCase().replace(/&/g, ' and ').replace(/\(ut\)|nct of/g, '').replace(/[^a-z ]/g, ' ').split(/\s+/).filter(Boolean).join(' ');
  const byKey = new Map(names.map((n) => [norm(n), n]));
  const dnh = names.find((n) => /dadra/i.test(n)) ?? null;
  const andaman = names.find((n) => /andaman/i.test(n)) ?? null;
  return (raw: string): string | null => {
    const k = norm(raw);
    if (byKey.has(k)) return byKey.get(k)!;
    if (/dadra|daman/.test(k)) return dnh;
    if (/andaman/.test(k)) return andaman;
    return null; // India totals ("INDIA", "Total") and unassigned rows
  };
}

type RefCount = { file: string; rows: number; matched: number; data: Record<string, string>[] };
function seedReferences(db: DatabaseSync, stateNames: string[]): RefCount[] {
  const match = stateMatcher(stateNames);
  const insert = db.prepare('INSERT INTO "Reference" (category, dataset, state, data) VALUES (?, ?, ?, ?)');
  return REFERENCES.filter((r) => fs.existsSync(path.join(RAW, r.file))).map(({ category, file }) => {
    const data = parseCsv(fs.readFileSync(path.join(RAW, file), 'utf8'));
    let matched = 0;
    for (const row of data) {
      const state = match(row.state ?? '');
      if (state) matched++;
      insert.run(category, file, state, JSON.stringify(row));
    }
    return { file, rows: data.length, matched, data };
  });
}

/** Every stored reference row reads back equal to the CSV row it came from, in file order. */
function proveReferences(db: DatabaseSync, refs: RefCount[]) {
  for (const r of refs) {
    const stored = (db.prepare('SELECT data FROM "Reference" WHERE dataset = ? ORDER BY id').all(r.file) as Row[]).map((x) => JSON.parse(x.data));
    deepStrictEqual(stored, r.data, `Reference ${r.file} differs from its CSV`);
  }
  const total = refs.reduce((n, r) => n + r.rows, 0);
  console.log(`Reference: ${total} rows from ${refs.length} files read back unchanged; ${refs.map((r) => `${path.basename(r.file)} ${r.matched}/${r.rows} matched to a state`).join(', ')}.`);
}

/** Move AI tables out of an older ev.db, and the older file ledger, into state.db. Runs once; afterwards a no-op. */
function moveAiState(from: DatabaseSync) {
  const st = openState();
  const has = (t: string) => !!from.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
  for (const t of AI_TABLES) {
    if (!has(t)) continue;
    const rows = from.prepare(`SELECT * FROM "${t}"`).all() as Row[];
    for (const r of rows) {
      const cols = Object.keys(r);
      st.prepare(`INSERT OR IGNORE INTO "${t}" (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...cols.map((c) => r[c]));
    }
    if (rows.length) console.log(`Moved ${rows.length} ${t} rows to state.db`);
  }
  for (const t of [...AI_TABLES].reverse()) from.exec(`DROP TABLE IF EXISTS "${t}"`);
  const oldLedger = path.join(ROOT, 'server/.cache/ai-spend.json');
  if (!st.prepare('SELECT 1 FROM AiLedger').get() && fs.existsSync(oldLedger)) {
    const l = JSON.parse(fs.readFileSync(oldLedger, 'utf8'));
    st.prepare('INSERT INTO AiLedger (id, spentUsd, calls) VALUES (1, ?, ?)').run(l.spentUsd, l.calls);
    console.log(`Carried over AI spend: $${l.spentUsd.toFixed(4)} in ${l.calls} calls`);
  }
}

/** Every Store query, against the JSON files and the new tables. Throws on the first difference. */
async function prove(a: Store, b: Store, districts: Row[], states: Row[]) {
  let checks = 0;
  const same = async (label: string, x: Promise<unknown>, y: Promise<unknown>) => {
    try { deepStrictEqual(await y, await x); } catch (e) { throw new Error(`${label} differs\n${(e as Error).message}`); }
    checks++;
  };
  for (const name of Object.keys(DATASETS) as Dataset[]) await same(`dataset(${name})`, a.dataset(name), b.dataset(name));
  await same('national()', a.national(), b.national());
  await same('meta()', a.meta(), b.meta());
  await same('states()', a.states(), b.states());
  await same('districts()', a.districts(), b.districts());
  await same('chargers()', a.chargers(), b.chargers());
  await same('corridors()', a.corridors(), b.corridors());
  await same('sites()', a.sites(), b.sites());
  for (const s of states) {
    for (const name of [s.name, s.name.toUpperCase()]) await same(`state(${name})`, a.state(name), b.state(name));
    await same(`districts(${s.name})`, a.districts({ state: s.name }), b.districts({ state: s.name }));
    await same(`chargers(${s.name})`, a.chargers({ state: s.name }), b.chargers({ state: s.name }));
  }
  for (const band of ['0', '1', '2', '3', '4', '5']) await same(`districts(band ${band})`, a.districts({ band }), b.districts({ band }));
  for (const d of districts) {
    await same(`district(${d.id})`, a.district(d.id), b.district(d.id));
    await same(`chargers(${d.id})`, a.chargers({ districtId: d.id }), b.chargers({ districtId: d.id }));
    await same(`sites(${d.id})`, a.sites(d.id), b.sites(d.id));
  }
  for (const miss of ['Atlantis', 'nowhere']) {
    await same(`state(${miss})`, a.state(miss), b.state(miss));
    await same(`district(${miss})`, a.district(miss), b.district(miss));
  }
  console.log(`Lossless: ${checks} queries return identical results from JSON and SQLite.`);
}
