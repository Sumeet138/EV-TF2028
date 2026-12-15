import { useEffect, useRef } from 'react';

/**
 * The landing page cover: a palace at the end of a highway and an EV on charge beside it, drawn as an ink halftone
 * that runs the full width of the page behind the words. No image asset. A greyscale scene is painted off screen,
 * then every 3 px cell becomes one dot whose size is the darkness under it; the car, the charging post and the
 * milestone get a crisp ink line layer on top. Three things move, and nothing else: palace windows brighten and
 * dim, lane marks run up the road, and birds hang over the dome.
 */
const CELL = 3; // CSS px between dot centres
const SS = 3; // scene pixels per cell, averaged, so edges come out smooth
const K = SS / CELL; // scene px per CSS px
const REVEAL = 1500; // ms for the dots to arrive, outward from the gate
const BAND = 90; // CSS px over which an arriving dot grows

type Ctx = CanvasRenderingContext2D;
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const grey = (dark: number) => { const v = Math.round(255 * (1 - clamp(dark))); return `rgb(${v},${v},${v})`; };
const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const disc = (g: Ctx, x: number, y: number, r: number) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
const noise = (i: number) => { const v = Math.sin(i * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
const PAPER = grey(0);

/** A pointed arch standing on y. */
function arch(g: Ctx, x: number, y: number, w: number, hgt: number) {
  const r = w / 2, sh = hgt * 0.56;
  g.beginPath(); g.moveTo(x - r, y); g.lineTo(x - r, y - sh);
  g.bezierCurveTo(x - r, y - hgt * 0.88, x - r * 0.22, y - hgt * 0.86, x, y - hgt);
  g.bezierCurveTo(x + r * 0.22, y - hgt * 0.86, x + r, y - hgt * 0.88, x + r, y - sh);
  g.lineTo(x + r, y); g.closePath(); g.fill();
}

/** An onion dome standing on y, lit from the left. `ribs` adds the pale seams of a large dome. */
function onion(g: Ctx, x: number, y: number, r: number, dark: number, ribs = false) {
  const q = g.createLinearGradient(x - r * 1.15, 0, x + r * 1.15, 0);
  q.addColorStop(0, grey(dark * 0.34)); q.addColorStop(0.5, grey(dark * 0.8)); q.addColorStop(1, grey(dark * 1.1));
  g.fillStyle = q;
  g.beginPath(); g.moveTo(x - r * 0.72, y);
  g.bezierCurveTo(x - r * 1.2, y - r * 0.5, x - r * 0.98, y - r * 1.22, x - r * 0.22, y - r * 1.55);
  g.quadraticCurveTo(x - r * 0.05, y - r * 1.66, x, y - r * 1.95);
  g.quadraticCurveTo(x + r * 0.05, y - r * 1.66, x + r * 0.22, y - r * 1.55);
  g.bezierCurveTo(x + r * 0.98, y - r * 1.22, x + r * 1.2, y - r * 0.5, x + r * 0.72, y);
  g.closePath(); g.fill();
  if (ribs) {
    g.strokeStyle = grey(0.3); g.lineWidth = Math.max(1, r * 0.035);
    for (const f of [-0.56, -0.2, 0.2, 0.56]) {
      g.beginPath(); g.moveTo(x + f * r * 0.72, y);
      g.bezierCurveTo(x + f * r * 1.5, y - r * 0.55, x + f * r * 1.25, y - r * 1.25, x + f * r * 0.16, y - r * 1.6); g.stroke();
    }
  }
  g.fillStyle = grey(0.94); g.fillRect(x - r * 0.82, y - r * 0.1, r * 1.64, r * 0.14);
}

/** A domed kiosk on four pillars. */
function chhatri(g: Ctx, x: number, y: number, r: number) {
  g.fillStyle = grey(0.84);
  for (const k of [-0.86, -0.3, 0.3, 0.86]) g.fillRect(x + k * r - r * 0.08, y - r * 1.15, r * 0.16, r * 1.15);
  g.fillRect(x - r * 1.22, y - r * 1.34, r * 2.44, r * 0.2);
  onion(g, x, y - r * 1.34, r * 0.92, 0.82);
  g.fillStyle = grey(0.92); g.fillRect(x - r * 0.05, y - r * 3.55, r * 0.1, r * 0.55);
}

// The foreground (car, charging post, milestone) is drawn twice from the same geometry: tone as halftone dots, then
// outlines, fittings and lettering as crisp ink on top, so small detail stays sharp where dots alone would blur it.

interface Fore {
  car: { x: number; y: number; u: number } | null; // scene px; u is the height of the charging post
  post: { x: number; y: number; u: number; to: [number, number] };
  stone: { x: number; y: number; w: number; h: number };
}

/** A compact EV in side view, nose to the right, standing on (x0, y0). */
function carShape(x0: number, y0: number, u: number) {
  const len = u * 2.5, tall = u * 0.92, rw = tall * 0.22, ra = rw * 1.17, sill = 0.16;
  const X = (i: number) => x0 + i * len, Y = (j: number) => y0 - j * tall;
  const dip = Math.asin((rw - sill * tall) / ra); // where a wheel arch meets the sill
  const hubs = [0.185, 0.815];
  const body = new Path2D();
  body.moveTo(X(0.03), Y(sill));
  body.bezierCurveTo(X(0.01), Y(0.17), X(0), Y(0.24), X(0.005), Y(0.34));
  body.lineTo(X(0.012), Y(0.52));
  body.bezierCurveTo(X(0.015), Y(0.6), X(0.04), Y(0.66), X(0.06), Y(0.7));
  body.bezierCurveTo(X(0.09), Y(0.86), X(0.13), Y(0.955), X(0.2), Y(0.985));
  body.bezierCurveTo(X(0.3), Y(1.01), X(0.44), Y(1.01), X(0.52), Y(0.985));
  body.bezierCurveTo(X(0.6), Y(0.95), X(0.67), Y(0.82), X(0.735), Y(0.665));
  body.bezierCurveTo(X(0.83), Y(0.645), X(0.93), Y(0.6), X(0.972), Y(0.52));
  body.bezierCurveTo(X(0.99), Y(0.48), X(0.998), Y(0.4), X(0.995), Y(0.3));
  body.bezierCurveTo(X(0.995), Y(0.22), X(0.985), Y(0.17), X(0.965), Y(sill));
  for (const i of [0.815, 0.185]) { body.lineTo(X(i) + ra * Math.cos(dip), Y(sill)); body.arc(X(i), y0 - rw, ra, dip, Math.PI - dip, true); }
  body.closePath();
  const glass = new Path2D();
  glass.moveTo(X(0.105), Y(0.7));
  glass.bezierCurveTo(X(0.13), Y(0.84), X(0.16), Y(0.925), X(0.215), Y(0.94));
  glass.lineTo(X(0.5), Y(0.94));
  glass.bezierCurveTo(X(0.57), Y(0.915), X(0.63), Y(0.81), X(0.69), Y(0.69));
  glass.closePath();
  return { len, tall, rw, ra, X, Y, hubs, body, glass, port: [X(0.9), Y(0.47)] as [number, number] };
}

const postBody = (x: number, y: number, u: number) => { const p = new Path2D(); p.roundRect(x - u * 0.18, y - u, u * 0.36, u * 0.96, [u * 0.09, u * 0.09, u * 0.015, u * 0.015]); p.roundRect(x - u * 0.27, y - u * 0.05, u * 0.54, u * 0.05, u * 0.012); return p; };
const postCable = (p: Fore['post']) => {
  const c = new Path2D(), hx = p.x - p.u * 0.22, hy = p.y - p.u * 0.46;
  c.moveTo(hx, hy); c.bezierCurveTo(hx - p.u * 0.06, p.y + p.u * 0.02, p.to[0] + p.u * 0.3, p.y - p.u * 0.02, p.to[0], p.to[1]);
  return c;
};
const stoneShape = (m: Fore['stone']) => {
  const p = new Path2D(), l = m.x - m.w / 2, r = m.x + m.w / 2;
  p.moveTo(l, m.y); p.lineTo(l, m.y - m.h * 0.7); p.bezierCurveTo(l, m.y - m.h * 1.02, r, m.y - m.h * 1.02, r, m.y - m.h * 0.7); p.lineTo(r, m.y); p.closePath();
  return p;
};

/** The foreground's share of the halftone: cast shadows, clear paper around each object, and the car's shading. */
function foreTone(g: Ctx, f: Fore) {
  const shadow = (x: number, y: number, rx: number, ry: number) => { g.fillStyle = grey(0.5); g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill(); };
  const clear = (p: Path2D, lw: number) => { g.strokeStyle = PAPER; g.lineWidth = lw; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke(p); g.fillStyle = PAPER; g.fill(p); };
  const { post: p, stone: m } = f;
  shadow(p.x, p.y, p.u * 0.36, p.u * 0.03); shadow(m.x, m.y, m.w * 0.72, m.h * 0.035);
  g.strokeStyle = PAPER; g.lineCap = 'round'; g.lineWidth = Math.max(5, p.u * 0.07); g.stroke(postCable(p));
  clear(postBody(p.x, p.y, p.u), Math.max(5, p.u * 0.06)); clear(stoneShape(m), Math.max(5, m.w * 0.1));
  if (!f.car) return;
  const c = carShape(f.car.x, f.car.y, f.car.u);
  shadow(c.X(0.5), f.car.y, c.len * 0.5, c.tall * 0.04);
  clear(c.body, Math.max(5, f.car.u * 0.05));
  const q = g.createLinearGradient(0, c.Y(1), 0, c.Y(0.16));
  q.addColorStop(0, grey(0.12)); q.addColorStop(0.5, grey(0.3)); q.addColorStop(0.78, grey(0.5)); q.addColorStop(1, grey(0.85));
  g.fillStyle = q; g.fill(c.body);
  g.fillStyle = PAPER; g.fill(c.glass);
  g.strokeStyle = PAPER; g.lineWidth = 4; g.stroke(c.body); // a clean edge for the ink outline to sit on
  for (const i of c.hubs) disc(g, c.X(i), f.car.y - c.rw, c.ra);
}

/** The foreground's crisp layer: outlines, wheels, fittings, the charger and the lettered milestone. */
function foreLines(o: Ctx, f: Fore, ink: string, gold: string, chalk: string, flip: boolean) {
  const line = (lw: number, d: (p: Path2D) => void) => { const p = new Path2D(); d(p); o.lineWidth = lw; o.strokeStyle = ink; o.stroke(p); };
  const dot = (x: number, y: number, r: number, fill: string) => { o.fillStyle = fill; o.beginPath(); o.arc(x, y, r, 0, Math.PI * 2); o.fill(); };
  o.lineJoin = 'round'; o.lineCap = 'round';

  // milestone: white stone, marigold cap, and the distance
  const m = f.stone, stone = stoneShape(m), sw = Math.max(1.5, m.w * 0.03);
  o.fillStyle = chalk; o.fill(stone);
  o.save(); o.clip(stone); o.fillStyle = gold; o.fillRect(m.x - m.w, m.y - m.h * 1.1, m.w * 2, m.h * 0.46); o.restore();
  line(sw, (p) => { p.moveTo(m.x - m.w / 2, m.y - m.h * 0.64); p.lineTo(m.x + m.w / 2, m.y - m.h * 0.64); });
  o.lineWidth = sw * 1.2; o.strokeStyle = ink; o.stroke(stone);
  line(sw * 1.4, (p) => { p.moveTo(m.x - m.w * 0.72, m.y); p.lineTo(m.x + m.w * 0.72, m.y); });
  o.fillStyle = ink; o.textAlign = 'center'; o.textBaseline = 'alphabetic';
  const say = (text: string, size: number, weight: number, y: number) => {
    o.save(); o.translate(m.x, y); if (flip) o.scale(-1, 1); // the scene may be mirrored; the words are not
    o.font = `${weight} ${size}px 'Geist Variable', system-ui, sans-serif`; o.fillText(text, 0, 0); o.restore();
  };
  say('Mumbai', m.w * 0.215, 600, m.y - m.h * 0.37);
  say('4 KM', m.w * 0.29, 700, m.y - m.h * 0.1);

  // charging post: solid cabinet, marigold screen, status lights, bolt, vents, holster and beacon
  const { x, y, u } = f.post, lw = Math.max(1.2, u * 0.011);
  o.fillStyle = ink; o.fill(postBody(x, y, u));
  o.beginPath(); o.roundRect(x - u * 0.05, y - u * 1.035, u * 0.1, u * 0.05, u * 0.012); o.roundRect(x - u * 0.255, y - u * 0.6, u * 0.09, u * 0.19, u * 0.02); o.fill();
  o.fillStyle = gold; o.beginPath(); o.roundRect(x - u * 0.125, y - u * 0.9, u * 0.25, u * 0.2, u * 0.02); o.fill();
  o.strokeStyle = chalk; o.lineWidth = lw; o.beginPath(); o.roundRect(x - u * 0.145, y - u * 0.92, u * 0.29, u * 0.24, u * 0.03); o.stroke();
  for (const k of [-1, 0, 1]) dot(x + k * u * 0.05, y - u * 0.61, u * 0.013, k < 0 ? gold : chalk);
  const by = y - u * 0.42, b = u * 0.085;
  o.fillStyle = chalk; o.beginPath();
  for (const [i, j] of [[0.3, -1], [-0.62, 0.14], [-0.06, 0.14], [-0.3, 1], [0.62, -0.18], [0.06, -0.18]]) o.lineTo(x + i * b, by + j * b);
  o.closePath(); o.fill();
  o.strokeStyle = chalk; o.lineWidth = lw; o.beginPath();
  for (const k of [0, 1, 2]) { o.moveTo(x - u * 0.08, y - u * (0.2 - k * 0.035)); o.lineTo(x + u * 0.08, y - u * (0.2 - k * 0.035)); }
  o.stroke();

  if (f.car) {
    const c = carShape(f.car.x, f.car.y, f.car.u), { X, Y, rw } = c, w = Math.max(1.2, f.car.u * 0.011);
    // glass: a clean pane with two reflections, the pillars over it
    o.fillStyle = chalk; o.fill(c.glass);
    o.save(); o.clip(c.glass);
    line(w * 0.8, (p) => { p.moveTo(X(0.535), Y(0.95)); p.lineTo(X(0.475), Y(0.68)); p.moveTo(X(0.575), Y(0.95)); p.lineTo(X(0.515), Y(0.68)); p.moveTo(X(0.3), Y(0.95)); p.lineTo(X(0.26), Y(0.68)); });
    o.restore();
    o.lineWidth = w; o.strokeStyle = ink; o.stroke(c.glass);
    o.fillStyle = ink; o.fillRect(X(0.408), Y(0.94), c.len * 0.017, c.tall * 0.25);
    line(w * 1.8, (p) => { p.moveTo(X(0.205), Y(0.94)); p.lineTo(X(0.187), Y(0.7)); });
    // body: outline, shoulder and sill lines, door seams, handles, mirror
    o.lineWidth = w * 1.5; o.stroke(c.body);
    line(w * 0.9, (p) => {
      p.moveTo(X(0.03), Y(0.6)); p.bezierCurveTo(X(0.3), Y(0.635), X(0.7), Y(0.625), X(0.955), Y(0.555));
      p.moveTo(X(0.185) + c.ra, Y(0.25)); p.lineTo(X(0.815) - c.ra, Y(0.25));
      p.moveTo(X(0.416), Y(0.69)); p.lineTo(X(0.416), Y(0.17));
      p.moveTo(X(0.69), Y(0.69)); p.quadraticCurveTo(X(0.7), Y(0.45), X(0.722), Y(0.33));
      p.moveTo(X(0.19), Y(0.7)); p.quadraticCurveTo(X(0.2), Y(0.5), X(0.265), Y(0.37));
      p.moveTo(X(0.955), Y(0.3)); p.lineTo(X(0.994), Y(0.31)); p.moveTo(X(0.012), Y(0.32)); p.lineTo(X(0.05), Y(0.32));
    });
    o.fillStyle = ink; o.beginPath();
    for (const i of [0.345, 0.6]) o.roundRect(X(i), Y(0.625), c.len * 0.05, c.tall * 0.026, c.tall * 0.013);
    o.ellipse(X(0.698), Y(0.725), c.len * 0.02, c.tall * 0.034, -0.3, 0, Math.PI * 2);
    o.fill();
    // lamps: marigold at the nose, ink at the tail
    const lamp = new Path2D(); lamp.moveTo(X(0.925), Y(0.588)); lamp.lineTo(X(0.97), Y(0.524)); lamp.lineTo(X(0.986), Y(0.455)); lamp.lineTo(X(0.94), Y(0.505)); lamp.closePath();
    o.fillStyle = gold; o.fill(lamp); o.lineWidth = w; o.stroke(lamp);
    o.fillStyle = ink; o.beginPath(); o.moveTo(X(0.012), Y(0.53)); o.lineTo(X(0.016), Y(0.6)); o.lineTo(X(0.058), Y(0.695)); o.lineTo(X(0.064), Y(0.635)); o.closePath(); o.fill();
    // wheels: tyre, rim, five spokes, hub
    for (const i of c.hubs) {
      const hx = X(i), hy = f.car.y - rw;
      dot(hx, hy, rw, ink); dot(hx, hy, rw * 0.66, chalk);
      line(w * 2, (p) => { for (let k = 0; k < 5; k++) { const t = (k / 5) * Math.PI * 2 - Math.PI / 2; p.moveTo(hx, hy); p.lineTo(hx + Math.cos(t) * rw * 0.62, hy + Math.sin(t) * rw * 0.62); } });
      line(w, (p) => p.arc(hx, hy, rw * 0.5, 0, Math.PI * 2));
      dot(hx, hy, rw * 0.2, ink); dot(hx, hy, rw * 0.07, chalk);
    }
  }
  // the cable, over everything, ending in a plug
  const cable = postCable(f.post), [tx, ty] = f.post.to;
  o.strokeStyle = chalk; o.lineWidth = lw * 5; o.stroke(cable);
  o.strokeStyle = ink; o.lineWidth = lw * 2.2; o.stroke(cable);
  dot(tx, ty, u * 0.035, chalk); dot(tx, ty, u * 0.024, ink);
}

interface Layout { cx: number; hy: number; s: number; bx: number; left: number; narrow: boolean }

/** Where the gate, the horizon and the foot of the road sit, in scene pixels. `left` is the page column's left edge. */
function layout(w: number, h: number): Layout {
  // Narrow: the scene is its own block under the words, so the palace stands in the middle.
  const narrow = w <= 900 * K; // same breakpoint as Landing.css
  if (narrow) { const s = Math.min(w * 0.9, h * 0.76); return { cx: w * 0.5, hy: h * 0.7, s, bx: w * 0.5 - s * 0.26, left: 0, narrow }; }
  // Wide: the scene runs behind the words. The plinth ends on the right edge of the page column (1168 px),
  // and the horizon sits under the buttons, so nothing dark is ever behind the text.
  const half = Math.min(w / 2 - 32 * K, 584 * K);
  const s = Math.min(h * 0.74, w * 0.42, 540 * K);
  const cx = w / 2 + half - s * 0.5;
  return { cx, hy: h * 0.7, s, bx: cx - s * 0.34, left: w / 2 - half, narrow };
}

/** Road centre and half-width at depth t (0 at the viewer's feet, 1 at the gate). */
function road(L: Layout, h: number, t: number) {
  const y = h + (L.hy - h) * t;
  return { x: L.bx + (L.cx - L.bx) * t, y, half: L.s * (0.42 * (1 - t) + 0.05 * t) };
}

const LANE = 'rgb(255,0,0)'; // accent layer: lane marks in red, each window's number in blue

/** Paints the scene in greys on `g`, and on `a` the lane marks and each window's number. */
function paint(g: Ctx, a: Ctx, w: number, h: number, L: Layout) {
  const { cx, hy, s } = L;
  const X = (v: number) => cx + v * s, Y = (v: number) => hy - v * s;
  const box = (x0: number, x1: number, y0: number, y1: number, dark: number) => { g.fillStyle = grey(dark); g.fillRect(X(x0), Y(y1), (x1 - x0) * s, (y1 - y0) * s); };
  // a wall lit from the left
  const wall = (x0: number, x1: number, y0: number, y1: number, d0: number, d1: number) => {
    const q = g.createLinearGradient(X(x0), 0, X(x1), 0); q.addColorStop(0, grey(d0)); q.addColorStop(1, grey(d1));
    g.fillStyle = q; g.fillRect(X(x0), Y(y1), (x1 - x0) * s, (y1 - y0) * s);
  };
  let windows = 0;
  // a dark window in a pale surround; its number goes on the accent layer so it can brighten on its own
  const win = (x: number, y: number, ww: number, hh: number) => {
    windows++;
    g.fillStyle = grey(0.16); arch(g, X(x), Y(y), ww * s * 1.42, hh * s * 1.15);
    g.fillStyle = grey(0.97); arch(g, X(x), Y(y), ww * s, hh * s);
    a.fillStyle = `rgb(0,0,${windows * 3})`; arch(a, X(x), Y(y), ww * s, hh * s);
  };

  g.fillStyle = PAPER; g.fillRect(0, 0, w, h);

  // sun behind the dome, then the ground, edge to edge
  const sun = g.createRadialGradient(cx, Y(0.4), 0, cx, Y(0.4), s * 0.47);
  sun.addColorStop(0, grey(0.19)); sun.addColorStop(0.72, grey(0.12)); sun.addColorStop(1, grey(0.07));
  g.fillStyle = sun; disc(g, cx, Y(0.4), s * 0.47);
  const ground = g.createLinearGradient(0, hy, 0, h);
  ground.addColorStop(0, grey(0.25)); ground.addColorStop(0.5, grey(0.13)); ground.addColorStop(1, grey(0.06));
  g.fillStyle = ground; g.fillRect(0, hy, w, h - hy);

  // a far tree line along the whole horizon, with a shrine here and there
  const step = s * 0.03;
  for (let i = 0, x = step * 0.3; x < w; x += step, i++) {
    if (Math.abs(x - cx) < s * 0.86) continue;
    const r = s * (0.012 + 0.02 * noise(i));
    if (i % 11 === 5) {
      g.fillStyle = grey(0.42); g.fillRect(x - s * 0.016, hy - s * 0.03, s * 0.032, s * 0.03);
      onion(g, x, hy - s * 0.03, s * 0.014, 0.5);
    } else { g.fillStyle = grey(0.26 + 0.24 * noise(i + 60)); disc(g, x, hy - r * 0.7, r); }
  }
  // trees beside the palace
  for (const k of [-1, 1]) for (const [dx, r] of [[0.585, 0.05], [0.65, 0.036], [0.72, 0.046], [0.785, 0.03]]) {
    g.fillStyle = grey(0.88); g.fillRect(X(k * dx) - s * 0.004, Y(r * 1.2), s * 0.008, r * 1.2 * s);
    const q = g.createLinearGradient(X(k * dx - r), 0, X(k * dx + r), 0); q.addColorStop(0, grey(0.36)); q.addColorStop(1, grey(0.76));
    g.fillStyle = q; disc(g, X(k * dx), Y(r * 1.7), r * s); disc(g, X(k * dx + r * 0.5), Y(r * 1.25), r * 0.7 * s); disc(g, X(k * dx - r * 0.5), Y(r * 1.2), r * 0.66 * s);
  }

  // road: a dark ribbon with clear edges
  const near = road(L, h, 0), far = road(L, h, 1);
  const ribbon = (pad: number) => {
    g.beginPath();
    g.moveTo(near.x - near.half * pad, near.y); g.lineTo(far.x - far.half * pad, far.y);
    g.lineTo(far.x + far.half * pad, far.y); g.lineTo(near.x + near.half * pad, near.y);
    g.closePath(); g.fill();
  };
  g.fillStyle = PAPER; ribbon(1.09);
  g.fillStyle = grey(0.58); ribbon(1);
  a.fillStyle = LANE;
  for (let k = 0; k < 12; k++) {
    const t0 = 1 - Math.pow(0.74, k) * 0.98, t1 = 1 - Math.pow(0.74, k + 0.45) * 0.98;
    const p = road(L, h, Math.max(0, t0)), q = road(L, h, t1);
    a.beginPath();
    a.moveTo(p.x - p.half * 0.028, p.y); a.lineTo(q.x - q.half * 0.028, q.y);
    a.lineTo(q.x + q.half * 0.028, q.y); a.lineTo(p.x + p.half * 0.028, p.y);
    a.closePath(); a.fill();
  }

  // steps and plinth
  box(-0.535, 0.535, 0, 0.012, 0.92); box(-0.515, 0.515, 0.012, 0.03, 0.74);

  // ground storey: an arcade of five arches each side of the gate, with a band where the arches spring
  wall(-0.5, 0.5, 0.03, 0.172, 0.34, 0.62);
  box(-0.5, 0.5, 0.09, 0.096, 0.7);
  for (const k of [-1, 1]) for (let i = 0; i < 5; i++) win(k * (0.135 + i * 0.063), 0.03, 0.039, 0.112);
  // string course and balcony rail
  box(-0.505, 0.505, 0.172, 0.184, 0.94);
  for (let x = -0.498; x < 0.492; x += 0.016) box(x, x + 0.007, 0.184, 0.2, 0.8);
  box(-0.505, 0.505, 0.2, 0.207, 0.9);
  // first storey: a closer rhythm of smaller windows
  wall(-0.5, 0.5, 0.207, 0.3, 0.38, 0.68);
  for (const k of [-1, 1]) for (let i = 0; i < 7; i++) win(k * (0.127 + i * 0.043), 0.212, 0.023, 0.068);
  // eave, parapet and its kiosks
  box(-0.52, 0.52, 0.3, 0.313, 0.96);
  for (let x = -0.5; x < 0.49; x += 0.02) box(x, x + 0.011, 0.313, 0.328, 0.84);
  for (const k of [-1, 1]) { chhatri(g, X(k * 0.215), Y(0.328), 0.03 * s); chhatri(g, X(k * 0.335), Y(0.328), 0.026 * s); }

  // corner towers: three storeys, a balcony and a domed kiosk
  for (const k of [-1, 1]) {
    const tx = k * 0.457;
    wall(tx - 0.043, tx + 0.043, 0.03, 0.4, 0.44, 0.86);
    win(tx, 0.05, 0.027, 0.086); win(tx, 0.215, 0.027, 0.062); win(tx, 0.325, 0.025, 0.052);
    box(tx - 0.05, tx + 0.05, 0.172, 0.186, 0.95); box(tx - 0.05, tx + 0.05, 0.3, 0.314, 0.96);
    box(tx - 0.058, tx + 0.058, 0.4, 0.415, 0.96);
    for (let x = tx - 0.054; x < tx + 0.05; x += 0.018) box(x, x + 0.009, 0.415, 0.428, 0.82);
    chhatri(g, X(tx), Y(0.415), 0.046 * s);
  }

  // gateway: a tall frame between two slim minarets, and light through the opening where the road ends
  wall(-0.1, 0.1, 0.03, 0.402, 0.48, 0.82);
  g.fillStyle = grey(0.97); arch(g, X(0), Y(0.03), 0.136 * s, 0.226 * s);
  g.fillStyle = PAPER; arch(g, X(0), Y(0.03), 0.108 * s, 0.2 * s);
  box(-0.1, 0.1, 0.27, 0.28, 0.94);
  for (const i of [-1, 0, 1]) win(i * 0.054, 0.292, 0.026, 0.07);
  box(-0.112, 0.112, 0.402, 0.416, 0.97);
  for (let x = -0.1; x < 0.095; x += 0.02) box(x, x + 0.011, 0.416, 0.428, 0.84);
  for (const k of [-1, 1]) {
    wall(k * 0.106 - 0.011, k * 0.106 + 0.011, 0.03, 0.47, 0.5, 0.92);
    box(k * 0.106 - 0.017, k * 0.106 + 0.017, 0.402, 0.412, 0.97); box(k * 0.106 - 0.016, k * 0.106 + 0.016, 0.47, 0.479, 0.97);
    onion(g, X(k * 0.106), Y(0.479), 0.016 * s, 0.9);
    box(k * 0.106 - 0.002, k * 0.106 + 0.002, 0.508, 0.53, 0.95);
  }

  // the drum with its niches, the collar and the great dome
  wall(-0.074, 0.074, 0.416, 0.462, 0.5, 0.86);
  for (let i = -2; i <= 2; i++) { g.fillStyle = grey(0.97); arch(g, X(i * 0.027), Y(0.424), 0.013 * s, 0.03 * s); }
  box(-0.082, 0.082, 0.462, 0.473, 0.97);
  onion(g, X(0), Y(0.473), 0.088 * s, 0.92, true);
  // finial: a shaft with two knops, all ink
  box(-0.003, 0.003, 0.638, 0.715, 0.97);
  g.fillStyle = grey(0.97); disc(g, X(0), Y(0.661), 0.011 * s); disc(g, X(0), Y(0.684), 0.007 * s);

  // foreground. Wide: an EV on charge in the left foreground. Narrow: a post on the verge. Both: the milestone.
  const mw = Math.max(s * 0.13, 58 * K), m = road(L, h, L.narrow ? 0.36 : 0.3);
  const stone = { x: Math.min(w - mw * 0.8, m.x + m.half * 1.16 + mw * 0.62), y: m.y, w: mw, h: mw * 1.42 };
  let fore: Fore;
  if (L.narrow) {
    const c = road(L, h, 0.62), u = s * 0.16, x = Math.max(u * 0.7, c.x - c.half * 1.1 - u * 0.45);
    fore = { car: null, post: { x, y: c.y, u, to: [x - u * 0.2, c.y - u * 0.17] }, stone };
  } else {
    const u = Math.min(h * 0.17, w * 0.105), y = hy + (h - hy) * 0.72, x0 = L.left + u * 0.04;
    fore = { car: { x: x0, y, u }, post: { x: x0 + u * 2.5 + u * 0.5, y, u, to: carShape(x0, y, u).port }, stone };
  }
  foreTone(g, fore);

  return { windows, gate: { x: X(0), y: Y(0.12) }, fore };
}

interface Dots {
  n: number;
  x: Float32Array; y: Float32Array; r: Float32Array;
  dist: Float32Array; // CSS px from the gate, for the arrival
  kind: Uint8Array; // 0 ink, 1 lane mark (marigold), 3 window (ink that brightens)
  win: Uint8Array; // window number, 0 if none
  depth: Float32Array; // 0 at the viewer's feet, 1 at the gate
  lane: Int32Array; lit: Int32Array; // indexes of lane dots and of window dots
  far: number; palace: number; horizon: number;
  gate: { x: number; y: number }; fore: Fore;
}

function build(w: number, h: number, flip: boolean): Dots {
  const cols = Math.ceil(w / CELL), rows = Math.ceil(h / CELL), sw = cols * SS, sh = rows * SS;
  const mk = () => { const c = document.createElement('canvas'); c.width = sw; c.height = sh; return c.getContext('2d', { willReadFrequently: true })!; };
  const g = mk(), a = mk();
  const L = layout(sw, sh);
  const scene = paint(g, a, sw, sh, L);
  const ink = g.getImageData(0, 0, sw, sh).data, acc = a.getImageData(0, 0, sw, sh).data;
  const max = cols * rows;
  const mx = (x: number) => (flip ? w - x : x);
  const d: Dots = {
    n: 0, x: new Float32Array(max), y: new Float32Array(max), r: new Float32Array(max), dist: new Float32Array(max),
    kind: new Uint8Array(max), win: new Uint8Array(max), depth: new Float32Array(max),
    lane: new Int32Array(0), lit: new Int32Array(0), far: 0, palace: L.s / K, horizon: L.hy / K,
    gate: { x: mx(scene.gate.x / K), y: scene.gate.y / K }, fore: scene.fore,
  };
  const lane: number[] = [], lit: number[] = [];
  const mid = ((SS >> 1) * sw + (SS >> 1)) * 4;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    let dark = 0, run = 0;
    for (let v = 0; v < SS; v++) for (let u = 0; u < SS; u++) {
      const k = ((j * SS + v) * sw + i * SS + u) * 4, al = acc[k + 3] / 255;
      dark += 1 - ink[k] / 255; run += (acc[k] / 255) * al;
    }
    dark /= SS * SS; run /= SS * SS;
    let kind = run > 0.35 ? 1 : 0;
    const amount = kind ? 0.95 : dark;
    if (amount < 0.06) continue;
    const k = d.n++;
    // an offset grid (every other row shifted half a cell) reads as engraving, not as pixels
    const x = mx((i + (j % 2 ? 0.5 : 0)) * CELL + CELL / 2), y = j * CELL + CELL / 2;
    const c = (j * SS * sw + i * SS) * 4 + mid;
    if (!kind && acc[c + 3] > 200 && acc[c + 2] > 0 && acc[c] === 0 && acc[c + 1] === 0) { kind = 3; d.win[k] = Math.round(acc[c + 2] / 3); lit.push(k); }
    d.x[k] = x; d.y[k] = y; d.r[k] = CELL * 0.6 * Math.sqrt(amount); d.kind[k] = kind;
    d.dist[k] = Math.hypot(x - d.gate.x, y - d.gate.y); d.far = Math.max(d.far, d.dist[k]);
    d.depth[k] = (sh - (j * SS + 1)) / (sh - L.hy);
    if (kind === 1) lane.push(k);
  }
  d.lane = Int32Array.from(lane); d.lit = Int32Array.from(lit);
  return d;
}

const BIRDS: [number, number][] = [[-0.33, 0.7], [-0.25, 0.78], [0.3, 0.8], [0.4, 0.72], [0.47, 0.79]]; // from the gate, in palace widths

export function Engraving({ flip = false, className = '' }: { flip?: boolean; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const g = canvas.getContext('2d')!;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ink = css('--ink') || '#10201f', gold = css('--marigold') || '#ffb000', chalk = css('--chalk') || '#f7f8f6';
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let dots: Dots | null = null, base: HTMLCanvasElement | null = null, lines: HTMLCanvasElement | null = null;
    let raf = 0, start = 0, w = 0, h = 0, seen = false, visible = false, alive = true; // alive: the font promise can land after unmount
    const arc = (c: Ctx | Path2D, x: number, y: number, r: number) => { if (r > 0.2) { c.moveTo(x + r, y); c.arc(x, y, r, 0, 6.2832); } };

    /** Drawn once and reused every frame: the ink dots at rest, and the foreground's crisp line layer. */
    const bake = () => {
      const d = dots!;
      const mk = () => { const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height; return c; };
      base = mk();
      const b = base.getContext('2d')!; b.setTransform(dpr, 0, 0, dpr, 0, 0);
      b.fillStyle = ink; b.beginPath();
      for (let k = 0; k < d.n; k++) if (!d.kind[k]) arc(b, d.x[k], d.y[k], d.r[k]);
      b.fill();
      lines = mk();
      const o = lines.getContext('2d')!; o.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (flip) { o.translate(w, 0); o.scale(-1, 1); }
      o.scale(1 / K, 1 / K);
      foreLines(o, d.fore, ink, gold, chalk, flip);
    };

    /** How bright a window is, 0 to 1. Each keeps its own slow rhythm, so about a third are bright at a time. */
    const glow = (id: number, now: number) => {
      const seed = ((id * 7919) % 1000) / 1000;
      return smooth(0.5, 0.82, still ? seed : 0.5 + 0.5 * Math.sin((now / 1000) * (0.3 + seed * 0.45) + seed * 40));
    };

    const frame = (now: number) => {
      raf = 0;
      const d = dots;
      if (!alive || !d || !seen) return;
      const t = still ? Infinity : now - start;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      if (!base) bake();
      const arrived = t >= REVEAL + 300;
      const edge = arrived ? Infinity : (1 - Math.pow(1 - clamp(t / REVEAL), 2)) * (d.far + BAND);
      const grown = (k: number) => (arrived ? 1 : smooth(0, 1, (edge - d.dist[k]) / BAND));
      const dark = new Path2D(), warm = new Path2D();

      if (!arrived) {
        // the settled part comes from the baked image; only the dots on the growing edge are drawn one by one
        g.save(); g.beginPath(); g.arc(d.gate.x, d.gate.y, Math.max(0, edge - BAND), 0, 6.2832); g.clip();
        g.drawImage(base!, 0, 0, w, h); g.restore();
        for (let k = 0; k < d.n; k++) {
          const q = (edge - d.dist[k]) / BAND;
          if (q <= 0 || q > 1.06 || d.kind[k]) continue;
          arc(dark, d.x[k], d.y[k], d.r[k] * smooth(0, 1, q));
        }
      } else {
        g.drawImage(base!, 0, 0, w, h);
      }

      // drawn fresh every frame: windows that brighten and dim, birds over the dome, lane marks running to the gate
      for (let n = 0; n < d.lit.length; n++) {
        const k = d.lit[n];
        arc(dark, d.x[k], d.y[k], d.r[k] * grown(k) * (1 - 0.5 * glow(d.win[k], now)));
      }
      if (arrived) {
        const dir = flip ? -1 : 1;
        BIRDS.forEach(([bx, by], i) => {
          const x = d.gate.x + dir * (bx * d.palace + (still ? 0 : Math.sin(now / 6000 + i * 2.1) * d.palace * 0.05));
          const y = d.horizon - by * d.palace + (still ? 0 : Math.sin(now / 2300 + i) * d.palace * 0.014);
          const flap = still ? 0.6 : 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(now / 240 + i * 1.3));
          for (let j = -3; j <= 3; j++) arc(dark, x + j * CELL * 0.95, y - Math.abs(j) * CELL * 0.6 * flap, CELL * 0.42);
        });
      }
      const phase = still ? 0 : (now % 2600) / 2600;
      for (let n = 0; n < d.lane.length; n++) {
        const k = d.lane[n], wave = 0.5 + 0.5 * Math.cos(6.2832 * (d.depth[k] * 1.6 - phase));
        arc(warm, d.x[k], d.y[k], d.r[k] * grown(k) * (0.62 + 0.5 * wave * wave));
      }
      g.fillStyle = ink; g.fill(dark); g.fillStyle = gold; g.fill(warm);
      // the crisp foreground goes on last, arriving with the dots
      if (arrived) g.drawImage(lines!, 0, 0, w, h);
      else { g.save(); g.beginPath(); g.arc(d.gate.x, d.gate.y, Math.max(0, edge - BAND * 0.5), 0, 6.2832); g.clip(); g.drawImage(lines!, 0, 0, w, h); g.restore(); }
      if (!still && visible && alive) raf = requestAnimationFrame(frame);
    };
    const kick = () => { if (alive && !raf) raf = requestAnimationFrame(frame); };

    const size = () => {
      const r = canvas.getBoundingClientRect();
      if (!r.width || !r.height || (Math.round(r.width) === w && Math.round(r.height) === h)) return;
      w = Math.round(r.width); h = Math.round(r.height);
      canvas.width = w * dpr; canvas.height = h * dpr;
      dots = build(w, h, flip); base = null; lines = null;
      if (seen) { start = performance.now() - REVEAL - 400; kick(); } // a resize does not replay the arrival
    };
    const ro = new ResizeObserver(size);
    ro.observe(canvas);
    // The dots arrive the first time the scene scrolls into view, and the scene rests while it is out of view.
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (!visible) return;
      if (!seen) { seen = true; start = performance.now(); }
      kick();
    }, { threshold: 0.15 });
    io.observe(canvas);
    // the milestone is lettered in the page font: draw it again once that font is in
    document.fonts.load("600 16px 'Geist Variable'").then(() => { base = null; kick(); }).catch(() => {});

    return () => {
      alive = false; cancelAnimationFrame(raf); raf = 0; ro.disconnect(); io.disconnect();
    };
  }, [flip]);
  return <canvas ref={ref} className={`engraving ${className}`} aria-hidden="true" />;
}
