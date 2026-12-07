// Does the /courses listing keep its own artwork when the catalog comes from the
// server instead of the shipped file? The server rows carry `banner` and know
// nothing about `coursesBanner`, so this proves the merge does not drop it.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { chromium } from '@playwright/test';

const here = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(here, '..', '..');
const PORT = 5196;
const WEB = `http://127.0.0.1:${PORT}`;
process.env.CFT_DEV_STACK_PORT = '5016';
process.env.CFT_DEV_STACK_FRONTEND = WEB;

const { startDevStack } = await import('../../../backend/scripts/dev-stack.mjs');
const stack = await startDevStack({ quiet: true });
const vite = spawn(process.execPath, [path.join(webDir, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
  cwd: webDir,
  stdio: ['ignore', 'ignore', 'inherit'],
  env: { ...process.env, CFT_DEV_API_TARGET: stack.apiOrigin },
});
for (let i = 0; i < 40 && !(await fetch(`${WEB}/`).then((r) => r.ok).catch(() => false)); i += 1) await new Promise((r) => setTimeout(r, 500));

const browser = await chromium.launch({ channel: 'msedge' });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
// The prices and banners in the seed match the shipped file, so the only honest
// proof that the page ran the server merge is the response it was built from.
let served = 'none';
page.on('response', async (res) => {
  if (/\/offerings(\?|$)/.test(res.url())) {
    try { served = `${res.status()} ${(await res.json()).data.offerings.length} rows`; } catch { served = `${res.status()} unreadable`; }
  }
});
await page.goto(`${WEB}/courses`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(4000);
console.log('catalog from the server:', served);
const rows = await page.evaluate(() => [...document.querySelectorAll('#programs .cq-show')].map((s) => ({
  title: s.querySelector('.cq-show-title').textContent.trim().slice(0, 32),
  src: s.querySelector('img.cq-art')?.getAttribute('src')?.split('/').pop(),
  w: s.querySelector('img.cq-art')?.getAttribute('width'),
  h: s.querySelector('img.cq-art')?.getAttribute('height'),
})));
for (const r of rows) console.log(`${r.title.padEnd(34)} ${String(r.src).padEnd(34)} ${r.w}x${r.h}`);
// Titles are compared by prefix because the report truncates them for the log.
const want = [
  [/^10-Part Consciousness/, 'accelerator-courses-banner.webp'],
  [/^Spiritual Awakening 1$/, 'sa1-courses-banner.webp'],
];
let bad = 0;
for (const [re, src] of want) {
  const row = rows.find((r) => re.test(r.title));
  if (!row || row.src !== src) { bad += 1; console.log(`FAIL ${re} should be ${src}, got ${row && row.src}`); }
  else console.log(`PASS ${row.title} keeps its own listing art against the server catalog`);
}
for (const r of rows.filter((x) => !want.some(([re]) => re.test(x.title)))) {
  if (/courses-banner/.test(r.src || '')) { bad += 1; console.log(`FAIL ${r.title} picked up listing art it should not have`); }
}
console.log(bad ? `${bad} FAILED` : 'the other three programs still use the plain listing banner');
await browser.close();
vite.kill('SIGTERM');
await stack.stop();
process.exit(bad ? 1 : 0);
