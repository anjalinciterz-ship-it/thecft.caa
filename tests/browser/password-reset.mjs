// Password recovery the way a member meets it: the link on /login, the page that
// asks for an address, the link the stack mails, the page that spends it, the new
// password, and the other device that stops being signed in.
// Run with: node tests/browser/password-reset.mjs   (from the cft-frontend directory)
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { chromium } from '@playwright/test';

const here = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(here, '..', '..');
const shots = path.join(here, 'shots');
const WEB_PORT = Number(process.env.CFT_RESET_WEB_PORT || 5184);
const WEB = `http://127.0.0.1:${WEB_PORT}`;
process.env.CFT_DEV_STACK_PORT = String(process.env.CFT_RESET_API_PORT || 5004);
process.env.CFT_DEV_STACK_FRONTEND = WEB;

const { startDevStack, funnelUser } = await import('../../../backend/scripts/dev-stack.mjs');

const results = [];
const check = (name, pass, detail = '') => {
  results.push({ name, pass: Boolean(pass), detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail.slice(0, 180)}` : ''}`);
};

await mkdir(shots, { recursive: true });
const stack = await startDevStack({ quiet: true });
const api = stack.apiOrigin;

// No mailbox in this stack, so the mailed link is read from the terminal line the
// service prints, exactly as a person would, and kept out of the report.
const issuedLinks = [];
const printLine = console.log.bind(console);
console.log = (...args) => {
  const line = args.map(String).join(' ');
  const url = /\[reset:dev\] password link for (\S+): (\S+)/.exec(line);
  if (!url) printLine(...args);
  else issuedLinks.push({ email: url[1], url: url[2] });
};
const lastLinkFor = (email) => [...issuedLinks].reverse().find((entry) => entry.email === email)?.url || '';

const vite = spawn(process.execPath, [path.join(webDir, 'node_modules', 'vite', 'bin', 'vite.js'), '--host', '127.0.0.1', '--port', String(WEB_PORT), '--strictPort'], {
  cwd: webDir,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, CFT_DEV_API_TARGET: api }
});
let viteLog = '';
vite.stdout.on('data', (b) => { viteLog += b.toString(); });
vite.stderr.on('data', (b) => { viteLog += b.toString(); });
let viteReady = false;
for (let attempt = 0; attempt < 60; attempt += 1) {
  viteReady = await fetch(WEB).then((r) => r.ok).catch(() => false);
  if (viteReady) break;
  await new Promise((resolve) => setTimeout(resolve, 500));
}
if (!viteReady) {
  printLine(`FAIL  dev server answered on ${WEB} — ${viteLog.slice(-400)}`);
  vite.kill('SIGTERM');
  await stack.stop();
  process.exit(1);
}

const consoleErrors = [];
const watch = (target) => {
  target.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  target.on('pageerror', (error) => consoleErrors.push(String(error.message)));
};
const browser = await chromium.launch({ channel: 'msedge' });
const newPage = async (viewport = { width: 1440, height: 900 }) => {
  const context = await browser.newContext({ viewport });
  const target = await context.newPage();
  watch(target);
  return { context, target };
};
const shot = (name, target = page) => target.screenshot({ path: path.join(shots, `${name}.png`) }).catch(() => {});

// /auth answers 40 requests a minute per address and a page load costs two, so a
// run that covers this much ground waits for headroom instead of failing on a 429.
const remainingAuth = (res) => {
  const draft6 = Number(String(res.headers.get('ratelimit') || '').match(/remaining=(\d+)/)?.[1]);
  return Number.isFinite(draft6) ? draft6 : Number(res.headers.get('x-ratelimit-remaining'));
};
const waitForAuthHeadroom = async (want = 12) => {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const res = await fetch(`${api}/api/v1/auth/status`).catch(() => null);
    if (res?.ok && remainingAuth(res) >= want) return true;
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  return false;
};

const student = funnelUser.student.email;
const OLD_PASSWORD = funnelUser.student.password;
const NEW_PASSWORD = 'Recovered-Browser-Password-98!';
let page = null;
let context = null;

