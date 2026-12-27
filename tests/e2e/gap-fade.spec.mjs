// A band's fade-out is waited for, and each poster keeps its own fit and its image to the end of the fade (R-FILL-3, D242): cases 46 to 57.
// They have their own spec so that neither this one nor gap-fill.spec.mjs comes near the runner's time limit (D243). The few helpers
// repeated here are small; importing gap-fill.spec.mjs would run all of its cases a second time.
// Each case runs against its own mock Plex (serveArgs: []), at 1080x1920.

import assert from 'node:assert/strict';
import { withApp } from './lib.mjs';

const cases = [];
const gapCase = (name, opts, fn) => cases.push({ name, opts: { serveArgs: [], viewport: { width: 1080, height: 1920 }, ...opts }, fn });
const check = (name) => console.log(`  ok  ${name}`);

/** The household pool of the two best-rated titles, drawn in turn by Refresh. */
const limitPool = (extra = {}) => (app) => ({
  plexToken: 'demo-token',
  serverUrl: `http://127.0.0.1:${app.mockPort}`,
  libraryKey: '1',
  rotateSeconds: 3600,
  showNowPlaying: false,
  pixelShift: false,
  frameId: 'marquee-glow',
  posterFit: 'contain',
  rotation: 0,
  randomPoolSize: 2,
  ...extra,
});

const posterShown = (page) => page.waitForFunction(() => [...document.querySelectorAll('.poster-layer.active')].some((i) => i.naturalWidth > 0), null, { timeout: 15000 });
const altOf = (page) => page.evaluate(() => document.querySelector('.poster-layer.active')?.alt || '');
const clickRefresh = (page) => page.evaluate(() => document.querySelector('[data-action="refresh"]').click());
const openSettings = async (page) => {
  await page.evaluate(() => document.querySelector('[data-action="settings"]').click());
  await page.waitForSelector('#settings[open]');
};
// In the window's own shape (no band at fit "contain"), all but a faint patch of it transparent, as in gap-fill case 15.
const WINDOW_SHAPED = '<svg xmlns="http://www.w3.org/2000/svg" width="759" height="1000" viewBox="0 0 759 1000"><rect x="300" y="450" width="160" height="100" fill="#2a4a6a" fill-opacity=".02"/></svg>';

// ---------- The fades: a band's fade-out is waited for, and each poster keeps its own fit and its image ----------
// No case waits on real time. The page's fake clock is paused before a change and moved with runFor (the app's timers); the CSS fades do not
// follow it, so they are paused, set part-way, finished or cancelled through document.getAnimations().
// The poster cache is taken away so every draw asks the transcoder, which is answered here with the shape the case wants next, whatever
// title the engine drew: `tall` is 2:3 with its stripes at the top (a pillarbox at fit "contain"), `window` is the window's own shape (759 x 1000, no band).
const TALL_SHAPE = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900" viewBox="0 0 600 900"><rect width="600" height="900" fill="#203040"/>${Array.from({ length: 12 }, (_, i) => `<rect x="0" y="${i * 20}" width="600" height="10" fill="#fff"/>`).join('')}</svg>`;
const SHAPES = { tall: TALL_SHAPE, window: WINDOW_SHAPED };

const fadeCase = (name, extra, fn) => gapCase(name, {
  settings: limitPool({ gapFill: 'blur', crossfadeMs: 4000, ...extra }),
  clock: { time: new Date('2026-06-01T12:00:00Z') },
}, async ({ page, app }) => {
  const next = { shape: 'tall' };
  await page.route('**/photo/:/transcode*', (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: SHAPES[next.shape] }));
  await page.addInitScript(() => {
    Object.defineProperty(window, 'caches', { configurable: true, value: undefined });
    window.__swallow = false; // while true no transitionend reaches the app
    window.addEventListener('transitionend', (e) => window.__swallow && e.stopImmediatePropagation(), true);
    window.__resizes = 0;
    window.addEventListener('resize', () => window.__resizes++);
    window.__holdDecode = false; // while true a poster layer's decode() waits for window.__release()
    const decode = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = function () {
      if (!window.__holdDecode || !this.classList.contains('poster-layer')) return decode.call(this);
      window.__held = this.id;
      return new Promise((resolve) => { window.__release = resolve; }).then(() => decode.call(this));
    };
  });
  /** Draws the first poster in `shape`, finishes its fades and stops the clock. */
  const start = async (shape = 'tall') => {
    next.shape = shape;
    await page.goto(app.url);
    await posterShown(page);
    await finishFades(page);
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 60000));
    await finishFades(page);
  };
  /** The next poster, in `shape`; its fades are paused `part` of the way through, in the very task that sees it on screen. */
  const change = async (shape, part = 0.4) => {
    next.shape = shape;
    const was = await altOf(page);
    await clickRefresh(page);
    await page.waitForFunction(({ was, part }) => {
      const now = document.querySelector('.poster-layer.active');
      if (!now || now.alt === was) return false;
      for (const a of document.getAnimations()) {
        a.pause();
        a.currentTime = part * a.effect.getTiming().duration;
      }
      return true;
    }, { was, part }, { timeout: 15000 });
  };
  await fn({ page, start, change, next });
});

