// Proves the library no longer reaches the old WordPress pages: every card link
// is an internal route, the off-site label is gone, the five archive stubs 404
// instead of redirecting anywhere, and a sample of articles still prints its body.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { chromium } from '@playwright/test';

const here = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(here, '..', '..');
const PORT = 5192;
const WEB = `http://127.0.0.1:${PORT}`;
process.env.CFT_DEV_STACK_PORT = '5012';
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
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
let fails = 0;
const ok = (cond, label, detail = '') => {
  if (!cond) fails += 1;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${detail ? `  [${detail}]` : ''}`);
};

// Walk every pager page and collect what each card actually links to.
const seen = new Map();
const offSite = [];
for (let n = 1; n <= 6; n += 1) {
  await page.goto(`${WEB}/blog${n > 1 ? `?page=${n}` : ''}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.bl-card-title, .bl-feat-title', { timeout: 15000 });
  const rows = await page.evaluate(() =>
    [...document.querySelectorAll('.bl-card-title, .bl-feat-title')].map((a) => ({
      text: a.textContent.trim(),
      href: a.getAttribute('href'),
      external: Boolean(a.target) || /^https?:/.test(a.getAttribute('href') || ''),
    })));
  for (const r of rows) seen.set(r.href, r);
  const labels = await page.evaluate(() => document.body.innerText.includes('Read on thecft.ca'));
  if (labels) offSite.push(`page ${n} still prints the off-site label`);
  const count = await page.locator('.bl-count').innerText();
  if (n === 1) console.log(`page 1 readout: ${count.replace(/\s+/g, ' ')}`);
  if (!rows.length) break;
  const hasNext = await page.locator('.bl-page-edge[aria-label="Next page"]').count();
  if (!hasNext) break;
}
console.log(`cards collected across the pager: ${seen.size}`);
ok(offSite.length === 0, 'no "Read on thecft.ca" label anywhere in the library', offSite.join('; '));
ok([...seen.values()].every((r) => !r.external), 'every card title is an internal link');
ok([...seen.keys()].every((h) => h && h.startsWith('/blog/')), 'all hrefs are /blog/ routes', [...seen.keys()].filter((h) => !h || !h.startsWith('/blog/')).join(','));
ok(seen.size === 21, 'the library holds the 21 essays shipped with the site', `found ${seen.size}`);

// The five WordPress stubs are gone from the data, so their URLs are unknown slugs.
for (const slug of ['spiritual-burnout', 'the-art-of-letting-go', 'self-awareness-without-self-judgement',
  'from-stress-to-spiritual-growth-a-practical-roadmap', 'the-daily-spiritual-habits-that-actually-stick']) {
  await page.goto(`${WEB}/blog/${slug}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  const r = await page.evaluate(() => ({
    notFound: /page not found|no longer|doesn.t exist|404/i.test(document.body.innerText.slice(0, 600)),
    wpLinks: [...document.querySelectorAll('a')].filter((a) => /^https?:\/\/(www\.)?thecft\.ca/.test(a.href)).length,
    url: location.pathname,
  }));
  ok(r.notFound && r.wpLinks === 0, `/blog/${slug} is a not-found page with no WordPress link`, JSON.stringify(r));
}

// A sample of the shipped essays still renders its body, since they are all that is left.
const sample = ['/blog/you-dont-have-to-have-everything-figured-out', '/blog/the-moments-that-quietly-change-your-life', '/blog/learning-to-trust-yourself-again'];
for (const href of sample) {
  await page.goto(`${WEB}${href}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.bl-article', { timeout: 15000 });
  await page.waitForFunction(() => (document.querySelector('.bl-article')?.innerText || '').length > 900, null, { timeout: 20000 });
  const r = await page.evaluate(() => ({
    chars: (document.querySelector('.bl-article').innerText || '').length,
    paras: document.querySelectorAll('.bl-article p').length,
    h1: document.querySelector('.bl-post-title')?.textContent || '',
    wpLinks: [...document.querySelectorAll('.bl-article a, .bl-card-title')].filter((a) => /^https?:\/\/(www\.)?thecft\.ca/.test(a.href)).length,
  }));
  ok(r.chars > 900 && r.wpLinks === 0, `${href} prints the full essay, no off-site links`, `${r.chars} chars, ${r.paras} paragraphs, "${r.h1.slice(0, 40)}"`);
}

// Home page rail: same cards, so same rule.
await page.goto(`${WEB}/`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
const home = await page.evaluate(() => {
  const titles = [...document.querySelectorAll('.bl-card-title, .bl-feat-title')];
  return { cards: titles.length, external: titles.filter((a) => /^https?:/.test(a.getAttribute('href') || '') || Boolean(a.target)).length };
});
ok(home.external === 0, 'the home insights rail links nowhere off-site', `${home.cards} cards, ${home.external} external`);

console.log(fails ? `\n${fails} CHECK(S) FAILED` : '\nall checks passed');
await browser.close();
vite.kill('SIGTERM');
await stack.stop();
process.exit(fails ? 1 : 0);
