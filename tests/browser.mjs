/**
 * Browser test of the built site: the published frames, reading ECMWF directly when they are missing, and the made-up sea
 * when nothing can be reached. Needs "npm run data" and "npm run build" first, and Chrome.
 * Usage: node tests/browser.mjs [folder for pictures]   (SITE=<address> tests a published site instead of dist/)
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const out = process.argv[2] ?? 'test-results';
mkdirSync(out, { recursive: true });
const server = process.env.SITE ? null : await preview({ preview: { port: 4401 }, logLevel: 'error' });
const SITE = process.env.SITE ?? 'http://localhost:4401/hexathon2022/';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio'] });
let failed = 0;
const check = (name, ok, more = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${more ? `: ${more}` : ''}`);
};
const text = (p, s) => p.locator(s).innerText();
const state = (p) => p.evaluate(() => { const g = document.querySelector('canvas').hexGlobe; return { step: g.stepNo, crowd: g.stats.crowd, cells: g.stats.cells }; });

async function open(size, routes = async () => {}) {
  const context = await browser.newContext({ viewport: size });
  const page = await context.newPage();
  const errors = [], asked = [];
  page.on('pageerror', (e) => errors.push(e.message));
  context.on('request', (r) => asked.push(r.url()));
  await routes(context);
  await page.goto(SITE);
  await page.waitForSelector('.globe.lit', { timeout: 45000 });
  return { page, errors, asked, close: () => context.close() };
}

async function published() {
  const { page: p, errors, asked, close } = await open({ width: 1440, height: 900 });
  check('published: opens at now', (await text(p, '.when span')) === 'now', await text(p, '.when output'));
  check('published: names the forecast', /^ECMWF forecast of \w+ \d+ \w+, \d\d:00 UTC$/.test(await text(p, '.status')), await text(p, '.status'));
  const start = (await state(p)).step;
  await p.click('.speed button >> nth=2');
  await p.waitForFunction((s) => document.querySelector('canvas').hexGlobe.stepNo >= s + 2, start, { timeout: 15000 });
  check('published: Play moves on through the forecast', true);
  await p.click('.play');
  const held = (await state(p)).step;
  await p.waitForTimeout(2500);
  check('published: Pause holds the moment', (await state(p)).step === held);
  for (const s of [0, 80]) {
    await p.locator('.line input').fill(String(s));
    await p.waitForFunction((v) => document.querySelector('canvas').hexGlobe.stepNo === v, s, { timeout: 15000 });
    check(`published: slider to ${s ? 'the end' : 'the start'}`, true, `${await text(p, '.when output')}, ${await text(p, '.when span')}`);
  }
  await p.click('.keys .gb >> nth=1');
  await p.waitForFunction((v) => document.querySelector('canvas').hexGlobe.stepNo === v, start, { timeout: 15000 });
  check('published: Now goes back to now', (await text(p, '.when span')) === 'now');
  const box = await p.locator('canvas').boundingBox();
  await p.mouse.click(box.x + box.width * 0.735, box.y + box.height * 0.48);
  check('published: a hexagon reads its waves', /^Waves of \d+\.\d m, \d+ seconds apart, coming from the/.test(await text(p, '.say')), await text(p, '.say'));
  const lon = () => p.evaluate(() => document.querySelector('canvas').hexGlobe.view.lon);
  const l0 = await lon();
  await p.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.5);
  await p.mouse.down();
  await p.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5, { steps: 5 });
  await p.mouse.up();
  check('published: dragging turns the globe', (await lon()) > l0 + 5);
  for (let i = 0; i < 5; i++) await p.click(`.sw1 >> nth=${i}`);
  await p.waitForTimeout(1500);
  check('published: no list of surfaces cut off', (await state(p)).crowd === 0);
  const other = asked.filter((u) => new URL(u).origin !== new URL(SITE).origin);
  check('published: nothing is asked from other servers', !other.length, other.slice(0, 2).join(' '));
  check('published: no errors', !errors.length, errors.join('; '));
  await close();
}

async function phone() {
  const { page: p, errors, close } = await open({ width: 360, height: 780 });
  const wide = await p.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); }).map((e) => e.className || e.tagName));
  check('phone: nothing sticks out at 360 px', !wide.length, wide.join(', '));
  check('phone: no errors', !errors.length, errors.join('; '));
  await p.waitForTimeout(1000);
  await p.screenshot({ path: `${out}/phone.png`, fullPage: true });
  await close();
}

async function direct() {
  const { page: p, errors, asked, close } = await open({ width: 1280, height: 860 }, (c) => c.route('**/data/**', (r) => (r.request().url().startsWith(SITE) ? r.fulfill({ status: 404 }) : r.continue())));
  check('direct: reads ECMWF itself when the files are missing', (await text(p, '.status')).includes('read straight from ECMWF'), await text(p, '.status'));
  check('direct: asks the cloud copy of ECMWF’s data', asked.some((u) => u.includes('ecmwf')));
  await p.locator('.line input').fill('10');
  await p.waitForFunction(() => document.querySelector('canvas').hexGlobe.stepNo === 10, null, { timeout: 30000 });
  check('direct: goes back in time', true, await text(p, '.when span'));
  check('direct: no errors', !errors.length, errors.join('; '));
  await close();
}

async function nothing() {
  const { page: p, close } = await open({ width: 1280, height: 860 }, (c) => c.route(/\/data\/|ecmwf/, (r) => (r.request().url().includes('/assets/') ? r.continue() : r.abort())));
  check('nothing reachable: says that the storms are made up', (await text(p, '.status')).includes('made up'), await text(p, '.status'));
  check('nothing reachable: shows no date', /^Day \d/.test(await text(p, '.when output')), await text(p, '.when output'));
  await close();
}

async function oneMissing() {
  // One moment fails everywhere: the globe keeps the old one, says so, and works again afterwards.
  let bad = true;
  const { page: p, close } = await open({ width: 1280, height: 860 }, (c) => c.route(/\/data\/\d+\.bin|ecmwf.*(index|grib2)/, (r) => (bad === 'on' ? r.abort() : r.continue())));
  await p.click('.play');
  bad = 'on';
  await p.locator('.line input').fill('70');
  await p.waitForFunction(() => document.querySelector('.say').innerText.includes('did not load'), null, { timeout: 20000 });
  check('one missing: says that it did not load', true);
  bad = false;
  await p.locator('.line input').fill('71');
  await p.waitForFunction(() => document.querySelector('canvas').hexGlobe.stepNo === 71, null, { timeout: 20000 });
  check('one missing: the next one works', true);
  await close();
}

/** Bottom of the panel's open half and top of the time controls. */
const fits = (p) => p.evaluate(() => [Math.max(...[...document.querySelectorAll('.gw > div')].map((e) => e.getBoundingClientRect().bottom)), document.querySelector('.dock').getBoundingClientRect().top]);