const finishFades = (page) => page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
const pauseFades = (page, part = 0.4) => page.evaluate((part) => {
  for (const a of document.getAnimations()) {
    a.pause();
    a.currentTime = part * a.effect.getTiming().duration;
  }
}, part);
const swallow = (page, on = true) => page.evaluate((on) => { window.__swallow = on; }, on);
const band = (page) => page.evaluate(() => {
  const box = document.getElementById('poster-box');
  return { open: box.classList.contains('gap-open'), bg: getComputedStyle(box).backgroundColor, hidden: document.getElementById('gap-fill').hidden };
});
const OPEN = { open: true, bg: 'rgba(0, 0, 0, 0)', hidden: false };
const BACK = { open: false, bg: 'rgb(0, 0, 0)', hidden: false };
/** The band is handed back without the clock moving: the fade's own end did it. */
const handedBack = (page) => page.waitForFunction(() => !document.getElementById('poster-box').classList.contains('gap-open'), null, { timeout: 5000 });
const sendEnd = (page, sel) => page.evaluate((sel) => document.querySelector(sel).dispatchEvent(new TransitionEvent('transitionend', { propertyName: 'opacity', bubbles: true })), sel);
/** Both poster layers, the one on screen (`now`) and the one going out (`out`): their fit, focus, image and picture edges (screen px). */
const posters = (page) => page.evaluate(() => {
  const read = (l) => {
    const cs = getComputedStyle(l);
    const b = l.getBoundingClientRect();
    let width = b.width;
    let height = b.height;
    if (cs.objectFit === 'contain' && l.naturalWidth > 0) {
      const k = Math.min(b.width / l.naturalWidth, b.height / l.naturalHeight);
      width = l.naturalWidth * k;
      height = l.naturalHeight * k;
    }
    return {
      fit: cs.objectFit,
      focusY: parseFloat(cs.objectPosition.split(' ')[1]) / 100,
      opacity: Number(cs.opacity),
      src: l.getAttribute('src'),
      boxWidth: b.width,
      edges: [b.left + (b.width - width) / 2, b.top + (b.height - height) / 2, width, height],
    };
  };
  const layers = [...document.querySelectorAll('.poster-layer')];
  return { now: read(layers.find((l) => l.classList.contains('active'))), out: read(layers.find((l) => !l.classList.contains('active'))) };
});
const sameEdges = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 1);
/** A window resize the app has seen, and the frame it asks for run. */
const resized = async (page, act) => {
  const n = await page.evaluate(() => window.__resizes);
  await act();
  await page.waitForFunction((n) => window.__resizes > n, n, { timeout: 5000 });
  await page.clock.runFor(50);
};
/** A field of Settings changed and saved. */
const saveSetting = async (page, name, value) => {
  await openSettings(page);
  await page.evaluate(() => { document.getElementById('advanced').open = true; });
  await page.fill(`input[name="${name}"]`, String(value));
  await page.click('#settings-save');
  await page.waitForFunction((v) => !document.getElementById('settings').open && JSON.parse(localStorage.getItem('plexPoster.settings')).crossfadeMs === v, value, { timeout: 5000 });
};

