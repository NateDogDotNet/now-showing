// The end of a poster transition (2.6, R6, R7, R9, R10, R16; W1 to W6): cases 15 to 17. Cases 1 to 14 are in transitions.spec.mjs.
//
// No case waits on real time: the page's clock is paused and moved with runFor, and the CSS transitions are paused, finished or cancelled through
// document.getAnimations(). Each case has its own mock Plex (serveArgs: []).

import assert from 'node:assert/strict';
import { withApp } from './lib.mjs';

const cases = [];
const check = (name) => console.log(`  ok  ${name}`);
const tCase = (name, opts, fn) => cases.push({ name, opts: { serveArgs: [], viewport: { width: 1080, height: 1920 }, ...opts }, fn });
const STYLES = ['crossfade', 'cut', 'fadeblack', 'slide', 'push', 'zoom'];

const seed = (extra = {}) => (app) => ({
  plexToken: 'demo-token',
  serverUrl: `http://127.0.0.1:${app.mockPort}`,
  libraryKey: '1',
  rotateSeconds: 3600,
  showNowPlaying: false,
  pixelShift: false,
  frameId: 'marquee-glow',
  posterFit: 'contain',
  rotation: 0,
  randomPoolSize: 4,
  crossfadeMs: 4000,
  ...extra,
});

const svg = (w, h, fill) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${fill}"/></svg>`;
const SHAPES = { tall: svg(600, 900, '#c04040'), window: svg(759, 1000, '#40c040') };
const R_TITLE = 'Poster: Popcorn Skies';

const altOf = (page) => page.evaluate(() => document.querySelector('.poster-layer.active')?.alt || '');
const posterShown = (page) => page.waitForFunction(() => [...document.querySelectorAll('.poster-layer.active')].some((i) => i.naturalWidth > 0), null, { timeout: 15000 });
const clickRefresh = (page) => page.evaluate(() => document.querySelector('[data-action="refresh"]').click());
const finishFades = (page) => page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
const holdAt = (page, ms) => page.evaluate((t) => document.getAnimations().forEach((a) => { a.pause(); a.currentTime = t; }), ms);
const nextTask = (page) =>
  page.evaluate(() => new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => resolve();
    channel.port2.postMessage(0);
  }));
async function until(read, what, tries = 500) {
  for (let i = 0; i < tries; i++) {
    if (await read()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.fail(`never: ${what}`);
}
async function answers(act, ms = 60000) {
  let timer;
  const hung = new Promise((resolve, reject) => { timer = setTimeout(() => reject(new Error('the page no longer answers')), ms); });
  try {
    await Promise.race([act(), hung]);
  } finally {
    clearTimeout(timer);
  }
}

// A test overlay in the place of the QR code's: it keeps what the last `ctx` said.
const RECORDER = `export function createQr() { return { update(ctx) { window.__moving = ctx.moving; } }; }`;

function appCase(name, extra, fn) {
  tCase(name, { settings: seed(extra), clock: { time: new Date('2026-06-01T12:00:00Z') } }, async ({ page, app }) => {
    const next = { shape: 'tall' };
    await page.route('**/photo/:/transcode*', (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: SHAPES[next.shape] }));
    await page.route('**/js/qr.js', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: RECORDER }));
    await page.addInitScript(() => {
      Object.defineProperty(window, 'caches', { configurable: true, value: undefined });
      window.__swallow = false;
      for (const type of ['transitionend', 'animationend']) window.addEventListener(type, (e) => window.__swallow && e.stopImmediatePropagation(), true);
      // While `__holdOutside` is on, the decode of a picture outside the page waits for `__release(ok)`.
      window.__holdOutside = false;
      const decode = HTMLImageElement.prototype.decode;
      HTMLImageElement.prototype.decode = function () {
        if (!window.__holdOutside || this.classList.contains('poster-layer') || !this.alt.startsWith('Poster: ')) return decode.call(this);
        window.__held = this.alt;
        return new Promise((resolve, reject) => { window.__release = (ok) => (ok ? resolve(decode.call(this)) : reject(new Error('cannot decode'))); });
      };
    });
    const start = async (shape = 'tall') => {
      next.shape = shape;
      await page.goto(app.url);
      await posterShown(page);
      await finishFades(page);
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 60000));
      await finishFades(page);
    };
    const change = async (shape = next.shape, ms = 1600) => {
      next.shape = shape;
      const was = await altOf(page);
      await clickRefresh(page);
      await page.waitForFunction(({ was, ms }) => {
        const now = document.querySelector('.poster-layer.active');
        if (!now || now.alt === was) return false;
        document.getAnimations().forEach((a) => { a.pause(); a.currentTime = ms; });
        return true;
      }, { was, ms }, { timeout: 15000 });
    };
    await fn({ page, app, next, start, change });
  });
}

