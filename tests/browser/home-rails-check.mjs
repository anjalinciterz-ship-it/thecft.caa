// The phone pass on the two home rails: the books carousel has to answer to a
// swipe, must stop moving the page when a card is picked, and the program cards
// must stay readable from a phone up to a desktop.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { chromium } from '@playwright/test';

const here = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(here, '..', '..');
const PORT = 5194;
const WEB = `http://127.0.0.1:${PORT}`;
process.env.CFT_DEV_STACK_PORT = '5014';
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
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
let fails = 0;
const ok = (cond, label, detail = '') => {
  if (!cond) fails += 1;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${detail ? `  [${detail}]` : ''}`);
};

const geom = () => page.evaluate(() => {
  const g = (el) => {
    const b = el.getBoundingClientRect();
    return { x: Math.round(b.x), y: Math.round(b.y + scrollY), w: Math.round(b.width), h: Math.round(b.height) };
  };
  return {
    accDir: getComputedStyle(document.querySelector('.cs-acc')).flexDirection,
    accDisp: getComputedStyle(document.querySelector('.cs-acc')).display,
    csCards: [...document.querySelectorAll('.cs-card')].map(g),
    csClip: [...document.querySelectorAll('.cs-title')].map((h) => h.scrollWidth - h.clientWidth),
    csShort: [...document.querySelectorAll('.cs-short')].filter((e) => e.offsetParent !== null).length,
    stage: g(document.querySelector('.bs-stage')),
    bsCards: [...document.querySelectorAll('.bs-card')].map(g),
    touch: getComputedStyle(document.querySelector('.bs-stage')).touchAction,
    belowY: g(document.querySelector('.ts-band')).y,
    activeTab: document.querySelector('.bs-tab.active')?.textContent.trim(),
    centerTitle: document.querySelector('.bs-card.is-center h3')?.textContent.trim(),
  };
});

console.log('\n=== PROGRAMS RAIL, phone to desktop ===');
for (const w of [360, 390, 760, 941, 1024, 1100, 1200, 1280, 1361, 1440, 1600, 1920]) {
  await page.setViewportSize({ width: w, height: 900 });
  await page.goto(`${WEB}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2200);
  const r = await geom();
  const clipped = r.csClip.filter((n) => n > 2).length;
  const stacked = w <= 1360;
  ok(clipped === 0, `${w}px: no program title is cut`, `acc ${r.accDisp}/${r.accDir}, cards ${r.csCards.map((c) => c.w).join('/')}, clip ${r.csClip.map((n) => Math.max(0, n)).join('/')}`);
  ok(r.csShort === (stacked ? 5 : 1), `${w}px: ${stacked ? 'all five cards read as full cards' : 'the accordion keeps one expanded card'}`, `${r.csShort}/5 descriptions visible`);
}

