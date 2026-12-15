// Captures every screen of docs/demo-script.md from the running app (npm start, default http://localhost:5050)
// as 1920x1080 PNGs in public/shots/, plus src/shots.json: for each shot, the boxes the video zooms to,
// spotlights and clicks. Uses the headless Chrome that Remotion downloaded, so no other browser is needed.
// Run: node scripts/capture.mjs [baseUrl]
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const BASE = process.argv[2] ?? 'http://localhost:5050';
const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'public', 'shots');
fs.mkdirSync(OUT, { recursive: true });

const exe = (() => {
  const dir = path.join(ROOT, 'node_modules', '.remotion', 'chrome-headless-shell');
  const find = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? find(path.join(d, e.name)) : /^chrome-headless-shell(\.exe)?$/.test(e.name) ? [path.join(d, e.name)] : []);
  const hit = fs.existsSync(dir) && find(dir)[0];
  if (!hit) throw new Error('No headless Chrome: run `npx remotion browser ensure` first.');
  return hit;
})();

const browser = await puppeteer.launch({ executablePath: exe, headless: true, defaultViewport: { width: 1920, height: 1080 } });
const page = await browser.newPage();
const meta = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Box of the first element matching `sel` whose text includes `text` (if given), in page pixels. */
async function box(sel, text) {
  const b = await page.evaluate((sel, text) => {
    const el = [...document.querySelectorAll(sel)].find((e) => !text || e.textContent.includes(text));
    if (!el) return null;
    el.scrollIntoView({ block: 'nearest' });
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
  }, sel, text ?? null);
  if (!b) throw new Error(`Not found: ${sel}${text ? ` "${text}"` : ''}`);
  return b;
}
const centre = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

async function go(route, wait = 1500) {
  await page.goto('about:blank'); // load each screen fresh, so no state carries over
  await page.goto(`${BASE}/${route}`, { waitUntil: 'networkidle0' });
  await sleep(wait);
}
async function click(sel, text) {
  const b = await box(sel, text);
  const c = centre(b);
  await page.mouse.click(c.x, c.y);
  await sleep(700);
  return c;
}
/** Scroll the main pane so `sel` sits near the top, then return its box. */
async function scrollTo(sel, text) {
  await page.evaluate((sel, text) => {
    const el = [...document.querySelectorAll(sel)].find((e) => !text || e.textContent.includes(text));
    el?.scrollIntoView({ block: 'start' });
    document.getElementById('main')?.scrollBy(0, -16);
  }, sel, text ?? null);
  await sleep(500);
}
/** Save the screen. focus: box to zoom and spotlight; clicks: points the cursor visits, in order. */
async function shot(id, { focus = null, clicks = [] } = {}) {
  await page.mouse.move(110, 720); // park the real pointer on the empty rail; the video draws its own cursor
  await sleep(250);
  await page.screenshot({ path: path.join(OUT, `${id}.png`) });
  meta.push({ id, focus, clicks });
  console.log('shot', id);
}
/** Hover the centre of the selected district (the map fits it above the bottom panel). */
async function hoverSelected() {
  const c = await box('.map-canvas');
  const p = { x: c.x + c.w / 2, y: c.y + 40 + (c.h - 300) / 2 };
  for (const [dx, dy] of [[0, 0], [12, 8], [-12, -8], [20, -14]]) {
    await page.mouse.move(p.x + dx, p.y + dy);
    await sleep(400);
    if (await page.$('.map-tip')) return { x: p.x + dx, y: p.y + dy };
  }
  return p;
}

