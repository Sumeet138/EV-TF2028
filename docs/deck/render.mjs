import { createRequire } from 'module';
const require = createRequire('/Users/ayux/Coding/Agentx/film/node_modules/');
const { chromium } = require('playwright-core');
const exe = '/Users/ayux/Coding/Agentx/film/node_modules/.remotion/chrome-headless-shell/158.0.8127.2-remotion-v3/mac-arm64/chrome-headless-shell-mac-arm64/chrome-headless-shell';
const b = await chromium.launch({ executablePath: exe });
const p = await b.newPage({ viewport: { width: 1440, height: 810 } });
await p.goto('file://' + process.cwd() + '/deck.html', { waitUntil: 'networkidle' });
await p.evaluate(() => document.fonts.ready);
console.log('poppins', await p.evaluate(() => document.fonts.check('700 20px Poppins')));
const n = await p.locator('section.s').count();
for (let i = 0; i < n; i++) { await p.locator('section.s').nth(i).screenshot({ path: `prev-${String(i + 1).padStart(2, '0')}.png` }); }
const over = await p.evaluate(() => [...document.querySelectorAll('section.s')].map((s, i) => { const r = s.getBoundingClientRect(); const bad = [...s.querySelectorAll('*')].filter((e) => { const q = e.getBoundingClientRect(); return q.bottom > r.bottom - 2 && !e.closest('.tiles') && e.tagName !== 'path' && !e.classList.contains('foot'); }).length; const foot = s.querySelector('.foot'); const content = [...s.children].filter((c) => !c.classList.contains('foot')); const lowest = Math.max(...content.map((c) => c.getBoundingClientRect().bottom)) - r.top; return { i: i + 1, bad, lowest: Math.round(lowest), footTop: foot ? Math.round(foot.getBoundingClientRect().top - r.top) : null }; }));
console.log(JSON.stringify(over));
await p.pdf({ path: 'deck.pdf', width: '1440px', height: '810px', printBackground: true });
await b.close();
