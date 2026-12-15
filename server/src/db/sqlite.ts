// Two SQLite files, Node's built-in driver (node:sqlite), so there is no native module to build.
//   server/db/ev.db     the data: committed to git, read-only at run time, rebuilt only by seed.ts at the repo root.
//   server/db/state.db  the AI's running state (spend ledger, answer cache, conversations): git-ignored, made on demand.
// Keeping them apart means a pull never conflicts with local use, and nobody inherits another machine's spend.
// Structure for both: server/prisma/schema.prisma, generated to server/db/schema.sql.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { DATASETS, type ChargerRecord, type Dataset, type Store } from '../store.js';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

const here = path.dirname(fileURLToPath(import.meta.url));
const file = (env: string | undefined, fallback: string) => env?.replace(/^file:/, '') || path.resolve(here, '../../db', fallback);
export const DB_PATH = file(process.env.DATABASE_URL, 'ev.db');
export const STATE_PATH = file(process.env.STATE_DATABASE_URL, 'state.db');
export const SCHEMA_SQL = path.resolve(here, '../../db/schema.sql');
export const DATA_DIR = path.resolve(here, '../../../client/public/data');
export const AI_TABLES = ['Conversation', 'Turn', 'AnswerCache', 'AiLedger'];

/** The CREATE statements from schema.sql for the given tables (and their indexes), made safe to re-run. */
export function schemaFor(tables: string[]): string[] {
  return fs.readFileSync(SCHEMA_SQL, 'utf8').split(/;\s*\n/).map((s) => s.replace(/^\s*--.*$/gm, '').trim()).filter(Boolean)
    .filter((sql) => tables.includes(/(?:TABLE|ON) "(\w+)"/.exec(sql)?.[1] ?? ''))
    .map((sql) => sql.replace(/^CREATE (UNIQUE )?(TABLE|INDEX) /, (_m, u = '', k) => `CREATE ${u}${k} IF NOT EXISTS `));
}

/** sha256 of the pipeline export the data was seeded from, so a stale database is noticed. */
export function sourceHash(dir = DATA_DIR): string {
  const h = crypto.createHash('sha256');
  for (const f of Object.values(DATASETS).sort()) h.update(f).update(fs.readFileSync(path.join(dir, f)));
  return h.digest('hex').slice(0, 16);
}
/** The hash ev.db was seeded from, or null for a missing or old database. */
export function seededHash(file = DB_PATH): string | null {
  if (!fs.existsSync(file)) return null;
  const db = new DatabaseSync(file, { readOnly: true });
  try { return (db.prepare("SELECT data FROM Dataset WHERE name = '_source'").get() as Row | undefined)?.data ?? null; } catch { return null; } finally { db.close(); }
}

let data: DatabaseSync | null = null;
/** The data, read-only. Fails with the fix when the database has not been seeded. */
export function openDb(file = DB_PATH): DatabaseSync {
  if (data) return data;
  if (!fs.existsSync(file)) throw new Error(`No database at ${file}. Run: npm run seed`);
  data = new DatabaseSync(file, { readOnly: true });
  return data;
}

let state: DatabaseSync | null = null;
/** The AI state, created with its tables on first use. */
export function openState(file = STATE_PATH): DatabaseSync {
  if (state) return state;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  state = new DatabaseSync(file);
  state.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
  for (const sql of schemaFor(AI_TABLES)) state.exec(sql);
  return state;
}

const parse = (r: Row | undefined) => (r ? JSON.parse(r.data as string) : null);
const all = (db: DatabaseSync, sql: string, ...args: (string | number)[]) => db.prepare(sql).all(...args) as Row[];