try {
  // 0:00 the question: Amravati selected, 574 EVs per charger
  await go('map?d=maharashtra-amravati', 3500);
  await shot('hook', { focus: await box('.map-sheet .milestone') });

  // O1 integrated chargers: Data page
  await go('data');
  await shot('o1-data', { focus: await box('.data header') });
  await scrollTo('#d-src');
  await shot('o1-sources', { focus: await box('section[aria-labelledby="d-src"]') });
  await scrollTo('#d-api');
  const copyBtn = await page.evaluate(() => { // the copy button on the /api/chargers row
    const li = [...document.querySelectorAll('.api li')].find((l) => l.textContent.includes('/api/chargers'));
    const r = li.querySelector('.copy-url').getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  await page.mouse.click(copyBtn.x, copyBtn.y);
  await sleep(300);
  await shot('o1-api', { focus: await box('section[aria-labelledby="d-api"]'), clicks: [copyBtn] });
  await page.goto(`${BASE}/api/chargers?districtId=maharashtra-pune`, { waitUntil: 'networkidle0' });
  await sleep(500);
  await shot('o1-json', { focus: { x: 0, y: 0, w: 1920, h: 360 } });

  // O2 EVs against chargers: Pune then Amravati on the bivariate map
  await go('map?d=maharashtra-pune', 3500);
  const puneHover = await hoverSelected();
  await page.screenshot({ path: path.join(OUT, 'o2-pune.png') });
  meta.push({ id: 'o2-pune', focus: await box('.map-tip').catch(() => null), clicks: [puneHover] });
  console.log('shot', 'o2-pune');
  await go('map?d=maharashtra-amravati', 3500);
  await shot('o2-amravati', { focus: await box('.map-sheet') });
  await go('method');
  await scrollTo('h3', 'District EVs against RTO registrations');
  await shot('o2-rto', { focus: await box('.method h3, h3', 'District EVs against RTO registrations').then(async (h) => ({ x: h.x - 16, y: h.y - 16, w: 1000, h: 520 })) });

  // O3 gaps: gap-score map, links, satellite, corridors, sites
  await go('map?d=maharashtra-amravati', 3500);
  const gapRadio = await click('.map-layers label', 'Gap score');
  await page.waitForNetworkIdle({ idleTime: 500, timeout: 20000 }).catch(() => {});
  await sleep(800);
  await shot('o3-gap', { focus: await box('.map-sheet'), clicks: [gapRadio] });
  await shot('o3-links', { focus: await box('.map-sheet .map-links') });
  const sat = await click('.map-layers label', 'Satellite');
  await page.waitForNetworkIdle({ idleTime: 800, timeout: 20000 }); // raster tiles are requested only after the click
  await sleep(500);
  await shot('o3-satellite', { focus: await box('.map-canvas'), clicks: [sat] });
  await click('.map-layers label', 'Streets');
  await go('corridors', 1500);
  const nh27 = await click('tbody tr', 'NH 27');
  await shot('o3-corridors', { focus: await box('.corr-grid > :nth-child(2)'), clicks: [nh27] });
  await go('map?d=maharashtra-amravati', 3500);
  const sitesToggle = await click('.map-layers label', 'Candidate sites');
  await page.waitForNetworkIdle({ idleTime: 500, timeout: 20000 }).catch(() => {});
  await sleep(1200);
  await shot('o3-sites', { focus: await box('.map-canvas').then((c) => ({ x: c.x + c.w / 2 - 420, y: c.y + 20, w: 840, h: c.h - 320 })), clicks: [sitesToggle] });

  // O4 2030 need: planner, Amravati, then a slider moved
  await go('planner?d=maharashtra-amravati', 1800);
  await shot('o4-planner', { focus: await box('.plan-out .panel') });
  const adjust = await click('.plan-adjust summary'); // open "Adjust assumptions"
  const sb = await box('.plan-sliders input[type="range"]'); // public charging share, 15% by default
  await page.focus('.plan-sliders input[type="range"]');
  for (let i = 0; i < 5; i++) { await page.keyboard.press('ArrowRight'); await sleep(60); } // 15% to 20%, the top of the sourced range
  await sleep(600);
  await shot('o4-slider', { focus: await box('.plan-grid'), clicks: [adjust, centre(sb)] });
  await go('method');
  await scrollTo('h3', 'Forecast backtest');
  await shot('o4-backtest', { focus: await box('h3', 'Forecast backtest').then((h) => ({ x: h.x - 16, y: h.y - 16, w: 1000, h: 460 })) });

  // O5 planning output
  await go('planner?s=Maharashtra', 1800);
  await scrollTo('.ff');
  await shot('o5-fund', { focus: await box('.ff') });
  await go('insights', 1800);
  await shot('o5-insights', { focus: await box('.ins-kpis') });
  await shot('o5-uptime', { focus: await box('.sc-note') });
  await go('planner?c=pune', 1800);
  await shot('o5-city', { focus: await box('.plan-out .panel') });
  await go('planner?d=maharashtra-amravati', 1800);
  const printBtn = await box('button', 'Print district brief');
  await page.emulateMediaType('print');
  await page.setViewport({ width: 1240, height: 1754 }); // A4 at 150 dpi
  await sleep(600);
  await page.screenshot({ path: path.join(OUT, 'o5-brief.png') });
  meta.push({ id: 'o5-brief', focus: null, clicks: [centre(printBtn)], page: { width: 1240, height: 1754 } });
  console.log('shot', 'o5-brief');
  await page.emulateMediaType(null);
  await page.setViewport({ width: 1920, height: 1080 });

  fs.writeFileSync(path.join(ROOT, 'src', 'shots.json'), JSON.stringify(meta, null, 1));
} finally {
  await browser.close(); // also when a shot fails, or headless Chrome is left running
}
console.log(`${meta.length} shots in ${OUT}`);
