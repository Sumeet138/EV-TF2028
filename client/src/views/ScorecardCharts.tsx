// Scorecard charts and micro-charts. Plain SVG drawn at true pixel width (useWidth), one y-axis each, every chart
// backed by a visually hidden table. Series colours: EVs rani, chargers blue, ratios ink (tokens.css --series-*).
import type { ReactNode } from 'react';
import { useCountUp, useWidth } from '../lib/motion';
import { formatCompactIN, formatDay, formatIN } from '../lib/format';
import { decimalYear, niceTicks, type RatioPoint } from '../lib/spotlight';

/** Policy moments marked on the time charts. Dates from the scheme notifications. */
export const EVENTS = [
  { date: '2024-03-31', short: 'FAME-II ends', long: 'FAME-II ends, 31 Mar 2024' },
  { date: '2024-10-01', short: 'PM E-DRIVE', long: 'PM E-DRIVE from 1 Oct 2024' },
] as const;

/** A number that counts up once on first load. Screen readers get the final value only. */
export function CountUp({ value, fmt, delay = 0, k = 'load' }: { value: number | null; fmt: (n: number | null) => string; delay?: number; k?: string }) {
  const shown = useCountUp(value, k, delay);
  return <><span aria-hidden="true">{fmt(shown)}</span><span className="sr-only">{fmt(value)}</span></>;
}

function HiddenTable({ caption, head, rows }: { caption: string; head: [string, string]; rows: [string, string][] }) {
  return (
    <table className="sr-only">
      <caption>{caption}</caption>
      <thead><tr><th scope="col">{head[0]}</th><th scope="col">{head[1]}</th></tr></thead>
      <tbody>{rows.map(([a, b]) => <tr key={a}><th scope="row">{a}</th><td>{b}</td></tr>)}</tbody>
    </table>
  );
}

function ChartFrame({ title, sub, children, note, height }: { title: string; sub?: ReactNode; children: (w: number) => ReactNode; note?: ReactNode; height: number }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  return (
    <figure className="sc-fig">
      <figcaption><span className="sc-fig-title">{title}</span>{sub && <span className="sc-fig-sub">{sub}</span>}</figcaption>
      <div ref={ref} className="sc-fig-plot" style={{ height }}>{w > 0 && children(w)}</div>
      {note && <p className="sc-note">{note}</p>}
    </figure>
  );
}

const M = { l: 58, r: 16, t: 40, b: 28 };

function YGrid({ ticks, sy, w, fmt }: { ticks: number[]; sy: (v: number) => number; w: number; fmt: (n: number) => string }) {
  return (
    <g className="sc-grid">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={M.l} x2={w - M.r} y1={sy(t)} y2={sy(t)} className={t === 0 ? 'base' : ''} />
          <text x={M.l - 8} y={sy(t) + 4} textAnchor="end" className="sc-tick">{fmt(t)}</text>
        </g>
      ))}
    </g>
  );
}

/** Dashed marker for a policy moment, label stacked at the top so two close events never collide. */
function EventMark({ x, row, label, h, anchor = 'end' }: { x: number; row: number; label: string; h: number; anchor?: 'start' | 'end' }) {
  const y = 14 + row * 16;
  return (
    <g className="sc-event">
      <line x1={x} x2={x} y1={y + 4} y2={h - M.b} />
      <text x={anchor === 'end' ? x - 5 : x + 5} y={y + 4} textAnchor={anchor}>{label}</text>
    </g>
  );
}

const compactAxis = (n: number) => (n === 0 ? '0' : n >= 1e5 ? `${formatIN(n / 1e5, n % 1e5 ? 1 : 0)} lakh` : formatIN(n));

