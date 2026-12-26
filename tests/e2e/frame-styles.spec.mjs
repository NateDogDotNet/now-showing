// The five SVG frames and the frame that changes by day or week (2.6, phase `frame-styles`). Cases 1 to 7.
// No case waits on real time: where the day matters the page has a fake clock that moves only when the case moves it, and each case waits for the
// state it reads.

import assert from 'node:assert/strict';
import { withApp, shot } from './lib.mjs';

const NEW = ['deco', 'minimal', 'neon', 'drive-in', 'gallery'];
const WINDOWS = {
  deco: [11, 15, 78, 78],
  minimal: [4, 3, 92, 92],
  neon: [9, 6, 82, 82],
  'drive-in': [11, 5, 78, 78],
  gallery: [16, 14, 68, 68],
};
const check = (name) => console.log(`  ok  ${name}`);

const seed = (extra = {}) => (app) => ({
  plexToken: 'demo-token',
  serverUrl: `http://127.0.0.1:${app.mockPort}`,
  libraryKey: '1',
  rotateSeconds: 3600,
  showNowPlaying: false,
  ...extra,
});
const rotation = (extra = {}) => seed({ frameRotation: 'daily', frameRotationFrames: ['deco', 'neon'], ...extra });
const PAIR = ['assets/frames/deco.svg', 'assets/frames/neon.svg'];

const posterShown = (page) => page.waitForFunction(() => [...document.querySelectorAll('.poster-layer.active')].some((i) => i.naturalWidth > 0), null, { timeout: 15000 });
const activeAlt = (page) => page.evaluate(() => document.querySelector('.poster-layer.active')?.alt || '');
const frameSrc = (page) => page.evaluate(() => document.getElementById('frame').getAttribute('src'));
const frameShown = (page, file) =>
  page.waitForFunction((f) => {
    const img = document.getElementById('frame');
    return (img.getAttribute('src') || '').endsWith(f) && img.naturalWidth > 0;
  }, file, { timeout: 15000 });
const frameChanged = (page, from) =>
  page.waitForFunction((f) => {
    const img = document.getElementById('frame');
    return img.getAttribute('src') !== f && img.naturalWidth > 0;
  }, from, { timeout: 15000 });
const finishFades = (page) => page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
/**
 * Ends every fade that runs (in real time, whatever the page's clock says) and waits for its `transitionend`: the display works out the frame again
 * at that event, so a fade left running could bring a new day's frame by itself. From here only the day can.
 */
const settleFades = (page) =>
  page.evaluate(() =>
    Promise.all(
      document.getAnimations().filter((a) => a instanceof CSSTransition).map(
        (a) =>
          new Promise((resolve) => {
            a.effect.target.addEventListener('transitionend', resolve, { once: true });
            a.finish();
          }),
      ),
    ),
  );
const asleep = (page) => page.evaluate(() => document.body.classList.contains('asleep'));

/** Moves the faked clock to `from`, then runs it for `ms`, so the once-a-second check sees each second of the step. */
async function passTime(page, from, ms) {
  await page.clock.pauseAt(new Date(from));
  await page.clock.runFor(ms);
}

/** Loads the app with rotation on at `start`, a poster and one of the pair on screen; returns the frame shown. */
async function loadRotating(page, app, start) {
  await page.goto(app.url);
  await posterShown(page);
  await page.waitForFunction((pair) => pair.includes(document.getElementById('frame').getAttribute('src')) && document.getElementById('frame').naturalWidth > 0, PAIR, { timeout: 15000 });
  assert.equal(await page.evaluate(() => new Date().toDateString()), new Date(start).toDateString());
  await settleFades(page);
  return frameSrc(page);
}

/** The frame image drawn at its natural size: the window `detectWindow` finds, the pixels inside the declared window that are not clear, and the mean luminance of the opaque ones. */
const drawn = (page, win) =>
  page.evaluate(async (declared) => {
    const { detectWindow } = await import('./js/frames.js');
    const img = document.getElementById('frame');
    const c = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight });
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const data = g.getImageData(0, 0, c.width, c.height);
    const [wx, wy, ww, wh] = declared;
    let covered = 0;
    const x0 = Math.round((wx * c.width) / 100);
    const x1 = Math.round(((wx + ww) * c.width) / 100);
    const y0 = Math.round((wy * c.height) / 100);
    const y1 = Math.round(((wy + wh) * c.height) / 100);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (data.data[(y * c.width + x) * 4 + 3] !== 0) covered++;
    const lin = (v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
    let sum = 0;
    let n = 0;
    for (let i = 0; i < data.data.length; i += 4) {
      if (data.data[i + 3] < 128) continue;
      sum += 0.2126 * lin(data.data[i]) + 0.7152 * lin(data.data[i + 1]) + 0.0722 * lin(data.data[i + 2]);
      n++;
    }
    return { natural: [c.width, c.height], found: detectWindow(data), covered, luminance: sum / n };
  }, win);