// 46 (E2, E8): a fade that still runs past crossfadeMs + 500 ms is waited for.
fadeCase('46 a band\'s fade-out is waited for however late it runs', {}, async ({ page, start, change }) => {
  await start('tall');
  await change('window');
  await page.clock.runFor(4501);
  assert.deepEqual(await band(page), OPEN, 'a running fade at 4501 ms keeps the box transparent');
  await page.clock.runFor(6000);
  assert.deepEqual(await band(page), OPEN, 'and long after, at 10501 ms: there is no upper limit');
  await sendEnd(page, '#gap-fill .gap-tint');
  assert.deepEqual(await band(page), OPEN, 'an end event while the fade still runs hands nothing back');
  await finishFades(page);
  await handedBack(page);
  assert.deepEqual(await band(page), BACK);

  await change('tall');
  await finishFades(page);
  await openSettings(page);
  await page.selectOption('select[name="gapFill"]', 'none');
  await pauseFades(page);
  await page.clock.runFor(4501);
  assert.deepEqual(await band(page), OPEN, 'Gap fill off: the layer stays while its fade runs');
  await finishFades(page);
  await page.waitForFunction(() => document.getElementById('gap-fill').hidden, null, { timeout: 5000 });
  assert.equal((await band(page)).open, false);

  // Turned off while a fade-out already runs: the layer leaves when that fade ends.
  await page.selectOption('select[name="gapFill"]', 'blur');
  await page.click('#settings-save');
  await finishFades(page);
  await change('window');
  await openSettings(page);
  await page.selectOption('select[name="gapFill"]', 'none');
  await pauseFades(page);
  assert.deepEqual(await band(page), OPEN);
  await finishFades(page);
  await page.waitForFunction(() => document.getElementById('gap-fill').hidden, null, { timeout: 5000 });
  check('46 a fade running at 4501 ms is waited for, with a poster change and with Gap fill off');
});

// 47 (E3, E4): every end event is missed.
fadeCase('47 a missed end of the fade is noticed', {}, async ({ page, start, change }) => {
  await start('tall');
  await swallow(page);
  await change('window');
  await finishFades(page);
  await page.clock.runFor(4500);
  assert.deepEqual(await band(page), BACK, 'finished fade, no event: handed back by crossfadeMs + 500');

  await swallow(page, false);
  await change('tall');
  await finishFades(page);
  await saveSetting(page, 'crossfadeMs', 0);
  await finishFades(page);
  await swallow(page);
  await change('window');
  await page.clock.runFor(500);
  assert.deepEqual(await band(page), BACK, 'no fade at all: handed back 500 ms after the change');

  await swallow(page, false);
  await change('tall');
  await saveSetting(page, 'crossfadeMs', 4000);
  await finishFades(page);
  await swallow(page);
  await change('window');
  await page.clock.runFor(6000);
  assert.deepEqual(await band(page), OPEN, 'the fade ends late: still waiting at 6000 ms');
  await finishFades(page);
  await page.clock.runFor(500);
  assert.deepEqual(await band(page), BACK, 'and noticed within 500 ms of its end');
  check('47 the band is handed back without the event: finished fade, no fade at all, late fade');
});

// 48 (E5, E6): the next poster leaves a band again; nothing left over from the fade-out closes it.
fadeCase('48 an earlier fade\'s end never closes a new band', {}, async ({ page, start, change }) => {
  await start('tall');
  await change('window');
  await change('tall');
  for (let i = 0; i < 2; i++) await sendEnd(page, '#gap-fill .gap-tint');
  assert.deepEqual(await band(page), OPEN, 'events while the new band fades in');
  await finishFades(page);
  for (let i = 0; i < 2; i++) await sendEnd(page, '#gap-fill .gap-tint');
  await page.clock.runFor(4501);
  assert.deepEqual(await band(page), OPEN, 'events and time after it is in');
  await change('window');
  await finishFades(page);
  await handedBack(page); // and the next fade-out is watched afresh
  check('48 a new band stays open through a repeated end event and 4501 ms');
});

