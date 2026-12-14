// The backup demo video: real screens from the app with a camera that zooms in and out, a spotlight that greys out
// everything but the part being talked about, an animated cursor with click ripples, captions from the demo script,
// and title, chapter and end cards in the app's own palette and type.
import type { CSSProperties, ReactNode } from 'react';
import { AbsoluteFill, Easing, Img, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
import SHOTS from './shots.json';
import { SCENES, TRANSITION, captionFrames, sceneFrames, type Objective, type Scene } from './scenes';
import { C, FPS, H, W, body, display } from './theme';

type Box = { x: number; y: number; w: number; h: number };
type Pt = { x: number; y: number };
type ShotMeta = { id: string; focus: Box | null; clicks: Pt[]; page?: { width: number; height: number } };
const shotMeta = (id: string) => (SHOTS as ShotMeta[]).find((s) => s.id === id) ?? { id, focus: null, clicks: [] };

const ease = Easing.bezier(0.16, 1, 0.3, 1); // the app's --ease-out
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/** Scene start frames, overlapping by TRANSITION so each scene cross-fades into the next. */
const TIMELINE = (() => {
  let at = 0;
  return SCENES.map((s) => {
    const d = sceneFrames(s);
    const row = { s, from: at, d };
    at += d - TRANSITION;
    return row;
  });
})();

export function Demo() {
  return (
    <AbsoluteFill style={{ background: C.ink, fontFamily: body }}>
      {TIMELINE.map(({ s, from, d }) => (
        <Sequence key={s.id} from={from} durationInFrames={d} name={s.id}>
          <FadeIn>{renderScene(s, d)}</FadeIn>
        </Sequence>
      ))}
      <Progress />
    </AbsoluteFill>
  );
}

function renderScene(s: Scene, d: number) {
  switch (s.kind) {
    case 'title': return <TitleCard title={s.title} sub={s.sub} />;
    case 'chapter': return <ChapterCard obj={s.obj} title={s.title} sub={s.sub} />;
    case 'shot': return <ShotScene scene={s} d={d} />;
    case 'brief': return <BriefScene scene={s} d={d} />;
    case 'end': return <EndCard />;
  }
}

function FadeIn({ children }: { children: ReactNode }) {
  const f = useCurrentFrame();
  return <AbsoluteFill style={{ opacity: interpolate(f, [0, TRANSITION], [0, 1], clamp) }}>{children}</AbsoluteFill>;
}

/* ---------- Screen shots: camera, spotlight, cursor ---------- */

/** Camera that brings `b` to the middle of the frame (above the captions) at a scale that fills most of it. */
function cameraFor(b: Box) {
  const s = Math.min(2, Math.max(1, Math.min((0.82 * W) / b.w, (0.62 * H) / b.h))); // above 2x the capture goes soft
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  const tx = Math.min(0, Math.max(W - W * s, W / 2 - s * cx));
  const ty = Math.min(0, Math.max(H - H * s, 440 - s * cy));
  return { s, tx, ty };
}

function ShotScene({ scene, d }: { scene: Extract<Scene, { kind: 'shot' }>; d: number }) {
  const f = useCurrentFrame();
  const meta = shotMeta(scene.shot);
  const clicks = meta.clicks;
  const CLICK = 30; // frames per cursor move and click
  const t0 = 10;
  const clickEnd = clicks.length ? t0 + clicks.length * CLICK + 6 : 0;
  const zoomIn = Math.max(clickEnd, 14);
  const zoomOut = d - TRANSITION - 26;
  const useZoom = scene.zoom !== false && meta.focus;

  // 0 wide, 1 on the focus box: in after the clicks, out again at the end (zoom in, zoom out)
  const p = useZoom
    ? interpolate(f, [zoomIn, zoomIn + 30], [0, 1], { ...clamp, easing: ease }) * interpolate(f, [zoomOut, zoomOut + 24], [1, 0], { ...clamp, easing: ease })
    : 0;
  const cam = useZoom && meta.focus ? cameraFor(meta.focus) : { s: 1, tx: 0, ty: 0 };
  const drift = 1 + 0.03 * interpolate(f, [0, d], [0, 1]); // slow push the whole time, so nothing sits dead still
  const s = (1 + (cam.s - 1) * p) * drift;
  const tx = cam.tx * p - ((drift - 1) * W) / 2;
  const ty = cam.ty * p - ((drift - 1) * H) / 2;

  return (
    <AbsoluteFill style={{ background: C.chalk, overflow: 'hidden' }}>
      <AbsoluteFill style={{ transformOrigin: '0 0', transform: `translate(${tx}px, ${ty}px) scale(${s})` }}>
        <Img src={staticFile(`shots/${scene.shot}.png`)} style={{ width: W, height: H }} />
        {meta.focus && <Spotlight b={meta.focus} amount={useZoom ? p : interpolate(f, [16, 40, d - 40, d - 16], [0, 1, 1, 0], clamp)} />}
        {clicks.length > 0 && <Cursor clicks={clicks} t0={t0} per={CLICK} hideFrom={zoomIn} />}
      </AbsoluteFill>
      <Captions chip={scene.chip} obj={scene.obj} captions={scene.captions}
        top={!!meta.focus && cam.ty + cam.s * (meta.focus.y + meta.focus.h) > 840} />
    </AbsoluteFill>
  );
}

/** Greys out everything but `b`, with a marigold ring around it. */
function Spotlight({ b, amount }: { b: Box; amount: number }) {
  const pad = 10;
  return (
    <div style={{
      position: 'absolute', left: b.x - pad, top: b.y - pad, width: b.w + 2 * pad, height: b.h + 2 * pad, borderRadius: 14,
      boxShadow: `0 0 0 4000px rgba(16, 32, 31, ${0.58 * amount})`,
      outline: `3px solid rgba(255, 176, 0, ${amount})`, outlineOffset: 2,
      filter: amount > 0 ? undefined : 'none',
    }} />
  );
}

/** A pointer that glides to each click, presses, and sends out a ripple. */
function Cursor({ clicks, t0, per, hideFrom }: { clicks: Pt[]; t0: number; per: number; hideFrom: number }) {
  const f = useCurrentFrame();
  const start: Pt = { x: W * 0.7, y: H * 0.92 };
  const pts = [start, ...clicks];
  const i = Math.min(clicks.length - 1, Math.max(0, Math.floor((f - t0) / per)));
  const local = f - t0 - i * per;
  const move = interpolate(local, [0, per * 0.6], [0, 1], { ...clamp, easing: Easing.bezier(0.45, 0, 0.2, 1) });
  const from = f < t0 ? start : pts[i], to = f < t0 ? start : pts[i + 1];
  const x = from.x + (to.x - from.x) * move, y = from.y + (to.y - from.y) * move;
  const pressAt = per * 0.62;
  const press = interpolate(local, [pressAt, pressAt + 3, pressAt + 8], [1, 0.82, 1], clamp);
  const ripple = interpolate(local, [pressAt, pressAt + 16], [0, 1], clamp);
  const visible = interpolate(f, [0, 6, hideFrom, hideFrom + 10], [0, 1, 1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 0, top: 0, opacity: visible }}>
      {local >= pressAt && (
        <div style={{
          position: 'absolute', left: to.x - 36, top: to.y - 36, width: 72, height: 72, borderRadius: 36,
          border: `3px solid ${C.marigold}`, background: 'rgba(255, 176, 0, 0.18)',
          transform: `scale(${0.3 + ripple * 0.9})`, opacity: 1 - ripple,
        }} />
      )}
      <svg width="34" height="40" viewBox="0 0 34 40" style={{ position: 'absolute', left: x - 4, top: y - 2, transform: `scale(${press})`, transformOrigin: '4px 2px', filter: 'drop-shadow(0 3px 6px rgba(16,32,31,0.35))' }}>
        <path d="M4 2 L4 32 L12 25 L17.5 37 L23 34.5 L17.5 23 L28 23 Z" fill={C.stone} stroke={C.ink} strokeWidth="2.2" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

/* ---------- Captions and the objective bar ---------- */

/** Lower-third captions; `top` moves them up when the part being shown sits at the bottom of the screen. */
function Captions({ chip, obj, captions, top = false }: { chip: string; obj: Objective; captions: string[]; top?: boolean }) {
  const f = useCurrentFrame();
  let at = 8, idx = 0, local = f - at;
  for (let i = 0; i < captions.length; i++) {
    const len = captionFrames(captions[i]);
    if (f < at + len || i === captions.length - 1) { idx = i; local = f - at; break; }
    at += len;
  }
  const len = captionFrames(captions[idx]);
  const fade = interpolate(local, [0, 8, len - 6, len], [0, 1, 1, idx === captions.length - 1 ? 1 : 0], clamp);
  const boxIn = interpolate(f, [4, 18], [0, 1], { ...clamp, easing: ease });
  return (
    <div style={{
      position: 'absolute', left: 120, right: 120, ...(top ? { top: 104 } : { bottom: 54 }), display: 'flex', gap: 28, alignItems: 'center',
      background: 'rgba(16, 32, 31, 0.94)', color: C.stone, borderRadius: 18, padding: '26px 34px',
      boxShadow: '0 18px 40px rgba(16,32,31,0.35)', opacity: boxIn, transform: `translateY(${(1 - boxIn) * 24}px)`,
    }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 'none', width: 250 }}>
        {obj && <span style={{ fontWeight: 600, fontSize: 28, color: C.marigold, lineHeight: 1 }}>Objective {obj.slice(1)}</span>}
        <span style={{ fontWeight: 600, fontSize: 24, color: C.mist, lineHeight: 1.2 }}>{chip}</span>
      </div>
      <div style={{ width: 3, alignSelf: 'stretch', background: C.marigold, borderRadius: 2, flex: 'none' }} />
      <p style={{ margin: 0, fontSize: 38, lineHeight: 1.3, fontWeight: 500, opacity: fade, minHeight: 98, display: 'flex', alignItems: 'center' }}>
        {captions[idx]}
      </p>
    </div>
  );
}

const OBJ_LABEL: Record<Exclude<Objective, null>, string> = {
  O1: 'Integrate', O2: 'EVs vs chargers', O3: 'Gaps', O4: '2030 need', O5: 'Planning',
};

/** Top bar: which of the five objectives the video is on. Hidden on the title and end cards. */
function Progress() {
  const f = useCurrentFrame();
  const row = [...TIMELINE].reverse().find((r) => f >= r.from) ?? TIMELINE[0];
  const s = row.s;
  if (s.kind === 'title' || s.kind === 'end') return null;
  const obj = 'obj' in s ? s.obj : null;
  const order = ['O1', 'O2', 'O3', 'O4', 'O5'] as const;
  const cur = obj ? order.indexOf(obj) : -1;
  const show = interpolate(f, [TIMELINE[1].from, TIMELINE[1].from + 12], [0, 1], clamp);
  return (
    <div style={{ position: 'absolute', top: 26, right: 34, display: 'flex', gap: 8, opacity: show }}>
      {order.map((o, i) => (
        <div key={o} style={{
          display: 'flex', gap: 8, alignItems: 'center', padding: '8px 16px', borderRadius: 999, fontSize: 22, fontWeight: 600,
          background: i === cur ? C.marigold : 'rgba(16, 32, 31, 0.82)', color: i === cur ? C.ink : i < cur ? C.stone : C.mist,
        }}>
          <span style={{ fontWeight: 700 }}>{o}</span>
          {i === cur && <span>{OBJ_LABEL[o]}</span>}
        </div>
      ))}
    </div>
  );
}

/* ---------- Cards ---------- */

function Rise({ at, children, style }: { at: number; children: ReactNode; style?: CSSProperties }) {
  const f = useCurrentFrame();
  const p = interpolate(f, [at, at + 22], [0, 1], { ...clamp, easing: ease });
  return <div style={{ ...style, opacity: p, transform: `translateY(${(1 - p) * 34}px)` }}>{children}</div>;
}

/** The app's signature: the NH milestone, here counting up to Amravati's reading. */
function Milestone({ cap, value, unit, sub, at }: { cap: string; value: number; unit: string; sub: string; at: number }) {
  const f = useCurrentFrame();
  const n = Math.round(interpolate(f, [at, at + 40], [0, value], { ...clamp, easing: Easing.out(Easing.cubic) }));
  return (
    <Rise at={at - 8} style={{ width: 420, background: C.stone, border: `4px solid ${C.ink}`, borderRadius: '210px 210px 20px 20px', overflow: 'hidden', textAlign: 'center' }}>
      <div style={{ height: 190, background: C.marigold, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', paddingBottom: 22, fontFamily: display, fontWeight: 800, fontSize: 72, color: C.ink, lineHeight: 1 }}>{cap}</div>
      <div style={{ fontFamily: display, fontWeight: 800, fontSize: 132, color: C.ink, lineHeight: 1, marginTop: 34 }}>{n.toLocaleString('en-IN')}</div>
      <div style={{ fontSize: 30, color: C.inkSoft, margin: '8px 0 0' }}>{unit}</div>
      <div style={{ fontSize: 26, fontWeight: 600, color: C.ink, margin: '22px 36px 40px', paddingTop: 18, borderTop: `2px solid ${C.line}` }}>{sub}</div>
    </Rise>
  );
}

function TitleCard({ title, sub }: { title: string; sub: string }) {
  return (
    <AbsoluteFill style={{ background: C.ink, color: C.stone, padding: '0 150px', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <div style={{ width: 1050 }}>
        <Rise at={4}><div style={{ fontSize: 34, fontWeight: 600, color: C.marigold, marginBottom: 26 }}>EV Infra Map India</div></Rise>
        <Rise at={10}><h1 style={{ fontFamily: display, fontWeight: 800, fontSize: 116, lineHeight: 1.02, margin: 0 }}>{title}</h1></Rise>
        <Rise at={22}><p style={{ fontSize: 36, color: C.mist, marginTop: 36 }}>{sub}</p></Rise>
      </div>
      <Milestone cap="MH 03" value={755} unit="EVs per charger (modelled)" sub="Amravati, Maharashtra" at={30} />
    </AbsoluteFill>
  );
}

function ChapterCard({ obj, title, sub }: { obj: string; title: string; sub: string }) {
  const f = useCurrentFrame();
  const bar = interpolate(f, [6, 34], [0, 1], { ...clamp, easing: ease });
  return (
    <AbsoluteFill style={{ background: C.chalk, color: C.ink, padding: '0 170px', justifyContent: 'center' }}>
      <Rise at={2}><div style={{ fontWeight: 600, fontSize: 48, color: C.rani }}>Objective {obj.slice(1)} of 5</div></Rise>
      <Rise at={8}><h2 style={{ fontFamily: display, fontWeight: 800, fontSize: 150, lineHeight: 1, margin: '10px 0 0' }}>{title}</h2></Rise>
      <div style={{ height: 10, width: 520 * bar, background: C.marigold, borderRadius: 5, margin: '40px 0 34px' }} />
      <Rise at={16}><p style={{ fontSize: 40, color: C.inkSoft, margin: 0 }}>{sub}</p></Rise>
    </AbsoluteFill>
  );
}

/** The printed A4 brief: a page on the desk, the camera moving from the numbers down to the sites. */
function BriefScene({ scene, d }: { scene: Extract<Scene, { kind: 'brief' }>; d: number }) {
  const f = useCurrentFrame();
  const page = shotMeta(scene.shot).page ?? { width: 1240, height: 1754 };
  const k = 1180 / page.width; // page width on screen
  const pan = interpolate(f, [20, d - 30], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const zoom = interpolate(f, [0, 30], [0.9, 1], { ...clamp, easing: ease });
  return (
    <AbsoluteFill style={{ background: C.ink, overflow: 'hidden' }}>
      <div style={{
        position: 'absolute', left: (W - page.width * k) / 2, top: 70 - pan * 140,
        width: page.width * k, height: page.height * k, transform: `scale(${zoom})`, transformOrigin: '50% 0',
        background: C.stone, borderRadius: 10, boxShadow: '0 30px 80px rgba(0,0,0,0.45)', padding: 40, boxSizing: 'border-box',
      }}>
        <Img src={staticFile(`shots/${scene.shot}.png`)} style={{ width: '100%', height: 'auto' }} />
      </div>
      <Captions chip={scene.chip} obj={scene.obj} captions={scene.captions} />
    </AbsoluteFill>
  );
}

function EndCard() {
  const limits = [
    'We see 59% of official stations: a gap is a prompt to check, not proof of absence.',
    'District EVs are modelled; RTO counts check the split but do not feed it yet.',
    'WorldPop puts Mumbai near 40 lakh, so its per-capita figures run high.',
    'Station spot-checks by eye are still pending.',
  ];
  const next = [
    'Real RTO data in the model for every state, refreshed monthly',
    'A site-submission layer and a DISCOM substation-load view',
    'A monthly district charger statistic and corridor screening',
  ];
  return (
    <AbsoluteFill style={{ background: C.ink, color: C.stone, padding: '110px 150px' }}>
      <div style={{ display: 'flex', gap: 110 }}>
        <div style={{ flex: 1 }}>
          <Rise at={4}><h2 style={{ fontFamily: display, fontWeight: 800, fontSize: 64, margin: '0 0 34px', color: C.marigold }}>What we do not claim</h2></Rise>
          {limits.map((t, i) => <Rise key={t} at={14 + i * 8}><p style={{ fontSize: 33, lineHeight: 1.35, margin: '0 0 22px', color: C.mist }}>{t}</p></Rise>)}
        </div>
        <div style={{ flex: 1 }}>
          <Rise at={50}><h2 style={{ fontFamily: display, fontWeight: 800, fontSize: 64, margin: '0 0 34px', color: C.marigold }}>From one state to a national platform</h2></Rise>
          {next.map((t, i) => <Rise key={t} at={60 + i * 8}><p style={{ fontSize: 33, lineHeight: 1.35, margin: '0 0 22px', color: C.mist }}>{t}</p></Rise>)}
        </div>
      </div>
      <Rise at={110} style={{ position: 'absolute', left: 150, right: 150, bottom: 110 }}>
        <p style={{ fontFamily: display, fontWeight: 800, fontSize: 70, margin: 0 }}>The method stays the same. Only the inputs get better.</p>
        <p style={{ fontSize: 30, color: C.mist, marginTop: 20 }}>EV Infra Map India · Techfest 2026-27 finale</p>
      </Rise>
    </AbsoluteFill>
  );
}

export const DEMO_FRAMES = TIMELINE.at(-1)!.from + TIMELINE.at(-1)!.d;
export { FPS };
