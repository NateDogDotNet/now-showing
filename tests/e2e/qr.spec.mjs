// The QR code of the poster (2.6, R-QR-1, phase 94): what it links, when it shows, where, and what it never gives away.
// Cases 1 to 12 are the rows of the phase; 13 is the switch of `showQr` under a poster (D249 a), 14 the identifier after a
// change of server (D252).
//
// No assertion depends on real time: a state is waited for, a request is held until the case lets it go, transitions are held with
// document.getAnimations(), and where the app's timers matter the page has a fake clock that moves only when the case runs it.
// Every case has its own mock (serveArgs: []), and three run at a time.

import assert from 'node:assert/strict';
import { withApp } from './lib.mjs';
import { encodeQr } from '../../js/qr-encode.js';
import { TOKEN as JF_TOKEN } from '../../scripts/mock-jellyfin.mjs';
import { TOKEN as TMDB_TOKEN } from '../../scripts/mock-tmdb.mjs';

const cases = [];
// A case that has passed removes its routes before its page closes: a handler still fetching or held then ends without a word.
// Errors of a handler while the case runs still surface; only what ends after the last assertion is ignored.
const qCase = (name, opts, fn) =>
  cases.push({
    name,
    opts: { serveArgs: [], viewport: { width: 1080, height: 1920 }, ...opts },
    fn: async (args) => {
      await fn(args);
      await args.page.unrouteAll({ behavior: 'ignoreErrors' });
    },
  });
const check = (name) => console.log(`  ok  ${name}`);

const seed = (extra = {}) => (app) => ({
  plexToken: 'demo-token',
  serverUrl: `http://127.0.0.1:${app.mockPort}`,
  libraryKey: '1',
  rotateSeconds: 3600,
  showNowPlaying: false,
  pixelShift: false,
  crossfadeMs: 0, // only case 11 is about the change itself
  showQr: true,
  ...extra,
});
const MOVIES = `b${'1'.padStart(31, '0')}`;
const jfId = (n) => `a${String(n).padStart(31, '0')}`;
const jf = (app) => `http://127.0.0.1:${app.jellyfinPort}`;
const jfSeed = (extra = {}) => (app) => seed({ serverType: 'jellyfin', plexToken: JF_TOKEN, serverUrl: jf(app), libraryKey: MOVIES, libraryKeys: [MOVIES], libraryNames: ['Movies'], unwatchedOnly: false, ...extra })(app);
const plexLink = (key, ident = 'mock') => `https://app.plex.tv/desktop/#!/server/${ident}/details?key=%2Flibrary%2Fmetadata%2F${key}`;

const NOON = new Date('2026-06-01T12:00:00');
const activeAlt = (page) => page.evaluate(() => document.querySelector('.poster-layer.active')?.alt || '');
const posterShown = (page) => page.waitForFunction(() => [...document.querySelectorAll('.poster-layer.active')].some((i) => i.naturalWidth > 0), null, { timeout: 15000 });
const entries = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('plexPoster.posterIndex') || '[]'));
const titleOf = (alt) => alt.replace(/^Poster: /, '');
const keyOfActive = async (page) => {
  const title = titleOf(await activeAlt(page));
  await until(async () => (await entries(page)).some((e) => e.title === title), `the entry of ${title}`);
  return (await entries(page)).find((e) => e.title === title).ratingKey;
};
const nextTask = (page) =>
  page.evaluate(() => new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => resolve();
    channel.port2.postMessage(0);
  }));