const layers = (page) => page.evaluate(() => [...document.querySelectorAll('.poster-layer')].map((l) => {
  const cs = getComputedStyle(l);
  const b = l.getBoundingClientRect();
  const box = document.getElementById('poster-box').getBoundingClientRect();
  return { id: l.id, active: l.classList.contains('active'), src: l.getAttribute('src'), loaded: l.naturalWidth > 0, opacity: Number(cs.opacity), transform: cs.transform,
    atBox: Math.abs(b.x - box.x) < 1 && Math.abs(b.y - box.y) < 1 && Math.abs(b.width - box.width) < 1 && Math.abs(b.height - box.height) < 1 };
}));
const byState = async (page, active) => (await layers(page)).find((l) => l.active === active);
const bandOpen = (page) => page.evaluate(() => document.getElementById('poster-box').classList.contains('gap-open'));
const leftOvers = (page) => page.evaluate(() => [...document.querySelectorAll('.poster-layer, .gap-tint, .fill-canvas')].flatMap((n) => n.getAnimations()).length);

// 15: a transition never holds the band, the image or the page.
for (const style of STYLES) {
  appCase(`15 ${style}`, { gapFill: 'blur', transition: style }, async ({ page, start, change }) => {
    await answers(async () => {
      for (const swallow of [true, false]) {
        await start('tall');
        await page.evaluate((on) => (window.__swallow = on), swallow);
        await change('window', 1600);
        if (style === 'cut') {
          await page.clock.runFor(500);
          assert.equal(await bandOpen(page), false, 'cut: the band is gone 500 ms after the change');
          assert.equal((await byState(page, false)).src, null, 'cut: and the image');
        } else {
          await page.clock.runFor(10501);
          assert.equal(await bandOpen(page), true, `${style}: the band stays open while held`);
          assert.ok((await byState(page, false)).src, `${style}: the leaving layer keeps its image`);
          if (style === 'fadeblack') {
            // The outgoing half is over first: the movement is not, so the image and the change stay (R6).
            await page.evaluate(() => document.getAnimations().filter((a) => !a.effect.target.classList.contains('active') && a.effect.target.classList.contains('poster-layer')).forEach((a) => a.finish()));
            for (let i = 0; i < 20; i++) await nextTask(page);
            assert.ok((await byState(page, false)).src, 'the leaving layer keeps its image while the new one is still to come in');
            assert.equal(await page.evaluate(() => window.__moving), true);
          }
          await finishFades(page);
          await page.clock.runFor(500);
          await until(async () => !(await bandOpen(page)), 'the band is handed back');
          await until(async () => (await byState(page, false)).src === null, 'the leaving layer has no src');
          await until(() => page.evaluate(() => window.__moving === false), 'the last ctx has moving false');
        }
        assert.equal(await leftOvers(page), 0, `${style}: no animation left`);
        const gone = await byState(page, false);
        assert.deepEqual([gone.opacity, gone.transform], [0, 'none'], `${style}: the layer that left is at its resting look`);
        await page.evaluate(() => (window.__swallow = false));
        const used = new Set();
        for (let i = 0; i < 2; i++) {
          await change('window', 0);
          await finishFades(page);
          await page.clock.runFor(500);
          await until(async () => (await byState(page, false)).src === null, 'the image before is gone');
          const now = await byState(page, true);
          used.add(now.id);
          assert.deepEqual([now.opacity, now.transform, now.atBox], [1, 'none', true], `${style}: poster ${i} at rest`);
          assert.equal(await leftOvers(page), 0);
        }
        assert.equal(used.size, 2, 'one in each layer');
      }
    });
  });
}

