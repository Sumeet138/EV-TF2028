import { ModelledTag } from '../ui';
import type { Visual } from '../../../server/src/ai/contract';
import { formatCompactIN, formatIN } from '../lib/format';

const MAX_BARS = 6;
/** Whole numbers grouped Indian-style; fractions keep one decimal, so 0.7 km is not shown as 1. */
const num = (n: number) => formatIN(n, Number.isInteger(n) ? 0 : 1);
const cell = (v: string | number) => (typeof v === 'number' ? num(v) : v);
const pct = (v: number, max: number) => `${max > 0 ? Math.max(0, Math.min(100, (v / max) * 100)) : 0}%`;

function Head({ title, modelled }: { title: string; modelled: boolean }) {
  return (
    <div className="dec-vhead">
      <span className="dec-vtitle">{title}</span>
      {modelled && <ModelledTag />}
    </div>
  );
}

function Bars({ v }: { v: Extract<Visual, { kind: 'bars' }> }) {
  const rows = v.rows.slice(0, MAX_BARS);
  const max = Math.max(...rows.map((r) => r.value), 0);
  const summary = rows.slice(0, 3).map((r) => `${r.label} ${num(r.value)}`).join(', ');
  return (
    <div role="img" aria-label={`${v.title}, ${v.unit}: ${summary}`}>
      <ul className="dec-bars" aria-hidden="true">
        {rows.map((r, i) => (
          <li key={i} className="dec-bar-row">
            <span className="dec-bar-label">{r.label}{r.sub && <span className="dec-bar-sub"> {r.sub}</span>}</span>
            <span className="dec-bar-track"><span className="dec-bar-fill" style={{ width: pct(r.value, max) }} /></span>
            <span className="dec-bar-value">{num(r.value)}</span>
          </li>
        ))}
      </ul>
      <p className="dec-vunit" aria-hidden="true">{v.unit}</p>
    </div>
  );
}

function Columns({ v }: { v: Extract<Visual, { kind: 'columns' }> }) {
  const max = Math.max(...v.rows.map((r) => r.value), 0);
  const crowded = v.rows.length > 6;
  const last = v.rows.length - 1;
  const summary = v.rows.slice(-3).map((r) => `${r.label} ${num(r.value)}`).join(', ');
  return (
    <div role="img" aria-label={`${v.title}, ${v.unit}: ${summary}${v.partialLast ? ' (latest year to date)' : ''}`}>
      <div className="dec-cols" aria-hidden="true">
        {v.rows.map((r, i) => {
          const partial = v.partialLast && i === last;
          return (
            <div key={i} className="dec-col">
              <span className="dec-col-value">{formatCompactIN(r.value)}</span>
              <span className="dec-col-plot">
                <span className={`dec-col-bar${partial ? ' dec-col-partial' : ''}`} style={{ height: pct(r.value, max) }} />
              </span>
              <span className="dec-col-label">{!crowded || i % 2 === last % 2 ? r.label : ' '}</span>
              <span className="dec-col-label">{partial ? 'to date' : ' '}</span>
            </div>
          );
        })}
      </div>
      <p className="dec-vunit" aria-hidden="true">{v.unit}</p>
    </div>
  );
}

function Stats({ v }: { v: Extract<Visual, { kind: 'stats' }> }) {
  return (
    <dl className="dec-stats">
      {v.items.slice(0, 4).map((it, i) => (
        <div key={i} className="dec-stat">
          <dt className="dec-stat-label">{it.label}</dt>
          <dd className="dec-stat-value">{cell(it.value)}{it.unit && <span className="dec-stat-unit"> {it.unit}</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

function Tbl({ v }: { v: Extract<Visual, { kind: 'table' }> }) {
  // Align by column: a column with any number is right-aligned throughout, so a text cell (a band name) lines up too.
  const num = v.columns.map((_, i) => (v.rows.some((r) => typeof r[i] === 'number') ? 'dec-num' : undefined));
  return (
    <div className="dec-table-wrap">
      <table className="dec-table">
        <thead>
          <tr>{v.columns.map((c, i) => <th key={i} scope="col" className={num[i]}>{c}</th>)}</tr>
        </thead>
        <tbody>
          {v.rows.map((r, i) => (
            <tr key={i}>{r.map((c, j) => <td key={j} className={num[j]}>{cell(c)}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Visuals({ visuals }: { visuals: Visual[] }) {
  return (
    <>
      {visuals.slice(0, 2).map((v, i) => (
        <figure key={i} className="dec-visual">
          <Head title={v.title} modelled={v.modelled} />
          {v.kind === 'bars' && <Bars v={v} />}
          {v.kind === 'columns' && <Columns v={v} />}
          {v.kind === 'stats' && <Stats v={v} />}
          {v.kind === 'table' && <Tbl v={v} />}
        </figure>
      ))}
    </>
  );
}