async function controls() {
  const { page: p, errors, close } = await open({ width: 1366, height: 700 });
  const globe = (f) => p.evaluate(`(${f})(document.querySelector('canvas').hexGlobe)`);
  const dock = await p.locator('.dock').boundingBox();
  check('controls: time controls are on the first screen', dock.y > 0 && dock.y + dock.height <= 700, `${Math.round(dock.y)} to ${Math.round(dock.y + dock.height)} of 700`);
  await p.click('.sw1 >> nth=4');
  let [end, top] = await fits(p);
  check('controls: Layers ends above them', end <= top, `${Math.round(end)} and ${Math.round(top)}`);
  await p.click('.tabs button >> nth=1');
  [end, top] = await fits(p);
  check('controls: View ends above them', end <= top, `${Math.round(end)} and ${Math.round(top)}`);
  const seen = () => p.evaluate(() => +getComputedStyle(document.querySelector('.dock')).opacity);
  await p.waitForFunction(() => +getComputedStyle(document.querySelector('.dock')).opacity < 0.62, null, { timeout: 9000 });
  await p.hover('.dock');
  await p.waitForTimeout(400);
  check('controls: they fade when left alone and come back under the mouse', (await seen()) === 1);

  await p.click('.fold');
  const small = await p.locator('.dock').boundingBox();
  check('controls: the arrow folds them into a small button at the bottom', small.height < 60 && small.width < 420 && small.y > 620, `${Math.round(small.width)} x ${Math.round(small.height)}, ${await text(p, '.fold')}`);
  check('controls: folded, the play button cannot be reached', !(await p.locator('.play').isVisible()));
  await p.keyboard.press('Enter');
  check('controls: and opens them again, by keyboard too', await p.locator('.play').isVisible());

  await p.click('.play');
  const c = await p.locator('canvas').boundingBox();
  const pick = () => p.mouse.click(c.x + c.width * 0.72, c.y + c.height * 0.45);
  await pick();
  check('selection: one hexagon has the ring', (await globe('(g) => g.marks.length')) === 1 && (await p.locator('.x').count()) === 1);
  await p.locator('.line input').fill('60');
  await p.waitForFunction(() => document.querySelector('canvas').hexGlobe.stepNo === 60, null, { timeout: 15000 });
  check('selection: stays when time moves on', (await globe('(g) => g.marks.length')) >= 1, await text(p, '.say'));
  await p.click('.x');
  check('selection: the x takes it away', (await globe('(g) => g.marks.length')) === 0 && (await p.locator('.x').count()) === 0);
  await pick();
  await p.keyboard.press('Escape');
  check('selection: Escape does too', (await globe('(g) => g.marks.length')) === 0);

  await p.click('.places .chip >> nth=3');
  await p.waitForTimeout(1900);
  const v = await globe('(g) => ({ ...g.view })');
  check('view: goes to Portugal', Math.abs(v.lon + 13) < 0.1 && Math.abs(v.lat - 40) < 0.1 && v.zoom > 3, JSON.stringify(v));
  for (const name of ['Rocking boats', 'Triangles', 'Hexagons', 'Pistons']) {
    await p.click(`.vw >> text="${name}"`);
    await p.waitForTimeout(1100);
    if (name === 'Triangles') check('view: the texts name the triangles', (await text(p, '.say')) === 'Pick any triangle to read its waves.', await text(p, '.say'));
  }
  check('view: shapes and movements, no list cut off', (await state(p)).crowd === 0);
  await p.click('.hide');
  await p.waitForTimeout(900);
  check('view: without the panel the globe stands in the middle', Math.abs((await globe('(g) => g.view.cx'))) < 0.01 && !(await p.locator('.h1').isVisible()));
  await p.click('.back');
  check('view: the panel comes back', await p.locator('.h1').isVisible());
  check('controls: no errors', !errors.length, errors.join('; '));
  await close();
}

