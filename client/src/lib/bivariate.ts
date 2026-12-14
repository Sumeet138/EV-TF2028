// Bivariate map: districts split into thirds by modelled EVs and by chargers found per 1,000 EVs, giving a 3 x 3 grid.
// The charger axis is per EV, not a raw count: on raw counts any district with 35+ chargers read "many chargers",
// so large Critical districts (Amravati, Nagpur) showed as Busy and contradicted their gap score.
import { formatIN } from './format';

export type Third = 0 | 1 | 2; // low, middle, high
export interface BivClass { ev: Third; ch: Third }
export interface BivBreaks { evs: [number, number]; chargers: [number, number] }

/** Supply against demand: chargers found per 1,000 modelled EVs; 0 when there are no EVs. */
export function chargersPer1000(d: { evs: number; chargers: number }): number {
  return d.evs > 0 ? (1000 * d.chargers) / d.evs : 0;
}

/** Upper bounds of the low and middle thirds, by rank. Ties fall into the lower third. */
export function bivariateBreaks(values: number[]): [number, number] {
  const s = [...values].sort((a, b) => a - b);
  const at = (k: number) => s[Math.max(0, Math.ceil((k * s.length) / 3) - 1)];
  return [at(1), at(2)];
}

const third = (v: number, [lo, mid]: [number, number]): Third => (v <= lo ? 0 : v <= mid ? 1 : 2);

/** chargersPerEv is chargersPer1000(d); breaks.chargers are thirds of that ratio. */
export function bivariateClass(evs: number, chargersPerEv: number, b: BivBreaks): BivClass {
  return { ev: third(evs, b.evs), ch: third(chargersPerEv, b.chargers) };
}

// Every cell has a plain name, indexed [ev][ch]. Along a row, chargers per EV rise to the right.
const NAMES: [string, string, string][] = [
  ['Early', 'Early, some cover', 'Ahead of demand'],
  ['Falling behind', 'Middle', 'Well supplied'],
  ['Under-served', 'Strained', 'Busy'],
];
const AMOUNT = ['few', 'some', 'many'] as const;

/** Plain name for any of the nine cells. */
export function bivariateName({ ev, ch }: BivClass): string {
  return NAMES[ev][ch];
}

/** What a class means, in words: "Under-served: many EVs, few chargers for them." */
export function bivariateMeaning(c: BivClass): string {
  const words = c.ev === 2 && c.ch === 2 ? 'many EVs, and chargers keeping up' : `${AMOUNT[c.ev]} EVs, ${AMOUNT[c.ch]} chargers for them`;
  return `${bivariateName(c)}: ${words}.`;
}

/** Legend order: rows from most EVs to fewest, columns from fewest chargers per EV to most. */
export function bivariateCells(): BivClass[] {
  const out: BivClass[] = [];
  for (const ev of [2, 1, 0] as Third[]) for (const ch of [0, 1, 2] as Third[]) out.push({ ev, ch });
  return out;
}

/** Plain sentence for the hover tooltip. EVs are always labelled modelled. */
export function describeDistrict(
  d: { name: string; state: string; evs: number; chargers: number; evsPerCharger: number | null },
  c: BivClass,
): string {
  const ratio = d.chargers > 0 && d.evsPerCharger != null ? `, ${formatIN(d.evsPerCharger)} EVs per charger` : '';
  const found = d.chargers > 0 ? `${formatIN(d.chargers)} chargers found${ratio}` : 'no chargers found';
  return `${d.name}, ${d.state} has about ${formatIN(d.evs)} EVs (modelled) and ${found}. ${bivariateMeaning(c)}`;
}
