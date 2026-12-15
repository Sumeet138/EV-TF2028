import { useEffect, useRef } from 'react';
import { Player, type PlayerRef } from '@remotion/player';
import { AbsoluteFill, Sequence, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { formatCompactIN, formatIN } from '../lib/format';
import { PLAN_YEAR } from '../lib/horizon';

// The guided tour in under a minute, as a Remotion composition played in the page. Every figure is passed in from the
// loaded data, so the film cannot drift from the app. 1280 x 720 at 30 fps; the Player scales it to its box.

export interface FilmProps {
  evs: number;
  official: number;
  found: number;
  coverage: number;
  bands: number[]; // gap band per district, 0 = not scored
  critical: number;
  worst: { name: string; code: string; epc: number };
  peer: { name: string; code: string; epc: number };
  sites: number;
  toAdd: number;
  corridors: number; // national highway corridors
  gapsOver: number; // stretches longer than the spacing norm
  norm: number; // highway spacing norm, km
  sanctioned?: number; // PM E-DRIVE public chargers sanctioned, when known
  [key: string]: unknown;
}

const FPS = 30;
const SCENES = [90, 120, 135, 135, 135, 135, 150, 135, 150, 120]; // frames per scene: Title, Scale, Districts, Compare, Map, Insights, Planner, Corridors, Ask, End
export const FILM_FRAMES = SCENES.reduce((a, b) => a + b, 0);
const EASE = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/** 0 to 1 as the scene's element arrives `at` frames in; springs so it settles instead of stopping dead. */
function useIn(at = 0) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - at, fps, config: { damping: 200 }, durationInFrames: 22 });
}

/** Whole-scene opacity: fades out over its last 10 frames. */
function useOut(length: number) {
  return interpolate(useCurrentFrame(), [length - 10, length], [1, 0], EASE);
}

function Rise({ at = 0, children, className = '' }: { at?: number; children: React.ReactNode; className?: string }) {
  const p = useIn(at);
  return <div className={className} style={{ opacity: p, transform: `translateY(${(1 - p) * 28}px)` }}>{children}</div>;
}

function Count({ to, at = 0, over = 40, fmt = formatIN }: { to: number; at?: number; over?: number; fmt?: (n: number) => string }) {
  const t = interpolate(useCurrentFrame(), [at, at + over], [0, 1], EASE);
  return <>{fmt(Math.round(to * (1 - (1 - t) ** 3)))}</>;
}

function Title({ length }: { length: number }) {
  const bar = useIn(26);
  return (
    <AbsoluteFill className="film-scene" style={{ opacity: useOut(length) }}>
      <Rise className="film-kicker">Chetak</Rise>
      <Rise at={6} className="film-h1">Where should India&rsquo;s</Rise>
      <Rise at={12} className="film-h1">next chargers go?</Rise>
      <div className="film-bar" style={{ transform: `scaleX(${bar})` }} />
    </AbsoluteFill>
  );
}

function Scale({ p, length }: { p: FilmProps; length: number }) {
  return (
    <AbsoluteFill className="film-scene" style={{ opacity: useOut(length) }}>
      <div className="film-pair">
        <Rise><div className="film-num"><Count to={p.evs} fmt={formatCompactIN} /></div><div className="film-cap">EVs registered</div></Rise>
        <Rise at={18}><div className="film-num"><Count to={p.official} at={18} /></div><div className="film-cap">official public stations</div></Rise>
      </div>
      <Rise at={52} className="film-line">One station for every <b><Count to={p.evs / p.official} at={52} over={30} /></b> EVs.</Rise>
    </AbsoluteFill>
  );
}

function Districts({ p, length }: { p: FilmProps; length: number }) {
  const frame = useCurrentFrame();
  const cols = 49;
  return (
    <AbsoluteFill className="film-scene" style={{ opacity: useOut(length) }}>
      <Rise className="film-h2">{formatIN(p.bands.length)} districts, each scored 0 to 100</Rise>
      <div className="film-grid" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
        {p.bands.map((b, i) => {
          const on = interpolate(frame, [10 + (i % cols) * 1.1 + Math.floor(i / cols) * 0.6, 22 + (i % cols) * 1.1 + Math.floor(i / cols) * 0.6], [0, 1], EASE);
          return <i key={i} data-b={b} style={{ opacity: on, transform: `scale(${0.4 + 0.6 * on})` }} />;
        })}
      </div>
      <Rise at={78} className="film-line"><b><Count to={p.critical} at={78} over={30} /></b> are Severe or Critical. Modelled.</Rise>
    </AbsoluteFill>
  );
}

function Stone({ d, at }: { d: FilmProps['worst']; at: number }) {
  return (
    <Rise at={at} className="film-stone">
      <div className="film-stone-cap">{d.code}</div>
      <div className="film-stone-body">
        <div className="film-stone-num"><Count to={d.epc} at={at + 6} over={36} /></div>
        <div className="film-stone-unit">EVs per charger</div>
        <div className="film-stone-name">{d.name}</div>
      </div>
    </Rise>
  );
}

function Compare({ p, length }: { p: FilmProps; length: number }) {
  return (
    <AbsoluteFill className="film-scene" style={{ opacity: useOut(length) }}>
      <Rise className="film-h2">Same state. Very different roads.</Rise>
      <div className="film-stones"><Stone d={p.peer} at={10} /><Stone d={p.worst} at={28} /></div>
      <Rise at={74} className="film-line">Modelled EVs against stations found in our inventory.</Rise>
    </AbsoluteFill>
  );
}

function Tab({ name }: { name: string }) {
  return <Rise className="film-kicker">{name}</Rise>;
}