// 16 (R16): the next poster loads outside the page while the layer it will use is still leaving.
for (const style of ['crossfade', 'slide', 'push']) {
  appCase(`16 ${style}`, { transition: style }, async ({ page, start, change }) => {
    // A poster titled `__noFrame` names no frame; while `__broken` is on, every poster names a frame whose image cannot be loaded.
    await page.route('**/js/frame-choice.js', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: `export function frameInForce(s, { poster }) {
      if (poster && poster.title && 'Poster: ' + poster.title === window.__noFrame) return 'none';
      return window.__broken ? 'marquee-narrow' : s.frameId;
    }` }));
    await page.route('**/assets/frames/marquee-narrow.png', (route) => route.fulfill({ status: 404, body: '' }));
    // Only the posters' own: the controls have transitions of real time, which are not this case's subject.
    const running = () => page.evaluate(() => document.getAnimations().filter((a) => a.effect.target.classList.contains('poster-layer')).length);
    /** A to B at 40 %, the next one held outside the page; with `r` false the held one is not the R title, with `r` true it is. */
    const heldDuringLeaving = async (r, broken = false) => {
      for (let i = 0; i < 40; i++) {
        await start('tall');
        if (broken) await page.evaluate(() => (window.__broken = true)); // B names it, fails to load it, and C comes inside the 60 s
        await change('tall', 1600);
        const a = await byState(page, false);
        const b = await byState(page, true);
        const aAlt = await page.evaluate((id) => document.getElementById(id).alt, a.id);
        const bAlt = await altOf(page);
        await page.evaluate(() => { window.__holdOutside = true; window.__held = null; });
        await clickRefresh(page);
        await page.waitForFunction(() => window.__held, null, { timeout: 15000 });
        const held = await page.evaluate(() => window.__held);
        if ((held === R_TITLE) === r && aAlt !== R_TITLE && bAlt !== R_TITLE) return { a, b };
        await page.evaluate(() => { window.__holdOutside = false; window.__release(true); });
      }
      assert.fail(`no draw with ${r ? '' : 'other than '}the R title held`);
    };
    const same = async (a, what) => {
      const out = (await layers(page)).find((l) => l.id === a.id);
      assert.deepEqual([out.src, out.loaded, out.opacity, out.transform], [a.src, true, a.opacity, a.transform], what);
    };
    // Let go: at no moment does A's layer show C where A was.
    let { a } = await heldDuringLeaving(false);
    await same(a, 'A is untouched while C loads');
    await page.clock.runFor(3000);
    await same(a, 'also after the clock has run on');
    await page.evaluate((id) => {
      window.__atSrc = [];
      const l = document.getElementById(id);
      new MutationObserver(() => window.__atSrc.push(Number(getComputedStyle(l).opacity))).observe(l, { attributes: true, attributeFilter: ['src'] });
    }, a.id);
    const bAlt = await altOf(page);
    await page.evaluate(() => { window.__holdOutside = false; window.__release(true); });
    await page.waitForFunction((was) => {
      const now = document.querySelector('.poster-layer.active')?.alt;
      if (!now || now === was) return false;
      document.getAnimations().forEach((x) => { x.pause(); x.currentTime = 0; });
      return true;
    }, bAlt, { timeout: 15000 });
    assert.ok((await page.evaluate(() => window.__atSrc)).every((o) => o === 0), 'C is never painted where A was');
    const c = await byState(page, true);
    assert.equal(c.id, a.id);
    if (style === 'crossfade') assert.equal(c.opacity, 0, 'C starts from nothing');
    else assert.notEqual(c.transform, 'none', 'C starts from its own start, away from the box');

    // Above the limit by the time it has loaded: A and B finish undisturbed.
    ({ a } = await heldDuringLeaving(true));
    const before = await running();
    await page.evaluate(() => document.querySelector('[data-action="settings"]').click());
    await page.waitForSelector('#settings[open]');
    await page.check('#household-toggle');
    await page.click('#settings-save');
    await page.waitForFunction(() => !document.getElementById('settings').open);
    await page.evaluate(() => { window.__holdOutside = false; window.__release(true); });
    for (let i = 0; i < 20; i++) await nextTask(page);
    await same(a, 'refused: A is where it was');
    assert.equal(await running(), before, 'refused: the transition runs on');
    await finishFades(page);
    await until(async () => (await byState(page, false)).src === null, 'refused: A and B finish');
    await page.evaluate(() => localStorage.setItem('plexPoster.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('plexPoster.settings')), maxContentRating: '' })));

    // Cannot be decoded: the same.
    ({ a } = await heldDuringLeaving(false));
    const running2 = await running();
    await page.evaluate(() => { window.__holdOutside = false; window.__release(false); });
    for (let i = 0; i < 20; i++) await nextTask(page);
    await same(a, 'not decoded: A is where it was');
    assert.equal(await running(), running2, 'not decoded: the transition runs on');
    await finishFades(page);
    await until(async () => (await byState(page, false)).src === null, 'not decoded: A and B finish');

    // With no frame to load for it (it names none, or one that failed less than 60 s ago), A to B goes to its end before C takes A's layer.
    for (const variant of ['no frame', 'a frame that failed']) {
      const failed = variant === 'a frame that failed';
      if (failed) await page.evaluate(() => (window.__broken = true));
      const { a, b } = await heldDuringLeaving(false, failed);
      if (failed) assert.ok(!(await page.evaluate(() => document.getElementById('frame').src)).includes('marquee-narrow'), 'the frame B named did not load');
      await page.evaluate(({ a, b, failed }) => {
        window.__taken = null;
        const l = document.getElementById(a);
        new MutationObserver(() => {
          if (l.getAttribute('src') && window.__taken === null) window.__taken = document.getElementById(b).getAnimations().length;
        }).observe(l, { attributes: true, attributeFilter: ['src'] });
        if (!failed) window.__noFrame = window.__held;
        window.__holdOutside = false;
        window.__release(true);
      }, { a: a.id, b: b.id, failed });
      await until(async () => (await page.evaluate(() => window.__taken)) !== null, `${variant}: C takes A's layer`);
      assert.equal(await page.evaluate(() => window.__taken), 0, `${variant}: B is at rest by then`);
    }
  });
}

