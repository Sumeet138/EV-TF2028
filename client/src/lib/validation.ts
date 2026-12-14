import type { BacktestRow, Validation, VahanNational } from '../types';
import { formatCompactIN, formatIN, formatPct } from './format';

const DASH = '–';

/** Signed percentage error with a true minus sign: +16.7%, −1.0%. */
export function formatErrorPct(e: number | null | undefined): string {
  if (e == null || !Number.isFinite(e)) return DASH;
  const sign = e > 0 ? '+' : e < 0 ? '−' : '';
  return `${sign}${Math.abs(e).toFixed(1)}%`;
}

const LABEL: Record<BacktestRow['measure'], (y: number) => string> = {
  flow: (y) => `EVs registered in ${y}`,
  stock: (y) => `EV stock, end of ${y}`,
  share: (y) => `Share of national EV stock, ${y}`,
};

export interface BacktestDisplayRow {
  key: string;
  label: string;
  predicted: string;
  actual: string;
  error: string;
  over: boolean; // true when the backtest predicted more than VAHAN recorded
}

/** Backtest rows ready for a table, in the order given. */
export function backtestRows(rows: BacktestRow[]): BacktestDisplayRow[] {
  return rows.map((r) => {
    const f = (v: number) => (r.measure === 'share' ? formatPct(v, 1) : formatCompactIN(v));
    return {
      key: `${r.measure}-${r.year}`, label: LABEL[r.measure](r.year),
      predicted: f(r.predicted), actual: f(r.actual), error: formatErrorPct(r.errorPct), over: (r.errorPct ?? 0) > 0,
    };
  });
}

/** Plain reading of the backtest: direction of the latest national stock error, and how well the state split held. */
export function backtestReading(national: BacktestRow[], state: BacktestRow[]): string {
  const last = national.filter((r) => r.measure === 'stock').at(-1);
  const shareErr = Math.max(...state.filter((r) => r.measure === 'share').map((r) => Math.abs(r.errorPct ?? 0)));
  if (!last || last.errorPct == null) return '';
  const e = last.errorPct;
  const nat = `By ${last.year} the national curve is ${Math.abs(e).toFixed(1)}% ${e >= 0 ? 'above' : 'below'} VAHAN`;
  const big = Math.abs(e) > 10 && e > 0 ? ', so read the forecast as an upper-leaning path' : '';
  const st = shareErr <= 5
    ? `Maharashtra's share is within ${shareErr.toFixed(1)}%, so the state split holds and the error comes from the national curve`
    : `Maharashtra's share is off by up to ${shareErr.toFixed(1)}%`;
  return `${nat}${big}; ${st}.`;
}

/** One cell per source, in `order`; a source the district does not appear in shows a dash. */
export function sourceCells(bySource: Record<string, number>, order: string[]): string[] {
  return order.map((s) => (bySource[s] ? String(bySource[s]) : DASH));
}

/** One sentence for the VAHAN RTO check. */
export function vahanHeadline(v: Validation['vahan']): string {
  if (v.status === 'pending') return 'Pending: the RTO export from the Parivahan dashboard is not in yet.';
  const n = v.districts.length;
  return `Maharashtra, across ${n} district${n === 1 ? '' : 's'}: modelled EVs are off by ${v.wapePct ?? DASH}% of the RTO count (weighted); `
    + `the state total is ${formatErrorPct(v.stateErrorPct)}.`;
}

/** One or two sentences for the all-India RTO comparison. */
export function vahanNationalHeadline(n: VahanNational): string {
  return `All India: ${formatIN(n.rtos)} RTOs, ${formatCompactIN(n.actual)} EVs registered 2014-2026 against ${formatCompactIN(n.modelled)} modelled (${formatErrorPct(n.errorPct)}). `
    + `${formatPct(n.evShareMatched)} of RTO EVs could be placed in a district; across those ${formatIN(n.districtsCompared)} districts the modelled count is off by ${n.wapePct ?? DASH}% (weighted).`;
}
