import type { BacktestRow, Validation, VahanNational } from '../types';
import { formatCompactIN, formatErrorPct, formatIN, formatPct } from './format';

const DASH = '–';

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
  const nat = `By ${last.year} the national curve is ${formatIN(Math.abs(e), 1)}% ${e >= 0 ? 'above' : 'below'} VAHAN`;
  const big = Math.abs(e) > 10 && e > 0 ? ', so read the forecast as an upper-leaning path' : '';
  const st = shareErr <= 5
    ? `Maharashtra's share is within ${formatIN(shareErr, 1)}%, so the state split holds and the error comes from the national curve`
    : `Maharashtra's share is off by up to ${formatIN(shareErr, 1)}%`;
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
  // stateModelled is the sum of the district split, which equals the measured VAHAN state total by construction.
  return `Maharashtra, across ${n} district${n === 1 ? '' : 's'}: modelled district EVs are off by ${v.wapePct ?? DASH}% of the RTO count (weighted). `
    + `The districts add up to the measured VAHAN state total of ${formatCompactIN(v.stateModelled)}; the RTO export counts ${formatCompactIN(v.stateActual)}, `
    + `so the two measured totals differ by ${formatErrorPct(v.stateErrorPct)}.`;
}

/** One or two sentences for the all-India RTO comparison. */
export function vahanNationalHeadline(n: VahanNational, span = ''): string {
  return `All India: ${formatIN(n.rtos)} RTOs, ${formatCompactIN(n.actual)} EVs registered${span ? ` ${span}` : ''} against ${formatCompactIN(n.modelled)} modelled (${formatErrorPct(n.errorPct)}). `
    + `${formatPct(n.evShareMatched)} of RTO EVs could be placed in a district; across those ${formatIN(n.districtsCompared)} districts the modelled count is off by ${n.wapePct ?? DASH}% (weighted).`;
}