// 49 (T1, T5): the outgoing poster keeps "contain" while the incoming one covers.
fadeCase('49 the outgoing poster keeps its contain fit', {}, async ({ page, start, change }) => {
  await start('tall');
  const before = (await posters(page)).now;
  assert.equal(before.fit, 'contain');
  await change('window');
  let p = await posters(page);
  assert.equal(p.now.fit, 'cover', 'the incoming one has its gap closed');
  assert.equal(p.out.fit, 'contain');
  assert.ok(sameEdges(p.out.edges, before.edges), `the picture did not move: ${before.edges} then ${p.out.edges}`);
  await resized(page, () => page.evaluate(() => window.dispatchEvent(new Event('resize'))));
  p = await posters(page);
  assert.equal(p.out.fit, 'contain', 'after a resize event that changes no size');
  assert.ok(sameEdges(p.out.edges, before.edges));
  await resized(page, () => page.setViewportSize({ width: 900, height: 1600 }));
  p = await posters(page);
  assert.equal(p.out.fit, 'contain', 'in a new window');
  assert.ok(p.out.boxWidth < before.boxWidth - 100 && Math.abs(p.out.boxWidth - p.now.boxWidth) < 0.5, `laid out in the new window: ${p.out.boxWidth} from ${before.boxWidth}`);
  check('49 the outgoing poster stays contain, unmoved, through two resizes');
});

// 50 (T2, T3, T5): the reverse order, then a third poster, then a setting that is not Poster fit or Gap fill.
fadeCase('50 the outgoing poster keeps its cover fit, and a reused layer takes the new one', {}, async ({ page, start, change }) => {
  await start('window');
  assert.equal((await posters(page)).now.fit, 'cover');
  await change('tall');
  let p = await posters(page);
  assert.deepEqual([p.out.fit, p.now.fit], ['cover', 'contain']);
  await change('tall');
  p = await posters(page);
  assert.equal(p.now.fit, 'contain', 'the reused layer does not keep the first poster\'s cover');
  assert.equal(p.out.fit, 'contain', 'the second poster keeps its own');
  await finishFades(page);
  await change('window');
  await change('tall');
  p = await posters(page);
  assert.deepEqual([p.out.fit, p.now.fit], ['cover', 'contain']);
  await openSettings(page);
  await page.fill('input[name="posterScale"]', '80');
  await page.waitForFunction(() => document.querySelector('.poster-layer.active').getBoundingClientRect().width < 800, null, { timeout: 5000 });
  assert.equal((await posters(page)).out.fit, 'cover', 'a new scale lays out again, and the outgoing poster keeps its fit');
  check('50 the outgoing poster stays cover; a reused layer has the new poster\'s fit; a new scale keeps it');
});

// 51 (E9, T4): reduced motion.
fadeCase('51 reduced motion: the poster changes at once and the band still fades to the end', {}, async ({ page, start, change }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start('tall');
  await change('window');
  const p = await posters(page);
  assert.deepEqual([p.now.opacity, p.now.fit], [1, 'cover']);
  await page.clock.runFor(4501);
  assert.deepEqual(await band(page), OPEN);
  await finishFades(page);
  await handedBack(page);
  check('51 reduced motion: incoming poster at once, the band waited for');
});