/** Annual new registrations as columns: a flow per year, so bars, not a line. The last year is partial and drawn open. */
export function RegistrationsChart({ series }: { series: { year: number; evs: number }[] }) {
  const H = 260;
  const last = series[series.length - 1];
  const prev = series[series.length - 2];
  return (
    <ChartFrame height={H} title="New EV registrations per year" sub={<>VAHAN, {series[0]?.year} to {last?.year}. {last?.year} is to date.</>}>
      {(w) => {
        const ticks = niceTicks(Math.max(...series.map((p) => p.evs)));
        const top = ticks[ticks.length - 1];
        const y0 = series[0].year, y1 = last.year + 1;
        const sx = (t: number) => M.l + ((t - y0) / (y1 - y0)) * (w - M.l - M.r);
        const sy = (v: number) => M.t + (1 - v / top) * (H - M.t - M.b);
        const band = sx(y0 + 1) - sx(y0);
        const bw = Math.max(4, band * 0.68);
        const every = band < 34 ? 2 : 1;
        return (
          <svg width={w} height={H} role="img" aria-label={`New EV registrations rose from ${formatIN(series[0].evs)} in ${y0} to ${formatCompactIN(prev?.evs)} in ${prev?.year}; ${formatCompactIN(last.evs)} so far in ${last.year}. FAME-II ended on 31 March 2024 and PM E-DRIVE began on 1 October 2024.`}>
            <YGrid ticks={ticks} sy={sy} w={w} fmt={compactAxis} />
            {EVENTS.map((e, i) => <EventMark key={e.date} x={sx(decimalYear(e.date))} row={i} label={e.long} h={H} />)}
            {series.map((p) => {
              const x = sx(p.year) + (band - bw) / 2, y = sy(p.evs), h = sy(0) - y;
              const partial = p === last;
              const r = Math.min(4, bw / 2, h);
              return (
                <g key={p.year} className={partial ? 'sc-bar partial' : 'sc-bar'}>
                  <title>{`${p.year}${partial ? ' (to date)' : ''}: ${formatIN(p.evs)} new EVs`}</title>
                  <path d={`M${x},${sy(0)}V${y + r}Q${x},${y} ${x + r},${y}H${x + bw - r}Q${x + bw},${y} ${x + bw},${y + r}V${sy(0)}Z`} />
                  {(p.year - y0) % every === 0 || partial ? (
                    <text x={x + bw / 2} y={H - M.b + 16} textAnchor="middle" className="sc-tick">{every > 1 ? `'${String(p.year).slice(2)}` : p.year}</text>
                  ) : null}
                </g>
              );
            })}
            {[prev, last].filter(Boolean).map((p) => (
              <text key={p.year} x={sx(p.year) + band / 2} y={sy(p.evs) - 6} textAnchor="middle" className="sc-label">{formatCompactIN(p.evs)}</text>
            ))}
          </svg>
        );
      }}
    </ChartFrame>
  );
}

type TPt = { t: number; v: number; date: string };

function TimeLine({ pts, H, w, cls, fmt, dashedFrom, ticksFmt, labelLast }: {
  pts: TPt[]; H: number; w: number; cls: string; fmt: (n: number) => string; dashedFrom?: number; ticksFmt: (n: number) => string; labelLast: string;
}) {
  const ticks = niceTicks(Math.max(...pts.map((p) => p.v)));
  const top = ticks[ticks.length - 1];
  const t0 = Math.floor(pts[0].t * 4) / 4 - 0.15, t1 = pts[pts.length - 1].t + 0.1;
  const sx = (t: number) => M.l + ((t - t0) / (t1 - t0)) * (w - M.l - M.r - 6);
  const sy = (v: number) => M.t + (1 - v / top) * (H - M.t - M.b);
  const path = (ps: TPt[]) => ps.map((p, i) => `${i ? 'L' : 'M'}${sx(p.t).toFixed(1)},${sy(p.v).toFixed(1)}`).join('');
  const cut = dashedFrom ?? pts.length;
  const years: number[] = [];
  for (let y = Math.ceil(t0); y <= t1; y++) years.push(y);
  const first = pts[0], last = pts[pts.length - 1];
  return (
    <>
      <YGrid ticks={ticks} sy={sy} w={w} fmt={ticksFmt} />
      {years.map((y) => <text key={y} x={sx(y)} y={H - M.b + 16} textAnchor="middle" className="sc-tick">{y}</text>)}
      {EVENTS.map((e, i) => <EventMark key={e.date} x={sx(decimalYear(e.date))} row={i} label={e.short} h={H} anchor={i ? 'start' : 'end'} />)}
      <g className={`sc-line ${cls}`}>
        <path d={path(pts.slice(0, cut))} />
        {cut < pts.length && <path className="dashed" d={path(pts.slice(cut - 1))} />}
        {pts.map((p) => (
          <circle key={p.date} cx={sx(p.t)} cy={sy(p.v)} r="4.5"><title>{`${formatDay(p.date)}: ${fmt(p.v)}`}</title></circle>
        ))}
      </g>
      <text x={sx(first.t) + 8} y={sy(first.v) - 8} className="sc-label">{fmt(first.v)}</text>
      <text x={sx(last.t) - 8} y={sy(last.v) - 10} textAnchor="end" className="sc-label">{labelLast}</text>
    </>
  );
}