// 17 (R7, R9, R10): a display of the test's own, so that the posters come when the case says.
for (const style of ['crossfade', 'push']) {
  tCase(`17 ${style}`, { settings: seed(), clock: { time: new Date('2026-06-01T12:00:00Z') } }, async ({ page, app }) => {
    await page.route('**/blank.html', async (route) => {
      const html = await (await fetch(`${app.url}index.html`)).text();
      await route.fulfill({ status: 200, contentType: 'text/html', body: html.replace(/<script\b[\s\S]*?<\/script>/g, '') });
    });
    await page.goto(`${app.url}blank.html`);
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    await page.evaluate(async (transition) => {
      const { createDisplay } = await import('./js/display.js');
      const { defaults } = await import('./js/settings.js');
      const display = createDisplay(document);
      await display.apply({ ...defaults(), transition, pixelShift: true, pixelShiftMinutes: 1, crossfadeMs: 10000 }, new Date());
      const colours = { P: 'f00', A: '0f0', B: '00f', C: 'ff0', D: '0ff', E: 'f0f' };
      window.__show = (title) => display.show({ ratingKey: title, title }, `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="60"><rect width="40" height="60" fill="#${colours[title]}"/></svg>`)}`);
      window.__moves = 0;
      const stage = document.getElementById('stage');
      let was = stage.style.translate;
      new MutationObserver(() => { if (stage.style.translate !== was) window.__moves++; was = stage.style.translate; }).observe(stage, { attributes: true, attributeFilter: ['style'] });
      // The first layout already set a translate; the changes counted are those from here.
      window.__moves = 0;
      // No glide ever runs together with a transition: looked at whenever a layer's class or the stage's style changes.
      window.__together = false;
      const look = () => {
        const all = document.getAnimations().filter((a) => a.playState !== 'finished');
        if (all.some((a) => a.transitionProperty === 'translate') && all.some((a) => a.effect.target.classList.contains('poster-layer'))) window.__together = true;
      };
      new MutationObserver(look).observe(document, { subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
    }, style);
    const moves = () => page.evaluate(() => window.__moves);
    const running = () => page.evaluate(() => document.getAnimations().filter((a) => a.transitionProperty === 'translate').length);
    await page.evaluate(() => window.__show('A'));
    await finishFades(page);
    await page.clock.runFor(58000);
    assert.equal(await moves(), 0, 'no step yet');
    await page.evaluate(() => window.__show('B'));
    await holdAt(page, 2000);
    await page.clock.runFor(2500); // the step falls due 2 s into A to B
    assert.equal(await moves(), 0, 'held while A goes to B');
    // C is ready: B goes to its end and the step is applied in the same task.
    await page.evaluate(() => { window.__c = window.__show('C'); });
    await until(async () => (await moves()) === 1, 'the step is applied when C cuts in');
    await holdAt(page, 100);
    assert.equal(await altOf(page), 'Poster: B', 'B is at rest and C waits for the glide');
    assert.ok((await running()) > 0, 'the glide runs');
    assert.equal(await page.evaluate(() => Number(getComputedStyle(document.querySelector('.poster-layer.active')).opacity)), 1);
    await finishFades(page);
    assert.equal(await page.evaluate(() => window.__c), 'shown');
    // D and E come while the change before each is under way: they cut in, with no further step.
    for (const title of ['D', 'E']) {
      await holdAt(page, 1000);
      assert.equal(await page.evaluate((t) => window.__show(t), title), 'shown', title);
      assert.equal(await altOf(page), `Poster: ${title}`);
    }
    assert.equal(await moves(), 1, 'one step in all');
    assert.equal(await page.evaluate(() => window.__together), false, 'no glide runs with a transition');
  });
}

// ---------- run ----------

const WORKERS = Number(process.env.E2E_TRANSITIONS_WORKERS || 6);
if (process.env.E2E_TRANSITIONS_ONLY) {
  const only = new RegExp(process.env.E2E_TRANSITIONS_ONLY);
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
for (const n of [15, 16, 17]) check(`${n} ${{ 15: 'no style leaves an animation that holds the band, the image or the page', 16: 'the next poster loads outside the page while the old one leaves', 17: 'a step that is due is applied when a poster cuts in, once; no glide runs with a transition' }[n]}`);
