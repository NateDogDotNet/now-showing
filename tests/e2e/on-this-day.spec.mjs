// Titles released on today's date (2.6, phase `on-this-day`): rows G1, G5, G7, G8 and G9 in the browser. Cases 1 to 6.
//
// No assertion depends on real elapsed time: the page's clock starts on the day of the case and, once paused, moves only when the case runs it; every
// wait is for a state, and the real-time bounds are only there so that a failing case ends. Crossfades are off (crossfadeMs 0). Each case has its own mock Plex
// (serveArgs: []), and the page's Math.random is fixed, so the ordinary draw is known.

import assert from 'node:assert/strict';
import { withApp } from './lib.mjs';

const cases = [];
const dCase = (name, day, settings, fn) => cases.push({ name, opts: { serveArgs: [], viewport: { width: 1080, height: 1920 }, clock: { time: new Date(day) }, settings: seed(settings) }, fn });
const check = (name) => console.log(`  ok  ${name}`);

const seed = (extra) => (app) => ({
  plexToken: 'demo-token',
  serverUrl: `http://127.0.0.1:${app.mockPort}`,
  libraryKey: '1',
  rotateSeconds: 3600,
  showNowPlaying: false,
  pixelShift: false,
  crossfadeMs: 0,
  captions: true,
  onThisDay: 'all',
  ...extra,
});

const VELVET = 'Velvet Curtain'; // title 3, released 1972-05-19
const PROJECTOR = 'Midnight Projector'; // title 2
const POPCORN = 'Popcorn Skies'; // title 4, rated R, released 1985-07-04

/** A generous bound in real time on a wait for a state: it only ends a case that fails. */
const WAIT = 40_000;
const activeAlt = (page) => page.evaluate(() => document.querySelector('.poster-layer.active')?.alt || '');
const caption = (page) => page.evaluate(() => (document.getElementById('caption').hidden ? '' : document.getElementById('caption').textContent));
const posterIs = (page, title) => page.waitForFunction((t) => document.querySelector('.poster-layer.active')?.alt === `Poster: ${t}`, title, { timeout: WAIT });
const captionIs = (page, words) => page.waitForFunction((w) => (document.getElementById('caption').hidden ? '' : document.getElementById('caption').textContent) === w, words, { timeout: WAIT });
const breathe = () => new Promise((resolve) => setTimeout(resolve, 15));

/** Notes, in `window.__posters`, every poster the page puts up, in order. */
const watchPosters = (page) =>
  page.addInitScript(() => {
    window.__posters = [];
    new MutationObserver(() => {
      const alt = document.querySelector('.poster-layer.active')?.alt;
      if (alt && window.__posters.at(-1) !== alt) window.__posters.push(alt);
    }).observe(document, { subtree: true, childList: true, attributes: true });
  });
const posters = (page) => page.evaluate(() => window.__posters);
const fixRandom = (page, value) => page.addInitScript((v) => (Math.random = () => v), value);

/** Stops the page's clock where it is (a second on); from here it moves only when the case runs it. */
async function pause(page) {
  const end = Date.now() + WAIT;
  for (;;) {
    try {
      return await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    } catch (err) {
      if (Date.now() > end) throw err; // the clock ran past the second while the call was on its way: ask again
    }
  }
}
/** Runs the stopped clock a second at a time until `read()` holds. */
async function runUntil(page, read, what) {
  const end = Date.now() + WAIT;
  while (!(await read())) {
    assert.ok(Date.now() < end, `never: ${what}`);
    await page.clock.runFor(1000);
    await breathe();
  }
}
/** A forced draw; gives the new poster. */
async function nextPoster(page) {
  const was = await activeAlt(page);
  for (const end = Date.now() + WAIT; Date.now() < end; ) {
    await page.evaluate(() => document.querySelector('[data-action="refresh"]').click());
    const changed = await page
      .waitForFunction((w) => { const a = document.querySelector('.poster-layer.active')?.alt || ''; return a !== '' && a !== w; }, was, { timeout: 5000 })
      .then(() => true, () => false);
    if (changed) return activeAlt(page);
  }
  assert.fail(`the poster never changed from ${was}`);
}

// ---------- 1: G1 and D2 ----------
dCase('1', '2032-05-19T12:00:00', {}, async ({ page, app }) => {
  await watchPosters(page);
  await fixRandom(page, 0); // the ordinary draw would take title 1
  await page.goto(app.url);
  await posterIs(page, VELVET);
  await captionIs(page, '60 YEARS AGO TODAY');
  assert.deepEqual(await posters(page), [`Poster: ${VELVET}`], 'it comes first');
  check('1 2032-05-19: Velvet Curtain comes first, 60 YEARS AGO TODAY');
});

// ---------- 2: D3 and D4 ----------
dCase('2', '2027-05-19T12:00:00', {}, async ({ page, app }) => {
  await watchPosters(page);
  await fixRandom(page, 0);
  await page.goto(app.url);
  await posterIs(page, VELVET);
  await captionIs(page, 'ON THIS DAY IN 1972');
  await page.evaluate(() => {
    const key = 'plexPoster.settings';
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), onThisDay: 'round' }));
  });
  await page.reload();
  await posterIs(page, 'The Grand Marquee'); // the ordinary draw
  await captionIs(page, 'NOW SHOWING');
  const end = Date.now() + WAIT;
  while ((await activeAlt(page)) !== `Poster: ${VELVET}`) {
    assert.ok(Date.now() < end, 'never: the ordinary draw reaches Velvet Curtain');
    await nextPoster(page);
  }
  await captionIs(page, 'NOW SHOWING');
  check('2 2027-05-19: ON THIS DAY IN 1972; with round only: the ordinary draw and NOW SHOWING, for that title too');
});