async function pinch() {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const p = await context.newPage();
  await p.goto(SITE);
  await p.waitForSelector('.globe.lit', { timeout: 45000 });
  const zoom = () => p.evaluate(() => document.querySelector('canvas').hexGlobe.view.zoom);
  const z0 = await zoom(), cdp = await context.newCDPSession(p);
  const touch = (type, d) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: d ? [{ x: 195 - d, y: 480, id: 1 }, { x: 195 + d, y: 480, id: 2 }] : [] });
  await touch('touchStart', 30);
  for (let d = 35; d <= 80; d += 5) await touch('touchMove', d);
  await touch('touchEnd');
  await p.waitForTimeout(400);
  check('phone: two fingers zoom', (await zoom()) > z0 * 1.8, `${z0.toFixed(2)} to ${(await zoom()).toFixed(2)}`);
  const d = await p.locator('.dock').boundingBox();
  check('phone: time controls are on the first screen', d.y + d.height <= 844);
  await p.touchscreen.tap(195, 480);
  await p.waitForTimeout(300);
  check('phone: a tap selects', (await p.locator('.x').count()) === 1, await text(p, '.say'));
  await context.close();
}

const parts = [controls, pinch, published, phone, direct, nothing, oneMissing];
await Promise.all(parts.map((f) => f().catch((e) => check(f.name, false, e.message.split('\n')[0]))));
await browser.close();
await server?.close();
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