console.log('\n=== BOOKS: the page must not move when a card is picked ===');
for (const w of [360, 390, 500, 760, 1024]) {
  await page.setViewportSize({ width: w, height: 900 });
  await page.goto(`${WEB}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2200);
  const ys = [];
  const hs = [];
  for (let i = 0; i < 3; i += 1) {
    await page.evaluate((idx) => document.querySelectorAll('.bs-tabs .bs-tab')[idx].click(), i);
    await page.waitForTimeout(900);
    const r = await geom();
    ys.push(r.belowY);
    hs.push(r.stage.h);
  }
  ok(new Set(ys).size === 1 && new Set(hs).size === 1, `${w}px: stage height and the section below stay put`, `stage ${hs.join('/')}px, next band at ${ys.join('/')}`);
}

console.log('\n=== BOOKS: swipe ===');
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${WEB}/`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
const startState = await geom();
ok(startState.touch === 'pan-y', 'the stage leaves vertical scrolling to the browser', `touch-action ${startState.touch}`);

const restTransform = await page.evaluate(() => getComputedStyle(document.querySelector('.bs-card.is-center')).transform);
/* mouse coordinates are viewport-relative, and the carousel sits far down the
   page, so it is scrolled into view first. Without this the drag is synthesised
   over the hero and the stage never sees a pointer event. */
async function grabBox() {
  await page.locator('.bs-stage').scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  const b = await page.locator('.bs-stage').boundingBox();
  return { cx: b.x + b.width / 2, cy: Math.min(Math.max(b.y + b.height / 2, 40), 800), b };
}
const { cx: stageX, cy } = await grabBox();

const dragBy = async (dx, steps = 8) => {
  await page.mouse.move(stageX, cy);
  await page.mouse.down();
  for (let s = 1; s <= steps; s += 1) {
    await page.mouse.move(stageX + (dx * s) / steps, cy);
    await page.waitForTimeout(20);
  }
  const mid = await page.evaluate(() => ({
    t: getComputedStyle(document.querySelector('.bs-card.is-center')).transform,
    dragging: document.querySelector('.bs-stage').classList.contains('is-dragging'),
  }));
  await page.mouse.up();
  await page.waitForTimeout(1100);
  return mid;
};

// Leftward swipe = next book.
const midDrag = await dragBy(-160);
const afterLeft = await geom();
ok(afterLeft.centerTitle !== startState.centerTitle, 'swiping left opens the next book', `"${startState.centerTitle}" -> "${afterLeft.centerTitle}"`);
ok(afterLeft.activeTab === afterLeft.centerTitle, 'the name tabs follow the swipe', `tab "${afterLeft.activeTab}"`);
ok(midDrag.dragging && midDrag.t !== restTransform, 'the row follows the finger during the drag', `transform ${midDrag.t.slice(0, 40)} at rest ${restTransform.slice(0, 40)}`);

// Rightward swipe back.
await dragBy(160);
const afterRight = await geom();
ok(afterRight.centerTitle === startState.centerTitle, 'swiping right returns to the previous book', `"${afterLeft.centerTitle}" -> "${afterRight.centerTitle}"`);

// A short drag is a tap in progress, not a swipe: the row has to spring back.
await dragBy(-14, 2);
const afterNudge = await geom();
ok(afterNudge.centerTitle === startState.centerTitle, 'a 14px drag does not change the book', `"${afterNudge.centerTitle}"`);

// Dragging the row must not move the page up or down.
const scrollY = await page.evaluate(() => scrollY);
await dragBy(-200);
const scrollYAfter = await page.evaluate(() => scrollY);
ok(scrollYAfter === scrollY, 'the swipe does not scroll the page', `${scrollY} -> ${scrollYAfter}`);

// After a swipe, a real tap on a peeking neighbour still selects it. The tap is
// placed inside the visible sliver of that card, which is all a phone shows.
const beforePeek = await geom();
const peek = await page.evaluate(() => {
  const c = document.querySelector('.bs-card:not(.is-center)');
  const b = c.getBoundingClientRect();
  return { x: b.x, y: b.y, w: b.width, h: b.height, title: c.querySelector('h3').textContent.trim() };
});
const tapX = peek.x > 4 ? Math.min(peek.x + 10, 386) : Math.max(4, Math.min(peek.x + peek.w - 10, 386));
const tapY = Math.min(Math.max(peek.y + peek.h / 2, 40), 800);
await page.mouse.click(tapX, tapY);
await page.waitForTimeout(900);
const afterPeek = await geom();
ok(afterPeek.centerTitle !== beforePeek.centerTitle, 'tapping a peeking card brings it to centre', `"${beforePeek.centerTitle}" -> "${afterPeek.centerTitle}" at ${tapX},${tapY}`);

console.log(fails ? `\n${fails} CHECK(S) FAILED` : '\nall checks passed');
await page.screenshot({ path: path.join(here, 'shots', 'rails-390-after.png') });
await browser.close();
vite.kill('SIGTERM');
await stack.stop();
process.exit(fails ? 1 : 0);
