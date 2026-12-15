import { createRequire } from 'module';
const require = createRequire('/Users/ayux/Coding/Agentx/film/node_modules/');
const { chromium } = require('playwright-core');
const exe = '/Users/ayux/Coding/Agentx/film/node_modules/.remotion/chrome-headless-shell/158.0.8127.2-remotion-v3/mac-arm64/chrome-headless-shell-mac-arm64/chrome-headless-shell';
const b = await chromium.launch({ executablePath: exe, args: ['--use-angle=swiftshader'] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
const go = async (path, file, wait = 3500, after) => { await p.goto('http://localhost:5173' + path); await p.waitForTimeout(wait); if (after) await after(); await p.screenshot({ path: `${file}.png` }); };
await go('/map?d=maharashtra-amravati', 'map', 7000);
await go('/insights?s=Maharashtra&by=epc', 'insights');
await go('/planner?d=maharashtra-amravati', 'planner', 4000);
await go('/corridors?s=Maharashtra&c=nh-53', 'corridors');
await go('/insights?s=Maharashtra&by=epc', 'ask', 2500, async () => {
  await p.locator('.dec-input').fill('What is this page showing?'); await p.keyboard.press('Enter');
  await p.locator('.dec-turn .dec-headline').waitFor({ timeout: 40000 }); await p.waitForTimeout(1200);
});
await b.close(); console.log('ok');
