// Checks an answer against the tool results it was built from. Pure functions, no model, no I/O.

/** Every number a tool returned, flattened (strings such as "86%" or "276% a year" included). */
export function toolNumbers(results: unknown[]): number[] {
  const out: number[] = [];
  const walk = (v: unknown) => {
    if (typeof v === 'number' && Number.isFinite(v)) out.push(v);
    else if (typeof v === 'string') for (const m of v.matchAll(/-?\d{1,3}(?:,\d{2,3})+(?:\.\d+)?|-?\d+(?:\.\d+)?/g)) out.push(Number(m[0].replace(/,/g, '')));
    else if (Array.isArray(v)) v.forEach(walk);
    // Keys count too: aloneWithin25Km states the 25 km threshold the model may quote.
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { walk(k); walk(x); }
  };
  results.forEach(walk);
  return out;
}

import type { Figure, Focus } from './contract.js';

// 3,95,013 | 2,299 | 0.2 | 7.3 lakh | 1.08 crore | 86%. Ordinals (90th, 4th) are words, not figures.
const NUM = /(?<![\w.]|NH\s?)(\d{1,3}(?:,\d{2,3})+|\d+(?:\.\d+)?)(?!\d|\s*(?:st|nd|rd|th)\b)(\s*(?:lakh|crore))?(\s*%)?/gi;

/**
 * Figures quoted in the answer, each marked ok when some tool number equals it at the precision it was written.
 * Years and small whole numbers (ranks, "top 5", "6 districts") are skipped: they are counts the model may make
 * from a list it was given, and checking them would flag honest answers.
 */
export function checkFigures(answer: string, results: unknown[]): Figure[] {
  const pool = toolNumbers(results);
  const figs: Figure[] = [];
  for (const m of answer.matchAll(NUM)) {
    const raw = m[1], unit = (m[2] ?? '').trim().toLowerCase(), pct = Boolean(m[3]);
    const n = Number(raw.replace(/,/g, ''));
    if (!unit && !pct && Number.isInteger(n) && (n <= 20 || (n >= 1990 && n <= 2040))) continue;
    const dec = raw.includes('.') ? raw.split('.')[1].length : 0;
    const scale = unit === 'lakh' ? 1e5 : unit === 'crore' ? 1e7 : 1;
    // "nearly 600", "about 7 lakh": a hedged round number may sit within 5% of the tool's figure.
    const hedged = /(?:nearly|about|around|almost|roughly|over|under|close to|~)\s*$/i.test(answer.slice(Math.max(0, m.index! - 12), m.index));
    const value = n * scale, tol = Math.max(0.5 * 10 ** -dec * scale + 1e-9, hedged ? value * 0.05 : 0);
    const ok = pool.some((p) => Math.abs(p - value) <= tol || (pct && Math.abs(p * 100 - value) <= tol));
    figs.push({ text: m[0].trim(), value, ok });
  }
  return figs;
}

/** Where the map should go: the last single place a tool looked at (a district beats a state). */
export function focusOf(steps: { tool: string; result: unknown }[]): Focus | null {
  for (let i = steps.length - 1; i >= 0; i--) {
    const r = steps[i].result as Record<string, unknown> | null;
    if (r && typeof r === 'object' && typeof r.focus === 'object' && r.focus) return r.focus as { districtId?: string; state?: string; label: string };
  }
  return null;
}
