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

/** Only the four corners carry a name. */
export function bivariateName({ ev, ch }: BivClass): string | null {
  if (ev === 2 && ch === 0) return 'Under-served';
  if (ev === 0 && ch === 2) return 'Ahead of demand';
  if (ev === 2 && ch === 2) return 'Busy';
  if (ev === 0 && ch === 0) return 'Early';
  return null;
}

const MEANING: Record<string, string> = {
  'Under-served': 'many EVs, few chargers for them',
  'Ahead of demand': 'few EVs, many chargers for them',
  Busy: 'many EVs, and chargers keeping up',
  Early: 'few EVs, few chargers for them',
};
const LEVEL = ['bottom', 'middle', 'top'] as const;

/** What a class means, in words: "Under-served: many EVs, few chargers." */
export function bivariateMeaning(c: BivClass): string {
  const name = bivariateName(c);
  if (name) return `${name}: ${MEANING[name]}.`;
  if (c.ev === c.ch) return `${LEVEL[c.ev][0].toUpperCase()}${LEVEL[c.ev].slice(1)} third for both EVs and chargers per EV.`;
  return `EVs in the ${LEVEL[c.ev]} third, chargers per EV in the ${LEVEL[c.ch]} third.`;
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
