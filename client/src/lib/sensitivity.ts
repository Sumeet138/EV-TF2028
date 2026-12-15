// Gap-score sensitivity: re-score every district with each weight moved up or down 20% (the others rescaled so the
// weights still sum to 1), and count how many keep their band. Same formula as scripts/pipeline/02_gap.py: average
// percentile ranks of EVs per charger (no chargers = worst), mean distance to a charger, and EVs beyond 3 km.

export type Weights = { epc: number; cov: number; unmet: number };
export const GAP_WEIGHTS: Weights = { epc: 0.4, cov: 0.3, unmet: 0.3 };
export interface GapInput { id: string; name?: string; evs: number; chargersAdjusted: number; coverageKm: number; within3kmShare: number }

/** pandas rank(pct=True, method="average"). */
function pctRank(xs: number[]): number[] {
  const o = xs.map((x, i) => i).sort((a, b) => xs[a] - xs[b]), out = new Array<number>(xs.length);
  for (let i = 0; i < o.length;) {
    let j = i;
    while (j + 1 < o.length && xs[o[j + 1]] === xs[o[i]]) j++;
    for (let k = i; k <= j; k++) out[o[k]] = (i + j + 2) / 2 / xs.length;
    i = j + 1;
  }
  return out;
}

/** Scores 0-100, and bands 1-5 as equal-count quintiles (pandas qcut on rank, ties in input order). */
export function gapScores(ds: GapInput[], w: Weights = GAP_WEIGHTS): { score: number[]; band: number[] } {
  const epc = pctRank(ds.map((d) => (d.chargersAdjusted > 0 ? d.evs / d.chargersAdjusted : Infinity)));
  const cov = pctRank(ds.map((d) => d.coverageKm));
  const unmet = pctRank(ds.map((d) => d.evs * (1 - d.within3kmShare)));
  const score = ds.map((_, i) => Math.round(1000 * (w.epc * epc[i] + w.cov * cov[i] + w.unmet * unmet[i])) / 10);
  const order = score.map((s, i) => i).sort((a, b) => score[a] - score[b] || a - b), n = ds.length, band = new Array<number>(n);
  order.forEach((i, r) => { const rank = r + 1; band[i] = Math.min(5, Math.max(1, Math.ceil(((rank - 1) / (n - 1)) * 5 - 1e-9))); });
  return { score, band };
}

export interface Sensitivity { runs: number; districts: number; keptMin: number; keptMean: number; movedMoreThanOne: number; criticalKept: number; critical: number }

/** Six runs: each weight +20% and -20%. Kept = same band as the published weights. */
export function sensitivity(ds: GapInput[]): Sensitivity {
  const base = gapScores(ds).band, kept: number[] = [];
  let moved = 0, critKept = Infinity;
  const critical = base.filter((b) => b === 5).length;
  for (const k of Object.keys(GAP_WEIGHTS) as (keyof Weights)[]) {
    for (const f of [1.2, 0.8]) {
      const w = { ...GAP_WEIGHTS, [k]: GAP_WEIGHTS[k] * f };
      const sum = w.epc + w.cov + w.unmet;
      const b = gapScores(ds, { epc: w.epc / sum, cov: w.cov / sum, unmet: w.unmet / sum }).band;
      kept.push(b.filter((x, i) => x === base[i]).length / ds.length);
      moved = Math.max(moved, b.filter((x, i) => Math.abs(x - base[i]) > 1).length);
      critKept = Math.min(critKept, b.filter((x, i) => x === 5 && base[i] === 5).length);
    }
  }
  return { runs: kept.length, districts: ds.length, keptMin: Math.min(...kept), keptMean: kept.reduce((a, b) => a + b, 0) / kept.length, movedMoreThanOne: moved, criticalKept: critKept, critical };
}
