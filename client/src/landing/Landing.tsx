import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { animate, motion, MotionConfig, useInView, useReducedMotion } from 'motion/react';
import { ArrowRight, Database, Zap } from 'lucide-react';
import { useDataMaybe, useValidation, type DataShape } from '../lib/data';
import { formatCompactIN, formatDay, formatErrorPct, formatIN, formatPct, isUnscored } from '../lib/format';
import { hrefFor } from '../lib/route';
import { rankByGap } from '../lib/spotlight';
import { Engraving } from './Engraving';
import type { FilmProps } from './Film';
import './Landing.css';
import { PLAN_YEAR } from '../lib/horizon';

const Film = lazy(() => import('./Film'));
const EASE = [0.16, 1, 0.3, 1] as const; // --ease-out
const HEAD = 'Where India’s next chargers should go.'.split(' ');
const ONCE = { once: true, amount: 0.3 } as const;

/** Fades and lifts its children in once, when they first scroll into view. */
function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  const still = useReducedMotion();
  return (
    <motion.div className={className} initial={still ? false : { opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15, margin: '0px 0px -8% 0px' }} transition={{ duration: 0.8, delay, ease: EASE }}>
      {children}
    </motion.div>
  );
}

/** Counts up to `value` the first time it is on screen. A dash holds the place until the data arrives. */
function Count({ value, fmt = formatIN }: { value: number | null; fmt?: (n: number | null) => string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.6 });
  const still = useReducedMotion();
  const [shown, setShown] = useState<number | null>(null);
  useEffect(() => {
    if (value == null || !seen) return;
    if (still) { setShown(value); return; }
    const run = animate(0, value, { duration: 1.2, ease: EASE, onUpdate: (v) => setShown(Math.round(v)) });
    return () => run.stop();
  }, [value, seen, still]);
  return <span ref={ref}><span aria-hidden="true">{fmt(shown)}</span><span className="sr-only">{fmt(value)}</span></span>;
}

function Hero({ data }: { data: DataShape | null }) {
  const still = useReducedMotion();
  const merge = data?.meta.integration;
  return (
    <header className="lp-hero">
      <Engraving className="lp-hero-art" />
      <div className="lp-wrap lp-hero-in">
        <h1 className="lp-h1" aria-label={HEAD.join(' ')}>
          {HEAD.map((w, i) => (
            <span key={i} className="lp-word" aria-hidden="true">
              <motion.span initial={still ? false : { opacity: 0, y: '0.5em' }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.08 + i * 0.055, ease: EASE }}>{w}</motion.span>
            </span>
          ))}
        </h1>
        <motion.p className="lp-lede" initial={still ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.5, ease: EASE }}>
          {merge && data
            ? `${formatIN(merge.listingsRaw)} charger listings from ${merge.sources.length} public sources, merged into one map of ${formatIN(data.districts.length)} districts. `
            : 'Every public charger listing we could find, merged into one map of India’s districts. '}
          See where charging lags EV adoption, and what each district needs by {PLAN_YEAR}.
        </motion.p>
        <motion.div className="lp-actions" initial={still ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.6, ease: EASE }}>
          <a className="btn btn-primary lp-btn" href={hrefFor('map')}>Open the demo<ArrowRight aria-hidden="true" /></a>
          <a className="btn btn-secondary lp-btn" href={hrefFor('data')}><Database aria-hidden="true" />See the data</a>
        </motion.div>
      </div>
    </header>
  );
}

function Figures({ data }: { data: DataShape | null }) {
  const n = data?.national;
  const critical = useMemo(() => data?.districts.filter((d) => !isUnscored(d) && d.gapBand >= 4).length ?? null, [data]);
  const rows: { value: number | null; fmt?: (v: number | null) => string; label: string; note: string }[] = [
    { value: n?.chargersFound ?? null, label: 'charging stations mapped', note: n ? `${formatPct(n.coverageShare)} of the official ${formatIN(n.chargersOfficial)}, counted ${formatDay(n.chargersOfficialAsOf)}` : 'against the official count' },
    { value: n?.evsCumulative ?? null, fmt: formatCompactIN, label: 'EVs registered', note: 'VAHAN, measured by state' },
    { value: critical, label: 'districts Severe or Critical', note: data ? `of ${formatIN(data.districts.length)}, on a modelled gap score` : 'on a modelled gap score' },
    { value: n ? (n.chargersToAddRange?.base[PLAN_YEAR] ?? n.chargersToAdd[PLAN_YEAR]) : null, fmt: formatCompactIN, label: `chargers to add by ${PLAN_YEAR}`, note: 'base case, modelled' },
  ];
  return (
    <section className="lp-wrap" aria-label="Key figures">
      <Reveal>
        <dl className="lp-figures">
          {rows.map((r) => (
            <div key={r.label}>
              <dd className="lp-fig-num"><Count value={r.value} fmt={r.fmt} /></dd>
              <dt>{r.label}</dt>
              <dd className="lp-fig-note">{r.note}</dd>
            </div>
          ))}
        </dl>
      </Reveal>
    </section>
  );
}

