// The marquee's seams (2.6): the frame in force, the overlays and their `ctx`, the `allowed()` check in the task that puts a poster on screen, the
// server identifier, and the sheet's list controls. Cases 1 to 14, one for each of C1 to C10 and C12 to C15; cases 15 to 20 are those of D250.
//
// No assertion of the right build depends on real time: a state is waited for, a request is held until the case lets it go, and where the app's timers
// matter the page has a fake clock that moves only when the case runs it. (Case 8 also watches for one real second that nothing is drawn while that
// clock stands still.) Modules the case must see into or steer (js/qr.js, js/frame-choice.js, js/captions.js) are served changed by a route. Every case
// has its own mock Plex (serveArgs: []).

import assert from 'node:assert/strict';
import { withApp } from './lib.mjs';

const cases = [];
const mCase = (name, opts, fn) => cases.push({ name, opts: { serveArgs: [], viewport: { width: 1080, height: 1920 }, ...opts }, fn });
const check = (name) => console.log(`  ok  ${name}`);

const seed = (extra = {}) => (app) => ({
  plexToken: 'demo-token',
  serverUrl: `http://127.0.0.1:${app.mockPort}`,
  libraryKey: '1',
  rotateSeconds: 3600,
  showNowPlaying: false,
  pixelShift: false,
  ...extra,
});

const NOON = new Date('2026-06-01T12:00:00'); // a Monday, local time
const activeAlt = (page) => page.evaluate(() => document.querySelector('.poster-layer.active')?.alt || '');
const posterShown = (page) => page.waitForFunction(() => [...document.querySelectorAll('.poster-layer.active')].some((i) => i.naturalWidth > 0), null, { timeout: 15000 });
const frameShown = (page, file) =>
  page.waitForFunction((f) => (document.getElementById('frame').getAttribute('src') || '').endsWith(f) && document.getElementById('frame').naturalWidth > 0, file, { timeout: 15000 });
const frameSrc = (page) => page.evaluate(() => document.getElementById('frame').getAttribute('src'));
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('plexPoster.settings')));
const refresh = (page) => page.evaluate(() => document.querySelector('[data-action="refresh"]').click());
const openSettings = async (page) => {
  await page.evaluate(() => document.querySelector('[data-action="settings"]').click());
  await page.waitForSelector('#settings[open]');
};
const closed = (page) => page.waitForFunction(() => !document.getElementById('settings').open);
/** A macrotask of the page, without its timers (they may be faked): what was to happen in the task before it has happened. */
const nextTask = (page) =>
  page.evaluate(() => new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => resolve();
    channel.port2.postMessage(0);
  }));
/** Waits for a state the case itself can read; bounded. */
async function until(read, what, tries = 400) {
  for (let i = 0; i < tries; i++) {
    if (await read()) return;
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.fail(`never: ${what}`);
}
/** Asks for the next poster until a different one is on screen. */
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

const serve = (page, file, body) => page.route(`**/js/${file}`, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body }));

// A test overlay in the place of the QR code's: it keeps what each `ctx` said.
const RECORDER = `export function createQr() {
  const seen = (window.__ctx = []);
  return { update(ctx) {
    const s = ctx.settings;
    seen.push({ poster: ctx.poster?.title ?? null, session: ctx.session?.ratingKey ?? null, day: ctx.date?.toDateString() ?? null, frame: ctx.frame?.id ?? null,
      moving: ctx.moving, lib: ctx.poster?.libraryKey ?? null, bar: document.getElementById('progress').hidden, label: document.getElementById('player-label').hidden, ident: ctx.poster?.serverIdent ?? null, src: document.getElementById('frame').getAttribute('src'), box: ctx.box, rotation: ctx.rotation,
      kiosk: s.kioskMode, showQr: s.showQr, lan: s.qrAllowLan, captions: s.captions, info: s.infoCaption, limit: s.maxContentRating });
  } };
}`;
const record = (page) => serve(page, 'qr.js', RECORDER);
const ctxs = (page) => page.evaluate(() => window.__ctx);
const lastCtx = (page) => page.evaluate(() => window.__ctx.at(-1));
const clearCtx = (page) => page.evaluate(() => (window.__ctx.length = 0));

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

/** Records every title that ever takes `.active`, in order. */
const recordActive = (page) =>
  page.addInitScript(() => {
    window.__everActive = [];
    new MutationObserver((records) => {
      for (const { target } of records) if (target.classList?.contains('poster-layer') && target.classList.contains('active')) window.__everActive.push(target.alt);
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] });
  });

/** A page of the app's own modules and styles with no script: the case makes its own display in it. */
const blankPage = (page, app) =>
  page.route('**/blank.html', async (route) => {
    const html = await (await fetch(`${app.url}index.html`)).text();
    await route.fulfill({ status: 200, contentType: 'text/html', body: html.replace(/<script\b[\s\S]*?<\/script>/g, '') });
  });
/** Runs the page's faked clock a second at a time, so each rotation's requests are answered before the next is due. */
const runSeconds = async (page, seconds) => {
  for (let i = 0; i < seconds; i++) {
    await page.clock.runFor(1000);
    await nextTask(page);
  }
};
const finishFades = (page) => page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
const changedFrom = (page, alt) => page.waitForFunction((a) => (document.querySelector('.poster-layer.active')?.alt || a) !== a, alt, { timeout: 15000 });
/** Ends the fade that runs (in real time, whatever the page's clock says) and waits for its last `ctx`: from here none comes of itself. */
const settled = async (page) => {
  await finishFades(page);
  await until(async () => (await lastCtx(page))?.moving === false, 'the fade has ended');
};

