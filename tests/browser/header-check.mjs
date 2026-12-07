// Header geometry and the Log Out move, measured on the built bundle rather than
// assumed. Signs in, then reads the top bar at every width where the layout changes
// and checks the drawer actually carries the control where the bar no longer does.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { chromium } from '@playwright/test';

const here = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(here, '..', '..');
const PORT = 5190;
const WEB = `http://127.0.0.1:${PORT}`;
process.env.CFT_DEV_STACK_PORT = '5010';
process.env.CFT_DEV_STACK_FRONTEND = WEB;

const { startDevStack, funnelUser } = await import('../../../backend/scripts/dev-stack.mjs');
const stack = await startDevStack({ quiet: true });
const vite = spawn(process.execPath, [path.join(webDir, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
  cwd: webDir,
  stdio: ['ignore', 'ignore', 'inherit'],
  env: { ...process.env, CFT_DEV_API_TARGET: stack.apiOrigin },
});
for (let i = 0; i < 40 && !(await fetch(`${WEB}/`).then((r) => r.ok).catch(() => false)); i += 1) await new Promise((r) => setTimeout(r, 500));

const browser = await chromium.launch({ channel: 'msedge' });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
await page.goto(`${WEB}/login`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.getByRole('button', { name: 'Password' }).click();
await page.locator('#au-identifier').fill(funnelUser.student.email);
await page.locator('#au-password').fill(funnelUser.student.password);
await page.getByRole('button', { name: 'Sign In' }).click();
await page.waitForURL(/\/dashboard/, { timeout: 30000 });
console.log('signed in as student');

const box = async (sel) => page.evaluate((s) => {
  const el = document.querySelector(s);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  return { x: Math.round(r.x), right: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height), shown: cs.display !== 'none' && r.width > 0 };
}, sel);

for (const [w, h] of [[1440, 900], [1080, 900], [834, 1112], [768, 1024], [414, 896], [390, 844], [360, 780]]) {
  await page.setViewportSize({ width: w, height: h });
  await page.goto(`${WEB}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(700);
  const brand = await box('.brand');
  const pill = await box('.user-pill');
  const bar = await box('.nav-actions .header-logout');
  const toggle = await box('.nav-toggle');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const clash = brand && pill ? pill.x - brand.right : null;
  if (w === 390 || w === 360) await page.screenshot({ path: path.join(here, 'shots', `header-${w}-signed-in.png`) });
  console.log(`${w}px  brand ${brand?.w}px ends ${brand?.right}  pill starts ${pill?.x} (gap ${clash})  bar LogOut ${bar?.shown ? 'shown' : 'hidden'}  toggle ${toggle?.shown ? 'shown' : 'hidden'}  overflow ${overflow}px`);
}

// The drawer has to carry the control wherever the bar dropped it.
for (const w of [390, 834, 1440]) {
  await page.setViewportSize({ width: w, height: 900 });
  await page.goto(`${WEB}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(500);
  if (w <= 1080) {
    await page.locator('.nav-toggle').click();
    await page.waitForSelector('#navLinks.open', { timeout: 4000 });
  }
  const item = page.locator('.nav-logout');
  const shown = await item.isVisible().catch(() => false);
  const geo = shown ? await box('.nav-logout') : null;
  const links = await page.locator('#navLinks a').count();
  console.log(`${w}px drawer Log Out: ${shown ? `visible, ${geo.h}px tall, label "${(await item.textContent()).trim()}", after ${links} nav links` : 'not rendered/hidden'}`);
  if (w === 390) await page.screenshot({ path: path.join(here, 'shots', 'header-390-drawer-open.png') });
}

// Last, because it ends the session the checks above need.
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${WEB}/`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(500);
await page.locator('.nav-toggle').click();
await page.waitForSelector('#navLinks.open', { timeout: 4000 });
await page.locator('.nav-logout').click();
const gone = await page.waitForSelector('.user-pill', { state: 'hidden', timeout: 10000 }).then(() => true).catch(() => false);
await page.waitForTimeout(1200);
const still = await page.evaluate(() => ({ url: location.pathname, pill: Boolean(document.querySelector('.user-pill')), login: Boolean(document.querySelector('.btn-gold')) }));
console.log(`after tapping Log Out in the drawer: pill hidden ${gone}, ${JSON.stringify(still)}`);
await page.goto(`${WEB}/`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(600);
await page.screenshot({ path: path.join(here, 'shots', 'header-390-signed-out.png') });

await browser.close();
vite.kill('SIGTERM');
await stack.stop();