// 52 (O1, O2, O3): the outgoing image.
fadeCase('52 the outgoing image stays until its fade has ended', {}, async ({ page, start, change, next }) => {
  const gone = async () => (await posters(page)).out.src === null;
  await start('tall');
  await page.evaluate(() => {
    const revoke = URL.revokeObjectURL.bind(URL);
    window.__revoked = [];
    URL.revokeObjectURL = (url) => { window.__revoked.push(url); revoke(url); };
  });
  await change('window');
  const old = (await posters(page)).out.src;
  const released = () => page.evaluate((url) => window.__revoked.includes(url), old);
  await page.clock.runFor(4201);
  assert.equal(await gone(), false, 'still fading at 4201 ms');
  assert.equal(await released(), false, 'its object URL is kept while it fades');
  await sendEnd(page, '.poster-layer:not(.active)');
  assert.equal(await gone(), false, 'an end event while it fades removes nothing');
  await finishFades(page);
  await page.clock.runFor(200);
  assert.equal(await gone(), true, 'gone after the fade');
  assert.equal(await released(), true, 'and its object URL is released');

  await swallow(page);
  await change('tall');
  await page.clock.runFor(4201);
  assert.equal(await gone(), false);
  await finishFades(page);
  await page.clock.runFor(200);
  assert.equal(await gone(), true, 'also with the event missed');

  await change('window');
  await page.evaluate(() => document.getAnimations().forEach((a) => a.cancel()));
  await page.clock.runFor(4200);
  assert.equal(await gone(), true, 'a cancelled transition: nothing to wait for');

  await swallow(page, false);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await change('tall');
  await page.clock.runFor(4400);
  assert.equal(await gone(), true, 'reduced motion');

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await finishFades(page);
  await change('window');
  await change('tall');
  const third = (await posters(page)).now.src;
  await finishFades(page);
  await page.clock.runFor(6000);
  assert.equal((await posters(page)).now.src, third, 'the third poster keeps its image');
  assert.ok(third);

  // A poster still loading into the layer when the old poster's fade ends there keeps its image.
  await change('window');
  await page.evaluate(() => { window.__holdDecode = true; });
  next.shape = 'tall';
  await clickRefresh(page);
  await page.waitForFunction(() => window.__held, null, { timeout: 15000 });
  const loading = (await posters(page)).out.src;
  assert.ok(loading);
  await finishFades(page);
  await page.clock.runFor(4200);
  assert.equal((await posters(page)).out.src, loading, 'the old fade\'s end does not take the loading poster\'s image');
  await page.evaluate(() => window.__release());
  await page.waitForFunction((src) => document.querySelector('.poster-layer.active').getAttribute('src') === src, loading, { timeout: 5000 });
  check('52 the outgoing image goes only after its fade, and never takes the next poster\'s');
});

// 53 (E10): the transition is cancelled.
fadeCase('53 a cancelled fade does not hold the band for good', {}, async ({ page, start, change }) => {
  await start('tall');
  await change('window');
  await page.evaluate(() => document.getAnimations().forEach((a) => a.cancel()));
  await page.clock.runFor(5001);
  assert.deepEqual(await band(page), BACK);
  // And with the tint already at 0: Gap fill turned off takes the layer away by the first look.
  await openSettings(page);
  await page.selectOption('select[name="gapFill"]', 'none');
  await page.clock.runFor(4500);
  assert.equal((await band(page)).hidden, true);
  check('53 transition cancelled: the band is handed back by 5001 ms');
});

// 54 (T6, T7): Poster fit and Gap fill changed during the fade.
fadeCase('54 a new Poster fit or Gap fill applies to each poster by its own shape', { gapFill: 'none' }, async ({ page, start, change }) => {
  await start('tall');
  await change('window');
  await openSettings(page);
  const fits = async (gapFill, posterFit) => {
    await page.selectOption('select[name="gapFill"]', gapFill);
    await page.selectOption('select[name="posterFit"]', posterFit);
    const p = await posters(page);
    return [p.out.fit, p.now.fit];
  };
  assert.deepEqual(await fits('blur', 'contain'), ['contain', 'cover']);
  assert.deepEqual(await fits('none', 'contain'), ['contain', 'contain']);
  assert.deepEqual(await fits('none', 'cover'), ['cover', 'cover']);
  assert.deepEqual(await fits('blur', 'contain'), ['contain', 'cover']);
  assert.deepEqual(await fits('crop', 'contain'), ['cover', 'cover']);
  const focus = (await posters(page)).out.focusY;
  assert.ok(focus < 0.05, `the outgoing poster is cut about its own stripes: ${focus}`);
  await page.click('#settings-cancel');
  await finishFades(page);
  await change('tall'); // now the window-shaped one goes out
  await openSettings(page);
  assert.deepEqual(await fits('blur', 'contain'), ['cover', 'contain']);
  assert.deepEqual(await fits('none', 'contain'), ['contain', 'contain'], 'Gap fill off: both have the Poster fit setting');
  check('54 Gap fill and Poster fit switched mid-fade: each poster by its own shape');
});