// ---------- 1 (C1): with the default settings nothing moves ----------
// The rectangles of the stage, the frame and the poster box at 1080 x 1920, measured at the commit this phase started from (751bd595).
const BEFORE = {
  marquee: { stage: [0, 116, 1080, 1688], 'poster-box': [78.828125, 362.4375, 924.46875, 1363.890625] },
  'marquee-narrow': { stage: [0, 135, 1080, 1650], 'poster-box': [79.90625, 382.5, 923.390625, 1324.9375] },
  'marquee-glow': { stage: [0, 188, 1080, 1544], 'poster-box': [78.828125, 435.03125, 924.46875, 1218.203125] },
};
mCase('1 defaults: the stage, frame and poster box of the three frames are where they were, and the new elements take no room', { settings: seed() }, async ({ page, app }) => {
  await record(page);
  await page.goto(app.url);
  for (const [frameId, want] of Object.entries(BEFORE)) {
    await page.evaluate((id) => localStorage.setItem('plexPoster.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('plexPoster.settings')), frameId: id })), frameId);
    await page.reload();
    await posterShown(page);
    await frameShown(page, `${frameId}.png`);
    const rects = await page.evaluate(() =>
      Object.fromEntries(['stage', 'frame', 'poster-box'].map((id) => { const r = document.getElementById(id).getBoundingClientRect(); return [id, [r.x, r.y, r.width, r.height]]; })));
    assert.deepEqual(rects, { ...want, frame: want.stage }, frameId);
    const extra = await page.evaluate(() => ['caption', 'info-caption', 'qr'].map((id) => { const e = document.getElementById(id); return [e.hidden, e.getClientRects().length, e.childNodes.length]; }));
    assert.deepEqual(extra, [[true, 0, 0], [true, 0, 0], [true, 0, 0]], `${frameId}: the new elements are empty and take no room`);
    const { box } = await lastCtx(page);
    const [sx, sy, sw, sh] = want.stage;
    const [bx, by, bw, bh] = want['poster-box'];
    assert.deepEqual(box.stage, { w: sw, h: sh }, `${frameId}: ctx.box.stage`);
    for (const [k, v] of Object.entries({ x: bx - sx, y: by - sy, w: bw, h: bh })) assert.ok(Math.abs(box.poster[k] - v) < 0.05, `${frameId}: ctx.box.poster.${k} ${box.poster[k]} is ${v}`);
    assert.ok(box.window.w > 0 && box.window.h > 0, `${frameId}: ctx.box.window`);
  }
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.poster-layer')).transitionDuration), '1.2s', 'the fade is the one it was');
  check('1 the three frames: stage, frame and poster box as measured before; caption, info line and QR take no room; the fade is 1.2 s');
});

// ---------- 2 (C2): an overlay that throws ----------
mCase('2 an overlay that throws keeps nothing from the poster or the other overlays, and is logged once', { settings: seed() }, async ({ page, app }) => {
  const warnings = [];
  page.on('console', (m) => /overlay failed/i.test(m.text()) && warnings.push(m.text()));
  await serve(page, 'captions.js', `export function createCaption() { return { update() { throw new Error('boom'); } }; }`);
  await record(page);
  await page.goto(app.url);
  await posterShown(page);
  const first = await activeAlt(page);
  const second = await nextPoster(page);
  assert.notEqual(second, first);
  assert.equal(`Poster: ${(await lastCtx(page)).poster}`, second, 'the overlay after the failing one has the poster');
  assert.ok((await ctxs(page)).length >= 3, 'and got every ctx');
  assert.equal(warnings.length, 1, `one log line: ${warnings}`);
  check('2 a throwing caption overlay: posters show and change, the next overlay gets each ctx, one log line');
});

// ---------- 3 (C3): a blocked poster ----------
mCase('3 a poster the limit takes off is off every overlay in the same task', { settings: seed({ randomPoolSize: 4 }) }, async ({ page, app }) => {
  await record(page);
  await page.addInitScript(() => {
    const real = HTMLImageElement.prototype.decode;
    window.__hold = false; // while true no poster layer's decode ends
    window.__waiting = 0;
    HTMLImageElement.prototype.decode = function () {
      if (!window.__hold || !this.classList.contains('poster-layer')) return real.call(this);
      window.__waiting++;
      return new Promise(() => {});
    };
    // What the last `ctx` said when the screen was blocked.
    new MutationObserver(() => {
      if (document.body?.classList.contains('poster-blocked') && window.__atBlock === undefined) window.__atBlock = window.__ctx?.at(-1)?.poster;
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] });
  });
  await page.goto(app.url);
  await posterShown(page);
  for (let i = 0; i < 20 && (await activeAlt(page)) !== 'Poster: Popcorn Skies'; i++) await nextPoster(page);
  assert.equal(await activeAlt(page), 'Poster: Popcorn Skies', 'the R title is up with no limit');
  assert.equal((await lastCtx(page)).poster, 'Popcorn Skies');
  await openSettings(page);
  await page.check('#household-toggle');
  await page.evaluate(() => (window.__hold = true)); // nothing can take its place
  await clearCtx(page);
  await page.click('#settings-save');
  await closed(page);
  await nextTask(page);
  const after = await ctxs(page);
  assert.equal(await page.evaluate(() => document.body.classList.contains('poster-blocked')), true);
  assert.equal(after.at(-1).poster, null, 'the last ctx has no poster');
  assert.ok(after.every((c) => !(c.limit === 'PG-13' && c.poster === 'Popcorn Skies')), `no ctx shows the R title under PG-13: ${JSON.stringify(after.map((c) => [c.poster, c.limit]))}`);
  await page.waitForFunction(() => window.__waiting > 0); // the next poster is on its way and not on screen
  assert.equal(await page.evaluate(() => document.body.classList.contains('poster-blocked')), true, 'blocked until the new poster is put on');

  // A block that no layout follows: the pinned poster of a server whose address is changed, taken off after the settings are applied.
  await page.evaluate(() => localStorage.setItem('plexPoster.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('plexPoster.settings')), maxContentRating: '', staticRatingKey: '4' })));
  await page.reload();
  await page.waitForFunction(() => document.querySelector('.poster-layer.active')?.alt === 'Poster: Popcorn Skies');
  await openSettings(page);
  await page.click('#manual-connection > summary');
  await page.fill('input[name="serverUrl"]', `http://localhost:${app.mockPort}`);
  await page.evaluate(() => { window.__hold = true; window.__atBlock = undefined; });
  await page.click('#settings-save');
  await page.waitForFunction(() => window.__atBlock !== undefined);
  assert.equal(await page.evaluate(() => window.__atBlock), null, 'the overlays had no poster in the task that blocked the screen');
  check('3 the R title leaves the overlays with the block (a new limit, and a pinned poster of another server): poster null at once');
});

// ---------- 4 (C4): a frame that cannot be loaded ----------
const FRAME_BY_FLAG = `export function frameInForce(s) { return window.__frame ?? s?.frameId ?? 'marquee'; }`;
mCase('4 a frame that fails to load leaves the old one, is logged once and tried again no sooner than 60 s later', { settings: seed({ rotateSeconds: 10 }), clock: { time: NOON } }, async ({ page, app }) => {
  const warnings = [];
  page.on('console', (m) => /frame image/i.test(m.text()) && warnings.push(m.text()));
  let asked = 0;
  let answers = false;
  await page.route('**/assets/frames/marquee-narrow.png', (route) => (asked++, answers ? route.fallback() : route.fulfill({ status: 404, body: '' })));
  await serve(page, 'frame-choice.js', FRAME_BY_FLAG);
  await page.goto(app.url);
  await posterShown(page);
  await frameShown(page, 'marquee.png');
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await page.evaluate(() => (window.__frame = 'marquee-narrow'));
  const before = await activeAlt(page);
  /** Runs the app's clock a second at a time, so each rotation's requests are answered before the next is due. */
  const run = async (seconds) => {
    for (let i = 0; i < seconds; i++) {
      await page.clock.runFor(1000);
      await nextTask(page);
    }
  };
  const changedFrom = (alt) => page.waitForFunction((a) => (document.querySelector('.poster-layer.active')?.alt || a) !== a, alt, { timeout: 15000 });
  await run(11);
  await changedFrom(before);
  await until(() => warnings.length === 1, 'the log line');
  assert.equal(asked, 1, 'one request');
  assert.ok((await frameSrc(page)).endsWith('marquee.png'), 'the old frame stays');
  const shown = await activeAlt(page);
  await run(47); // 58 s or so after the failure
  assert.notEqual(await activeAlt(page), '', 'posters go on');
  assert.equal(asked, 1, 'not asked again within 60 s');
  assert.equal(warnings.length, 1);
  await run(14);
  await until(() => asked === 2, 'the second request');
  await run(3);
  assert.equal(asked, 2);
  assert.equal(warnings.length, 1, 'still one line for this frame');
  assert.ok((await frameSrc(page)).endsWith('marquee.png'));
  assert.ok(shown.startsWith('Poster: '));
  answers = true;
  await run(62);
  await frameShown(page, 'marquee-narrow.png');
  // A retry under way is asked for once and gives no `ctx` of its own; a frame that fails again after another was named gets a new line.
  await page.evaluate(() => localStorage.setItem('plexPoster.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('plexPoster.settings')), rotateSeconds: 3600 })));
  let parked = null;
  let retries = 0;
  await page.unroute('**/assets/frames/marquee-narrow.png');
  await page.route('**/assets/frames/marquee-narrow.png', (route) => (++retries === 2 ? (parked = route) : route.fulfill({ status: 404, body: '' })));
  await record(page);
  await page.addInitScript(() => {
    const real = HTMLImageElement.prototype.decode;
    window.__narrowDecodes = 0; // one for each load of the narrow frame
    HTMLImageElement.prototype.decode = function () {
      if (this.src.endsWith('marquee-narrow.png')) window.__narrowDecodes++;
      return real.call(this);
    };
  });
  await page.reload();
  await posterShown(page);
  await frameShown(page, 'marquee.png');
  await settled(page); // the first fade's end gives a `ctx` of its own
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  warnings.length = 0;
  /** Names a frame and has the app lay out, as a resize does. */
  const name = async (id) => {
    await page.evaluate((frame) => { window.__frame = frame; window.dispatchEvent(new Event('resize')); }, id);
    await page.clock.runFor(50); // the layout after a resize waits for an animation frame
  };
  await name('marquee-narrow');
  await until(() => warnings.length === 1, 'the first failure is logged');
  await run(61);
  await until(() => parked !== null, 'the retry is under way');
  await clearCtx(page);
  await run(3);
  assert.deepEqual(await ctxs(page), [], 'no ctx while the retry is loading');
  await name('marquee-narrow');
  await nextTask(page);
  assert.equal(await page.evaluate(() => window.__narrowDecodes), 2, 'one load for each try, however often the frame is named');
  assert.equal(retries, 2);
  await parked.fulfill({ status: 404, body: '' });
  await nextTask(page);
  assert.equal(warnings.length, 1, 'still one line');
  await name('marquee-glow');
  await frameShown(page, 'marquee-glow.png');
  await run(61);
  await name('marquee-narrow');
  await until(() => warnings.length === 2, 'another frame was named in between: a new line');
  check(`4 frame 404: posters change, the old frame stays, 1 request and 1 line for 59 s, a second request after 60 s (${asked} in all), then it comes on`);
});

// ---------- 5 (C5): midnight ----------
mCase('5 the day changes under a poster: one ctx with the new date, no poster drawn', { settings: seed(), clock: { time: new Date('2026-06-01T23:59:00') } }, async ({ page, app }) => {
  await record(page);
  await page.goto(app.url);
  await posterShown(page);
  await frameShown(page, 'marquee.png');
  await settled(page);
  await page.clock.pauseAt(new Date('2026-06-01T23:59:58'));
  const alt = await activeAlt(page);
  await clearCtx(page);
  await page.clock.runFor(10_000);
  await nextTask(page);
  const seen = await ctxs(page);
  assert.deepEqual(seen.map((c) => c.day), ['Tue Jun 02 2026'], `one ctx, of the new day: ${seen.map((c) => c.day)}`);
  assert.equal(`Poster: ${seen[0].poster}`, alt);
  assert.equal(await activeAlt(page), alt, 'no other poster was drawn');
  check('5 past midnight: exactly one ctx with the new date, and the same poster');
});

// ---------- 6 (C6): the list controls ----------
mCase('6 the list controls save lists in the order of their options, show what is ticked, and Cancel restores', { settings: seed({ frameRotationFrames: [] }) }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  const ticked = (name) => page.$$eval(`input[name="${name}"]:checked`, (els) => els.map((e) => e.value));
  await openSettings(page);
  assert.deepEqual(await ticked('transitionMix'), ['crossfade', 'slide', 'push', 'zoom'], 'the default mix is ticked');
  assert.equal(await page.isVisible('#transition-mix-row'), false, 'the mix is shown only for Random');
  assert.equal(await page.isVisible('#transition-direction-row'), false);
  await page.click('#advanced > summary');
  await page.selectOption('select[name="transition"]', 'random');
  assert.equal(await page.isVisible('#transition-mix-row'), true);
  assert.equal(await page.isVisible('#transition-direction-row'), true);
  await page.check('input[name="transitionMix"][value="cut"]');
  await page.uncheck('input[name="transitionMix"][value="slide"]');
  await page.check('input[name="frameRotationFrames"][value="marquee-glow"]');
  await page.check('input[name="frameRotationFrames"][value="marquee"]');
  await page.click('#settings-save');
  await closed(page);
  const s = await stored(page);
  assert.deepEqual(s.frameRotationFrames, ['marquee', 'marquee-glow'], 'option order, not the order of the ticks');
  assert.deepEqual(s.transitionMix, ['crossfade', 'cut', 'push', 'zoom']);
  await openSettings(page);
  assert.deepEqual(await ticked('frameRotationFrames'), ['marquee', 'marquee-glow']);
  assert.deepEqual(await ticked('transitionMix'), ['crossfade', 'cut', 'push', 'zoom']);
  await page.check('input[name="frameRotationFrames"][value="marquee-narrow"]');
  await page.click('#settings-cancel');
  await closed(page);
  assert.deepEqual((await stored(page)).frameRotationFrames, ['marquee', 'marquee-glow']);
  await openSettings(page);
  assert.deepEqual(await ticked('frameRotationFrames'), ['marquee', 'marquee-glow'], 'Cancel put it back');
  check('6 both list controls: saved as lists in option order, shown ticked when reopened, and restored by Cancel');
});

// ---------- 7 (C7): the caption carries the frame's brightness ----------
const NIGHT = { nightDim: true, nightDimStart: '00:00', nightDimEnd: '23:59', nightDimLevel: 50, nightDimTarget: 'frame' };
mCase('7 night dim on the frame dims #caption with it; on the stage it leaves #caption none', { settings: seed(NIGHT), clock: { time: NOON } }, async ({ page, app }) => {
  const filters = () => page.evaluate(() => ['frame', 'caption', 'stage'].map((id) => document.getElementById(id).style.filter));
  await page.goto(app.url);
  await posterShown(page);
  const [frame, caption, stage] = await filters();
  assert.match(frame, /brightness/);
  assert.equal(caption, frame, 'the caption has the frame\'s filter');
  assert.equal(stage, '');
  await openSettings(page);
  await page.selectOption('select[name="nightDimTarget"]', 'stage');
  await page.click('#settings-save');
  await closed(page);
  const after = await filters();
  assert.deepEqual(after.slice(0, 2), ['', ''], 'the stage is dimmed: frame and caption carry none');
  assert.match(after[2], /brightness/);
  check(`7 target frame: #caption has ${caption}; target stage: none`);
});

// ---------- 8 (C8): the limit is asked again after the frame has loaded ----------
const R_FRAME = `export function frameInForce(s, { poster }) { return poster?.title === 'Popcorn Skies' && window.__arm ? 'marquee-narrow' : s?.frameId ?? 'marquee'; }`;
mCase('8 a limit saved while a decoded poster waits for its frame: it is never put on', { settings: seed({ randomPoolSize: 4 }), clock: { time: NOON } }, async ({ page, app }) => {
  await recordActive(page);
  await serve(page, 'frame-choice.js', R_FRAME);
  const frame = await holder(page, '**/assets/frames/marquee-narrow.png', { armed: true });
  await record(page);
  await page.goto(app.url);
  await posterShown(page);
  await frameShown(page, 'marquee.png');
  for (let i = 0; i < 6 && (await activeAlt(page)) === 'Poster: Popcorn Skies'; i++) await nextPoster(page);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await page.evaluate(() => (window.__arm = true));
  for (let i = 0; i < 200 && !frame.parked.length; i++) {
    if (i % 10 === 0) await refresh(page);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  assert.equal(frame.parked.length, 1, 'the R title is decoded and waits for its frame');
  const onScreen = await activeAlt(page);
  assert.notEqual(onScreen, 'Poster: Popcorn Skies');
  await openSettings(page);
  await page.check('#household-toggle');
  await page.click('#settings-save');
  await closed(page);
  await page.evaluate(() => (window.__everActive.length = 0));
  await clearCtx(page);
  frame.release();
  // The next poster follows REFUSED_RETRY_MS later: with the app's clock standing still, nothing follows.
  for (let i = 0; i < 100; i++) {
    await nextTask(page);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.equal(await activeAlt(page), onScreen, 'nothing is drawn before the retry is due');
  await page.clock.runFor(1100);
  await page.waitForFunction((was) => { const a = document.querySelector('.poster-layer.active')?.alt || ''; return a !== '' && a !== was; }, onScreen, { timeout: 15000 });
  assert.equal(await page.evaluate(() => window.__everActive.includes('Poster: Popcorn Skies')), false, 'the R title was never active');
  assert.equal(await page.evaluate(() => document.body.classList.contains('poster-blocked')), false, 'the allowed poster on screen was never taken off');
  assert.ok((await ctxs(page)).every((c) => c.poster !== 'Popcorn Skies'), 'no ctx had it');
  assert.ok((await frameSrc(page)).endsWith('marquee.png'), 'its frame was not put on');
  check('8 limit saved while the R title waits for its frame: never active, the allowed poster stays and an allowed one follows');
});

// ---------- 9 (C9): a second poster while one waits ----------
mCase('9 a poster ready while another waits takes its place; a frame no longer named is not put on', { settings: seed(), clock: { time: NOON } }, async ({ page, app }) => {
  await blankPage(page, app);
  await serve(page, 'frame-choice.js', `export function frameInForce(s, { poster }) { return poster?.title === 'A' ? 'marquee-narrow' : s?.frameId ?? 'marquee'; }`);
  const narrow = await holder(page, '**/assets/frames/marquee-narrow.png', { armed: true });
  await recordActive(page);
  await page.route('**/no-such-frame.png', (route) => route.fulfill({ status: 404, body: '' }));
  await page.goto(`${app.url}blank.html`);
  // A first frame that fails: the stage is laid out all the same, with no frame.
  const bare = await page.evaluate(async () => {
    const { createDisplay } = await import('./js/display.js');
    const { defaults } = await import('./js/settings.js');
    const display = createDisplay(document, { log: { warn() {} } });
    let last = null;
    display.onLayout((ctx) => (last = ctx));
    const failed = await display.apply({ ...defaults(), frameId: 'custom', customFrameUrl: 'no-such-frame.png' }, new Date()).then(() => false, () => true);
    return { failed, box: last.box !== null };
  });
  assert.deepEqual(bare, { failed: true, box: true });
  await page.evaluate(async () => {
    const { createDisplay } = await import('./js/display.js');
    const { defaults } = await import('./js/settings.js');
    window.__settings = defaults();
    window.__display = createDisplay(document);
    window.__display.onLayout((ctx) => (window.__last = { session: ctx.session, moving: ctx.moving }));
    await window.__display.apply(window.__settings, new Date());
    const image = (color) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="60"><rect width="40" height="60" fill="${color}"/></svg>`)}`;
    const show = (title, color) => window.__display.show({ ratingKey: title, title }, image(color));
    window.__show = show;
    window.__a = show('A', 'red');
  });
  await until(() => narrow.parked.length === 1, "A's frame is asked for");
  assert.equal(await page.evaluate(() => window.__show('B', 'blue')), 'shown');
  narrow.release();
  assert.equal(await page.evaluate(() => window.__a), 'replaced');
  await frameShown(page, 'marquee.png');
  assert.equal(await activeAlt(page), 'Poster: B');
  assert.deepEqual(await page.evaluate(() => window.__everActive), ['Poster: B'], 'A was never on screen');

  // A change of nothing is no `ctx`.
  assert.equal(await page.evaluate(() => {
    let count = 0;
    window.__display.onLayout(() => count++);
    window.__display.setNowPlaying(null);
    window.__display.endSession();
    return count;
  }), 0, 'no session before and none after: no ctx');

  // A poster overtaken while it decodes is 'replaced', whether its decode then fails or ends well.
  const overtaken = await page.evaluate(async () => {
    const svg = (color) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="60"><rect width="40" height="60" fill="${color}"/></svg>`)}`;
    const show = (title, color) => window.__display.show({ ratingKey: title, title }, svg(color)).catch((e) => e.message);
    const failed = await Promise.all([show('D', 'red'), show('E', 'blue')]);
    const real = HTMLImageElement.prototype.decode;
    let end;
    HTMLImageElement.prototype.decode = () => new Promise((resolve) => (end = resolve));
    const first = show('F', 'green');
    const endFirst = end;
    HTMLImageElement.prototype.decode = real;
    const second = show('G', 'black');
    endFirst();
    return { failed, well: await Promise.all([first, second]) };
  });
  assert.deepEqual(overtaken, { failed: ['replaced', 'shown'], well: ['replaced', 'shown'] });

  // A session that ends while its poster waits for a frame does not come on with the poster.
  const waited = await holder(page, '**/assets/frames/marquee-narrow.png?s', { armed: true });
  await page.evaluate(() => window.__display.apply({ ...window.__settings, frameId: 'custom', customFrameUrl: 'assets/frames/marquee-narrow.png?s' }, new Date()).catch(() => {}) && undefined);
  await until(() => waited.parked.length === 1, 'the frame is asked for');
  await page.evaluate(() => {
    window.__c = window.__display.show({ ratingKey: 'C', title: 'C' }, `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="60"/>')}`, { session: { ratingKey: 'C' } });
  });
  await page.evaluate(() => window.__display.endSession());
  waited.release();
  assert.equal(await page.evaluate(() => window.__c), 'shown');
  assert.equal(await page.evaluate(() => window.__last.session), null, 'the session that ended is not on the ctx');

  // A change that is refused while the change before it is still fading: `moving` still ends.
  const refused = await page.evaluate(async () => {
    await window.__display.apply(window.__settings, new Date());
    const blob = () => new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="40" height="60"/>'], { type: 'image/svg+xml' });
    await window.__display.show({ ratingKey: 'P1', title: 'P1' }, blob());
    await window.__display.show({ ratingKey: 'P2', title: 'P2' }, blob());
    return window.__display.show({ ratingKey: 'P3', title: 'P3' }, blob(), { allowed: () => false });
  });
  assert.equal(refused, 'refused');
  await page.waitForFunction(() => window.__last.moving === false, null, { timeout: 8000 });

  // The same for an image given as an address, whose outgoing layer has no watch of its own: taking that layer does not end the fade of the poster coming in.
  await finishFades(page);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 10_000));
  assert.equal(await page.evaluate(async () => {
    const svg = (color) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="60"><rect width="40" height="60" fill="${color}"/></svg>`)}`;
    await window.__display.show({ ratingKey: 'S1', title: 'S1' }, svg('red'));
    document.getAnimations().forEach((a) => a.finish());
    await window.__display.show({ ratingKey: 'S2', title: 'S2' }, svg('blue'));
    document.getAnimations().forEach((a) => a.pause());
    return window.__display.show({ ratingKey: 'S3', title: 'S3' }, svg('green'), { allowed: () => false });
  }), 'refused');
  await runSeconds(page, 5);
  assert.equal(await page.evaluate(() => window.__last.moving), true, 'the fade of the poster coming in is still running');
  await finishFades(page);
  await page.waitForFunction(() => window.__last.moving === false);

  // A frame whose decode ends after another was named: settings name the narrow frame while the glow one is still coming.
  const late = await holder(page, '**/assets/frames/marquee-glow.png', { armed: true });
  await page.evaluate(() => {
    window.__frames = [];
    new MutationObserver(() => window.__frames.push(document.getElementById('frame').getAttribute('src'))).observe(document.getElementById('frame'), { attributes: true, attributeFilter: ['src'] });
    window.__p = window.__display.apply({ ...window.__settings, frameId: 'marquee-glow' }, new Date());
  });
  await until(() => late.parked.length === 1, 'the glow frame is asked for');
  await page.evaluate(() => window.__display.apply({ ...window.__settings, frameId: 'marquee-narrow' }, new Date()));
  await frameShown(page, 'marquee-narrow.png');
  late.release();
  await page.evaluate(() => window.__p);
  assert.deepEqual(await page.evaluate(() => window.__frames.filter((src) => src?.endsWith('marquee-glow.png'))), [], 'the glow frame, decoded late, is never put on');
  assert.ok((await frameSrc(page)).endsWith('marquee-narrow.png'));

  // A poster that waited fades in from nothing, also when its image is ready before the style of its hidden layer was worked out (D251 2).
  await finishFades(page);
  const start = await page.evaluate(async () => {
    const svg = (color) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="60"><rect width="40" height="60" fill="${color}"/></svg>`)}`;
    const opacity = (layer) => Number(getComputedStyle(layer).opacity);
    await window.__display.show({ ratingKey: 'H1', title: 'H1' }, svg('red'));
    document.getAnimations().forEach((a) => a.finish());
    await window.__display.show({ ratingKey: 'H2', title: 'H2' }, svg('blue'));
    document.getAnimations().forEach((a) => { a.pause(); a.currentTime = 100; });
    const leaving = document.querySelector('.poster-layer:not(.active)');
    const before = opacity(leaving);
    const real = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = () => Promise.resolve(); // ready at once: no style pass between
    try {
      await window.__display.show({ ratingKey: 'H3', title: 'H3' }, svg('green'));
    } finally {
      HTMLImageElement.prototype.decode = real;
    }
    return { before, alt: leaving.alt, at: opacity(leaving) };
  });
  assert.ok(start.before > 0, `the layer it takes is still part-way out: ${start.before}`);
  assert.equal(start.alt, 'Poster: H3');
  assert.equal(start.at, 0, 'the poster that waited starts from nothing');
  check("9 B takes A's place ('replaced'), A is never on screen; a frame decoded after another was named is not put on");
});

// ---------- 10 (C10): moving ----------
mCase('10 ctx.moving is true from the start of a change to its end, also a late one, and never for 0 ms', { settings: seed({ crossfadeMs: 4000 }), clock: { time: NOON } }, async ({ page, app }) => {
  await record(page);
  await page.goto(app.url);
  await posterShown(page);
  await frameShown(page, 'marquee.png');
  const finishFades = () => page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
  await finishFades();
  await page.waitForFunction(() => window.__ctx.at(-1).moving === false);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 60_000));
  const was = await activeAlt(page);
  await clearCtx(page);
  await refresh(page);
  await page.waitForFunction((w) => {
    const a = document.querySelector('.poster-layer.active')?.alt;
    if (!a || a === w) return false;
    document.getAnimations().forEach((x) => x.pause());
    return true;
  }, was, { timeout: 15000 });
  const start = (await ctxs(page)).filter((c) => `Poster: ${c.poster}` !== was);
  assert.equal(start[0].moving, true, 'the first ctx of the new poster says it is moving');
  await page.clock.runFor(20_000); // far past its time, and still fading
  await nextTask(page);
  assert.ok((await ctxs(page)).filter((c) => `Poster: ${c.poster}` !== was).every((c) => c.moving), 'a paused fade has not ended');
  await clearCtx(page);
  await finishFades();
  await page.waitForFunction(() => window.__ctx.some((c) => c.moving === false));
  await nextTask(page);
  assert.deepEqual((await ctxs(page)).map((c) => c.moving), [false], 'one ctx at the end');

  const never = async (label) => {
    await clearCtx(page);
    const before = await activeAlt(page);
    await refresh(page);
    await page.waitForFunction((w) => (document.querySelector('.poster-layer.active')?.alt || w) !== w, before, { timeout: 15000 });
    await nextTask(page);
    assert.ok((await ctxs(page)).length > 0 && (await ctxs(page)).every((c) => c.moving === false), label);
  };
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await never('reduced motion: never moving');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openSettings(page);
  await page.click('#advanced > summary');
  await page.fill('input[name="crossfadeMs"]', '0');
  await page.click('#settings-save');
  await closed(page);
  await never('0 ms: never moving');
  check('10 4000 ms: moving at the start, one moving:false at the late end; reduced motion and 0 ms: never');
});

// ---------- 11 (C12): the server identifier ----------
const rootRequests = async (page, app) => {
  const root = await holder(page, (url) => url.port === String(app.mockPort) && url.pathname === '/');
  return root;
};
const entries = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('plexPoster.posterIndex') || '[]'));
const titleOf = (alt) => alt.replace(/^Poster: /, '');
const idents = async (page, titles) => (await entries(page)).filter((e) => titles.includes(e.title)).map((e) => e.serverIdent);
mCase('11 showQr: one identifier request over three posters, kept on each cache entry; none with showQr off', { settings: seed({ showQr: true }) }, async ({ page, app }) => {
  await record(page);
  const root = await rootRequests(page, app);
  root.armed = true;
  await page.goto(app.url);
  await posterShown(page); // up with the answer held: the identifier never holds a poster back
  const titles = [titleOf(await activeAlt(page))];
  await until(async () => (await entries(page)).some((e) => e.title === titles[0]), 'the first entry is stored');
  assert.deepEqual(await idents(page, titles), [undefined]);
  await until(async () => (await lastCtx(page))?.moving === false, 'the first fade has ended, so nothing else is to lay out');
  await clearCtx(page);
  root.release();
  await until(async () => (await idents(page, titles))[0] === 'mock', 'the answer that came late is put on the stored entry');
  await until(async () => (await lastCtx(page))?.ident === 'mock', 'and the overlays have it');
  titles.push(titleOf(await nextPoster(page)), titleOf(await nextPoster(page)));
  await until(async () => (await idents(page, titles)).filter((v) => v === 'mock').length === new Set(titles).size, 'every entry holds it');
  assert.equal(root.seen, 1, 'one request for the page');

  await page.evaluate(() => {
    localStorage.setItem('plexPoster.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('plexPoster.settings')), showQr: false }));
  });
  root.seen = 0;
  await page.reload();
  await posterShown(page);
  await nextPoster(page);
  await nextTask(page);
  assert.equal(root.seen, 0, 'showQr off: no request');
  await page.evaluate(() => {
    localStorage.setItem('plexPoster.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('plexPoster.settings')), showQr: true }));
    localStorage.removeItem('plexPoster.posterIndex');
  });
  let failures = 0;
  await page.route((url) => url.port === String(app.mockPort) && url.pathname === '/', (route) => (failures++ ? route.fallback() : route.fulfill({ status: 500, body: '' })));
  await page.reload();
  await posterShown(page); // the failed read holds nothing back
  await until(() => failures === 1, 'the read is made');
  await nextPoster(page);
  await until(async () => (await entries(page)).some((e) => e.serverIdent === 'mock'), 'read again at the next poster');
  assert.equal(failures, 2);

  // The address changes before the answer comes: each server's answer is kept for that server. The two addresses of the mock answer differently, and
  // the frame the Save names is held, so a poster is drawn while the old address's client is still the one in use.
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await record(page);
  await page.evaluate((port) => {
    localStorage.setItem('plexPoster.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('plexPoster.settings')), serverUrl: `http://127.0.0.1:${port}`, frameId: 'custom', customFrameUrl: 'assets/frames/marquee.png?n=0' }));
    localStorage.removeItem('plexPoster.posterIndex');
  }, app.mockPort);
  const oldAsked = []; // every read of the old address, held until `answerOld`
  const answerOld = () => Promise.all(oldAsked.map((go) => go()));
  const answered = async (route, ident) => {
    const response = await route.fetch();
    const body = await response.json();
    body.MediaContainer.machineIdentifier = ident;
    await route.fulfill({ response, json: body });
  };
  await page.route((url) => url.port === String(app.mockPort) && url.pathname === '/', (route) => {
    if (new URL(route.request().url()).hostname === 'localhost') return answered(route, 'new-server');
    return new Promise((resolve) => oldAsked.push(() => answered(route, 'old-server').then(resolve)));
  });
  const moved = await holder(page, '**/assets/frames/marquee.png?n=1');
  // The old address's answer is let go when the case says: the read's own time limit (real time) must not end it first.
  await page.addInitScript(() => (AbortSignal.timeout = () => new AbortController().signal));
  await page.reload();
  await posterShown(page);
  const asked = titleOf(await activeAlt(page)); // the poster whose draw asked the old address
  await until(() => oldAsked.length > 0, 'the old address is asked who it is');
  await openSettings(page);
  moved.armed = true;
  await page.fill('input[name="customFrameUrl"]', 'assets/frames/marquee.png?n=1');
  await page.$eval('#manual-connection', (d) => (d.open = true));
  await page.fill('input[name="serverUrl"]', `http://localhost:${app.mockPort}`);
  await page.click('#settings-save');
  await closed(page);
  await until(async () => (await stored(page)).serverUrl.includes('localhost'), 'the new address is stored');
  const images = [];
  page.on('request', (r) => r.url().includes('/photo/') && images.push(new URL(r.url()).hostname));
  await refresh(page); // a poster of the old address's client, with the new address already stored
  await until(async () => (await page.evaluate(() => window.__ctx.length)) > 0 && moved.parked.length === 1, 'the frame is held');
  for (let i = 0; i < 30; i++) await nextTask(page);
  moved.release();
  await frameShown(page, 'marquee.png?n=1');
  const later = [titleOf(await nextPoster(page))];
  // The new address has the same rating keys: the late answer's title is drawn from it before the answer is let go.
  for (let i = 0; i < 40 && later.at(-1) !== asked; i++) later.push(titleOf(await nextPoster(page)));
  assert.equal(later.at(-1), asked, 'the title is drawn again, from the new address');
  await until(async () => (await idents(page, [asked]))[0] === 'new-server', 'its entry has the new server\'s identifier');
  // The page has read the old server's answer before the next poster is asked for.
  const read = page.waitForEvent('requestfinished', (r) => new URL(r.url()).hostname === '127.0.0.1' && new URL(r.url()).pathname === '/' && new URL(r.url()).port === String(app.mockPort));
  await answerOld();
  await read;
  for (let i = 0; i < 30; i++) await nextTask(page);
  later.push(titleOf(await nextPoster(page)));
  assert.deepEqual(await idents(page, [asked]), ['new-server'], 'the late answer of the old address is dropped');
  await until(async () => (await lastCtx(page)).ident === 'new-server', `a poster of the new address has its identifier: ${JSON.stringify(await lastCtx(page))}`);
  await until(async () => (await idents(page, later.slice(-1)))[0] === 'new-server', `and its entry: ${JSON.stringify(await entries(page))}`);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await page.evaluate((port) => localStorage.setItem('plexPoster.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('plexPoster.settings')), serverUrl: `http://127.0.0.1:${port}`, frameId: 'marquee' })), app.mockPort);

  // Jellyfin has no such identifier: posters show, nothing is asked for it.
  await page.evaluate((port) => {
    const movies = `b${'1'.padStart(31, '0')}`;
    localStorage.setItem('plexPoster.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('plexPoster.settings')), serverType: 'jellyfin', plexToken: 'jf-demo-token',
      serverUrl: `http://127.0.0.1:${port}`, libraryKey: movies, libraryKeys: [movies], libraryNames: ['Movies'], unwatchedOnly: false }));
  }, app.jellyfinPort);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.reload();
  await posterShown(page);
  await nextPoster(page);
  assert.deepEqual(errors, []);
  check(`11 showQr on: 1 identifier request for ${titles.length} posters, held or not, and each entry has it; off: none`);
});

// ---------- 12 (C13): a Save that tightens or removes is heard at once ----------
mCase('12 a Save gives every overlay its new settings in its own task; only the frame waits', { settings: seed({ showQr: true, qrAllowLan: true, captions: true, infoCaption: 'score', frameId: 'custom', customFrameUrl: 'assets/frames/marquee.png?n=0' }) }, async ({ page, app }) => {
  await record(page);
  const frames = await holder(page, /\/assets\/frames\/[a-z-]+\.png/);
  const identity = await holder(page, (url) => url.pathname === '/identity');
  await page.goto(app.url);
  await posterShown(page);
  await frameShown(page, 'marquee.png?n=0');
  let src = await frameSrc(page);
  let saves = 0;
  /** One Save with `change` made in the sheet and a frame named that was never loaded, whose file is held; `want` is what every ctx must say at once. */
  async function save(change, want, { held = frames } = {}) {
    const next = `assets/frames/marquee-glow.png?n=${++saves}`;
    await openSettings(page);
    await change();
    frames.armed = true;
    held.armed = true;
    await page.fill('input[name="customFrameUrl"]', next);
    await settled(page); // a fade's end after the Save would give a `ctx` the Save did not
    await clearCtx(page);
    await page.click('#settings-save');
    await closed(page);
    await nextTask(page);
    const first = (await ctxs(page)).at(-1);
    assert.ok(first, 'a ctx in the Save\'s task');
    for (const [k, v] of Object.entries(want)) assert.equal(first[k], v, `${k} at once: ${JSON.stringify(first)}`);
    assert.equal(first.src, src, 'with the frame still on screen');
    if (held !== frames) held.release();
    frames.release();
    src = next;
    await page.waitForFunction((url) => window.__ctx.at(-1).src === url, next, { timeout: 15000 });
  }
  await save(() => page.check('input[name="kioskMode"]'), { kiosk: true });
  await save(() => page.uncheck('input[name="showQr"]'), { showQr: false });
  await save(() => page.uncheck('input[name="qrAllowLan"]'), { lan: false });
  await save(() => page.uncheck('input[name="captions"]'), { captions: false });
  await save(() => page.selectOption('select[name="infoCaption"]', 'none'), { info: 'none' });
  await save(() => page.check('#household-toggle'), { limit: 'PG-13' });
  // A new server address in the same Save: the overlays do not wait for the server to say who it is.
  await save(async () => {
    await page.uncheck('input[name="kioskMode"]');
    await page.click('#manual-connection > summary');
    await page.fill('input[name="serverUrl"]', `http://localhost:${app.mockPort}`);
  }, { kiosk: false }, { held: identity });
  assert.equal(identity.seen > 0, true, 'the Save asked the server who it is');
  check('12 kiosk, showQr, qrAllowLan, captions, infoCaption, a lower limit and a new address: each in the Save\'s task with the old frame, then the new frame');
});

// ---------- 13 (C14): the session ends before anything is waited for ----------
// The household frame after the session is one not loaded before (`__over`), so its file can be held.
const SESSION_FRAME = `export function frameInForce(s, { session }) { return session ? 'marquee-narrow' : window.__over ? 'marquee-glow' : s?.frameId ?? 'marquee'; }`;
mCase('13 a session that is over leaves ctx.session null while the next poster and frame are still coming', { settings: seed({ showNowPlaying: true, nowPlayingPollSeconds: 5 }), clock: { time: NOON } }, async ({ page, app, mock }) => {
  await record(page);
  await serve(page, 'frame-choice.js', SESSION_FRAME);
  const posters = await holder(page, '**/photo/:/transcode*');
  const frames = await holder(page, '**/assets/frames/marquee-glow.png');
  await mock.play(1);
  await page.goto(app.url);
  await page.waitForFunction(() => document.querySelector('.poster-layer.active')?.alt === 'Poster: The Grand Marquee');
  await frameShown(page, 'marquee-narrow.png');
  await page.waitForFunction(() => window.__ctx.at(-1).session !== null);
  await settled(page); // a fade's end before the session's would be a `ctx` of the old session in the list cleared below
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await page.evaluate(() => caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k))))); // the next poster must be fetched
  await page.evaluate(() => (window.__over = true));
  await mock.stop();
  posters.armed = true;
  frames.armed = true;
  await clearCtx(page);
  for (let i = 0; i < 40 && !posters.parked.length; i++) {
    await page.clock.runFor(1000);
    await nextTask(page);
  }
  await until(() => posters.parked.length > 0 && frames.parked.length > 0, 'the next poster and the household frame are asked for');
  const heldBoth = async (label) => {
    const seen = await ctxs(page);
    assert.equal(seen.at(-1)?.session, null, `${label}: ctx.session is null: ${JSON.stringify(seen.at(-1))}`);
    assert.equal(await activeAlt(page), 'Poster: The Grand Marquee', `${label}: the playing poster stays`);
    assert.ok((await frameSrc(page)).endsWith('marquee-narrow.png'), `${label}: and its frame`);
    assert.ok(seen.every((c) => c.session === null || c.frame === 'marquee-narrow'), `${label}: never another frame with the old session`);
  };
  await heldBoth('both held');
  posters.release();
  await nextTask(page);
  await heldBoth('frame held');
  frames.release();
  await frameShown(page, 'marquee-glow.png');
  await page.waitForFunction(() => document.querySelector('.poster-layer.active')?.alt !== 'Poster: The Grand Marquee');
  assert.ok((await ctxs(page)).every((c) => c.session === null), 'no ctx had the old session after the end');
  check('13 session over: ctx.session null before the next poster or frame is released; the playing poster and its frame stay until both are ready');
});