/** The Store over SQLite. Returns exactly what jsonStore returns for the same files (seed.ts checks this). */
export function sqliteStore(db: DatabaseSync): Store {
  // Whole documents are cached, and dropped when another connection commits (npm run seed while the server runs):
  // SQLite bumps data_version for exactly that, so a re-seed is picked up without a restart.
  const docs = new Map<string, unknown>();
  const versionOf = db.prepare('PRAGMA data_version');
  let seen = -1;
  const revision = () => {
    const v = (versionOf.get() as { data_version: number }).data_version;
    if (v !== seen) { seen = v; docs.clear(); }
    return v;
  };
  const doc = (name: string) => {
    revision();
    if (!docs.has(name)) docs.set(name, parse(db.prepare('SELECT data FROM Dataset WHERE name = ?').get(name) as Row | undefined));
    return docs.get(name);
  };
  const chargerSql = `SELECT c.ord, c.lat, c.lon, c.source, c.operator, c.districtId, d.name AS district, c.stateName AS state
    FROM Charger c JOIN District d ON d.id = c.districtId`;
  const record = (r: Row): ChargerRecord => ({
    id: `ch${String(r.ord + 1).padStart(5, '0')}`, lat: r.lat, lon: r.lon, source: r.source, operator: r.operator,
    districtId: r.districtId, district: r.district, state: r.state,
  });
  const rows = (table: string, where = '', ...args: (string | number)[]) =>
    all(db, `SELECT data FROM ${table} ${where} ORDER BY ord`, ...args).map((r) => JSON.parse(r.data));

  const dataset = (name: Dataset): unknown => {
    switch (name) {
      case 'districts': return rows('District');
      case 'states': return rows('State');
      case 'sites': return rows('Site');
      case 'corridors': return rows('Corridor');
      case 'cities': return rows('City');
      case 'chargers': return {
        ...(doc('chargerSources') as Row),
        rows: all(db, 'SELECT c.lat, c.lon, c.sourceIdx, d.ord AS di FROM Charger c JOIN District d ON d.id = c.districtId ORDER BY c.ord')
          .map((r) => [r.lat, r.lon, r.sourceIdx, null, r.di]),
      };
      default: return doc(name);
    }
  };

  return {
    revision,
    references: async (state, category) => {
      const where = [state ? 'state = (SELECT name FROM State WHERE key = ?)' : 'state IS NULL'];
      const args: string[] = state ? [state.toLowerCase()] : [];
      if (category) { where.push('category = ?'); args.push(category); }
      return all(db, `SELECT category, dataset, state, data FROM Reference WHERE ${where.join(' AND ')} ORDER BY id`, ...args)
        .map((r) => ({ category: r.category, dataset: r.dataset, state: r.state, data: JSON.parse(r.data) }));
    },
    dataset: async (name) => dataset(name),
    national: async () => doc('national') as Row,
    meta: async () => doc('meta') as Row,
    states: async () => rows('State'),
    state: async (name) => {
      const s = parse(db.prepare('SELECT data FROM State WHERE key = ?').get(name.toLowerCase()) as Row | undefined);
      return s ? { ...s, districtList: all(db, 'SELECT id FROM District WHERE stateName = ? ORDER BY ord', s.name).map((r) => r.id) } : null;
    },
    districts: async ({ state, band } = {}) => {
      const where: string[] = [], args: (string | number)[] = [];
      if (state) { where.push('stateName = (SELECT name FROM State WHERE key = ?)'); args.push(state.toLowerCase()); }
      if (band) { where.push('CAST(gapBand AS TEXT) = ?'); args.push(band); }
      return rows('District', where.length ? `WHERE ${where.join(' AND ')}` : '', ...args);
    },
    district: async (id) => {
      const d = parse(db.prepare('SELECT data FROM District WHERE id = ?').get(id) as Row | undefined);
      return d ? { ...d, sites: rows('Site', 'WHERE districtId = ?', id) } : null;
    },
    chargers: async ({ state, districtId } = {}) => {
      const where: string[] = [], args: string[] = [];
      if (state) { where.push('c.stateName = (SELECT name FROM State WHERE key = ?)'); args.push(state.toLowerCase()); }
      if (districtId) { where.push('c.districtId = ?'); args.push(districtId); }
      return all(db, `${chargerSql} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY c.ord`, ...args).map(record);
    },
    corridors: async () => rows('Corridor'),
    sites: async (districtId) => (districtId ? rows('Site', 'WHERE districtId = ?', districtId) : rows('Site')),
  };
}

