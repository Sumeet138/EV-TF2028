import { useMemo } from 'react';
import { useData } from '../lib/data';
import { formatIN, formatPct, gapBandLabel } from '../lib/format';
import { fundFirst, type FundRow } from '../lib/planning';
import { ModelledTag, Panel, Table, type Column } from '../ui';
import { PLAN_YEAR } from '../lib/horizon';

/** Cumulative share of the national 2030 shortfall against rank, plain SVG. */
function CumulativeLine({ rows, name, onOpen }: { rows: FundRow[]; name: (id: string) => string; onOpen: (id: string) => void }) {
  const W = 360, H = 170, L = 40, R = 14, T = 14, B = 26;
  const n = rows.length;
  const yMax = Math.max(0.05, Math.ceil((rows.at(-1)?.cumShare ?? 0) * 20) / 20);
  const sx = (i: number) => L + (n > 1 ? (i / (n - 1)) * (W - L - R) : 0);
  const sy = (y: number) => T + (1 - y / yMax) * (H - T - B);
  const d = rows.map((r, i) => `${i ? 'L' : 'M'}${sx(i).toFixed(1)},${sy(r.cumShare).toFixed(1)}`).join('');
  const last = rows.at(-1);
  return (
    <figure className="ff-fig">
      <figcaption>Share of India's {PLAN_YEAR} shortfall covered by the top {n}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img"
        aria-label={last ? `The top ${n} districts hold ${formatPct(last.cumShare)} of the chargers India needs to add by ${PLAN_YEAR}.` : 'No districts'}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={L} x2={W - R} y1={sy(f * yMax)} y2={sy(f * yMax)} stroke="var(--line)" strokeWidth="1" />
            <text x={L - 6} y={sy(f * yMax) + 4} textAnchor="end" className="ff-tick">{formatPct(f * yMax)}</text>
          </g>
        ))}
        <text x={L} y={H - 6} className="ff-tick">1st</text>
        <text x={W - R} y={H - 6} textAnchor="end" className="ff-tick">{n}th district</text>
        <path d={d} fill="none" stroke="var(--ink)" strokeWidth="2" strokeLinejoin="round" />
        {rows.map((r, i) => (
          <g key={r.id} className="ff-pt" role="button" tabIndex={0} onClick={() => onOpen(r.id)}
            aria-label={`${i + 1}. ${name(r.id)}: ${formatIN(r.toAdd)} to add (modelled), ${formatPct(r.cumShare, 1)} of the shortfall so far. Plan this district`}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(r.id); } }}>
            <title>{`${i + 1}. ${name(r.id)}: ${formatIN(r.toAdd)} to add (modelled), ${formatPct(r.cumShare, 1)} of the shortfall so far`}</title>
            <circle cx={sx(i)} cy={sy(r.cumShare)} r="9" fill="transparent" />
            <circle className="ff-dot" cx={sx(i)} cy={sy(r.cumShare)} r="2.5" fill="var(--ink)" />
          </g>
        ))}
        {last && <>
          <circle cx={sx(n - 1)} cy={sy(last.cumShare)} r="4" fill="var(--marigold)" stroke="var(--ink)" strokeWidth="1.5" />
          <text x={sx(n - 1) - 8} y={sy(last.cumShare) - 8} textAnchor="end" className="ff-label">{formatPct(last.cumShare)}</text>
        </>}
      </svg>
    </figure>
  );
}

/** "Fund these first": national top 15 by base 2030 chargers to add x gap band. */
export function FundFirst({ onOpen }: { onOpen: (districtId: string) => void }) {
  const { districts, districtById } = useData();
  const { rows, total } = useMemo(() => fundFirst(districts, 15), [districts]);
  const last = rows.at(-1);

  const cols: Column<FundRow>[] = [
    { key: 'r', header: '#', align: 'right', render: (r) => rows.indexOf(r) + 1 },
    { key: 'd', header: 'District', render: (r) => {
      const d = districtById.get(r.id);
      return <button className="ff-open" onClick={() => onOpen(r.id)}>{d ? `${d.name}, ${d.state}` : r.id}</button>;
    } },
    { key: 'b', header: 'Gap band', render: (r) => <span className="ff-band" data-b={r.band}><i />{gapBandLabel(r.band)}</span> },
    { key: 'a', header: `Add by ${PLAN_YEAR}`, align: 'right', render: (r) => formatIN(r.toAdd) },
    { key: 'c', header: 'Running share', align: 'right', render: (r) => formatPct(r.cumShare) },
  ];

  return (
    <Panel title="Fund these first" className="ff" actions={<ModelledTag note="Base scenario and default assumptions. Chargers to add come from the district forecast. See Method." />}>
      <p className="plan-sub">
        Districts ranked by chargers to add by {PLAN_YEAR} multiplied by gap band, so large needs in badly served districts come first.
        {last && <> These {rows.length} hold <strong>{formatPct(last.cumShare)}</strong> of the {formatIN(total)} chargers India needs to add by {PLAN_YEAR}.</>}
        {' '}Base scenario, default assumptions. Select a district to plan it.
      </p>
      <div className="ff-grid">
        <Table caption="Districts to fund first" columns={cols} rows={rows} rowKey={(r) => r.id} className="ff-table" />
        {rows.length > 1 && <CumulativeLine rows={rows} name={(id) => districtById.get(id)?.name ?? id} onOpen={onOpen} />}
      </div>
    </Panel>
  );
}