// ---------- 14 (C15): one reading of the clock ----------
// Monday 2026-06-01; the slot applies on Tuesdays only and names a profile with the glow frame. frame-choice names the narrow frame for any
// Tuesday asked WITHOUT that profile in force: so a `ctx` of the new day under the old day's settings shows.
const DAY_FRAME = `export function frameInForce(s, { date }) {
  (window.__asked ||= []).push({ day: date?.toDateString(), profile: s?.profileName ?? null });
  return !s?.profileName && date?.getDate() === 2 ? 'marquee-narrow' : s?.frameId ?? 'marquee';
}`;
const PROFILE = { id: 'p1', name: 'Tuesday', maxContentRating: 'NC-17', limitNowPlaying: false, libraryKeys: ['1'], libraryNames: ['Movies'], genres: [], ratings: [], source: null, weighting: 'off', noRepeatDays: 0, frameId: 'marquee-glow' };
const PROFILED = { libraryKeys: ['1'], libraryNames: ['Movies'], maxContentRating: 'R', ratings: [], unwatchedOnly: false, profiles: [PROFILE], limitSlots: [{ start: '00:00', profile: 'p1', days: [2] }] };
const TUESDAY = 'Tue Jun 02 2026';
const stale = (page) => page.evaluate((day) => window.__asked.filter((a) => a.day === day && !a.profile), TUESDAY);
mCase('14 one reading of the clock: the new day is never asked about with the old day\'s settings', { settings: seed(PROFILED), clock: { time: new Date('2026-06-01T23:59:00') } }, async ({ page, app }) => {
  await record(page);
  await serve(page, 'frame-choice.js', DAY_FRAME);
  // While `__split` is a number, that many `new Date()` read the last millisecond of Monday and every later one reads Tuesday.
  await page.addInitScript(() => {
    window.addEventListener('DOMContentLoaded', () => {
      const Fake = window.Date;
      // A plain function that hands back the fake clock's own dates, so that `instanceof Date` stays true for every one of them.
      const Split = function (...args) {
        if (!new.target) return Fake();
        if (args.length || window.__split === undefined) return new Fake(...args);
        return new Fake(new Fake(2026, 5, 1, 23, 59, 59, 999).getTime() + (window.__reads++ < window.__split ? 0 : 2));
      };
      Split.prototype = Fake.prototype;
      for (const key of ['now', 'parse', 'UTC']) Split[key] = Fake[key].bind(Fake);
      window.Date = Split;
    });
  });
  const glow = await holder(page, '**/assets/frames/marquee-glow.png');
  await page.goto(app.url);
  await posterShown(page);
  await frameShown(page, 'marquee.png');
  const alt = await activeAlt(page);
  const visible = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await settled(page);

  // The clock passes midnight, found by the once-a-second check.
  await page.clock.pauseAt(new Date('2026-06-01T23:59:30'));
  glow.armed = true;
  await clearCtx(page);
  await page.clock.runFor(45_000);
  await until(() => glow.parked.length === 1, 'the profile\'s frame is asked for');
  await nextTask(page);
  assert.equal((await ctxs(page)).filter((c) => c.day === TUESDAY).length, 1, 'one layout for the new day');
  glow.release();
  await frameShown(page, 'marquee-glow.png');
  assert.deepEqual(await stale(page), [], 'once a second');
  assert.equal(await activeAlt(page), alt, 'the poster the profile allows stays');

  // The tab becomes visible after midnight: the clock is set on, no timer runs.
  await page.clock.setSystemTime(new Date('2026-06-01T12:00:00'));
  await visible();
  await frameShown(page, 'marquee.png');
  await page.clock.setSystemTime(new Date('2026-06-02T08:00:00'));
  await visible();
  await frameShown(page, 'marquee-glow.png');
  assert.deepEqual(await stale(page), [], 'a tab that becomes visible');

  // One check that straddles midnight, wherever in the handling of the event the day turns (other listeners read the clock too).
  await page.clock.setSystemTime(new Date('2026-06-01T23:59:30'));
  await visible();
  await frameShown(page, 'marquee.png');
  for (let split = 1; split <= 8; split++) {
    await page.evaluate((n) => { window.__reads = 0; window.__split = n; }, split);
    await visible();
    await page.evaluate(() => (window.__split = undefined));
    await nextTask(page);
    assert.deepEqual(await stale(page), [], `a check that straddles midnight after ${split} readings`);
    await visible(); // back to Monday's settings for the next turn
    await nextTask(page);
  }
  await frameShown(page, 'marquee.png');

  // A page that starts on the new day, and a clock that says 2020 until it is set.
  for (const start of [new Date('2026-06-02T08:00:00'), new Date('2020-01-01T00:00:00')]) {
    await page.clock.setSystemTime(start);
    await page.reload();
    await posterShown(page);
    await page.clock.setSystemTime(new Date('2026-06-02T09:00:00'));
    await visible();
    await frameShown(page, 'marquee-glow.png');
    assert.deepEqual(await stale(page), [], `a start at ${start.toDateString()}`);
  }
  check('14 midnight by a split reading, by the second timer, on a visible tab, at a start and from a 2020 clock: never the new date with the old settings');
});