// 55 (E7, E11): a layout during the fade-out neither starts the time again nor hands back twice.
fadeCase('55 a layout during the fade-out keeps its first look', {}, async ({ page, start, change }) => {
  await start('tall');
  await swallow(page);
  await page.evaluate(() => {
    window.__closed = 0;
    new MutationObserver((records) => {
      for (const r of records) if (/\bgap-open\b/.test(r.oldValue) && !r.target.classList.contains('gap-open')) window.__closed++;
    }).observe(document.getElementById('poster-box'), { attributes: true, attributeFilter: ['class'], attributeOldValue: true });
  });
  const acts = {
    'a resize': async () => {
      await resized(page, () => page.evaluate(() => window.dispatchEvent(new Event('resize'))));
      return 50;
    },
    'a third poster without a band': async () => {
      await change('window');
      return 0;
    },
    'Cross-fade saved as 10000': async () => {
      await saveSetting(page, 'crossfadeMs', 10000);
      return 0;
    },
  };
  for (const [what, act] of Object.entries(acts)) {
    await page.evaluate(() => { window.__closed = 0; });
    await change('window');
    await page.clock.runFor(2000);
    const spent = await act();
    await finishFades(page);
    await page.clock.runFor(4501 - 2000 - spent);
    assert.deepEqual(await band(page), BACK, `${what}: handed back 4501 ms after the change`);
    await page.clock.runFor(12000);
    assert.equal(await page.evaluate(() => window.__closed), 1, `${what}: handed back once`);
    if (what !== 'Cross-fade saved as 10000') {
      await change('tall');
      await finishFades(page);
    }
  }
  check('55 resize, next poster and a new Cross-fade leave one hand-back at its time');
});

// 56 (E2, E3, E10, D245): a running fade is waited for by its own end, not by look after look.
// Input: Cross-fade 4000, a band's fade-out paused part-way, every transitionend swallowed, and the page's clock run 60 s on.
// Right: the tint and the outgoing layer have each been looked at once (the first look), and the fade's end or cancel is then seen with the
// clock standing still. The code of 00c1504b looked every 500 ms (the tint, 112 looks) and every 200 ms (the layer, 280) for as long as
// the fade ran; a driven clock outruns a CSS fade, and jellyfin case 14 paid some 2100 looks for each of its rotations until it was cut off.
// Its last part pins that waiting by the fade's end leaves no watch behind on a layer taken back for a later poster.
fadeCase('56 a running fade is waited for without repeated looks', {}, async ({ page, start, change }) => {
  const gone = async () => (await posters(page)).out.src === null;
  const imageGone = () => page.waitForFunction(() => !document.querySelector('.poster-layer:not(.active)').hasAttribute('src'), null, { timeout: 5000 });
  await start('tall');
  await page.evaluate(() => {
    const read = Element.prototype.getAnimations;
    window.__looks = [];
    Element.prototype.getAnimations = function (...args) {
      window.__looks.push(this.classList.contains('gap-tint') ? 'tint' : this.id);
      return read.apply(this, args);
    };
  });
  await swallow(page);
  await change('window');
  const out = await page.evaluate(() => document.querySelector('.poster-layer:not(.active)').id);
  await page.evaluate(() => { window.__looks = []; });
  await page.clock.runFor(60000);
  assert.deepEqual(await page.evaluate(() => window.__looks.sort()), [out, 'tint'].sort(), 'one look each in 60 s of a running fade');
  assert.deepEqual(await band(page), OPEN);
  assert.equal(await gone(), false);
  await finishFades(page);
  await handedBack(page);
  await imageGone();

  // Cancelled after the first look: seen at once, too.
  await change('tall');
  await finishFades(page);
  await change('window');
  await page.clock.runFor(4501);
  await page.evaluate(() => document.getAnimations().forEach((a) => a.cancel()));
  await handedBack(page);
  await imageGone();

  // Another fade takes the place of the one waited for: that one is waited for in turn.
  await change('tall');
  await finishFades(page);
  await change('window');
  await page.clock.runFor(4501);
  await page.evaluate(() => {
    const tint = document.querySelector('#gap-fill .gap-tint');
    tint.getAnimations().forEach((a) => a.cancel());
    tint.animate([{ opacity: 1 }, { opacity: 0 }], 4000).pause();
  });
  await page.clock.runFor(100);
  assert.deepEqual(await band(page), OPEN, 'the replacing fade still runs');
  await finishFades(page);
  await handedBack(page);

  // A new band ends the watch: the end of the fade it was waiting on closes nothing.
  await change('tall');
  await finishFades(page);
  await change('window');
  await page.clock.runFor(4501);
  await change('tall');
  await finishFades(page);
  await page.clock.runFor(100);
  assert.deepEqual(await band(page), OPEN, 'the new band stays open');

  // Posters that change inside each other's fades leave no watch behind: a layer taken back has its old watch ended.
  for (const shape of ['window', 'tall', 'window', 'tall', 'window']) {
    await change(shape);
    await page.clock.runFor(4501);
  }
  const shown = await page.evaluate(() => document.querySelector('.poster-layer.active').id);
  await page.evaluate(() => { window.__looks = []; });
  await page.evaluate(() => document.getAnimations().forEach((a) => a.cancel()));
  await handedBack(page);
  await imageGone();
  const looked = await page.evaluate(() => window.__looks);
  assert.deepEqual(looked.filter((id) => id === shown), [], 'no watch is left on the poster on screen');
  assert.equal(looked.filter((id) => id.startsWith('poster-')).length, 1, `one image watch: ${looked}`);
  check('56 one look for a running fade; its end, cancel or replacement is followed without the clock');
});