function MapTab({ p, length }: { p: FilmProps; length: number }) {
  return (
    <AbsoluteFill className="film-scene" style={{ opacity: useOut(length) }}>
      <Tab name="Map" />
      <Rise at={6} className="film-h2">Every station we found, on one map.</Rise>
      <div className="film-pair" style={{ marginTop: 44 }}>
        <Rise at={16}><div className="film-num"><Count to={p.found} at={16} /></div><div className="film-cap">stations mapped</div></Rise>
        <Rise at={34}><div className="film-num"><Count to={Math.round(p.coverage * 100)} at={34} />%</div><div className="film-cap">of the official count</div></Rise>
      </div>
      <Rise at={70} className="film-line">Zoom to a district and see where coverage thins out.</Rise>
    </AbsoluteFill>
  );
}

function InsightsTab({ p, length }: { p: FilmProps; length: number }) {
  return (
    <AbsoluteFill className="film-scene" style={{ opacity: useOut(length) }}>
      <Tab name="Insights" />
      <Rise at={6} className="film-h2">Every district ranked, worst first.</Rise>
      <Rise at={26} className="film-line">{p.worst.name} comes first, at <b><Count to={p.worst.epc} at={26} over={30} /></b> EVs per charger.</Rise>
      <Rise at={60} className="film-line">Compare it with <b>{p.peer.name}</b>, at <b><Count to={p.peer.epc} at={60} over={30} /></b>.</Rise>
    </AbsoluteFill>
  );
}

function PlannerTab({ p, length }: { p: FilmProps; length: number }) {
  return (
    <AbsoluteFill className="film-scene" style={{ opacity: useOut(length) }}>
      <Tab name="Planner" />
      <Rise at={6} className="film-h2">Plan to 2030 and 2035, Low, Base or High.</Rise>
      <Rise at={30} className="film-line">Base case: <b><Count to={p.toAdd} at={30} fmt={formatCompactIN} /></b> chargers to add by {PLAN_YEAR}.</Rise>
      {p.sanctioned ? <Rise at={64} className="film-line">Adapts to the latest schemes: PM E-DRIVE has sanctioned <b><Count to={p.sanctioned} at={64} over={30} /></b> public chargers.</Rise> : null}
    </AbsoluteFill>
  );
}

function CorridorsTab({ p, length }: { p: FilmProps; length: number }) {
  return (
    <AbsoluteFill className="film-scene" style={{ opacity: useOut(length) }}>
      <Tab name="Corridors" />
      <Rise at={6} className="film-h2">Every national highway, gap by gap.</Rise>
      <div className="film-pair" style={{ marginTop: 44 }}>
        <Rise at={18}><div className="film-num"><Count to={p.corridors} at={18} /></div><div className="film-cap">highway corridors</div></Rise>
        <Rise at={36}><div className="film-num"><Count to={p.gapsOver} at={36} /></div><div className="film-cap">stretches over the {p.norm} km norm</div></Rise>
      </div>
    </AbsoluteFill>
  );
}

function AskTab({ p, length }: { p: FilmProps; length: number }) {
  const row = (label: string, a: React.ReactNode, b: React.ReactNode, at: number) => (
    <Rise at={at} className="film-tr"><span>{label}</span><span>{a}</span><span>{b}</span></Rise>
  );
  return (
    <AbsoluteFill className="film-scene" style={{ opacity: useOut(length) }}>
      <Tab name="Ask" />
      <Rise at={6} className="film-h2">Ask in plain words. Compare two places side by side.</Rise>
      <div className="film-table">
        {row('', <b>{p.peer.name.split(',')[0]}</b>, <b>{p.worst.name.split(',')[0]}</b>, 30)}
        {row('EVs per charger', <Count to={p.peer.epc} at={40} over={30} />, <Count to={p.worst.epc} at={40} over={30} />, 38)}
      </div>
    </AbsoluteFill>
  );
}

function End({ p, length }: { p: FilmProps; length: number }) {
  const bar = useIn(40);
  return (
    <AbsoluteFill className="film-scene" style={{ opacity: useOut(length) }}>
      <div className="film-pair">
        <Rise><div className="film-num"><Count to={p.sites} /></div><div className="film-cap">candidate sites, ready for survey</div></Rise>
        <Rise at={16}><div className="film-num"><Count to={p.toAdd} at={16} fmt={formatCompactIN} /></div><div className="film-cap">chargers to add by {PLAN_YEAR}, modelled</div></Rise>
      </div>
      <Rise at={40} className="film-line">Pick a district. Defend the number.</Rise>
      <div className="film-bar" style={{ transform: `scaleX(${bar})` }} />
    </AbsoluteFill>
  );
}

function Composition(p: FilmProps) {
  const parts = [Title, Scale, Districts, Compare, MapTab, InsightsTab, PlannerTab, CorridorsTab, AskTab, End] as const;
  let from = 0;
  return (
    <AbsoluteFill className="film">
      {parts.map((Part, i) => {
        const at = from; from += SCENES[i];
        return <Sequence key={i} from={at} durationInFrames={SCENES[i]}><Part p={p} length={SCENES[i]} /></Sequence>;
      })}
    </AbsoluteFill>
  );
}

/** Plays muted on a loop while it is on screen, and rests when it is not. */
export default function Film({ data }: { data: FilmProps }) {
  const player = useRef<PlayerRef>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { player.current?.seekTo(FILM_FRAMES - 30); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) player.current?.play(); else player.current?.pause(); }, { threshold: 0.35 });
    io.observe(box.current!);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={box} className="film-frame">
      <Player ref={player} component={Composition} inputProps={data} durationInFrames={FILM_FRAMES} fps={FPS}
        compositionWidth={1280} compositionHeight={720} loop style={{ width: '100%' }} acknowledgeRemotionLicense />
    </div>
  );
}
