// POST /api/decisions: guarded, streamed as server-sent events (step..., answer | error).
import crypto from 'node:crypto';
import express from 'express';
import { z } from 'zod';
import { answerCache, conversations, seededHash } from '../db/sqlite.js';
import type { Store } from '../store.js';
import { ask, type Memory, type Result } from './agent.js';
import { ASK_LIMITS, SCREEN, type Answer, type AskRejection, type ScreenContext } from './contract.js';
import { BudgetError } from './llm.js';
import { index } from './tools.js';

const Body = z.object({
  question: z.string().trim().min(ASK_LIMITS.minChars, 'Ask a question of at least 3 characters.').max(ASK_LIMITS.maxChars, 'Keep the question under 300 characters.'),
  context: z.object({
    view: z.enum(SCREEN.views).optional(),
    d: z.string().max(80).optional(),
    s: z.string().max(60).optional(),
    colour: z.enum(SCREEN.colours).optional(),
    layers: z.array(z.enum(SCREEN.layers)).max(SCREEN.layers.length).optional(),
    by: z.enum(SCREEN.ranks).optional(),
    band: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]).optional(),
    c: z.string().regex(/^nh-[0-9a-z]{1,6}$/).optional(),
    cby: z.enum(SCREEN.corridorRanks).optional(),
  }).strict().optional(),
  conversationId: z.string().uuid('Unknown conversation.').optional(),
}).strict();

// Per-IP limits and one global concurrency cap: the budget is small and a public link could be hammered.
const positive = (v: string | undefined, fallback: number) => { const n = Number(v); return v?.trim() && Number.isFinite(n) && n > 0 ? n : fallback; };
const PER_MIN = positive(process.env.AI_PER_MIN, 6), PER_DAY = positive(process.env.AI_PER_DAY, 60), CONCURRENT = 3;
const hits = new Map<string, number[]>();
let running = 0;
// Drop IPs whose whole window has passed, so the map cannot grow with every address ever seen.
setInterval(() => { const now = Date.now(); for (const [ip, ts] of hits) if (!ts.some((t) => now - t < 86_400_000)) hits.delete(ip); }, 600_000).unref();
function limited(ip: string) {
  const now = Date.now(), day = (hits.get(ip) ?? []).filter((t) => now - t < 86_400_000);
  hits.set(ip, day);
  if (day.filter((t) => now - t < 60_000).length >= PER_MIN || day.length >= PER_DAY) return true;
  day.push(now);
  return false;
}

// First questions are kept by question + screen: a repeat is replayed free, and the scripted demo works offline.
// Follow-ups are never cached: they depend on the conversation before them.
// The data revision is part of the key, so a re-seed (or a different ev.db) never replays answers about old numbers.
let hashAt = -1, hash = '';
const dataKey = (store: Store) => { const v = store.revision(); if (v !== hashAt) { hashAt = v; hash = seededHash() ?? ''; } return `${v}:${hash}`; };
const keyOf = (q: string, ctx: string, data: string) => crypto.createHash('sha256').update(`${q.toLowerCase().replace(/\s+/g, ' ')}|${ctx}|${data}`).digest('hex').slice(0, 24);
type Cached = { answer: Omit<Result, 'memory'>; memory: Memory };
const reject = (res: express.Response, status: number, error: string, code: AskRejection['code']) => res.status(status).json({ error, code } satisfies AskRejection);

// The screen, in words, from validated fields only. Order and wording are fixed so equal screens share a cache key.
const COLOURS = { biv: 'EVs against chargers (a 3 by 3 colour grid)', gap: 'gap score bands', evpc: 'EVs per charger' } as const;
const RANKS = { gap: 'gap score', epc: 'EVs per charger', add: 'chargers to add by 2030', evs: 'EVs' } as const;
const BAND_NAMES = ['', 'Well served', 'Adequate', 'Stretched', 'Severe', 'Critical'];
const CRANKS = { add: 'stations to add', maxgap: 'longest gap', spacing: 'mean spacing between stations', near: 'stations near the road' } as const;
type CorridorRow = { name: string; lengthKm: number; maxGapKm: number; stationsToAdd: number; states: string[] };
function describeScreen(c: ScreenContext, d: { name: string; state: string } | null, s: string | null, cor: CorridorRow | null = null): string {
  const place = d ? `district ${d.name}, ${d.state}` : s ? `state ${s}` : 'all of India';
  if (c.view === 'map') {
    const layers = c.layers?.length ? [...c.layers].sort().join(', ') : 'none';
    return `Page: the Map of India's 735 districts, coloured by ${COLOURS[c.colour ?? 'biv']}. Extra layers on: ${layers}. `
      + (d ? `District ${d.name}, ${d.state} is selected; its panel shows EVs, chargers found and chargers to add by 2030.` : s ? `State ${s} is in focus.` : 'No district is selected.');
  }
  if (c.view === 'insights') {
    const table = d || s ? `every district in ${d?.state ?? s}` : 'every state and union territory';
    return `Page: Insights for ${place}. It shows headline figures for that scope (EVs, chargers, EVs per charger, districts Severe or Critical, chargers to add by 2030), `
      + `the EV fleet mix, new EV registrations by year, the top districts ranked by ${RANKS[c.by ?? 'gap']}`
      + `${c.band ? ` filtered to the ${BAND_NAMES[c.band]} band` : ''}, and a sortable table of ${table}.`;
  }
  if (c.view === 'corridors') {
    return `Page: Corridors, national highways checked against one public station every 25 km${s ? `, only those through ${s}` : ''}. `
      + 'It shows totals for those corridors (length, stations near the road, longest gap, stations to add), '
      + `a ranking by ${CRANKS[c.cby ?? 'add']} with each road drawn as a strip of its gaps, and a table. `
      + (cor ? `Corridor ${cor.name} is selected: ${cor.lengthKm} km through ${cor.states.join(', ')}, longest gap ${cor.maxGapKm} km, ${cor.stationsToAdd} stations to add; its strip shows where the gaps are.` : 'No corridor is selected.');
  }
  return d ? `district ${d.name}, ${d.state} is selected` : s ? `state ${s} is in focus` : 'all of India';
}