try {
  // ---- the way in ----
  ({ context, target: page } = await newPage());
  await page.goto(`${WEB}/login`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Password', exact: true }).click();
  const forgot = page.getByRole('link', { name: 'Forgot password?' });
  check('the password tab offers a way back in', await forgot.isVisible());
  await forgot.click();
  check('it leads to a real page, not a mail link', await page.waitForURL(/\/forgot-password$/, { timeout: 10000 }).then(() => true).catch(() => false), page.url());
  check('the page asks for the address only', await page.locator('#au-email').isVisible() && await page.locator('#au-password, #otp-code').count() === 0);
  const promise = (await page.locator('.au-note').innerText()).replace(/\s+/g, ' ');
  check('it promises single use and a sign-out elsewhere', /single-use/i.test(promise) && /signs out every other device/i.test(promise), promise);
  check('the header and footer are absent on the recovery page', await page.locator('.site-header, .site-footer').count() === 0);
  await shot('90-forgot-password');

  // ---- asking for a link, for an address nobody owns ----
  await page.locator('#au-email').fill('nobody.here@verify.test');
  await page.getByRole('button', { name: /Email me a reset link/i }).click();
  const unknownNote = page.locator('.au-note', { hasText: /Check your inbox/i });
  check('an unknown address is answered the same way', await unknownNote.waitFor({ timeout: 15000 }).then(() => true).catch(() => false));
  check('and no error is shown', await page.locator('.au-err').count() === 0);
  check('the page declines to say who is registered', /do not confirm whether an address has an account/i.test((await page.locator('.au-ok').innerText()).replace(/\s+/g, ' ')));
  check('nothing was mailed for it', !lastLinkFor('nobody.here@verify.test'));
  await shot('91-forgot-unknown-address');

  // ---- a second device, signed in before the recovery ----
  await waitForAuthHeadroom();
  const second = await newPage();
  await second.target.goto(`${WEB}/login`, { waitUntil: 'networkidle' });
  await second.target.getByRole('button', { name: 'Password', exact: true }).click();
  await second.target.fill('#au-identifier', student);
  await second.target.fill('#au-password', OLD_PASSWORD);
  await second.target.getByRole('button', { name: /^Sign In$/i }).first().click();
  check('the second device signs in with the old password', await second.target.waitForURL(/\/dashboard/, { timeout: 15000 }).then(() => true).catch(() => false), second.target.url());

  // ---- asking for a link, for the real member ----
  await waitForAuthHeadroom();
  await page.goto(`${WEB}/forgot-password`, { waitUntil: 'networkidle' });
  await page.locator('#au-email').fill(student);
  await page.getByRole('button', { name: /Email me a reset link/i }).click();
  check('the member gets the same answer', await page.locator('.au-note', { hasText: /Check your inbox/i }).waitFor({ timeout: 15000 }).then(() => true).catch(() => false));
  const memberLink = lastLinkFor(student);
  check('the stack issued a link for the member', Boolean(memberLink), memberLink.slice(0, 70));
  check('the link goes to the reset page with a token', /\/reset-password\?token=[\w-]{20,}$/.test(memberLink));
  const { EmailMessage } = await import('../../../backend/src/models/index.js');
  const mailRow = await EmailMessage.findOne({ template: 'password_reset', to: student }).lean();
  check('the mailed body is redacted after delivery', mailRow?.status === 'skipped' && !mailRow.html, `${mailRow?.template}/${mailRow?.status}`);
  await shot('92-forgot-member-address');

  // ---- opening the link ----
  await page.goto(memberLink, { waitUntil: 'networkidle' });
  check('the link opens the new-password form', await page.locator('#au-password').isVisible());
  check('it says the link proves who you are', /works only once/i.test((await page.locator('.au-card').innerText()).replace(/\s+/g, ' ')));
  await shot('93-reset-form');

  // ---- an incomplete link and a junk one ----
  await waitForAuthHeadroom();
  await page.goto(`${WEB}/reset-password`, { waitUntil: 'networkidle' });
  check('a link with no token says so', await page.getByText(/This link is incomplete/i).isVisible());
  await page.goto(`${WEB}/reset-password?token=not_a_real_token_at_all_abcdefghijkl`, { waitUntil: 'networkidle' });
  await page.fill('#au-password', 'Another-Browser-Password-77!');
  await page.fill('#au-confirm', 'Another-Browser-Password-77!');
  await page.getByRole('button', { name: /Save new password/i }).click();
  check('a junk token is refused, not ignored', await page.locator('.au-err', { hasText: /no longer works|could not update/i }).waitFor({ timeout: 12000 }).then(() => true).catch(() => false), (await page.locator('.au-err').innerText().catch(() => '')));
  await shot('94-reset-junk-token');

  // ---- mismatched confirmation ----
  await page.goto(memberLink, { waitUntil: 'networkidle' });
  await page.fill('#au-password', NEW_PASSWORD);
  await page.fill('#au-confirm', `${NEW_PASSWORD}-different`);
  await page.getByRole('button', { name: /Save new password/i }).click();
  check('the two boxes have to agree', await page.locator('.au-err', { hasText: /Passwords do not match/i }).isVisible());

  // ---- the real reset ----
  await waitForAuthHeadroom();
  await page.fill('#au-confirm', NEW_PASSWORD);
  await page.getByRole('button', { name: /Save new password/i }).click();
  check('the new password is saved', await page.getByRole('heading', { name: 'Password updated' }).waitFor({ timeout: 15000 }).then(() => true).catch(() => false), page.url());
  check('the spent token leaves the address bar', !/token=/.test(page.url()), page.url());
  const done = (await page.locator('.au-note').innerText()).replace(/\s+/g, ' ');
  check('it confirms by mail as well', /emailed you a confirmation/i.test(done), done);
  check('and sends the member to sign in', await page.getByRole('link', { name: /Go to sign in/i }).isVisible());
  await shot('95-reset-done');

  // ---- the link is spent ----
  await page.goto(memberLink, { waitUntil: 'networkidle' });
  await page.fill('#au-password', 'Third-Browser-Password-33!');
  await page.fill('#au-confirm', 'Third-Browser-Password-33!');
  await page.getByRole('button', { name: /Save new password/i }).click();
  check('the same link cannot be used twice', await page.locator('.au-err', { hasText: /no longer works/i }).waitFor({ timeout: 12000 }).then(() => true).catch(() => false));
  await shot('96-reset-spent');

  // ---- the other device is gone ----
  await second.target.goto(`${WEB}/dashboard`, { waitUntil: 'networkidle' });
  check('the device that never touched the link is signed out', await second.target.waitForURL(/\/login/, { timeout: 15000 }).then(() => true).catch(() => false), second.target.url());
  await second.context.close();

  // ---- the passwords ----
  await waitForAuthHeadroom();
  const fresh = await newPage();
  await fresh.target.goto(`${WEB}/login`, { waitUntil: 'networkidle' });
  await fresh.target.getByRole('button', { name: 'Password', exact: true }).click();
  await fresh.target.fill('#au-identifier', student);
  await fresh.target.fill('#au-password', OLD_PASSWORD);
  await fresh.target.getByRole('button', { name: /^Sign In$/i }).first().click();
  check('the old password no longer opens the door', await fresh.target.locator('.au-err', { hasText: /do not match/i }).waitFor({ timeout: 12000 }).then(() => true).catch(() => false), fresh.target.url());
  await shot('97-old-password-rejected', fresh.target);

  await fresh.target.fill('#au-password', NEW_PASSWORD);
  await fresh.target.getByRole('button', { name: /^Sign In$/i }).first().click();
  check('the new password signs the member in', await fresh.target.waitForURL(/\/dashboard/, { timeout: 15000 }).then(() => true).catch(() => false), fresh.target.url());
  await shot('98-new-password-signed-in', fresh.target);
  await fresh.context.close();

  // ---- a phone ----
  await waitForAuthHeadroom();
  const mobile = await newPage({ width: 390, height: 844 });
  await mobile.target.goto(`${WEB}/forgot-password`, { waitUntil: 'networkidle' });
  const metrics = await mobile.target.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    fieldWidth: Math.round(document.querySelector('.au-input').getBoundingClientRect().width),
    buttonHeight: Math.round(document.querySelector('.au-submit').getBoundingClientRect().height)
  }));
  check('the recovery page fits a phone', metrics.overflow <= 0, `scrollWidth +${metrics.overflow}`);
  check('the address field keeps its width', metrics.fieldWidth > 240, `${metrics.fieldWidth}px`);
  check('the submit stays a real tap target', metrics.buttonHeight >= 44, `${metrics.buttonHeight}px`);
  await shot('99-forgot-390', mobile.target);
  await mobile.context.close();
} catch (error) {
  check('the password-reset run completed without a crash', false, String(error?.message || error).replace(/\s+/g, ' ').slice(0, 700));
  await shot('99-failure');
} finally {
  const noise = consoleErrors.filter((line) => !/favicon|Download the React DevTools|playerjs|mediadelivery|net::ERR|Failed to load resource/i.test(line));
  check('no unexpected console errors', noise.length === 0, noise.slice(0, 3).join(' || '));
  await browser.close();
  vite.kill('SIGTERM');
  await stack.stop();
  const passed = results.filter((r) => r.pass).length;
  console.log(`\n${passed}/${results.length} password-reset checks passed`);
  if (passed !== results.length) console.log(viteLog.slice(-1200));
  process.exit(passed === results.length ? 0 : 1);
}