/** Official public stations over time. The last step changes source portal, so that segment is dashed. */
export function StationsChart({ series, asOf }: { series: { date: string; stations: number }[]; asOf: string }) {
  const H = 240;
  const pts = series.map((p) => ({ t: decimalYear(p.date), v: p.stations, date: p.date }));
  if (pts.length < 2) return null;
  const last = pts[pts.length - 1];
  return (
    <ChartFrame height={H} title="Official public charging stations" sub={<>Ministry of Power counts. Dashed: new source portal.</>}>
      {(w) => (
        <svg width={w} height={H} role="img" aria-label={`Official public stations rose from ${formatIN(pts[0].v)} on ${formatDay(pts[0].date)} to ${formatIN(last.v)} on ${formatDay(asOf)}. The last step comes from a different portal.`}>
          <TimeLine pts={pts} H={H} w={w} cls="chargers" fmt={formatIN} ticksFmt={(n) => (n ? `${formatIN(n / 1000)}k` : '0')}
            dashedFrom={pts.length - 1} labelLast={`${formatIN(last.v)} on ${formatDay(asOf)}`} />
        </svg>
      )}
    </ChartFrame>
  );
}

/** Derived: cumulative EV registrations per official station, only on dates where both counts exist. */
export function RatioChart({ pts: raw }: { pts: RatioPoint[] }) {
  const H = 240;
  if (raw.length < 2) return null;
  const pts = raw.map((p) => ({ t: decimalYear(p.date), v: p.ratio, date: p.date }));
  const a = raw[0], z = raw[raw.length - 1];
  return (
    <ChartFrame height={H} title="EVs per official station" sub="Derived: registrations to date divided by the station count"
      note={<>The national ratio fell from {formatIN(a.ratio)} to {formatIN(z.ratio)} EVs per station, partly because the {z.date.slice(0, 4)} count comes from a new portal. The district gaps below are about where stations are, not how many India has.</>}>
      {(w) => (
        <svg width={w} height={H} role="img" aria-label={`EVs per official station fell from ${formatIN(a.ratio)} at the end of ${a.date.slice(0, 4)} to ${formatIN(z.ratio)} on ${formatDay(z.date)}.`}>
          <TimeLine pts={pts} H={H} w={w} cls="ratio" fmt={(n) => formatIN(n)} ticksFmt={formatIN} labelLast={`${formatIN(z.ratio)} EVs each`} />
        </svg>
      )}
    </ChartFrame>
  );
}

export function ChartTables({ evSeries, stations, ratio }: { evSeries: { year: number; evs: number }[]; stations: { date: string; stations: number }[]; ratio: RatioPoint[] }) {
  return (
    <>
      <HiddenTable caption="New EV registrations per year" head={['Year', 'New EVs']} rows={evSeries.map((p) => [String(p.year), formatIN(p.evs)])} />
      <HiddenTable caption="Official public charging stations" head={['Date', 'Stations']} rows={stations.map((p) => [formatDay(p.date), formatIN(p.stations)])} />
      <HiddenTable caption="EVs per official station, derived" head={['Date', 'EVs per station']} rows={ratio.map((p) => [formatDay(p.date), `${formatIN(p.ratio)} (${formatIN(p.evs)} EVs, ${formatIN(p.stations)} stations)`])} />
    </>
  );
}

/* ---------- Micro-charts for the hero strip. Decorative next to a value already given in text. ---------- */

export function SparkBars({ values, partialLast }: { values: number[]; partialLast?: boolean }) {
  const max = Math.max(...values, 1);
  return (
    <span className="sc-spark" aria-hidden="true">
      {values.map((v, i) => <i key={i} className={partialLast && i === values.length - 1 ? 'partial' : ''} style={{ height: `${Math.max(2, (v / max) * 100)}%` }} />)}
    </span>
  );
}

/** Part of a whole: filled share on a track. */
export function Meter({ share, tone }: { share: number; tone: 'chargers' | 'evs' | 'ink' }) {
  return <span className={`sc-meter ${tone}`} aria-hidden="true"><i style={{ width: `${Math.min(100, Math.max(0, share * 100))}%` }} /></span>;
}

/** 100% bar of districts by gap band. */
export function BandBar({ counts }: { counts: { band: number; n: number }[] }) {
  const total = counts.reduce((s, c) => s + c.n, 0) || 1;
  return (
    <span className="sc-bandbar" aria-hidden="true">
      {counts.filter((c) => c.n).map((c) => <i key={c.band} data-b={c.band} style={{ width: `${(c.n / total) * 100}%` }} />)}
    </span>
  );
}

/** Low to high range with the base case marked. Linear scale from 0. */
export function RangeBar({ low, base, high }: { low: number; base: number; high: number }) {
  const p = (v: number) => `${(v / high) * 100}%`;
  return (
    <span className="sc-range" aria-hidden="true">
      <i className="span" style={{ left: p(low), width: `calc(${p(high)} - ${p(low)})` }} />
      <i className="base" style={{ left: p(base) }} />
    </span>
  );
}