const setFrame = (page, frameId) =>
  page.evaluate((id) => localStorage.setItem('plexPoster.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('plexPoster.settings')), frameId: id })), frameId);

// 1: each frame, portrait and landscape: the poster box is on the declared window, and the art leaves that window clear.
await withApp({ settings: seed(), viewport: { width: 1080, height: 1920 } }, async ({ page, app }) => {
  await page.goto(app.url);
  for (const id of NEW) {
    for (const [width, height] of [[1080, 1920], [1920, 1080]]) {
      await page.setViewportSize({ width, height });
      await setFrame(page, id);
      await page.reload();
      await posterShown(page);
      await frameShown(page, `${id}.svg`);
      await finishFades(page);
      const [wx, wy, ww, wh] = WINDOWS[id];
      const { stage, box } = await page.evaluate(() => {
        const rect = (e) => { const r = document.getElementById(e).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
        return { stage: rect('frame'), box: rect('poster-box') };
      });
      const want = { x: stage.x + (wx / 100) * stage.w, y: stage.y + (wy / 100) * stage.h, w: (ww / 100) * stage.w, h: (wh / 100) * stage.h };
      for (const k of ['x', 'y', 'w', 'h']) assert.ok(Math.abs(box[k] - want[k]) <= 1, `${id} ${width}x${height}: poster box ${k} ${box[k]} is ${want[k]}`);
      assert.ok(Math.abs(stage.w / stage.h - 2 / 3) < 0.01, `${id}: the stage has the image's shape`);
      const got = await drawn(page, WINDOWS[id]);
      assert.deepEqual(got.natural, [1000, 1500], `${id}: natural size`);
      assert.equal(got.covered, 0, `${id}: pixels of art over the window`);
      for (const [i, k] of ['x', 'y', 'w', 'h'].entries()) assert.ok(Math.abs(got.found[k] - WINDOWS[id][i]) <= 1, `${id}: detected ${k} ${got.found[k]} is ${WINDOWS[id][i]}`);
      if (width === 1080) await shot(page, `frame-styles--shot-${id}`);
    }
  }
  check('1 the five frames, 1080x1920 and 1920x1080: the poster box is on the declared window and the art leaves it clear');
});

// 2: the dark styles are dark, the gallery mat is light and is the only one that says so.
await withApp({ settings: seed() }, async ({ page, app }) => {
  await page.goto(app.url);
  const means = {};
  for (const id of NEW) {
    await setFrame(page, id);
    await page.reload();
    await frameShown(page, `${id}.svg`);
    means[id] = (await drawn(page, WINDOWS[id])).luminance;
  }
  for (const id of NEW.filter((i) => i !== 'gallery')) assert.ok(means[id] < 0.2, `${id}: mean luminance ${means[id]}`);
  assert.ok(means.gallery > 0.4, `gallery: mean luminance ${means.gallery}`);
  await page.evaluate(() => document.querySelector('[data-action="settings"]').click());
  await page.waitForSelector('#settings[open]');
  const said = await page.evaluate(() => [...document.querySelectorAll('#settings option, #frame-rotation-list label')].map((e) => e.textContent.trim()).filter((t) => t.includes('large bright areas')));
  assert.ok(said.length > 0 && said.every((t) => t === 'Gallery Mat (large bright areas)'), `only the gallery says it: ${said}`);
  assert.equal(await page.evaluate(() => [...document.querySelector('select[name="frameId"]').options].filter((o) => o.textContent.includes('large bright areas')).length), 1);
  check(`2 mean luminance ${NEW.map((i) => `${i} ${means[i].toFixed(3)}`).join(', ')}; only Gallery Mat says "(large bright areas)"`);
});

// 3: midnight passes: the frame changes with no reload and the poster stays.
await withApp({ settings: rotation(), clock: { time: new Date('2026-06-01T23:50:00') } }, async ({ page, app }) => {
  const first = await loadRotating(page, app, '2026-06-01T23:50:00');
  const poster = await activeAlt(page);
  await page.evaluate(() => (window.__sameDocument = true));
  await passTime(page, '2026-06-01T23:59:50', 5000);
  assert.equal(await frameSrc(page), first, 'still the same day');
  await page.clock.runFor(10_000);
  await frameChanged(page, first);
  assert.ok(PAIR.includes(await frameSrc(page)));
  assert.equal(await activeAlt(page), poster, 'the poster stays');
  assert.equal(await page.evaluate(() => window.__sameDocument), true, 'no reload');
  check('3 at midnight the frame changes with no reload and the poster stays the same');
});

// 4: the same while asleep, then a wake.
await withApp({ settings: rotation({ sleepEnabled: true, sleepStart: '23:00', sleepEnd: '00:30', wakeOnPlayback: false }), clock: { time: new Date('2026-06-01T22:50:00') } }, async ({ page, app }) => {
  const first = await loadRotating(page, app, '2026-06-01T22:50:00');
  await passTime(page, '2026-06-01T22:59:58', 4000);
  await page.waitForFunction(() => document.body.classList.contains('asleep'));
  await page.evaluate(() => {
    window.__lifted = 0;
    new MutationObserver(() => {
      if (!document.body.classList.contains('asleep') || document.getElementById('sleep-veil').hidden) window.__lifted++;
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });
  });
  await passTime(page, '2026-06-01T23:59:58', 4000);
  await frameChanged(page, first);
  const second = await frameSrc(page);
  assert.equal(await asleep(page), true, 'still asleep');
  assert.equal(await page.evaluate(() => window.__lifted), 0, 'the veil never lifted');
  await passTime(page, '2026-06-02T00:29:58', 4000);
  await page.waitForFunction(() => !document.body.classList.contains('asleep'));
  assert.equal(await frameSrc(page), second, 'awake with the new frame');
  check('4 midnight while asleep: the new frame is there at the wake, and the veil never lifted before it');
});

// 5: a reload the same day keeps the frame.
await withApp({ settings: rotation(), clock: { time: new Date('2026-06-01T23:50:00') } }, async ({ page, app }) => {
  const first = await loadRotating(page, app, '2026-06-01T23:50:00');
  await passTime(page, '2026-06-01T23:59:58', 5000);
  await frameChanged(page, first);
  const second = await frameSrc(page);
  await page.clock.resume();
  await page.reload();
  assert.equal(await loadRotating(page, app, '2026-06-02T00:00:00'), second);
  await page.reload();
  assert.equal(await loadRotating(page, app, '2026-06-02T00:00:00'), second, 'and again');
  check('5 a reload the same day keeps the frame');
});

// 6: a blocked poster stays unseen when midnight brings a new frame.
await withApp({ settings: rotation({ randomPoolSize: 4 }), clock: { time: new Date('2026-06-01T23:40:00') } }, async ({ page, app }) => {
  await page.addInitScript(() => {
    const real = HTMLImageElement.prototype.decode;
    window.__hold = false; // while true no poster layer's decode ends, so nothing can take the blocked poster's place
    HTMLImageElement.prototype.decode = function () {
      if (window.__hold && this.classList.contains('poster-layer')) return new Promise(() => {});
      return real.call(this);
    };
  });
  const first = await loadRotating(page, app, '2026-06-01T23:40:00');
  for (let i = 0; i < 20 && (await activeAlt(page)) !== 'Poster: Popcorn Skies'; i++) {
    const was = await activeAlt(page);
    await page.evaluate(() => document.querySelector('[data-action="refresh"]').click());
    await page.waitForFunction((w) => { const a = document.querySelector('.poster-layer.active')?.alt || ''; return a !== '' && a !== w; }, was, { timeout: 2500 }).catch(() => {});
  }
  assert.equal(await activeAlt(page), 'Poster: Popcorn Skies', 'an R title is up with no limit');
  await settleFades(page);
  await page.evaluate(() => document.querySelector('[data-action="settings"]').click());
  await page.waitForSelector('#settings[open]');
  await page.check('#household-toggle');
  await page.evaluate(() => (window.__hold = true));
  await page.click('#settings-save');
  await page.waitForFunction(() => document.body.classList.contains('poster-blocked'));
  await page.evaluate(() => {
    window.__seen = [];
    const look = () => {
      for (const img of document.querySelectorAll('.poster-layer')) {
        const s = getComputedStyle(img);
        if (s.visibility !== 'hidden' && Number(s.opacity) > 0 && img.getAttribute('src')) window.__seen.push(`${img.id} ${img.alt} ${s.opacity}`);
      }
    };
    new MutationObserver(look).observe(document, { subtree: true, childList: true, attributes: true });
    window.__look = look;
    look();
  });
  assert.equal(await frameSrc(page), first);
  await passTime(page, '2026-06-01T23:59:58', 5000);
  await frameChanged(page, first);
  await finishFades(page);
  await page.evaluate(() => window.__look());
  assert.equal(await page.evaluate(() => document.body.classList.contains('poster-blocked')), true, 'still blocked');
  assert.deepEqual(await page.evaluate(() => window.__seen), [], 'no poster layer was ever visible');
  check('6 a new frame at midnight while a poster is blocked: no poster layer is visible at any time');
});

// 7: rotation on wins over a custom image; off, the custom image is back.
const CUSTOM = 'assets/frames/marquee-glow.png?custom';
await withApp({ settings: rotation({ frameId: 'custom', customFrameUrl: CUSTOM }) }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  await page.waitForFunction((pair) => pair.includes(document.getElementById('frame').getAttribute('src')), PAIR, { timeout: 15000 });
  await page.evaluate(() => localStorage.setItem('plexPoster.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('plexPoster.settings')), frameRotation: 'off' })));
  await page.reload();
  await frameShown(page, CUSTOM);
  check("7 with rotation on the rotation's frame shows over a custom image; with it off the custom image is back");
});