/* ---------- AI tables ---------- */

const now = () => new Date().toISOString();

export const ledger = {
  get(db = openState()): { spentUsd: number; calls: number } {
    return (db.prepare('SELECT spentUsd, calls FROM AiLedger WHERE id = 1').get() as { spentUsd: number; calls: number } | undefined) ?? { spentUsd: 0, calls: 0 };
  },
  /** Reserve `usd` only if the total stays within `cap`. Returns false, reserving nothing, when it would not. */
  hold(usd: number, cap: number, db = openState()): boolean {
    db.prepare('INSERT OR IGNORE INTO AiLedger (id, spentUsd, calls) VALUES (1, 0, 0)').run();
    return Number(db.prepare('UPDATE AiLedger SET spentUsd = spentUsd + ? WHERE id = 1 AND spentUsd + ? <= ?').run(usd, usd, cap).changes) === 1;
  },
  /** Add to spend (negative to release a hold). One statement, so concurrent requests cannot lose an update. */
  add(usd: number, calls = 0, db = openState()) {
    db.prepare('INSERT INTO AiLedger (id, spentUsd, calls) VALUES (1, MAX(0, ?1), ?2) ON CONFLICT(id) DO UPDATE SET spentUsd = MAX(0, spentUsd + ?1), calls = calls + excluded.calls')
      .run(usd, calls);
  },
};

export const answerCache = {
  get(key: string, db = openState()) {
    const r = db.prepare('SELECT answer FROM AnswerCache WHERE key = ?').get(key) as Row | undefined;
    if (!r) return null;
    try { return JSON.parse(r.answer); } catch { db.prepare('DELETE FROM AnswerCache WHERE key = ?').run(key); return null; } // corrupt row: a miss
  },
  set(key: string, value: unknown, db = openState()) {
    db.prepare('INSERT INTO AnswerCache (key, answer, createdAt) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET answer = excluded.answer, createdAt = excluded.createdAt')
      .run(key, JSON.stringify(value), now());
  },
};

export type TurnRow = { ord: number; question: string; memory: string };
export const conversations = {
  create(id: string, context: string, db = openState()) {
    db.prepare('INSERT INTO Conversation (id, context, createdAt, updatedAt) VALUES (?, ?, ?, ?)').run(id, context, now(), now());
  },
  get(id: string, db = openState()) {
    return (db.prepare('SELECT id, context FROM Conversation WHERE id = ?').get(id) as { id: string; context: string } | undefined) ?? null;
  },
  /** The latest `limit` turns, oldest first: what a follow-up carries as memory. */
  recent(id: string, limit: number, db = openState()): TurnRow[] {
    return (all(db, 'SELECT ord, question, memory FROM Turn WHERE conversationId = ? ORDER BY ord DESC LIMIT ?', id, limit) as TurnRow[]).reverse();
  },
  count(id: string, db = openState()) {
    return (db.prepare('SELECT COUNT(*) AS n FROM Turn WHERE conversationId = ?').get(id) as { n: number }).n;
  },
  addTurn(id: string, t: { question: string; memory: string; answer: unknown; costUsd: number; ms: number }, db = openState()) {
    // ord is taken inside the INSERT so two concurrent turns cannot read the same count; a clash fails on the unique key.
    let ord: number;
    try {
      const r = db.prepare(`INSERT INTO Turn (conversationId, ord, question, memory, answer, costUsd, ms, createdAt)
        SELECT ?1, COALESCE(MAX(ord), 0) + 1, ?2, ?3, ?4, ?5, ?6, ?7 FROM Turn WHERE conversationId = ?1 RETURNING ord`)
        .get(id, t.question, t.memory, JSON.stringify(t.answer), t.costUsd, t.ms, now()) as { ord: number };
      ord = r.ord;
    } catch (e) { throw new Error(`Could not save turn for conversation ${id}: ${(e as Error).message}`); }
    db.prepare('UPDATE Conversation SET updatedAt = ? WHERE id = ?').run(now(), id);
    return ord;
  },
};