// ---------- 15 (D250 1): a waiting poster is never painted ----------
// Names another frame for the R title while `__arm` is set, and a third one for every other title while `__armOther` is.
const WAIT_FRAME = `export function frameInForce(s, { poster }) {
  const r = poster?.title === 'Popcorn Skies';
  if (poster && r && window.__arm) return 'marquee-narrow';
  if (poster && !r && window.__armOther) return 'marquee-glow';
  return s?.frameId ?? 'marquee';
}`;
const layers = (page) =>
  page.evaluate(() => [...document.querySelectorAll('.poster-layer')].map((e) => ({ active: e.classList.contains('active'), opacity: Number(getComputedStyle(e).opacity), loaded: e.naturalWidth > 0, alt: e.alt })));
const waitingLayer = async (page) => (await layers(page)).find((l) => !l.active);
mCase('15 a poster waiting for its frame is painted on no layer, and comes on with its alt', { settings: seed({ randomPoolSize: 4, crossfadeMs: 10000 }), clock: { time: NOON } }, async ({ page, app }) => {
  await recordActive(page);
  // What each layer's opacity is in the task that gives it an image while it is not on screen: nothing is painted between.
  await page.addInitScript(() => {
    window.__atSrc = [];
    new MutationObserver((records) => {
      for (const { target } of records)
        if (target.classList?.contains('poster-layer') && !target.classList.contains('active') && target.getAttribute('src')) window.__atSrc.push(Number(getComputedStyle(target).opacity));
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['src'] });
  });
  await serve(page, 'frame-choice.js', WAIT_FRAME);
  const narrow = await holder(page, '**/assets/frames/marquee-narrow.png', { armed: true });
  const glow = await holder(page, '**/assets/frames/marquee-glow.png');
  await record(page);
  await page.goto(app.url);
  await posterShown(page);
  await frameShown(page, 'marquee.png');
  /** Holds every fade where it is: 3 s of its 10. */
  const holdFades = () => page.evaluate(() => document.getAnimations().forEach((a) => { a.pause(); a.currentTime = 3000; }));
  /** Asks for posters, each inside the fade of the one before, until `waiting()`. */
  const drawUntil = async (waiting) => {
    for (let i = 0; i < 40 && !waiting(); i++) {
      const was = await activeAlt(page);
      await refresh(page);
      await until(async () => waiting() || (await activeAlt(page)) !== was, 'another poster, or one that waits');
      if (!waiting()) await holdFades();
    }
    assert.ok(waiting(), 'a poster waits for its frame');
  };
  for (let i = 0; i < 6 && (await activeAlt(page)) === 'Poster: Popcorn Skies'; i++) await nextPoster(page);
  await finishFades(page);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  const was = await activeAlt(page);
  await refresh(page);
  await changedFrom(page, was);
  if ((await activeAlt(page)) === 'Poster: Popcorn Skies') {
    await finishFades(page);
    await nextPoster(page);
  }
  await holdFades();
  await page.evaluate(() => { window.__arm = true; window.__atSrc.length = 0; window.__everActive.length = 0; });
  await drawUntil(() => narrow.parked.length === 1);
  const front = (await layers(page)).find((l) => l.active);
  assert.ok(front.opacity > 0 && front.opacity < 1, `the fade is held part-way: ${front.opacity}`);
  await until(async () => (await waitingLayer(page)).loaded, 'the R title is decoded');
  assert.equal((await waitingLayer(page)).opacity, 0, 'the waiting R title is not painted');
  assert.equal((await waitingLayer(page)).alt, '', 'nor named: its alt comes with the change');
  assert.ok((await page.evaluate(() => window.__atSrc)).every((o) => o === 0), `not painted from the start of its draw: ${await page.evaluate(() => window.__atSrc)}`);
  await openSettings(page);
  await page.check('#household-toggle');
  await page.click('#settings-save');
  await closed(page);
  await nextTask(page);
  assert.equal((await waitingLayer(page)).opacity, 0, 'nor after the new limit');
  narrow.release();
  await until(async () => !(await waitingLayer(page)).loaded, 'the refused poster is taken off its layer');
  assert.equal((await waitingLayer(page)).opacity, 0, 'nor after it is refused');
  assert.equal(await page.evaluate(() => window.__everActive.includes('Poster: Popcorn Skies')), false, 'and it never came on');

  // The other half: the screen is blocked while an allowed poster waits. It comes on with its own `alt`.
  await page.evaluate(() => localStorage.setItem('plexPoster.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('plexPoster.settings')), maxContentRating: '' })));
  await page.reload();
  await posterShown(page);
  for (let i = 0; i < 20 && (await activeAlt(page)) !== 'Poster: Popcorn Skies'; i++) await nextPoster(page);
  assert.equal(await activeAlt(page), 'Poster: Popcorn Skies', 'the R title is up with no limit');
  await finishFades(page);
  glow.armed = true;
  await page.evaluate(() => (window.__armOther = true));
  for (let i = 0; i < 20 && !glow.parked.length; i++) {
    await refresh(page);
    await until(async () => glow.parked.length > 0 || (await activeAlt(page)) !== 'Poster: Popcorn Skies', 'another poster waits');
  }
  assert.equal(glow.parked.length, 1, 'an allowed poster waits for its frame');
  await openSettings(page);
  await page.check('#household-toggle');
  await page.click('#settings-save');
  await closed(page);
  assert.equal(await page.evaluate(() => document.body.classList.contains('poster-blocked')), true, 'the R title is taken off');
  glow.release();
  await page.waitForFunction(() => !document.body.classList.contains('poster-blocked') && document.querySelector('.poster-layer.active'), null, { timeout: 15000 });
  const on = await page.evaluate(() => ({ alt: document.querySelector('.poster-layer.active').alt, title: window.__ctx.at(-1).poster }));
  assert.ok(on.title && on.title !== 'Popcorn Skies', `an allowed poster: ${on.title}`);
  assert.equal(on.alt, `Poster: ${on.title}`, 'its alt is its title');
  check('15 the waiting poster is at opacity 0 from the start of its draw, through a new limit, inside a fade; a blocked screen then takes a poster with its alt');
});

// ---------- 16 (D250 2): a frame file that never answers ----------
mCase('16 a frame file that never answers holds a poster back for 20 s, and rotation goes on', { settings: seed({ rotateSeconds: 30 }), clock: { time: NOON } }, async ({ page, app }) => {
  const warnings = [];
  page.on('console', (m) => /frame image/i.test(m.text()) && warnings.push(m.text()));
  const narrow = await holder(page, '**/assets/frames/marquee-narrow.png', { armed: true });
  await serve(page, 'frame-choice.js', FRAME_BY_FLAG);
  await page.goto(app.url);
  await posterShown(page);
  await frameShown(page, 'marquee.png');
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await page.evaluate(() => (window.__frame = 'marquee-narrow'));
  const first = await activeAlt(page);
  for (let i = 0; i < 40 && !narrow.parked.length; i++) await runSeconds(page, 1);
  await until(() => narrow.parked.length === 1, 'the rotation asks for the frame');
  await runSeconds(page, 18);
  assert.equal(await activeAlt(page), first, 'it waits for the frame');
  await runSeconds(page, 3);
  await changedFrom(page, first);
  assert.ok((await frameSrc(page)).endsWith('marquee.png'), 'with the frame that was up');
  assert.equal(warnings.length, 1, `one log line: ${warnings}`);
  const second = await activeAlt(page);
  await runSeconds(page, 32);
  await changedFrom(page, second);
  check('16 a frame that never answers: the poster changes after 20 s under the old frame, and the next rotation draws again');
});

// ---------- 17 (D250 3): the selection changes while a poster waits ----------
const LIBRARY_FRAME = `export function frameInForce(s, { poster }) { return poster?.libraryKey === '1' && window.__arm ? 'marquee-narrow' : s?.frameId ?? 'marquee'; }`;
mCase('17 a library unticked while one of its posters waits for a frame: it is never put on', { settings: seed({ libraryKeys: ['1', '3'], libraryNames: ['Movies', 'Kids Movies'], randomPoolSize: 8 }), clock: { time: NOON } }, async ({ page, app }) => {
  await recordActive(page);
  await serve(page, 'frame-choice.js', LIBRARY_FRAME);
  const narrow = await holder(page, '**/assets/frames/marquee-narrow.png', { armed: true });
  await record(page);
  await page.goto(app.url);
  await posterShown(page);
  await frameShown(page, 'marquee.png');
  for (let i = 0; i < 20 && (await lastCtx(page)).lib !== '3'; i++) await nextPoster(page);
  assert.equal((await lastCtx(page)).lib, '3', 'a Kids poster is up');
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await page.evaluate(() => (window.__arm = true));
  for (let i = 0; i < 20 && !narrow.parked.length; i++) {
    const was = await activeAlt(page);
    await refresh(page);
    await until(async () => narrow.parked.length > 0 || (await activeAlt(page)) !== was, 'a poster of Movies waits');
  }
  assert.equal(narrow.parked.length, 1, 'a Movies poster waits for its frame');
  await openSettings(page);
  await page.uncheck('#library-list input[value="1"]');
  await page.click('#settings-save');
  await closed(page);
  await clearCtx(page);
  await page.evaluate(() => (window.__everActive.length = 0));
  narrow.release();
  // The next poster is drawn REFUSED_RETRY_MS after the refusal, which follows the frame's load: the clock is run until it is up.
  await until(async () => {
    await runSeconds(page, 2);
    return page.evaluate(() => window.__everActive.length > 0);
  }, 'the next poster is drawn');
  assert.ok((await ctxs(page)).every((c) => c.lib !== '1'), `no poster of the unticked library was on: ${JSON.stringify((await ctxs(page)).map((c) => [c.poster, c.lib]))}`);
  check('17 Movies unticked while a Movies poster waits: it is never on screen, and a Kids poster follows');
});

// ---------- 18 (D250 4): the ctx follows the player label and the progress bar ----------
mCase('18 the last ctx of the task in which the player label and progress bar appear or go has them as they are', { settings: seed({ showNowPlaying: true, nowPlayingPollSeconds: 5, showPlayer: true, showProgress: true, crossfadeMs: 4000 }), clock: { time: NOON } }, async ({ page, app, mock }) => {
  await record(page);
  await page.addInitScript(() => {
    window.__shownChanges = [];
    new MutationObserver((records) => {
      for (const { target, oldValue } of records) {
        if (!['progress', 'player-label'].includes(target.id) || (oldValue !== null) === target.hidden) continue;
        window.__shownChanges.push({ id: target.id, hidden: target.hidden, ctx: window.__ctx?.at(-1) });
      }
    }).observe(document, { subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['hidden'] });
  });
  await page.goto(app.url);
  await posterShown(page);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  const changes = () => page.evaluate(() => window.__shownChanges);
  const run = async (what) => {
    for (let i = 0; i < 40 && (await changes()).length < 2; i++) await runSeconds(page, 1);
    await until(async () => (await changes()).length >= 2, what);
    return changes();
  };
  await mock.play(1);
  for (const c of await run('the label and the bar appear')) {
    assert.equal(c.hidden, false, c.id);
    assert.ok(c.ctx.session !== null && c.ctx.bar === false && c.ctx.label === false, `${c.id} appears: ${JSON.stringify(c.ctx)}`);
  }
  await page.evaluate(() => (window.__shownChanges.length = 0));
  await mock.stop();
  for (const c of await run('the label and the bar go')) {
    assert.equal(c.hidden, true, c.id);
    assert.ok(c.ctx.session === null && c.ctx.bar === true && c.ctx.label === true, `${c.id} goes: ${JSON.stringify(c.ctx)}`);
  }
  check('18 the player label and progress bar appear and go: the last ctx of that task has them so');
});

// ---------- 19 (D250 6): a Save tries a failed frame again at once ----------
mCase('19 a Save that names a frame which just failed asks for it at once and reports it, with one log line in all', { settings: seed(), clock: { time: NOON } }, async ({ page, app }) => {
  const warnings = [];
  page.on('console', (m) => /frame image/i.test(m.text()) && warnings.push(m.text()));
  let asked = 0;
  await page.route('**/assets/frames/marquee-narrow.png', (route) => (asked++, route.fulfill({ status: 404, body: '' })));
  await page.addInitScript(() => {
    window.__toasts = [];
    new MutationObserver((records) => {
      for (const { target, addedNodes } of records) if (target.id === 'toast') window.__toasts.push([...addedNodes].map((n) => n.textContent).join(''));
    }).observe(document, { subtree: true, childList: true });
  });
  await page.goto(app.url);
  await posterShown(page);
  await frameShown(page, 'marquee.png');
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await openSettings(page);
  await page.click('#advanced > summary');
  await page.selectOption('select[name="frameId"]', 'marquee-narrow');
  await until(() => warnings.length === 1, 'the live preview fails');
  for (let i = 0; i < 10; i++) await nextTask(page);
  const before = asked;
  await page.click('#settings-save');
  await closed(page);
  await until(() => asked > before, 'the Save asks for the file again');
  await page.waitForFunction(() => window.__toasts.some((t) => /Could not load frame image/.test(t)));
  for (let i = 0; i < 10; i++) await nextTask(page);
  assert.equal(warnings.length, 1, `one log line: ${warnings}`);
  assert.ok((await frameSrc(page)).endsWith('marquee.png'), 'the frame on screen stays');
  check(`19 a Save inside 60 s of a failure asks again (${before} then ${asked}), reports it, one log line`);
});

// ---------- 20 (D250 8): before the first settings, and a frame check that throws ----------
const THROWING_FRAME = `export function frameInForce(s) {
  if (window.__boom) { window.__booms = (window.__booms || 0) + 1; throw new Error('boom'); }
  return window.__frame ?? s?.frameId ?? 'marquee';
}`;
mCase('20 a check or a resize before the first settings does nothing; a frame check that throws does not stop the sleep check', { settings: seed({ sleepEnabled: true, sleepStart: '12:02', sleepEnd: '13:00', wakeOnPlayback: false }), clock: { time: NOON } }, async ({ page, app }) => {
  await blankPage(page, app);
  await page.goto(`${app.url}blank.html`);
  const early = await page.evaluate(async () => {
    const { createDisplay } = await import('./js/display.js');
    const display = createDisplay(document);
    let given = 0;
    display.onLayout(() => given++);
    display.layout(); // what a resize calls
    display.checkFrame(new Date());
    display.setNowPlaying(null);
    return { given, frame: document.getElementById('frame').getAttribute('src') };
  });
  assert.deepEqual(early, { given: 0, frame: null });

  await page.route('**/assets/frames/marquee-narrow.png', (route) => route.fulfill({ status: 404, body: '' }));
  await serve(page, 'frame-choice.js', THROWING_FRAME);
  const warnings = [];
  page.on('console', (m) => /frame image/i.test(m.text()) && warnings.push(m.text()));
  await page.goto(app.url);
  await posterShown(page);
  await frameShown(page, 'marquee.png');
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await page.evaluate(() => { window.__frame = 'marquee-narrow'; window.dispatchEvent(new Event('resize')); });
  await page.clock.runFor(50);
  await until(() => warnings.length === 1, 'the frame fails, so it is checked again in 60 s');
  await page.evaluate(() => (window.__boom = true));
  await page.clock.runFor(150_000);
  await nextTask(page);
  assert.ok((await page.evaluate(() => window.__booms)) > 1, 'the frame check threw, each second');
  assert.equal(await page.evaluate(() => document.body.classList.contains('asleep')), true, 'and the sleep check ran all the same');
  check('20 before the first settings: no ctx and no error; a frame check that throws each second leaves the sleep check running');
});

// ---------- run ----------
const WORKERS = Number(process.env.E2E_MARQUEE_WORKERS || 4);
if (process.env.E2E_MARQUEE_ONLY) {
  const only = new RegExp(process.env.E2E_MARQUEE_ONLY);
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