// ---------- 3: G5 ----------
dCase('3', '2035-07-04T12:00:00', { maxContentRating: 'PG' }, async ({ page, app }) => {
  await watchPosters(page);
  await page.goto(app.url);
  await page.waitForFunction(() => window.__posters.length > 0, null, { timeout: WAIT });
  for (let i = 0; i < 20; i++) await nextPoster(page);
  const seen = await posters(page);
  assert.ok(seen.length >= 21, `20 forced draws (${seen.length})`);
  assert.ok(!seen.includes(`Poster: ${POPCORN}`), 'never above the limit');
  await page.evaluate(() => {
    const key = 'plexPoster.settings';
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), maxContentRating: '' }));
  });
  await page.reload();
  await posterIs(page, POPCORN);
  await captionIs(page, '50 YEARS AGO TODAY');
  assert.deepEqual(await posters(page), [`Poster: ${POPCORN}`], 'with no limit it comes first');
  check('3 2035-07-04: under PG Popcorn Skies never shows in 20 forced draws; with no limit it comes first');
});

// ---------- 4: G8 ----------
dCase('4', '2032-05-19T23:58:00', {}, async ({ page, app }) => {
  await watchPosters(page);
  await page.goto(app.url);
  await posterIs(page, VELVET);
  await captionIs(page, '60 YEARS AGO TODAY');
  await pause(page);
  assert.equal(await page.evaluate(() => new Date().getDate()), 19, 'still the day');
  await page.clock.runFor(180_000);
  assert.equal(await page.evaluate(() => new Date().getDate()), 20);
  await captionIs(page, 'NOW SHOWING');
  assert.deepEqual(await posters(page), [`Poster: ${VELVET}`], 'the poster stays');
  check('4 midnight: the caption goes back to NOW SHOWING and the poster stays');
});

// ---------- 5: G7 ----------
dCase('5', '2032-05-19T12:00:00', {}, async ({ page, app, mock }) => {
  await page.goto(app.url);
  await posterIs(page, VELVET);
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('plexPoster.posterIndex') || '[]').length === 1, null, { timeout: WAIT });
  await mock.down();
  await watchPosters(page);
  await page.reload();
  await posterIs(page, VELVET);
  await captionIs(page, '60 YEARS AGO TODAY');
  check('5 the server is down: the cached title of today shows with its caption');
});

// ---------- 6: G9 ----------
dCase('6', '2032-05-19T12:00:00', {}, async ({ page, app, mock }) => {
  await watchPosters(page);
  await fixRandom(page, 0.999); // the ordinary draw takes the last title not shown lately: 8, 7, 6, ...
  const broken = [];
  await page.route(
    (url) => url.pathname.startsWith('/photo/') && (url.searchParams.get('url') || '').startsWith('/library/metadata/3/thumb/'),
    (route) => {
      broken.push(route.request().url());
      return route.fulfill({ status: 404, headers: { 'Access-Control-Allow-Origin': '*' }, body: '' });
    },
  );
  await page.goto(app.url);
  const end = Date.now() + WAIT;
  while (!broken.length) {
    assert.ok(Date.now() < end, 'never: the broken image is asked for');
    await breathe();
  }
  await pause(page);
  await runUntil(page, async () => (await activeAlt(page)) !== '', 'another title comes');
  for (let i = 0; i < 3; i++) await nextPoster(page);
  const first = await posters(page);
  assert.equal(first.length, 4, `other titles keep coming: ${first}`);
  assert.equal(broken.length, 1, 'one request for the broken image in the first hour');
  await mock.post('release', { ratingKey: 2, date: '2000-05-19' });
  await page.clock.fastForward(3_600_000);
  await posterIs(page, PROJECTOR);
  await captionIs(page, 'ON THIS DAY IN 2000');
  assert.equal(broken.length, 1, 'the broken one waits its turn');
  check('6 a broken picture is asked for once in its hour while other titles come; the next hour brings the second title of the day');
});

// ---------- run ----------
const WORKERS = Number(process.env.E2E_ONTHISDAY_WORKERS || 3);
if (process.env.E2E_ONTHISDAY_ONLY) {
  const only = new RegExp(process.env.E2E_ONTHISDAY_ONLY);
  cases.splice(0, cases.length, ...cases.filter((c) => only.test(c.name)));
}
const failures = [];
let nextCase = 0;
await Promise.all(
  Array.from({ length: WORKERS }, async () => {
    while (nextCase < cases.length) {
      const { name, opts, fn } = cases[nextCase++];
      try {
        await withApp(opts, fn);
      } catch (err) {
        failures.push({ name, err });
      }
    }
  }),
);
for (const { name, err } of failures) console.error(`case ${name} failed:\n${err?.stack || err}`);
if (failures.length) process.exit(1);