const settle = async (page) => {
  for (let i = 0; i < 20; i++) await nextTask(page);
};
async function until(read, what, tries = 600) {
  for (let i = 0; i < tries; i++) {
    if (await read()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.fail(`never: ${what}`);
}
const refresh = (page) => page.evaluate(() => document.querySelector('[data-action="refresh"]').click());
async function nextPoster(page) {
  const was = await activeAlt(page);
  for (let i = 0; i < 12; i++) {
    await refresh(page);
    const changed = await page
      .waitForFunction((w) => { const a = document.querySelector('.poster-layer.active')?.alt || ''; return a !== '' && a !== w; }, was, { timeout: 2500 })
      .then(() => true, () => false);
    if (changed) return activeAlt(page);
  }
  assert.fail(`the poster never changed from ${was}`);
}

const codeUp = (page) => page.waitForSelector('#qr:not([hidden]) svg', { timeout: 15000 });
const hidden = (page) => page.evaluate(() => document.getElementById('qr').hidden);

/** The modules of the code on screen, read from the screenshot's pixels: `{ n, dark: [], light: rgb, darkRgb: rgb }`. */
async function readPixels(page) {
  await codeUp(page);
  const all = await page.evaluate(() => Number(document.querySelector('#qr svg').getAttribute('viewBox').split(' ')[2]));
  const png = (await page.screenshot({ clip: await page.locator('#qr').boundingBox() })).toString('base64');
  return page.evaluate(async ({ png, all }) => {
    const img = new Image();
    img.src = `data:image/png;base64,${png}`;
    await img.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
    const c = canvas.getContext('2d');
    c.drawImage(img, 0, 0);
    const step = img.width / all;
    const at = (x, y) => [...c.getImageData(Math.floor((x + 0.5) * step), Math.floor((y + 0.5) * step), 1, 1).data.slice(0, 3)];
    const pixels = Array.from({ length: all }, (_, y) => Array.from({ length: all }, (_, x) => at(x, y)));
    return { all, pixels };
  }, { png, all });
}
const isDark = (rgb) => rgb[0] + rgb[1] + rgb[2] < 384;
/** The drawn modules equal those of `link`, margin of 4 included. */
async function assertCode(page, link, what = link) {
  const { all, pixels } = await readPixels(page);
  const code = encodeQr(link);
  assert.equal(all, code.size + 8, `${what}: the size of the code`);
  const wrong = [];
  for (let y = 0; y < all; y++) for (let x = 0; x < all; x++) if (isDark(pixels[y][x]) !== Boolean(code.modules[y - 4]?.[x - 4])) wrong.push(`${x},${y}`);
  assert.deepEqual(wrong.slice(0, 5), [], `${what}: ${wrong.length} modules differ`);
  return pixels;
}
/** The path data the code of `link` would have, to look for it in what `#qr` has held. */
const pathOf = (link) => {
  let path = '';
  encodeQr(link).modules.forEach((row, y) => row.forEach((dark, x) => dark && (path += `M${x + 4} ${y + 4}h1v1h-1z`)));
  return path;
};
/** Every piece of markup `#qr` has held since. */
const recordCodes = (page) =>
  page.evaluate(() => {
    window.__codes = [];
    new MutationObserver(() => window.__codes.push(document.getElementById('qr').innerHTML)).observe(document.getElementById('qr'), { childList: true, subtree: true });
  });
const codes = (page) => page.evaluate(() => window.__codes);

const openSettings = async (page) => {
  await page.evaluate(() => document.querySelector('[data-action="settings"]').click());
  await page.waitForSelector('#settings[open]');
};
/** Sets controls of the open sheet as a person would: `{ name: true | false | 'text' }`. */
const setFields = (page, values) =>
  page.evaluate((values) => {
    const household = document.getElementById('household-toggle');
    if (values.maxContentRating && !household.checked) household.click(); // the limit applies only for a household with children
    for (const [name, value] of Object.entries(values)) {
      const control = document.querySelector(`#settings [name="${name}"]`);
      if (typeof value === 'boolean') control.checked = value;
      else control.value = value;
      control.dispatchEvent(new Event('input', { bubbles: true }));
      control.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }, values);
const save = async (page, values) => {
  await openSettings(page);
  await setFields(page, values);
  await page.click('#settings-save');
  await page.waitForFunction(() => !document.getElementById('settings').open);
};

/** Counts the requests that match from now on: `sent` of them, `done` of them answered (or failed). */
function traffic(page, match) {
  const seen = new Set();
  const state = { sent: 0, done: 0 };
  page.on('request', (r) => match(new URL(r.url())) && (seen.add(r), state.sent++));
  for (const end of ['requestfinished', 'requestfailed']) page.on(end, (r) => seen.has(r) && state.done++);
  return state;
}

/** Holds the requests that match, while armed, until `release()`. */
async function holder(page, pattern, { armed = false } = {}) {
  const state = { armed, parked: [], seen: 0 };
  await page.route(pattern, (route) => {
    state.seen++;
    if (!state.armed) return route.fallback();
    return new Promise((resolve) => state.parked.push(() => route.fallback().then(resolve, resolve)));
  });
  state.release = () => {
    state.armed = false;
    for (const go of state.parked.splice(0)) go();
  };
  return state;
}
const rootOf = (app, host = '127.0.0.1') => (url) => url.hostname === host && url.port === String(app.mockPort) && url.pathname === '/';

const diagnostics = async (page) => {
  await page.evaluate(() => document.querySelector('[data-action="diagnostics"]').click());
  await page.waitForSelector('#diagnostics[open]');
  return page.evaluate(() => `${document.getElementById('diag-list').textContent}\n${document.getElementById('diag-log').textContent}`);
};
/** Holds 3 s in the viewer's bottom-right corner (rotation 0) with the page's clock: the kiosk's way to the controls. */
async function cornerHold(page) {
  const { width, height } = page.viewportSize();
  await page.mouse.move(width - 48, height - 48);
  await page.mouse.down();
  await page.clock.runFor(3100);
  await page.mouse.up();
  await page.waitForFunction(() => document.getElementById('controls').classList.contains('visible'));
}

// ---------- 1: the drawn code and its colours (K9) ----------
qCase('1 Plex: the drawn modules are those of the link, at 7 to 1 or more', { settings: seed({ staticRatingKey: '3' }) }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  const pixels = await assertCode(page, plexLink('3'));
  const light = pixels[0][0];
  const dark = pixels[4][4];
  const near = (rgb, v) => rgb.every((c) => Math.abs(c - v) <= 2);
  assert.ok(near(light, 0xbd), `light modules and margin are #bdbdbd: ${light}`);
  assert.ok(near(dark, 0x10), `dark modules are #101010: ${dark}`);
  const lum = (rgb) => rgb.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (lum(light) + 0.05) / (lum(dark) + 0.05);
  assert.ok(ratio >= 7, `contrast ${ratio}`);
  check(`1 the code of the pinned title on screen is that of its link, contrast ${ratio.toFixed(1)} to 1`);
});

// ---------- 2: kiosk mode (K2, K3) ----------
qCase('2 kiosk mode: no code unless qrInKiosk, the revealed controls included', { settings: seed({ staticRatingKey: '3', kioskMode: true }), clock: { time: NOON } }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  await until(async () => (await entries(page)).some((e) => e.serverIdent === 'mock'), 'the link is ready to be built');
  await page.clock.pauseAt(new Date(NOON.getTime() + 60_000));
  await settle(page);
  assert.equal(await hidden(page), true, 'no code on a kiosk');
  await cornerHold(page);
  await settle(page);
  assert.equal(await hidden(page), true, 'nor with the controls revealed');
  await page.evaluate(() => localStorage.setItem('plexPoster.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('plexPoster.settings')), qrInKiosk: true })));
  await page.reload();
  await posterShown(page);
  await assertCode(page, plexLink('3'));
  check('2 kiosk mode: no code, also with the controls up; with qrInKiosk the code shows');
});

// ---------- 3: no link, no code; a blocked poster (K1, K6) ----------
qCase('3 showQr off has none; a lower limit takes the code of the blocked poster away, its link on the way or not', { settings: seed({ showQr: false, showNowPlaying: true, nowPlayingPollSeconds: 5 }) }, async ({ page, app, mock }) => {
  await mock.play('4');
  await page.goto(app.url);
  await posterShown(page);
  await settle(page);
  assert.equal(await hidden(page), true, 'showQr off');
  await save(page, { showQr: true });
  await assertCode(page, plexLink('4'));
  await recordCodes(page);
  await save(page, { maxContentRating: 'PG' });
  await settle(page);
  assert.equal((await codes(page)).some((html) => html.includes(pathOf(plexLink('4')))), false, 'no code of the R title from that task on');
  assert.equal(titleOf(await activeAlt(page)) === 'Popcorn Skies', false);

  // Again, with the link still on its way when the limit comes down.
  await page.evaluate(() => {
    localStorage.setItem('plexPoster.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('plexPoster.settings')), maxContentRating: '' }));
    localStorage.removeItem('plexPoster.posterIndex');
  });
  const root = await holder(page, rootOf(app), { armed: true });
  const asked = traffic(page, rootOf(app));
  await page.reload();
  await posterShown(page);
  await until(() => root.parked.length > 0, 'the identifier is asked');
  assert.equal(titleOf(await activeAlt(page)), 'Popcorn Skies');
  await recordCodes(page);
  await save(page, { maxContentRating: 'PG' });
  assert.equal(await hidden(page), true);
  root.release();
  await until(async () => (await activeAlt(page)) !== 'Poster: Popcorn Skies', 'another poster');
  await until(() => asked.done === asked.sent, 'the late identifier has answered');
  await settle(page);
  assert.equal((await codes(page)).some((html) => html.includes(pathOf(plexLink('4')))), false, 'the late link is dropped');
  check('3 showQr off: no code; a blocked poster loses it in the task, and a late link never brings it back');
});

// ---------- 4: Jellyfin, the home address (Q3, Q4) ----------
qCase('4 Jellyfin: TMDB\'s page unless the home address is allowed', { settings: jfSeed({ staticRatingKey: jfId(1) }) }, async ({ page, app }) => {
  const pinned = async (key, extra) => {
    await page.evaluate((next) => localStorage.setItem('plexPoster.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('plexPoster.settings')), ...next })), { staticRatingKey: key, ...extra });
    await page.reload();
    await posterShown(page);
    await settle(page);
  };
  await page.goto(app.url);
  await posterShown(page);
  await assertCode(page, 'https://www.themoviedb.org/movie/2001');
  await pinned(jfId(3), {});
  assert.equal(await hidden(page), true, 'no TMDB id, and the address is not allowed');
  await pinned(jfId(3), { qrAllowLan: true });
  await assertCode(page, `${jf(app)}/web/#/details?id=${jfId(3)}`);
  await pinned(jfId(1), {});
  await assertCode(page, `${jf(app)}/web/#/details?id=${jfId(1)}`);
  check('4 Jellyfin: TMDB page by id, none without one; the home address once allowed');
});

// ---------- 5: what is playing (K4) ----------
qCase('5 a playing film has its code and an episode that of its series', { settings: seed({ showNowPlaying: true, nowPlayingPollSeconds: 5 }) }, async ({ page, app, mock }) => {
  await mock.play('1');
  await page.goto(app.url);
  await posterShown(page);
  await assertCode(page, plexLink('1'));
  const first = await page.locator('#qr').innerHTML();
  await mock.play('3', { episode: 1 });
  await refresh(page);
  await page.waitForFunction((was) => { const el = document.getElementById('qr'); return !el.hidden && el.innerHTML !== was; }, first, { timeout: 15000 });
  await assertCode(page, plexLink('3'), 'the series, not the episode');

  await fetch(`${jf(app)}/__mock/jellyfin-sessions?kind=episode&series=1`, { method: 'POST' });
  await page.evaluate((next) => {
    localStorage.setItem('plexPoster.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('plexPoster.settings')), ...next }));
    localStorage.removeItem('plexPoster.posterIndex');
  }, jfSeed({ showNowPlaying: true, nowPlayingPollSeconds: 5 })(app));
  await page.reload();
  await posterShown(page);
  await assertCode(page, 'https://www.themoviedb.org/tv/3001');
  check('5 a film, then an episode (its series\' key); on Jellyfin an episode gives /tv/ and the series\' id');
});

// ---------- 6: size and place (K7, K8, K10) ----------
const geometry = (page) =>
  page.evaluate(() => {
    const qr = document.getElementById('qr');
    const box = document.getElementById('poster-box');
    const all = Number(qr.querySelector('svg').getAttribute('viewBox').split(' ')[2]);
    const rect = (el) => el.getBoundingClientRect().toJSON();
    return { inside: qr.parentElement === box, side: qr.offsetWidth, height: qr.offsetHeight, left: qr.offsetLeft, top: qr.offsetTop, all, width: box.offsetWidth, tall: box.offsetHeight, qr: rect(qr), box: rect(box) };
  });
for (const [rotation, viewport] of [[0, { width: 1080, height: 1920 }], [90, { width: 1920, height: 1080 }]]) {
  qCase(`6a size and place at rotation ${rotation}`, { viewport, settings: seed({ staticRatingKey: '3', rotation }) }, async ({ page, app }) => {
    await page.goto(app.url);
    await posterShown(page);
    await codeUp(page);
    const g = await geometry(page);
    assert.ok(g.inside, 'part of the poster box, which turns, moves and dims (K10)');
    assert.equal(g.side, g.height);
    const module = g.side / g.all;
    assert.ok(Number.isInteger(module) && module >= 3, `module ${module}`);
    assert.ok(g.side <= 0.2 * g.width || (module === 3 && g.side <= 0.3 * g.width), `side ${g.side} of ${g.width}`);
    assert.ok((module + 1) * g.all > 0.2 * g.width, 'the largest that fits in 20 %');
    assert.ok(g.left >= 0 && g.left + g.side <= g.width && g.top >= 0 && g.top + g.side <= g.tall / 2, `a top corner: ${JSON.stringify(g)}`);
    assert.ok(g.left < g.width * 0.1 || g.left + g.side > g.width * 0.9, 'in a corner');
    // The top of a poster turned by 90 degrees is the right of the screen.
    const middle = rotation === 90 ? g.qr.x + g.qr.width / 2 > g.box.x + g.box.width / 2 : g.qr.y + g.qr.height / 2 < g.box.y + g.box.height / 2;
    assert.ok(middle, 'it turns with the poster');
  });
}
qCase('6b a small window has no code and one log line', { viewport: { width: 640, height: 360 }, settings: seed() }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  await until(async () => (await entries(page)).some((e) => e.serverIdent === 'mock'), 'the link is ready');
  await nextPoster(page);
  await nextPoster(page);
  await settle(page);
  assert.equal(await hidden(page), true);
  const lines = (await diagnostics(page)).match(/too small for the QR code/g) || [];
  assert.equal(lines.length, 1, 'one line for three posters');
  check('6 whole modules of 3 px or more at 0 and 90 degrees, in a top corner; at 640x360 none and one log line');
});

// ---------- 7: offline (K5) ----------
/** Keeps one entry of the offline cache (changed by `change`), ends the server and reloads: that entry is what shows. */
async function offline(page, pattern, { title, libraryKey, drop = [], extra = {} }) {
  await page.evaluate(({ title, libraryKey, drop, extra }) => {
    const entry = JSON.parse(localStorage.getItem('plexPoster.posterIndex')).find((e) => e.title === title);
    for (const field of drop) delete entry[field];
    localStorage.setItem('plexPoster.posterIndex', JSON.stringify([{ ...entry, libraryKey }]));
    localStorage.setItem('plexPoster.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('plexPoster.settings')), staticRatingKey: '', ...extra }));
  }, { title, libraryKey, drop, extra });
  await page.route(pattern, (route) => route.abort());
  await page.reload();
  await posterShown(page);
  await settle(page);
}
const stored = (page, field) => until(async () => (await entries(page)).some((e) => e[field] !== undefined), `an entry with ${field}`);

qCase('7a offline: a cached Jellyfin title', { settings: jfSeed({ staticRatingKey: jfId(1) }) }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  await stored(page, 'tmdbId');
  const title = titleOf(await activeAlt(page));
  const kept = (await entries(page)).find((e) => e.title === title);
  const port = (url) => url.port === String(app.jellyfinPort);
  await offline(page, port, { title, libraryKey: MOVIES });
  await assertCode(page, 'https://www.themoviedb.org/movie/2001');
  await page.unroute(port);
  // Nothing says which server a cached picture came from, so the home address never goes with it (D255 2).
  await offline(page, port, { title, libraryKey: MOVIES, extra: { qrAllowLan: true } });
  await assertCode(page, 'https://www.themoviedb.org/movie/2001');
  await page.unroute(port);
  assert.equal(kept.tmdbId, '2001');
  await offline(page, port, { title, libraryKey: MOVIES, drop: ['tmdbId', 'tmdbType'], extra: { qrAllowLan: true } });
  assert.equal(await hidden(page), true, 'an entry without the fields, the address allowed');
});
qCase('7b offline: a cached Plex title', { settings: seed() }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  await stored(page, 'serverIdent');
  const title = titleOf(await activeAlt(page));
  const key = await keyOfActive(page);
  const port = (url) => url.port === String(app.mockPort);
  await offline(page, port, { title, libraryKey: '1' });
  await assertCode(page, plexLink(key));
  await page.unroute(port);
  await offline(page, port, { title, libraryKey: '1', drop: ['serverIdent'] });
  assert.equal(await hidden(page), true, 'no identifier: no code');
});
qCase('7c offline: a cached TMDB title', { tmdb: true, settings: seed({ serverType: 'tmdb', tmdbKey: TMDB_TOKEN, plexToken: '', serverUrl: '', libraryKey: 'movie/popular' }) }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  const title = titleOf(await activeAlt(page));
  const key = await keyOfActive(page);
  await offline(page, (url) => url.hostname === 'api.themoviedb.org' || url.hostname === 'image.tmdb.org', { title, libraryKey: 'movie/popular' });
  await assertCode(page, `https://www.themoviedb.org/movie/${key.split(':')[1]}`);
  check('7 offline: cached Jellyfin (TMDB id, never the home address), Plex and TMDB titles have their code; an entry without the fields has none');
});

// ---------- 8: nothing is given away ----------
qCase('8 no console line, Diagnostics text or attribute holds the token or the link', { settings: seed({ staticRatingKey: '3' }) }, async ({ page, app }) => {
  const said = [];
  page.on('console', (m) => said.push(m.text()));
  page.on('pageerror', (e) => said.push(e.message));
  await page.goto(app.url);
  await posterShown(page);
  await assertCode(page, plexLink('3'));
  const attributes = await page.evaluate(() => [...document.querySelectorAll('*')].flatMap((el) => [...el.attributes].map((a) => `${a.name}=${a.value}`)).join('\n'));
  const text = await diagnostics(page);
  for (const [where, words] of [['console', said.join('\n')], ['Diagnostics', text], ['attributes', attributes]]) {
    assert.equal(words.includes('demo-token'), false, `the token in ${where}`);
    assert.equal(/app\.plex\.tv|%2Flibrary%2Fmetadata/.test(words), false, `the link in ${where}`);
  }
  check('8 the token and the link are in no console line, Diagnostics text or attribute');
});

// ---------- 9: the corner (K8) and the pixel shift (K10) ----------
qCase('9 the corner changes at 10 minutes; code and poster shift together', { settings: seed({ staticRatingKey: '3' }), clock: { time: NOON } }, async ({ page, app }) => {
  await page.addInitScript(() => {
    new MutationObserver((records) => {
      for (const { target } of records) if (target.classList?.contains('poster-layer') && target.classList.contains('active')) window.__drawnAt ??= Date.now();
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] });
  });
  await page.goto(app.url);
  await posterShown(page);
  await codeUp(page);
  await page.clock.pauseAt(new Date(NOON.getTime() + 60_000));
  const left = () => page.evaluate(() => document.getElementById('qr').offsetLeft);
  const start = await left();
  const age = await page.evaluate(() => Date.now() - window.__drawnAt);
  await page.clock.runFor(599_000 - age);
  assert.equal(await left(), start, 'at 9:59 the same corner');
  await page.clock.runFor(2000);
  assert.notEqual(await left(), start, 'at 10:00 the other');

  await page.evaluate(() => localStorage.setItem('plexPoster.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('plexPoster.settings')), pixelShift: true, pixelShiftMinutes: 1 })));
  await page.reload();
  await posterShown(page);
  await codeUp(page);
  const places = () =>
    page.evaluate(() => {
      for (const a of document.getAnimations()) a.finish();
      return [document.getElementById('qr'), document.querySelector('.poster-layer.active')].map((el) => el.getBoundingClientRect()).map((r) => [r.x, r.y]);
    });
  const [qr0, poster0] = await places();
  await page.clock.runFor(61_000);
  const [qr1, poster1] = await places();
  const moved = [poster1[0] - poster0[0], poster1[1] - poster0[1]];
  assert.ok(moved[0] || moved[1], 'the shift moved the poster');
  assert.ok(Math.abs(qr1[0] - qr0[0] - moved[0]) < 0.6 && Math.abs(qr1[1] - qr0[1] - moved[1]) < 0.6, `by the same offset: ${moved} and ${[qr1[0] - qr0[0], qr1[1] - qr0[1]]}`);
  check('9 9:59 the same corner, 10:00 the other; with pixel shift the code moves with the poster');
});

// ---------- 10: the preview on a kiosk (K2) ----------
qCase('10 a live preview shows no code on a kiosk, whatever is ticked before Save', { settings: seed({ staticRatingKey: '3', kioskMode: true }), clock: { time: NOON } }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  // The poster has its identifier before the preview starts, so a wrong build would draw its code in the task of the tick.
  await until(async () => (await entries(page)).some((e) => e.serverIdent === 'mock'), 'the link is ready to be built');
  await page.clock.pauseAt(new Date(NOON.getTime() + 60_000));
  await cornerHold(page);
  await openSettings(page);
  for (const values of [{ showQr: false }, { showTitle: true, showQr: true }, { qrInKiosk: true }, { kioskMode: false }]) {
    await setFields(page, values);
    await settle(page);
    assert.equal(await hidden(page), true, `no code after ${JSON.stringify(values)}`);
  }
  await page.waitForFunction(() => !document.getElementById('title-card').hidden); // the preview does run
  await page.click('#settings-save');
  await page.waitForFunction(() => !document.getElementById('settings').open);
  await assertCode(page, plexLink('3'));
  check('10 kiosk: ticking showQr, qrInKiosk or unticking kioskMode shows no code before Save; after it, it shows');
});

// ---------- 11: a transition (K6) ----------
/** Holds every animation half-way from the moment a poster layer takes `active`, while `window.__hold`. */
const holdAtChange = (page) =>
  page.addInitScript(() => {
    new MutationObserver((records) => {
      for (const { target } of records) {
        if (!window.__hold || !target.classList?.contains('poster-layer') || !target.classList.contains('active')) continue;
        for (const a of document.getAnimations()) {
          a.pause();
          a.currentTime = a.effect.getTiming().duration / 2;
        }
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] });
  });
qCase('11 no code while the posters change; the new one comes when they have', { settings: seed({ crossfadeMs: 4000 }) }, async ({ page, app }) => {
  await holdAtChange(page);
  await page.goto(app.url);
  await posterShown(page);
  await codeUp(page);
  const old = await keyOfActive(page);
  await page.evaluate(() => (window.__hold = true));
  await recordCodes(page);
  await nextPoster(page);
  await settle(page);
  assert.equal(await hidden(page), true, 'none while both posters are on screen');
  assert.deepEqual((await codes(page)).filter(Boolean), [], 'and neither the old nor the new one was drawn meanwhile');
  const next = await keyOfActive(page);
  assert.notEqual(next, old);
  await page.evaluate(() => {
    window.__hold = false;
    for (const a of document.getAnimations()) a.finish();
  });
  await assertCode(page, plexLink(next));

  await page.evaluate(() => localStorage.setItem('plexPoster.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('plexPoster.settings')), crossfadeMs: 0 })));
  await page.reload();
  await posterShown(page);
  await codeUp(page);
  await nextPoster(page);
  await settle(page);
  assert.equal(await hidden(page), false, 'at once with no transition');
  await assertCode(page, plexLink(await keyOfActive(page)));
  check('11 4000 ms held half-way: no code, then the new poster\'s; 0 ms: at once');
});

// ---------- 12: a Save that takes the right away (K11) ----------
const FRAMES = /\/assets\/frames\/[a-z-]+\.png/;
qCase('12 a Save takes the code away in its task, while the new frame is still on its way', { settings: jfSeed({ staticRatingKey: jfId(3), qrAllowLan: true }) }, async ({ page, app }) => {
  const frames = await holder(page, FRAMES);
  const lan = `${jf(app)}/web/#/details?id=${jfId(3)}`;
  const reset = async (next) => {
    await page.evaluate((next) => localStorage.setItem('plexPoster.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('plexPoster.settings')), ...next })), next);
    await page.reload();
    await posterShown(page);
    await assertCode(page, lan);
  };
  await page.goto(app.url);
  await posterShown(page);
  await assertCode(page, lan);
  for (const values of [{ kioskMode: true }, { showQr: false }, { qrAllowLan: false }]) {
    await reset({ kioskMode: false, showQr: true, qrAllowLan: true, frameId: 'marquee' });
    const was = await page.evaluate(() => document.getElementById('frame').getAttribute('src'));
    frames.armed = true;
    await save(page, { ...values, frameId: 'marquee-narrow' });
    await until(() => frames.parked.length > 0, 'the frame is held');
    assert.equal(await page.evaluate(() => document.getElementById('frame').getAttribute('src')), was, 'the old frame is still there');
    assert.equal(await hidden(page), true, `gone at once: ${JSON.stringify(values)}`);
    frames.release();
    await page.waitForFunction(() => document.getElementById('frame').getAttribute('src').endsWith('marquee-narrow.png'));
    await settle(page);
    assert.equal(await hidden(page), true, `and it stays away: ${JSON.stringify(values)}`);
  }
  check('12 kiosk on, showQr off, qrAllowLan off: the code is gone in the task of the Save and stays away');
});

// ---------- 13 (D249 a): showQr turns on under a poster ----------
qCase('13 showQr switched on reads the identifier then, and the poster on screen gets its code', { settings: seed({ showQr: false, staticRatingKey: '3' }), clock: { time: NOON } }, async ({ page, app }) => {
  const root = await holder(page, rootOf(app));
  await page.goto(app.url);
  await posterShown(page);
  await page.evaluate(() => {
    window.__draws = 0;
    new MutationObserver(() => window.__draws++).observe(document.getElementById('poster-box'), { subtree: true, attributes: true, attributeFilter: ['src'] });
  });
  root.armed = true;
  await save(page, { showQr: true });
  await until(() => root.parked.length > 0, 'the identifier is asked at the switch');
  assert.equal(await hidden(page), true);
  root.release();
  await assertCode(page, plexLink('3'));
  assert.equal(await page.evaluate(() => window.__draws), 0, 'without a new draw');

  // A read that fails is made again at the next poster, with no pause (D257); a pinned poster is asked again after about a minute (D255 4).
  let failing = true;
  await page.route(rootOf(app), (route) => (failing ? route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' }, body: '' }) : route.fallback()));
  const asked = traffic(page, rootOf(app));
  // A pinned poster has no later one: the read is tried again while it is up, after the minute and not inside it.
  await page.evaluate(() => localStorage.removeItem('plexPoster.posterIndex'));
  await page.reload();
  await posterShown(page);
  await until(() => asked.sent > 0 && asked.done === asked.sent, 'the read for the pinned poster has failed');
  await settle(page);
  const once = asked.sent;
  await page.clock.fastForward(30_000);
  await settle(page);
  assert.equal(asked.sent, once, 'no second read inside the minute');
  assert.equal(await hidden(page), true);
  failing = false;
  await page.clock.fastForward(32_000);
  await assertCode(page, plexLink('3'));
  assert.equal(asked.sent, once + 1, 'read once more, with no new poster');
  failing = true;
  await page.evaluate(() => {
    localStorage.setItem('plexPoster.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('plexPoster.settings')), staticRatingKey: '' }));
    localStorage.removeItem('plexPoster.posterIndex');
  });
  await page.reload();
  await posterShown(page);
  await until(() => asked.sent > once + 1 && asked.done === asked.sent, 'the read has failed');
  await settle(page);
  const failed = asked.sent;
  failing = false;
  await nextPoster(page);
  await nextPoster(page);
  await settle(page);
  assert.equal(asked.sent, failed + 1, 'asked again at the next poster, with no pause, and what was read serves the one after');
  await assertCode(page, plexLink(await keyOfActive(page)));
  const later = titleOf(await activeAlt(page));
  await until(async () => (await entries(page)).some((e) => e.title === later && e.serverIdent === 'mock'), 'the later poster and its entry have the identifier');
  assert.equal(asked.sent, failed + 1, 'read once in all');
  assert.equal((await diagnostics(page)).match(/Could not read the server identifier/g)?.length, 1, 'one line for the one failed read');
  check('13 showQr on: the identifier is read at the switch and the code comes for the poster on screen; a failed read is made again at the next poster, and about a minute later under a pinned one');
});

// ---------- 14 (D252): a picture of the old server, after a change of server ----------
qCase('14 a picture still loading when the server changes gets no identifier of the new one', { settings: seed() }, async ({ page, app }) => {
  const say = (ident) => async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    body.MediaContainer.machineIdentifier = ident;
    await route.fulfill({ response, json: body });
  };
  await page.route(rootOf(app), say('old-server'));
  await page.route(rootOf(app, 'localhost'), say('new-server'));
  const newRoot = traffic(page, rootOf(app, 'localhost'));
  const images = await holder(page, (url) => url.hostname === '127.0.0.1' && url.pathname.startsWith('/photo/'));
  const pool = await holder(page, (url) => url.hostname === 'localhost' && url.pathname === '/library/sections/1/all', { armed: true });
  await page.goto(app.url);
  await posterShown(page);
  await assertCode(page, plexLink(await keyOfActive(page), 'old-server'));
  const first = titleOf(await activeAlt(page));
  images.armed = true;
  await refresh(page);
  await until(() => images.parked.length === 1, 'a picture of the old server is on its way');
  await openSettings(page);
  await page.$eval('#manual-connection', (d) => (d.open = true));
  await setFields(page, { serverUrl: `http://localhost:${app.mockPort}` });
  await page.click('#settings-save');
  await page.waitForFunction(() => !document.getElementById('settings').open);
  await until(async () => (await page.evaluate(() => JSON.parse(localStorage.getItem('plexPoster.settings')).serverUrl)).includes('localhost'), 'the new address is stored');
  images.release();
  await until(async () => titleOf(await activeAlt(page)) !== first, 'the old picture comes on');
  const title = titleOf(await activeAlt(page));
  await until(async () => (await entries(page)).some((e) => e.title === title), 'it is stored');
  await until(() => pool.parked.length > 0, 'the new server is asked for its posters');
  await until(() => newRoot.done === newRoot.sent, 'whatever was asked of the new server\'s root has answered');
  await settle(page);
  assert.equal((await entries(page)).find((e) => e.title === title).serverIdent, undefined, 'no identifier of another server on its entry');
  assert.equal(await hidden(page), true, 'and no code');
  pool.release();

  // Jellyfin with the home address: the second server gives the same ids and pictures as the first (D255 2).
  await page.evaluate((next) => {
    localStorage.clear();
    localStorage.setItem('plexPoster.settings', JSON.stringify(next));
  }, jfSeed({ qrAllowLan: true })(app));
  const second = (url) => url.hostname === 'localhost' && url.port === String(app.jellyfinPort);
  const theirs = await holder(page, (url) => second(url) && url.pathname.includes('/Images/Primary'), { armed: true });
  await page.reload();
  await posterShown(page);
  const id = await keyOfActive(page);
  const shown = await activeAlt(page);
  await assertCode(page, `${jf(app)}/web/#/details?id=${id}`);
  await recordCodes(page);
  const other = `http://localhost:${app.jellyfinPort}`;
  await openSettings(page);
  await page.$eval('#manual-connection', (d) => (d.open = true));
  await setFields(page, { serverUrl: other });
  // No cached picture stands in for one of the second server's, its pick of the same title included.
  await page.evaluate(() => localStorage.removeItem('plexPoster.posterIndex'));
  await page.click('#settings-save');
  await page.waitForFunction(() => !document.getElementById('settings').open);
  await until(() => theirs.parked.length > 0, 'the second server has given its posters and one picture is on its way');
  await page.setViewportSize({ width: 1080, height: 1900 }); // a layout under the old picture
  await settle(page);
  assert.equal(await activeAlt(page), shown, 'the old picture is still up');
  assert.equal(await hidden(page), true, 'no code for it');
  assert.equal((await codes(page)).some((html) => html.includes(pathOf(`${other}/web/#/details?id=${id}`))), false, 'and none was drawn with the second server\'s address');
  theirs.release();
  await codeUp(page); // a picture of the second server, which may be of the same title
  await assertCode(page, `${other}/web/#/details?id=${await keyOfActive(page)}`);
  check('14 a picture of the old server gets no identifier and no code of the new one, a Jellyfin one with the same id included');
});

// Three cases at a time: each has its own browser and mock, and most of a case is waiting for the page. The first failure ends the spec.
const only = process.argv[2];
const queue = cases.filter(({ name }) => !only || name.startsWith(`${only} `));
await Promise.all(
  Array.from({ length: 3 }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const { name, opts, fn } = next;
      const started = Date.now();
      await withApp(opts, fn).catch((err) => {
        console.error(`FAILED case ${name}`, err);
        process.exit(1);
      });
      if (process.env.E2E_TIMES) console.log(`${name}: ${Date.now() - started} ms`);
    }
  }),
);