// 57 (E2, O1, D246): an animation that has finished but keeps its end state is no fade.
// Input: Cross-fade 4000, a band's fade-out, and on each watched node (the tint, the outgoing layer) a finished animation with
// fill 'forwards', which getAnimations() goes on returning. Right: the band and the image are handed back within their margins, or by
// the fade's own end event with the clock standing still, and the page still answers. Without the playState filter a look finds that
// animation, its `finished` has settled, and it looks again in the next microtask without end: the page hangs, and the limit below,
// the test runner's own and no timer of the page's, fails the case.
fadeCase('57 a finished animation that keeps its end state holds no watch', {}, async ({ page, start, change }) => {
  const keepEnds = () => page.evaluate(() => {
    const nodes = [document.querySelector('#gap-fill .gap-tint'), document.querySelector('.poster-layer:not(.active)')];
    window.__kept = nodes.map((node) => node.animate([{ outlineColor: 'red' }, { outlineColor: 'red' }], { duration: 40, fill: 'forwards' }));
    window.__kept.forEach((a) => a.finish());
  });
  const kept = () => page.evaluate(() => window.__kept.map((a) => a.effect.target.getAnimations().includes(a) && a.playState));
  const handed = async () => [await band(page), (await posters(page)).out.src];
  const answers = async (act) => {
    let timer;
    const hung = new Promise((resolve, reject) => { timer = setTimeout(() => reject(new Error('the page no longer answers')), 20000); });
    try {
      await Promise.race([act(), hung]);
    } finally {
      clearTimeout(timer);
    }
  };
  await answers(async () => {
    // The timed look: every end event is missed.
    await start('tall');
    await swallow(page);
    await change('window');
    await keepEnds();
    await finishFades(page);
    await page.clock.runFor(4500);
    assert.deepEqual(await handed(), [BACK, null], 'the timed looks: handed back by crossfadeMs + 500');
    assert.deepEqual(await kept(), ['finished', 'finished'], 'both animations were there to be seen');

    // The end event: the clock does not move.
    await page.evaluate(() => window.__kept.forEach((a) => a.cancel()));
    await swallow(page, false);
    await change('tall');
    await finishFades(page);
    await change('window');
    await keepEnds();
    await finishFades(page);
    await handedBack(page);
    await page.waitForFunction(() => !document.querySelector('.poster-layer:not(.active)').hasAttribute('src'), null, { timeout: 5000 });
    assert.deepEqual(await kept(), ['finished', 'finished']);
  });
  check('57 a finished fill-forwards animation holds neither the band nor the image, and the page answers');
});

// ---------- run ----------

const WORKERS = Number(process.env.E2E_GAP_WORKERS || 8);
if (process.env.E2E_GAP_ONLY) {
  const only = new RegExp(process.env.E2E_GAP_ONLY);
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
        console.log(`PASS case ${name}`);
      } catch (err) {
        failures.push({ name, err });
      }
    }
  }),
);
for (const { name, err } of failures) console.error(`case ${name} failed:\n${err?.stack || err}`);
if (failures.length) process.exit(1);