/** `title` is split into sentences so a line never breaks inside one. */
function Section({ id, title, lede, children }: { id: string; title: string; lede: string; children: ReactNode }) {
  return (
    <section className="lp-wrap lp-section" aria-labelledby={`${id}-h`}>
      <Reveal>
        <h2 id={`${id}-h`} className="lp-h2">{title.split(/(?<=\.) /).map((part, i) => <span key={i}>{part} </span>)}</h2>
        <p className="lp-sub">{lede}</p>
      </Reveal>
      {children}
    </section>
  );
}

/** The seven charger lists as bars, running into the one merged count, then the other layers as a ledger. */
function Sources({ data }: { data: DataShape | null }) {
  const still = useReducedMotion();
  const merge = data?.meta.integration;
  const lists = useMemo(() => [...(merge?.sources ?? [])].sort((a, b) => b.listings - a.listings), [merge]);
  const most = lists[0]?.listings ?? 1;
  // Everything that is not a charger list, largest first. A source with a single row is a citation, not a layer.
  const layers = useMemo(() => (data?.meta.sources ?? []).filter((s) => s.layer !== 'Chargers' && s.rows > 1 && !s.layer.startsWith('Validation')).sort((a, b) => b.rows - a.rows).slice(0, 8), [data]);
  const checks = data?.meta.validation ?? [];
  const n = data?.national;
  return (
    <Section id="sources"
      title={merge && data ? `${merge.sources.length} charger lists. ${data.meta.sources.length} sources. One map.` : 'Every public source. One map.'}
      lede="Each source is logged with its licence and snapshot date. Listings of the same station are merged, so a charger that three apps list is counted once.">
      <Reveal className="lp-merge">
        <ol className="lp-lists" aria-label="Charger listings by source">
          {lists.map((s, i) => (
            <li key={s.name}>
              <span className="lp-list-name">{s.name}</span>
              <span className="lp-list-track" aria-hidden="true">
                <motion.span className="lp-list-bar" initial={still ? false : { scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={ONCE}
                  transition={{ duration: 0.9, delay: 0.1 + i * 0.06, ease: EASE }} style={{ width: `${Math.max(1, (s.listings / most) * 100)}%` }} />
              </span>
              <span className="lp-num">{formatIN(s.listings)}</span>
            </li>
          ))}
        </ol>
        <svg className="lp-join" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {lists.map((s, i) => {
            const y = ((i + 0.5) / lists.length) * 100;
            return <motion.path key={s.name} d={`M0 ${y} C55 ${y} 45 50 100 50`} initial={still ? false : { pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={ONCE}
              transition={{ duration: 0.9, delay: 0.5 + i * 0.06, ease: EASE }} />;
          })}
        </svg>
        <div className="lp-merged">
          <p className="lp-merged-num"><Count value={merge?.stations ?? null} /></p>
          <p className="lp-merged-label">stations on the map</p>
          <dl className="lp-sum">
            <div><dt>Listings collected</dt><dd className="lp-num">{formatIN(merge?.listingsRaw)}</dd></div>
            <div><dt>Outside India, dropped</dt><dd className="lp-num">{merge ? `−${formatIN(merge.listingsRaw - merge.listingsInIndia)}` : '–'}</dd></div>
            <div><dt>Repeat listings, merged</dt><dd className="lp-num">{merge ? `−${formatIN(merge.listingsInIndia - merge.stations)}` : '–'}</dd></div>
            <div><dt>Share of the official count</dt><dd className="lp-num">{formatPct(n?.coverageShare)}</dd></div>
          </dl>
        </div>
      </Reveal>

      <Reveal className="lp-layers">
        <div className="lp-layers-head">
          <h3>And the layers around the chargers</h3>
          <p>{checks.length ? `${checks.filter((c) => c.pass).length} of ${checks.length} checks pass on every export.` : ''}</p>
        </div>
        <ul>
          {layers.map((s) => (
            <li key={s.name}>
              <span className="lp-num">{formatIN(s.rows)}</span>
              <span><b>{s.layer}</b><small>{s.name}</small></span>
            </li>
          ))}
        </ul>
        <a className="lp-more" href={hrefFor('data')}>{data ? `See all ${data.meta.sources.length} sources and their licences` : 'See the sources and their licences'}<ArrowRight aria-hidden="true" size={16} /></a>
      </Reveal>
    </Section>
  );
}

function filmProps(data: DataShape): FilmProps | null {
  const n = data.national;
  const ranked = rankByGap(data.districts);
  const worst = ranked[0];
  if (!worst) return null; // no districts: no film
  // The comparison is the largest district of the same state, by EVs: the place a reader already knows.
  const peer = [...ranked].filter((d) => d.state === worst.state && d.id !== worst.id && d.evsPerCharger != null).sort((a, b) => b.evs - a.evs)[0] ?? ranked[ranked.length - 1];
  const stone = (d: typeof worst) => ({ name: `${d.name}, ${d.state}`, code: d.code, epc: d.evsPerCharger ?? 0 });
  return {
    evs: n.evsCumulative, official: n.chargersOfficial, found: n.chargersFound, coverage: n.coverageShare,
    bands: [...data.districts].sort((a, b) => b.gapScore - a.gapScore).map((d) => (isUnscored(d) ? 0 : d.gapBand)),
    critical: data.districts.filter((d) => !isUnscored(d) && d.gapBand >= 4).length,
    worst: stone(worst), peer: stone(peer), sites: data.sites.length,
    toAdd: n.chargersToAddRange?.base[PLAN_YEAR] ?? n.chargersToAdd[PLAN_YEAR],
    corridors: data.corridors.length,
    norm: data.meta.norms.highwaySpacingKm,
    gapsOver: data.corridors.reduce((t, c) => t + c.gapSegments.filter((g) => g.km > data.meta.norms.highwaySpacingKm).length, 0),
    sanctioned: n.pmEdrive?.sanctioned,
  };
}

function FilmSection({ data }: { data: DataShape | null }) {
  const props = useMemo(() => (data ? filmProps(data) : null), [data]);
  return (
    <Section id="film" title="The guided tour in under a minute." lede="Map, Insights, Planner, Corridors and Ask in 45 seconds. Every figure is read from the same files as the app.">
      <Reveal className="lp-film">
        {props ? <Suspense fallback={null}><Film data={props} /></Suspense> : null}
      </Reveal>
    </Section>
  );
}

// Small line drawings, one per method. Ink strokes, one marigold mark; each draws itself when it scrolls into view.
const draw = (delay = 0) => ({ initial: { pathLength: 0 }, whileInView: { pathLength: 1 }, viewport: ONCE, transition: { duration: 0.9, delay, ease: EASE } });
const pop = (delay = 0) => ({ initial: { scale: 0, opacity: 0 }, whileInView: { scale: 1, opacity: 1 }, viewport: ONCE, transition: { duration: 0.5, delay, ease: EASE } });
const GLYPHS: Record<string, ReactNode> = {
  link: (<>
    {[[12, 12], [22, 52], [8, 34]].map(([x, y], i) => <g key={i}><circle cx={x} cy={y} r="4.5" className="line" /><motion.path d={`M${x + 5} ${y}C44 ${y} 40 32 62 32`} className="line" {...draw(0.1 + i * 0.1)} /></g>)}
    <motion.circle cx="72" cy="32" r="10" className="hot" {...pop(0.8)} />
  </>),
  split: (<>
    <motion.rect x="8" y="8" width="80" height="48" className="line" {...draw()} />
    <motion.path d="M40 8V56M40 30H88M62 30V56" className="line" {...draw(0.4)} />
    <motion.rect x="42" y="32" width="18" height="22" className="hot" {...pop(0.9)} />
  </>),
  score: (<>
    {[[40, 10], [30, 28], [30, 46]].map(([wd, y], i) => <motion.rect key={i} x="8" y={y} height="10" className={i ? 'ink' : 'hot'} initial={{ width: 0 }} whileInView={{ width: wd * 2 }} viewport={ONCE} transition={{ duration: 0.8, delay: 0.1 + i * 0.12, ease: EASE }} />)}
  </>),
  curve: (<>
    <motion.path d="M8 54C40 54 44 36 88 22" className="soft" {...draw(0.3)} />
    <motion.path d="M8 54C36 54 44 20 88 6" className="soft" {...draw(0.3)} />
    <motion.path d="M8 54C38 54 44 28 88 14" className="line bold" {...draw()} />
    <motion.circle cx="88" cy="14" r="5" className="hot" {...pop(0.9)} />
  </>),
  cover: (<>
    {[[14, 16], [24, 34], [34, 20], [40, 44], [60, 14], [66, 38], [76, 26], [84, 48], [12, 52], [52, 54]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.5" className="ink" />)}
    <motion.circle cx="27" cy="27" r="19" className="line" {...pop(0.3)} />
    <motion.circle cx="70" cy="30" r="19" className="line" {...pop(0.5)} />
    <motion.circle cx="27" cy="27" r="4" className="hot" {...pop(0.8)} /><motion.circle cx="70" cy="30" r="4" className="hot" {...pop(0.95)} />
  </>),
  road: (<>
    <motion.path d="M4 40H92" className="line bold" {...draw()} />
    {[10, 24, 38, 80].map((x, i) => <motion.path key={x} d={`M${x} 33V47`} className="line" {...draw(0.4 + i * 0.08)} />)}
    <motion.path d="M38 26H80" className="gap" {...draw(0.9)} />
  </>),
};

interface Method { glyph: keyof typeof GLYPHS; name: string; how: string; algos: string[]; proof: string; of: string; limit: string }

function Methods({ data }: { data: DataShape | null }) {
  const still = useReducedMotion();
  const checks = useValidation();
  const rows = useMemo<Method[]>(() => {
    const v = checks.status === 'ready' ? checks.data : null;
    const rto = v?.vahan.status === 'ok' ? v.vahan.national : undefined;
    const bt = v?.backtest;
    const miss = bt?.national.find((r) => r.year === bt.testYears[0] && r.measure === 'stock')?.errorPct;
    const merge = data?.meta.integration, n = data?.national, range = n?.chargersToAddRange;
    const km = data?.corridors.reduce((a, c) => a + c.lengthKm, 0), add = data?.corridors.reduce((a, c) => a + c.stationsToAdd, 0);
    const urban = data?.meta.norms.urbanSpacingKm ?? 3, highway = data?.meta.norms.highwaySpacingKm ?? 25;
    return [
      { glyph: 'link', name: 'Record linkage', how: 'Two listings are one station when they sit within 30 m, or within 100 m with matching names. Distances are measured on India’s national metric grid, not in degrees.',
        algos: ['KD-tree radius search', 'Fuzzy name match (sequence ratio)', 'Connected components (graph merge)', 'Equal-area projection (EPSG:6933)'],
        proof: merge ? `${formatIN(merge.listingsInIndia)} → ${formatIN(merge.stations)}` : '–', of: 'listings to stations', limit: 'A wrong merge hides a charger. A missed one counts it twice.' },
      { glyph: 'split', name: 'Registration-based allocation', how: 'VAHAN reports EVs by state. Each state total is split across its districts by the registrations at every RTO, placed on the 2021 district map.',
        algos: ['RTO-code crosswalk', 'GeoNames gazetteer lookup', 'Point-in-polygon spatial join', 'Area-weighted apportioning', 'Proportional allocation'],
        proof: rto ? formatPct(rto.evShareMatched, 1) : data ? formatIN(data.districts.length) : '–', of: rto ? `of RTO EVs placed in a district, ${formatIN(rto.rtosMatched)} RTOs` : 'districts, each summing to its state total',
        limit: 'A vehicle counts where it is registered, not where it charges.' },
      { glyph: 'score', name: 'Gap score', how: `One rank from 0 to 100, built from three things anyone can measure: EVs per charger (40%), distance to the nearest charger (30%), and EVs more than ${urban} km from one (30%).`,
        algos: ['Monte Carlo point sampling', 'KD-tree nearest neighbour', 'Percentile ranking', 'Weighted composite index', 'Quintile banding'],
        proof: data ? formatIN(data.districts.filter((d) => !isUnscored(d)).length) : '–', of: 'districts ranked, in five bands', limit: 'A relative rank between districts, not an absolute shortfall.' },
      { glyph: 'curve', name: 'Logistic forecast, with a range', how: `A logistic adoption curve fitted to VAHAN registrations${bt ? ` since ${bt.fitYears[0]}` : ''}, turned into chargers through energy use, charger power and utilisation. Every input can be changed in the planner.`,
        algos: ['Logistic (S-curve) diffusion', 'Non-linear least squares (trust region)', 'Energy-to-charger sizing', 'Low / base / high scenarios', 'Hold-out backtest'],
        proof: range ? `${formatCompactIN(range.low[PLAN_YEAR])} to ${formatCompactIN(range.high[PLAN_YEAR])}` : '–', of: `chargers to add by ${PLAN_YEAR}, low to high`,
        limit: bt && miss != null ? `Fitted to ${bt.fitYears[1]} and tested on ${bt.testYears[0]}, the curve ran ${formatErrorPct(miss)}. Plan with the range.` : 'The backtest ran high. Plan with the range, not the base case alone.' },
      { glyph: 'cover', name: 'Maximal covering site selection', how: 'Sites come from the maximal covering location problem: the set of candidates that puts the most unserved EVs within 1.5 km. Solved to proven optimality with the open HiGHS solver, one problem per district.',
        algos: ['Maximal Covering Location Problem', 'Mixed-integer linear programming (HiGHS)', 'Greedy covering baseline', 'KD-tree ball query'],
        proof: data ? formatIN(data.sites.length) : '–', of: data ? `sites in ${formatIN(new Set(data.sites.map((s) => s.districtId)).size)} districts` : 'recommended sites', limit: 'These are the first sites to build, not the whole need.' },
      { glyph: 'road', name: 'Corridor spacing audit', how: `Each highway corridor is walked point by point and checked against the Ministry of Power norm of one station every ${highway} km.`,
        algos: ['Line merging', 'Minimum spanning tree', 'Dijkstra longest path', '0.5 km resampling', 'KD-tree buffer match'],
        proof: km != null ? `${formatIN(Math.round(km))} km` : '–', of: data ? `on ${data.corridors.length} corridors, ${formatIN(add)} stations short of the norm` : 'of national highway checked', limit: 'A charger within 5 km of the road counts as on it.' },
    ];
  }, [data, checks]);
  return (
    <Section id="methods" title="Six methods. Each one can be checked." lede="No black box. Every rule, weight and assumption is written down next to its limit, and the planner lets you change them.">
      <ol className="lp-methods">
        {rows.map((m) => (
          <motion.li key={m.name} initial={still ? false : { opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={ONCE} transition={{ duration: 0.7, ease: EASE }}>
            <svg className="lp-glyph" viewBox="0 0 96 64" aria-hidden="true">{GLYPHS[m.glyph]}</svg>
            <div>
              <h3>{m.name}</h3>
              <p>{m.how}</p>
              <ul className="lp-algos" aria-label={`Algorithms used in ${m.name}`}>{m.algos.map((a) => <li key={a}>{a}</li>)}</ul>
            </div>
            <div className="lp-proof">
              <p className="lp-proof-num">{m.proof}</p>
              <p className="lp-proof-of">{m.of}</p>
              <p className="lp-limit"><b>Limit.</b> {m.limit}</p>
            </div>
          </motion.li>
        ))}
      </ol>
      <a className="lp-more" href={hrefFor('method')}>Read the full method<ArrowRight aria-hidden="true" size={16} /></a>
    </Section>
  );
}

function Closing({ data }: { data: DataShape | null }) {
  const worst = useMemo(() => (data ? rankByGap(data.districts)[0] : null), [data]);
  return (
    <section className="lp-close" aria-labelledby="close-h">
      <Engraving flip className="lp-close-art" />
      <div className="lp-wrap">
        <Reveal className="lp-close-in">
          <h2 id="close-h" className="lp-h2">Pick a district. Defend the number.</h2>
          <p className="lp-sub">
            {worst ? `Start with ${worst.name}, ${worst.state}: about ${formatIN(worst.evsPerCharger)} modelled EVs for every charger we found, the widest gap in India.` : 'Start with the district that has the widest gap in India.'}
          </p>
          <a className="btn btn-primary lp-btn" href={hrefFor('map', { d: worst?.id })}>Open the demo<ArrowRight aria-hidden="true" /></a>
        </Reveal>
      </div>
    </section>
  );
}

export default function Landing() {
  const data = useDataMaybe();
  return (
    <MotionConfig reducedMotion="user">
    <div className="lp">
      <main id="main">
        <Hero data={data} />
        <Figures data={data} />
        <Sources data={data} />
        <FilmSection data={data} />
        <Methods data={data} />
        <Closing data={data} />
      </main>
      <footer className="lp-foot">
        <div className="lp-wrap">
          <span className="site-brand"><Zap aria-hidden="true" />Chetak</span>
          <span>Team CtrlAltWin, Techfest 2026-27. A gap may be missing data, not a missing charger.</span>
        </div>
      </footer>
    </div>
    </MotionConfig>
  );
}