export function decisions(store: Store) {
  index(store).catch((e) => console.error('station index:', (e as Error).message)); // build at start, not on the first question
  const r = express.Router();
  r.post('/decisions', express.json({ limit: '2kb' }), async (req, res) => {
    const parsed = Body.safeParse(req.body);
    if (!parsed.success) return reject(res, 400, parsed.error.issues[0]?.message ?? 'Bad request.', 'invalid');
    const { question, context = {}, conversationId } = parsed.data;

    // The screen context is resolved here, never passed through as free text.
    const d = context.d ? await store.district(context.d) : null;
    const s = !d && context.s ? await store.state(context.s) : null;
    const cor = context.c ? ((await store.corridors()) as unknown as (CorridorRow & { id: string })[]).find((x) => x.id === context.c) ?? null : null;
    const ctx = describeScreen(context, d ? { name: d.name as string, state: d.state as string } : null, s ? (s.name as string) : null, cor);

    const convo = conversationId ? conversations.get(conversationId) : null;
    if (conversationId && !convo) return reject(res, 404, 'That conversation has ended. Ask again to start a new one.', 'expired');
    const done = convo ? conversations.count(convo.id) : 0;
    if (done >= ASK_LIMITS.maxTurns) return reject(res, 409, 'This conversation is full. Start a new one.', 'expired');

    const send = (event: string, data: unknown) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    const open = () => { res.status(200).set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' }).flushHeaders(); };
    // Every answer belongs to a conversation, so its follow-ups can continue it.
    const finish = (r: Omit<Result, 'memory'>, memory: Memory, cached: boolean): Answer => {
      const id = convo?.id ?? crypto.randomUUID();
      if (!convo) conversations.create(id, ctx);
      const turn = conversations.addTurn(id, { question, memory: JSON.stringify(memory), answer: r, costUsd: cached ? 0 : r.costUsd, ms: r.ms });
      return { ...r, costUsd: cached ? 0 : r.costUsd, conversationId: id, turn, cached };
    };

    const k = convo ? null : keyOf(question, ctx, dataKey(store));
    // Replays count against the per-IP limit too, so the cache cannot be used to hammer the server.
    if (limited(req.ip ?? 'unknown')) return reject(res, 429, 'Too many questions; try again in a minute.', 'rate');
    const hit = k ? answerCache.get(k) as Cached | null : null;
    if (hit) { open(); send('answer', finish(hit.answer, hit.memory, true)); return res.end(); }
    if (!process.env.OPENROUTER_API_KEY) return reject(res, 503, 'Decisions is not configured on this server.', 'offline');
    if (running >= CONCURRENT) return reject(res, 429, 'Busy answering others; try again in a moment.', 'rate');

    const ac = new AbortController();
    res.on('close', () => { if (!res.writableFinished) ac.abort(); }); // the client left: stop calling the model
    let ping: NodeJS.Timeout | undefined;
    try {
      running++;
      open();
      ping = setInterval(() => res.write(': ping\n\n'), 10_000);
      const history = convo ? conversations.recent(convo.id, ASK_LIMITS.turnsRemembered).map((t) => ({ question: t.question, memory: JSON.parse(t.memory) as Memory })) : [];
      const { memory, ...answer } = await ask(store, question, ctx, history, (step) => send('step', step), ac.signal);
      if (k) answerCache.set(k, { answer, memory } satisfies Cached);
      send('answer', finish(answer, memory, false));
    } catch (e) {
      if (ac.signal.aborted) return;
      if (e instanceof BudgetError) send('error', { code: 'budget', message: 'The AI budget for this demo is used up.' });
      else { console.error('decisions:', (e as Error).message); send('error', { code: 'failed', message: 'The model did not answer. Try again.' }); }
    } finally {
      clearInterval(ping); running--; res.end();
    }
  });
  // Malformed or oversize JSON gets the same JSON error shape as every other rejection.
  r.use('/decisions', ((err, _req, res, next) => {
    if (!err) return next();
    reject(res, err.status === 413 ? 413 : 400, err.status === 413 ? 'Request too large.' : 'Send JSON: { "question": "..." }.', 'invalid');
  }) as express.ErrorRequestHandler);
  return r;
}
