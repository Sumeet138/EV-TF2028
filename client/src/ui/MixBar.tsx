import type { FleetMix, FleetMixSource } from '../types';
import { formatPct } from '../lib/format';

const CLASSES = [['2W', 'Two-wheelers'], ['3W', 'Three-wheelers'], ['4W', 'Four-wheelers and goods']] as const;

/** Tag text for where a fleet mix was measured. */
export const mixSourceLabel = (source: FleetMixSource | 'rto-weighted'): string =>
  source === 'rto' || source === 'rto-weighted' ? 'Measured, VAHAN RTO' : source === 'state' ? 'Measured, VAHAN state' : 'Measured, VAHAN national';

/** One stacked bar, 2W / 3W / 4W shares, with a legend under it. */
export function MixBar({ mix, source, note }: { mix?: FleetMix | null; source?: FleetMixSource | 'rto-weighted'; note?: string }) {
  if (!mix) return null; // data from before the fleet mix existed
  const text = CLASSES.map(([k]) => `${k} ${formatPct(mix[k])}`).join(', ');
  return (
    <div className="mixbar">
      <span className="mixbar-bar" role="img" aria-label={`EV fleet mix: ${text}`}>
        {CLASSES.map(([k, label]) => <i key={k} data-k={k} style={{ width: `${mix[k] * 100}%` }} title={`${label}: ${formatPct(mix[k], 1)}`} />)}
      </span>
      <span className="mixbar-legend">
        {CLASSES.map(([k]) => <span key={k}><i data-k={k} aria-hidden="true" />{k} <b>{formatPct(mix[k])}</b></span>)}
        {source && <span className="tag-measured" title={note}>{mixSourceLabel(source)}</span>}
      </span>
    </div>
  );
}
