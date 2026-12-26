// The poster transitions (2.6, R-TRANS-1): cases 1 to 14. The watch on a transition's end is in transitions-watch.spec.mjs (cases 15 to 17).
//
// No case waits on real time: the page's clock is paused before a change and moved with runFor, and the CSS transitions, which do not follow that clock,
// are paused at a point of the length L (4000 ms), finished, or cancelled through document.getAnimations(). The poster cache is taken away, so every draw
// asks the transcoder, which is answered here with the shape the case wants next. Each case has its own mock Plex (serveArgs: []).

import assert from 'node:assert/strict';
import { withApp } from './lib.mjs';

const L = 4000;
const cases = [];
const check = (name) => console.log(`  ok  ${name}`);
const tCase = (name, opts, fn) => cases.push({ name, opts: { serveArgs: [], viewport: { width: 1080, height: 1920 }, ...opts }, fn });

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
  crossfadeMs: L,
  ...extra,
});

const svg = (w, h, fill) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${fill}"/></svg>`;
/** A 600 x 900 poster with high-contrast stripes in the 60 % of its height from `from`, the rest flat: its Smart crop focus is at that end. */
const striped = (from) => svg(600, 900, '#101010').replace('</svg>', `${Array.from({ length: 18 }, (_, i) => `<rect y="${from + i * 30}" width="600" height="30" fill="${i % 2 ? '#ffffff' : '#c02020'}"/>`).join('')}</svg>`);
const SHAPES = { tall: svg(600, 900, '#c04040'), window: svg(759, 1000, '#40c040'), top: striped(0), low: striped(360) };

const R_TITLE = 'Poster: Popcorn Skies';
const altOf = (page) => page.evaluate(() => document.querySelector('.poster-layer.active')?.alt || '');
const posterShown = (page) => page.waitForFunction(() => [...document.querySelectorAll('.poster-layer.active')].some((i) => i.naturalWidth > 0), null, { timeout: 15000 });
const clickRefresh = (page) => page.evaluate(() => document.querySelector('[data-action="refresh"]').click());
const finishFades = (page) => page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
/** Holds every transition (the glide too) at `part` of the length L; a delayed one counts its delay. */
const holdAt = (page, part) => page.evaluate(({ t }) => document.getAnimations().forEach((a) => { a.pause(); a.currentTime = t; }), { t: part * L });
const openSettings = async (page) => {
  await page.evaluate(() => document.querySelector('[data-action="settings"]').click());
  await page.waitForSelector('#settings[open]');
};
const saveLimit = async (page) => {
  await openSettings(page);
  await page.check('#household-toggle'); // PG-13
  await page.click('#settings-save');
  await page.waitForFunction(() => !document.getElementById('settings').open);
};
const nextTask = (page) =>
  page.evaluate(() => new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => resolve();
    channel.port2.postMessage(0);
  }));
async function until(read, what, tries = 400) {
  for (let i = 0; i < tries; i++) {
    if (await read()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.fail(`never: ${what}`);
}

/** What the screen has: each poster layer's opacity, transform, fit, focus, image and rectangle. `now` is the active one, `out` the other. */
const posters = (page) => page.evaluate(() => {
  const read = (l) => {
    const cs = getComputedStyle(l);
    const b = l.getBoundingClientRect();
    return { id: l.id, opacity: Number(cs.opacity), transform: cs.transform, visibility: cs.visibility, fit: cs.objectFit, focus: cs.objectPosition,
      src: l.getAttribute('src'), loaded: l.naturalWidth > 0, x: b.x, y: b.y, w: b.width, h: b.height };
  };
  const layers = [...document.querySelectorAll('.poster-layer')];
  return { now: read(layers.find((l) => l.classList.contains('active'))), out: read(layers.find((l) => !l.classList.contains('active'))) };
});

/** The app with the fake clock paused on a first poster, at rest. */
function appCase(name, extra, fn, opts = {}) {
  tCase(name, { settings: seed(extra), clock: { time: new Date('2026-06-01T12:00:00Z') }, ...opts }, async ({ page, app }) => {
    const next = { shape: 'tall' };
    // Each picture carries its title's key, so a case can tell which title a waiting layer holds.
    await page.route('**/photo/:/transcode*', (route) => {
      if (next.hold) return undefined; // never answered
      const key = new URL(route.request().url()).searchParams.get('url')?.match(/metadata\/(\d+)\//)?.[1] ?? '';
      return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: SHAPES[next.shape].replace('<svg ', `<svg data-key="${key}" `) });
    });
    await page.addInitScript(() => {
      Object.defineProperty(window, 'caches', { configurable: true, value: undefined });
      window.__resizes = 0;
      window.addEventListener('resize', () => window.__resizes++);
    });
    const start = async (shape = 'tall') => {
      next.shape = shape;
      await page.goto(app.url);
      await posterShown(page);
      await finishFades(page);
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 60000));
      await finishFades(page);
    };
    /** The next poster, in `shape`; held at `part` of L in the task that sees it on screen. */
    const change = async (shape = next.shape, part = 0.5) => {
      next.shape = shape;
      const was = await altOf(page);
      await clickRefresh(page);
      await page.waitForFunction(({ was, t }) => {
        const now = document.querySelector('.poster-layer.active');
        if (!now || now.alt === was) return false;
        document.getAnimations().forEach((a) => { a.pause(); a.currentTime = t; });
        return true;
      }, { was, t: part * L }, { timeout: 15000 });
    };
    /** Changes, ending each, until the poster on screen is `alt` (`not` false) or is not (`not` true). */
    const drawUntil = async (alt, not = false) => {
      for (let i = 0; i < 20 && ((await altOf(page)) === alt) === not; i++) {
        await change(next.shape, 1);
        await finishFades(page);
        await page.clock.runFor(200);
      }
      assert.equal((await altOf(page)) === alt, !not, `a poster ${not ? 'other than ' : ''}${alt}`);
    };
    await fn({ page, app, next, start, change, drawUntil });
  });
}

/** The value of a CSS cubic-bezier easing at `x` of its time. */
function bezier(x1, y1, x2, y2) {
  const at = (a, b, t) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return (x) => {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 50; i++) {
      const mid = (lo + hi) / 2;
      if (at(x1, x2, mid) < x) lo = mid;
      else hi = mid;
    }
    return at(y1, y2, (lo + hi) / 2);
  };
}
const EASE = bezier(0.25, 0.1, 0.25, 1);
const EASE_IN = bezier(0.42, 0, 1, 1);
const near = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol, `${what}: ${got}, expected ${want}`);
const POINTS = [0.25, 0.5, 0.75];

appCase('1', { transition: 'crossfade' }, async ({ page, start, change }) => {
  await start();
  await change('tall', 0.25);
  for (const p of POINTS) {
    await holdAt(page, p);
    const { now, out } = await posters(page);
    near(now.opacity, EASE(p), 0.005, `in at ${p}`);
    near(out.opacity, 1 - EASE(p), 0.005, `out at ${p}`);
    assert.equal(now.transform, 'none');
    assert.equal(out.transform, 'none');
  }
  // As today, the end of a cross-fade writes nothing on the layers.
  await page.evaluate(() => {
    window.__writes = 0;
    document.querySelectorAll('.poster-layer').forEach((l) => new MutationObserver((r) => (window.__writes += r.length)).observe(l, { attributes: true, attributeFilter: ['class'] }));
  });
  await finishFades(page);
  await until(async () => (await posters(page)).out.src === null, 'the change is over');
  assert.equal(await page.evaluate(() => window.__writes), 0, 'no class was written at its end');
  check('1 crossfade: the opacities at 25, 50 and 75 % are those of the css fade with ease');
});

appCase('2', { transition: 'cut' }, async ({ page, app, start, change }) => {
  await start();
  await change('tall', 0);
  const { now, out } = await posters(page);
  assert.equal(now.opacity, 1, 'there at once');
  assert.equal(out.opacity, 0, 'gone at once');
  assert.deepEqual(await page.evaluate(() => document.getAnimations().filter((a) => a.effect.target.classList.contains('poster-layer')).length), 0);
  await page.evaluate(() => {
    localStorage.setItem('plexPoster.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('plexPoster.settings')), transition: 'slide', crossfadeMs: 0 }));
  });
  await start();
  await change('tall', 0);
  const zero = await posters(page);
  assert.deepEqual([zero.now.opacity, zero.out.opacity, zero.now.transform], [1, 0, 'none'], 'length 0: a cut');
  // A layout that runs before the next style pass (a resize, a pixel-shift step, a settings apply) leaves the cut a cut.
  await blankPage(page, app);
  await page.goto(`${app.url}blank.html`);
  await setUp(page, { transition: 'cut', crossfadeMs: L, gapFill: 'blur' });
  await page.evaluate(() => window.__show('P'));
  await finishFades(page);
  const laid = await page.evaluate(async () => {
    await window.__show('Q');
    window.__display.layout();
    const opacity = (s) => Number(getComputedStyle(document.querySelector(s)).opacity);
    const running = document.getAnimations().filter((a) => a.effect.target.matches('.poster-layer, .fill-canvas, .gap-tint')).length;
    return [running, opacity('.poster-layer.active'), opacity('.poster-layer:not(.active)')];
  });
  assert.deepEqual(laid, [0, 1, 0], 'a layout in the task of the cut starts no fade');
  check('2 cut, and a length of 0: the new poster is at opacity 1 in the same task, nothing runs');
});

appCase('3', { transition: 'fadeblack', transitionEasing: 'ease-in' }, async ({ page, start, change }) => {
  await start();
  await change('tall', 0.25);
  let s = await posters(page);
  near(s.out.opacity, 1 - EASE_IN(0.5), 0.02, 'the old poster at 25 % (half-way through its half)');
  near(s.now.opacity, 0, 0.02, 'the new one has not begun');
  await holdAt(page, 0.5);
  s = await posters(page);
  near(s.out.opacity, 0, 0.02, 'old at 50 %');
  near(s.now.opacity, 0, 0.02, 'new at 50 %');
  await holdAt(page, 0.75);
  s = await posters(page);
  near(s.now.opacity, EASE_IN(0.5), 0.02, 'new at 75 %');
  near(s.out.opacity, 0, 0.02, 'old at 75 %');
  check('3 fadeblack: at 50 % neither is seen, and each half runs the whole easing');
});

/** S4 and S5 in one direction: where each layer is at the three points. */
const movesCase = (style) => async ({ page, start, change }) => {
  const box = () => page.evaluate(() => { const b = document.getElementById('poster-box').getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; });
  const DIRS = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
  for (const [direction, [dx, dy]] of Object.entries(DIRS)) {
    await page.evaluate(({ style, direction }) => {
      const s = JSON.parse(localStorage.getItem('plexPoster.settings') || '{}');
      localStorage.setItem('plexPoster.settings', JSON.stringify({ ...s, transition: style, transitionDirection: direction }));
    }, { style, direction });
    await start();
    await change('tall', 0.25);
    const b = await box();
    for (const p of POINTS) {
      await holdAt(page, p);
      const { now, out } = await posters(page);
      const e = EASE(p);
      // The new one comes from the far side: it starts one window back against the direction and ends at rest.
      near(now.x, b.x - dx * b.w * (1 - e), 1, `${direction} ${p}: in x`);
      near(now.y, b.y - dy * b.h * (1 - e), 1, `${direction} ${p}: in y`);
      if (style === 'push') {
        near(out.x, b.x + dx * b.w * e, 1, `${direction} ${p}: out x`);
        near(out.y, b.y + dy * b.h * e, 1, `${direction} ${p}: out y`);
        const gap = dx === -1 ? now.x - (out.x + out.w) : dx === 1 ? out.x - (now.x + now.w) : dy === -1 ? now.y - (out.y + out.h) : out.y - (now.y + now.h);
        near(gap, 0, 1, `${direction} ${p}: the edges meet`);
        assert.equal(out.opacity, 1, 'full opacity');
      } else {
        near(out.x, b.x, 1, `${direction} ${p}: stays`);
        near(out.y, b.y, 1, `${direction} ${p}: stays`);
        near(out.opacity, 1 - e, 0.005, `${direction} ${p}: fades`);
      }
      assert.equal(now.opacity, 1, 'full opacity');
    }
    await finishFades(page);
  }
};
appCase('4', {}, async (ctx) => {
  await ctx.start();
  for (const style of ['slide', 'push']) await movesCase(style)(ctx);
  // A slide goes over the poster that stays, in either layer, and under what is drawn over the box.
  await ctx.page.evaluate(() => localStorage.setItem('plexPoster.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('plexPoster.settings')), transition: 'slide', transitionDirection: 'left' })));
  await ctx.start();
  const used = new Set();
  for (let i = 0; i < 2; i++) {
    await ctx.change('tall', 0.5);
    const top = await ctx.page.evaluate(() => {
      const b = document.getElementById('poster-box').getBoundingClientRect();
      const hit = (x, y) => document.elementFromPoint(x, y);
      const under = hit(b.x + b.width * 0.9, b.y + b.height / 2);
      const over = document.createElement('div');
      over.id = 'over';
      Object.assign(over.style, { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%' });
      document.getElementById('poster-box').after(over);
      const covered = hit(b.x + b.width * 0.9, b.y + b.height / 2).id;
      over.remove();
      return { layer: under.id, active: under.classList.contains('active'), covered };
    });
    assert.deepEqual([top.active, top.covered], [true, 'over'], `the incoming layer is on top of the other, not of the stage: ${JSON.stringify(top)}`);
    used.add(top.layer);
    await finishFades(ctx.page);
    await ctx.page.clock.runFor(200);
  }
  assert.equal(used.size, 2, 'one change into each layer');
  check('4 slide and push in all four directions; the edges of a push meet');
});

appCase('5', { transition: 'zoom' }, async ({ page, start, change }) => {
  await start();
  await change('tall', 0.001);
  const scales = [];
  for (const p of [0, 0.25, 0.5, 0.75, 0.999, 1]) {
    await holdAt(page, p);
    const { now, out } = await posters(page);
    const scale = now.transform === 'none' ? 1 : Number(now.transform.match(/matrix\(([^,]+)/)[1]);
    scales.push(scale);
    near(now.opacity, EASE(p), 0.01, `in at ${p}`);
    near(out.opacity, 1 - EASE(p), 0.01, `out at ${p}`);
    assert.equal(out.transform, 'none');
  }
  near(scales[0], 1.08, 0.001, 'from 1.08');
  near(scales.at(-1), 1, 0.001, 'to 1');
  assert.ok(scales.every((s) => s >= 1), `never below 1: ${scales}`);
  check(`5 zoom: the scale goes ${scales.map((s) => s.toFixed(3))} and is never below 1`);
});

appCase('6', { transition: 'slide', transitionDirection: 'left', rotation: 90 }, async ({ page, start, change }) => {
  await start();
  await change('tall', 0.25);
  const first = await posters(page);
  await holdAt(page, 0.75);
  const later = await posters(page);
  await finishFades(page);
  const rest = await posters(page);
  assert.ok(first.now.y > rest.now.y + 50, `from below: ${first.now.y} then ${rest.now.y}`);
  assert.ok(later.now.y < first.now.y && later.now.y > rest.now.y, 'moving up');
  near(first.now.x, rest.now.x, 1, 'not from the side');
  check('6 rotation 90, direction left: the new poster comes from below and moves up');
}, { viewport: { width: 1920, height: 1080 } });

appCase('7', { gapFill: 'blur', showTitle: true, captions: true }, async ({ page, app, next, start, change }) => {
  const rects = () => page.evaluate(() => ['frame', 'poster-box', 'caption', 'title-card'].map((id) => { const r = document.getElementById(id).getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; }));
  const running = () => page.evaluate(() => document.getAnimations().map((a) => ({
    on: a.effect.target.id || a.effect.target.className,
    band: a.effect.target.matches('.fill-canvas, .gap-tint'),
    props: [...new Set(a.effect.getKeyframes().flatMap((k) => Object.keys(k)))].filter((k) => !['offset', 'easing', 'composite', 'computedOffset'].includes(k)),
  })));
  // The paint order, from the top, at a point of the title card near the side the new poster comes from. The card takes no pointer of its
  // own, so it is given one for the look: elementsFromPoint leaves out what has none.
  const paintOrder = () => page.evaluate(() => {
    const card = document.getElementById('title-card');
    const r = card.getBoundingClientRect();
    return document.elementsFromPoint(r.x + r.width * 0.95, r.y + r.height * 0.75)
      .filter((e) => card.contains(e) || e.classList.contains('poster-layer'))
      .map((e) => (card.contains(e) ? 'card' : e.classList.contains('active') ? 'in' : 'out'));
  });
  const cardOnTop = (order, what) => {
    const layers = order.filter((o) => o !== 'card');
    assert.ok(order[0] === 'card' && layers.length > 0, `${what}: the title card is on the posters, ${order}`);
    assert.deepEqual(order.slice(order.length - layers.length), layers, `${what}: no layer over any part of the card, ${order}`);
  };
  const lookable = () => page.addStyleTag({ content: '#title-card, #title-card * { pointer-events: auto !important; }' });
  const atRest = async (style) => {
    await finishFades(page);
    await page.clock.runFor(200);
    await until(async () => (await posters(page)).out.src === null, `${style}: at rest`);
    cardOnTop(await paintOrder(), `${style} at rest`);
  };
  const painted = async (style, p) => {
    const order = await paintOrder();
    cardOnTop(order, `${style} ${p}`);
    if (style === 'slide') assert.deepEqual(order.filter((o) => o !== 'card'), ['in', 'out'], `${style} ${p}: the new poster is over the old one`);
  };
  await start();
  for (const style of ['crossfade', 'cut', 'fadeblack', 'slide', 'push', 'zoom']) {
    await page.evaluate((style) => localStorage.setItem('plexPoster.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('plexPoster.settings') || '{}'), transition: style })), style);
    await start('tall');
    await lookable();
    const before = await rects();
    await change('window', 0.25);
    let bands = 0;
    for (const p of POINTS) {
      await holdAt(page, p);
      assert.deepEqual(await rects(), before, `${style} ${p}: the frame, box, caption and title card stay`);
      await painted(style, p);
      for (const a of await running()) {
        assert.ok(a.props.every((k) => k === 'opacity' || k === 'transform'), `${style} ${p}: ${a.on} animates ${a.props}`);
        if (a.band) {
          assert.deepEqual(a.props, ['opacity'], `${style} ${p}: the band only fades`);
          bands++;
        }
      }
    }
    if (style === 'cut') assert.equal(bands, 0, 'a cut changes the bands at once');
    else assert.ok(bands > 0, `${style}: the bands cross-fade`);
    await atRest(style);
    if (style !== 'slide') continue;
    // And into the other layer: the two changes go one into each.
    await change('tall', 0.25);
    for (const p of POINTS) {
      await holdAt(page, p);
      await painted(style, p);
    }
    await atRest(style);
  }
  check('7 every style: frame, box, caption and title card stay, the card on the posters; only opacity and transform run; bands only fade');
});

appCase('8', { transition: 'push', gapFill: 'crop' }, async ({ page, next, start, change }) => {
  await start();
  // Smart crop gives the two posters two focuses; gap fill blur gives the two shapes two fits: the tall one is contained, the window's
  // shape has its gap closed and covers.
  for (const [gapFill, first, then] of [['crop', 'top', 'low'], ['blur', 'tall', 'window']]) {
    await page.evaluate((gapFill) => localStorage.setItem('plexPoster.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('plexPoster.settings') || '{}'), gapFill })), gapFill);
    await start(first);
    const before = (await posters(page)).now;
    await change(then, 0.3);
    let { out, now } = await posters(page);
    if (gapFill === 'crop') assert.notEqual(before.focus, now.focus, 'two posters, two focuses');
    if (gapFill === 'blur') assert.deepEqual([out.fit, now.fit], ['contain', 'cover'], 'two posters, two fits');
    assert.deepEqual([out.fit, out.focus], [before.fit, before.focus], `${gapFill}: the leaving layer keeps its fit and focus`);
    const width = out.w;
    const resizes = await page.evaluate(() => window.__resizes);
    await page.setViewportSize({ width: 900, height: 1600 });
    await page.waitForFunction((n) => window.__resizes > n, resizes, { timeout: 5000 });
    await page.clock.runFor(50);
    await until(async () => (await posters(page)).out.w !== width, 'the posters take the new box');
    ({ out, now } = await posters(page));
    assert.deepEqual([out.fit, out.focus], [before.fit, before.focus], `${gapFill}: after a resize`);
    assert.ok(await page.evaluate(() => document.getAnimations().some((a) => a.effect.target.id.startsWith('poster-'))), 'the transition goes on');
    await page.clock.runFor(4201);
    assert.ok((await posters(page)).out.src, 'the leaving poster has its image at 4201 ms while held');
    await finishFades(page);
    await page.setViewportSize({ width: 1080, height: 1920 });
  }
  check('8 the leaving poster keeps fit, focus and image, and a resize does not end the transition');
});

appCase('9', { transition: 'crossfade' }, async ({ page, app, next, start, change, drawUntil }) => {
  const seen = () => page.evaluate(() => [...document.querySelectorAll('.poster-layer')].map((l) => {
    const cs = getComputedStyle(l);
    return { id: l.id, src: l.getAttribute('src'), opacity: Number(cs.opacity), visibility: cs.visibility, running: l.getAnimations().length };
  }));
  const hidden = (l) => l.opacity === 0 || l.visibility === 'hidden';
  await start();
  for (const style of ['crossfade', 'cut', 'fadeblack', 'slide', 'push', 'zoom']) {
    for (const leaving of [true, false]) {
      await page.evaluate((style) => localStorage.setItem('plexPoster.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('plexPoster.settings') || '{}'), transition: style, maxContentRating: '' })), style);
      await start();
      // The incoming poster of a fadeblack is not seen before its half begins.
      const part = !leaving && style === 'fadeblack' ? 0.75 : 0.4;
      if (leaving) {
        await drawUntil(R_TITLE);
        await change('tall', 0.4);
        assert.notEqual(await altOf(page), R_TITLE);
      } else {
        await drawUntil(R_TITLE, true);
        for (let i = 0; i < 20; i++) {
          await change('tall', part);
          if ((await altOf(page)) === R_TITLE) break;
          await finishFades(page);
          await page.clock.runFor(200);
        }
        assert.equal(await altOf(page), R_TITLE, 'the R title is coming in');
      }
      // The picture of the R poster, wherever it is after the Save: the layer that held it may have taken the next poster by then.
      const r = await page.evaluate((active) => document.querySelector(`.poster-layer${active ? '.active' : ':not(.active)'}`).getAttribute('src'), !leaving);
      if (!leaving) assert.equal((await seen()).filter((l) => l.src === r && !hidden(l)).length, 1, `${style}: the R poster is seen before the Save`);
      next.hold = true; // the Save asks for another poster, which would take the layer before the case looks
      await saveLimit(page);
      const shown = (await seen()).filter((l) => l.src === r && !hidden(l));
      assert.deepEqual(shown, [], `${style} ${leaving ? 'leaving' : 'coming in'}: the R poster is not visible`);
      next.hold = false;
      await finishFades(page);
      await page.clock.runFor(200);
    }
  }
  check('9 every style: a limit saved half-way takes the R poster off at once, leaving or coming in');
});

appCase('10', { transition: 'crossfade', pixelShift: true, pixelShiftMinutes: 1 }, async ({ page, start, change }) => {
  const translate = () => page.evaluate(() => document.getElementById('stage').style.translate);
  const glides = () => page.evaluate(() => document.getAnimations().filter((a) => a.transitionProperty === 'translate' && a.playState !== 'finished').length);
  await start();
  await change('tall', 0.5);
  const before = await translate();
  await page.evaluate(() => {
    window.__moves = 0;
    let was = document.getElementById('stage').style.translate;
    new MutationObserver(() => {
      const now = document.getElementById('stage').style.translate;
      if (now !== was) window.__moves++;
      was = now;
    }).observe(document.getElementById('stage'), { attributes: true, attributeFilter: ['style'] });
  });
  await page.clock.runFor(130000); // two steps fall due
  assert.equal(await translate(), before, 'held while the transition runs');
  await finishFades(page);
  await until(async () => (await translate()) !== before, 'the step is applied at the end');
  assert.equal(await page.evaluate(() => window.__moves), 1, 'one step, however many fell due');
  // The path goes [0,0], [1,0], [1,1], [0,1]: the clock's run to the pause took the first step, so `before` is [1,0] and one more is [1,1].
  const step = async (v) => v.split(' ').map((part) => Math.sign(parseFloat(part))).concat(0).slice(0, 2);
  assert.deepEqual([await step(before), await step(await translate())], [[1, 0], [1, 1]], `one step on: ${before} then ${await translate()}`);
  await until(async () => (await glides()) > 0, 'it glides');
  await holdAt(page, 0.05);
  const was = await altOf(page);
  await clickRefresh(page);
  await until(() => page.evaluate(() => Boolean(document.querySelector('.poster-layer:not(.active)').getAttribute('src'))), 'the next poster is ready');
  for (let i = 0; i < 20; i++) await nextTask(page);
  assert.equal(await altOf(page), was, 'it waits for the glide');
  await finishFades(page);
  await until(async () => (await altOf(page)) !== was, 'then it starts');
  // A glide with no end does not hold a poster for good: 2 s.
  await finishFades(page);
  await page.clock.runFor(60000);
  await until(async () => (await glides()) > 0, 'the next step glides');
  await holdAt(page, 0.05);
  const held = await altOf(page);
  await clickRefresh(page);
  await until(() => page.evaluate(() => Boolean(document.querySelector('.poster-layer:not(.active)').getAttribute('src'))), 'ready');
  for (let i = 0; i < 20; i++) await nextTask(page);
  await page.clock.runFor(1900);
  assert.equal(await altOf(page), held, 'still waiting at 1.9 s');
  await page.clock.runFor(200);
  await until(async () => (await altOf(page)) !== held, 'started after 2 s');
  check('10 a step that falls due waits for the end, once; a poster ready in a glide starts after it, at most 2 s on');
});

appCase('11', { transition: 'push', pixelShift: true, pixelShiftMinutes: 1 }, async ({ page, start, drawUntil }) => {
  await page.addInitScript(() => {
    window.__active = [];
    new MutationObserver((records) => {
      for (const { target } of records) if (target.classList?.contains('poster-layer') && target.classList.contains('active')) window.__active.push(target.alt);
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] });
  });
  const waitingTitle = () => page.evaluate(async () => {
    const l = document.querySelector('.poster-layer.waiting');
    return l?.getAttribute('src') ? 'ready' : '';
  });
  await start();
  await drawUntil(R_TITLE, true);
  const glide = async () => {
    await page.clock.runFor(60000);
    await until(() => page.evaluate(() => document.getAnimations().some((a) => a.transitionProperty === 'translate')), 'a glide');
    await holdAt(page, 0.05);
  };
  let was = await altOf(page);
  let isR = false;
  for (let i = 0; i < 20 && !isR; i++) {
    await glide();
    was = await altOf(page);
    await clickRefresh(page);
    await until(async () => (await waitingTitle()) === 'ready', 'a poster waits for the glide');
    isR = await page.evaluate(async () => {
      const l = document.querySelector('.poster-layer.waiting');
      const text = await (await fetch(l.src)).text();
      return text.includes('data-key="4"');
    });
    if (isR) break;
    await finishFades(page);
    await until(async () => (await altOf(page)) !== was, 'it comes on');
    await finishFades(page);
    await page.clock.runFor(200);
  }
  assert.ok(isR, 'the R poster waits for the glide');
  await page.evaluate(() => (window.__active.length = 0));
  const r = await page.evaluate(() => document.querySelector('.poster-layer.waiting').id);
  await saveLimit(page);
  await finishFades(page);
  for (let i = 0; i < 20; i++) await nextTask(page);
  assert.equal(await altOf(page), was, 'the PG poster stays');
  assert.equal(await page.evaluate((id) => Number(getComputedStyle(document.getElementById(id)).opacity), r), 0, 'the R poster is not seen');
  await until(async () => {
    await page.clock.runFor(1000);
    await finishFades(page);
    return (await altOf(page)) !== was;
  }, 'the next title comes');
  assert.ok((await page.evaluate(() => window.__active)).every((a) => a !== R_TITLE), 'the R title was never active');
  check('11 an R poster waiting for a glide, PG saved: it is never active, the PG poster stays and a PG title follows');
});

/** A page of the app's own modules and styles with no script: the case makes its own display in it. */
const blankPage = (page, app) =>
  page.route('**/blank.html', async (route) => {
    const html = await (await fetch(`${app.url}index.html`)).text();
    await route.fulfill({ status: 200, contentType: 'text/html', body: html.replace(/<script\b[\s\S]*?<\/script>/g, '') });
  });
const setUp = (page, settings) =>
  page.evaluate(async (settings) => {
    const { createDisplay } = await import('./js/display.js');
    const { defaults } = await import('./js/settings.js');
    const display = createDisplay(document);
    window.__settings = { ...defaults(), ...settings };
    window.__display = display;
    display.onLayout((ctx) => (window.__moving = ctx.moving));
    await display.apply(window.__settings, new Date());
    window.__everActive = [];
    new MutationObserver((records) => {
      for (const { target } of records) if (target.classList?.contains('poster-layer') && target.classList.contains('active')) window.__everActive.push(target.alt);
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] });
    window.__picture = (title) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="60"><rect width="40" height="60" fill="#${title === 'A' ? 'f00' : title === 'B' ? '0f0' : '00f'}"/></svg>`)}`;
    window.__show = (title) => display.show({ ratingKey: title, title }, window.__picture(title));
  }, settings);
const ownDisplay = async (page, app, settings) => {
  await blankPage(page, app);
  await page.goto(`${app.url}blank.html`);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await setUp(page, settings);
};

tCase('12', { settings: seed(), clock: { time: new Date('2026-06-01T12:00:00Z') } }, async ({ page, app }) => {
  await page.route('**/js/frame-choice.js', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: `export function frameInForce(s, { poster }) { return poster?.title === 'F' ? 'marquee-narrow' : s?.frameId ?? 'marquee'; }` }));
  await ownDisplay(page, app, { pixelShift: true, pixelShiftMinutes: 1, crossfadeMs: L });
  await page.evaluate(() => window.__show('P'));
  await finishFades(page);
  await page.clock.runFor(60000);
  await until(() => page.evaluate(() => document.getAnimations().some((a) => a.transitionProperty === 'translate')), 'a glide');
  await holdAt(page, 0.05);
  await page.evaluate(() => { window.__a = window.__show('A'); });
  await until(() => page.evaluate(() => document.querySelector('.poster-layer.waiting')?.naturalWidth > 0), 'A waits');
  await page.evaluate(() => { window.__b = window.__show('B'); });
  for (let i = 0; i < 10; i++) await nextTask(page);
  await finishFades(page);
  assert.deepEqual(await page.evaluate(async () => [await window.__a, await window.__b]), ['replaced', 'shown']);
  const active = await page.evaluate(() => window.__everActive);
  assert.ok(!active.includes('Poster: A'), `A never on screen: ${active}`);
  assert.equal(await altOf(page), 'Poster: B');
  // With no poster leaving, the other layer takes the next picture directly, also while the first one fades in (R16).
  await page.goto(`${app.url}blank.html`);
  await setUp(page, { crossfadeMs: L });
  await page.evaluate(() => window.__show('P'));
  await holdAt(page, 0.5);
  const direct = await page.evaluate(() => {
    window.__q = window.__show('Q');
    return Boolean(document.querySelector('.poster-layer:not(.active)').getAttribute('src'));
  });
  assert.equal(direct, true, 'the layer has the picture in the same task');
  assert.equal(await page.evaluate(() => window.__q), 'shown');

  // A poster dropped during a transition: not moving from that task on (R8).
  await holdAt(page, 0.5);
  assert.equal(await page.evaluate(() => window.__moving), true);
  assert.equal(await page.evaluate(() => { window.__display.dropPoster(); return window.__moving; }), false);

  // A poster whose frame must still load is refused when it has: the fade of the one coming in still ends the change.
  await finishFades(page);
  await page.evaluate(() => window.__show('P'));
  await finishFades(page);
  await page.evaluate(() => window.__show('Q'));
  await holdAt(page, 0.5);
  assert.equal(await page.evaluate(() => {
    let asked = 0;
    return window.__display.show({ ratingKey: 'F', title: 'F' }, window.__picture('F'), { allowed: () => ++asked === 1 });
  }), 'refused', 'allowed once outside the page, refused once the frame is there');
  assert.equal(await page.evaluate(() => window.__moving), true, 'the poster coming in is still fading');
  await finishFades(page);
  await until(() => page.evaluate(() => window.__moving === false), 'the change ends');
  // Settings changed during a transition: it ends as it began, the next takes the new values (R12).
  await page.goto(`${app.url}blank.html`);
  await setUp(page, { transition: 'push', crossfadeMs: L });
  await page.evaluate(() => window.__show('P'));
  await finishFades(page);
  await page.evaluate(() => window.__show('Q'));
  await holdAt(page, 0.5);
  const lengths = () => page.evaluate(() => [...new Set(document.getAnimations().filter((a) => a.effect.target.classList.contains('poster-layer')).map((a) => a.effect.getTiming().duration))]);
  await page.evaluate(() => window.__display.apply({ ...window.__settings, crossfadeMs: 1000, transition: 'slide', transitionDirection: 'up' }, new Date()));
  assert.deepEqual(await lengths(), [L], 'the running one keeps its length');
  assert.equal(await page.evaluate(() => document.querySelector('.poster-layer:not(.active)').classList.contains('tr-push')), true, 'and its style');
  await finishFades(page);
  await until(() => page.evaluate(() => window.__moving === false), 'it ends');
  assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--fade-ms')), '1000ms', 'the new length is in force at its end');

  // A poster that was blocked is not one that leaves: the next push does not bring it back (main.js takes `.active` off and drops it).
  await page.goto(`${app.url}blank.html`);
  await setUp(page, { transition: 'push', crossfadeMs: L });
  await page.evaluate(() => window.__show('R'));
  await finishFades(page);
  await page.evaluate(() => {
    document.querySelector('.poster-layer.active').classList.remove('active');
    window.__display.dropPoster();
  });
  await finishFades(page);
  await page.evaluate(() => window.__show('Q'));
  await holdAt(page, 0.5);
  assert.equal(await page.evaluate(() => Number(getComputedStyle(document.querySelector('.poster-layer:not(.active)')).opacity)), 0, 'the blocked poster stays unseen');

  // A change whose drawing threw has no end of its own: the next poster ends it all the same, and the overlays are told.
  await page.goto(`${app.url}blank.html`);
  await setUp(page, { crossfadeMs: L });
  await page.evaluate(() => window.__show('P'));
  await finishFades(page);
  assert.equal(await page.evaluate(() => window.__display.show({ ratingKey: 'X', title: 'X', get summary() { throw new Error('boom'); } }, window.__picture('X')).then(() => '', (e) => e.message)), 'boom');
  assert.equal(await page.evaluate(() => { window.__display.layout(); return window.__moving; }), true);
  assert.equal(await page.evaluate(() => {
    let asked = 0;
    return window.__display.show({ ratingKey: 'Q', title: 'Q' }, window.__picture('Q'), { allowed: () => ++asked === 1 }).catch((e) => e.message);
  }), 'refused', 'allowed once outside the page (the change is ended then), refused in the task of the change');
  assert.equal(await page.evaluate(() => window.__moving), false, 'the change is ended');

  check('12 A waits for the glide, B takes its place: B starts, A is never on screen');
});

appCase('13', { transition: 'slide', transitionEasing: 'linear', gapFill: 'none' }, async ({ page, start, change }) => {
  await start('tall');
  const before = (await posters(page)).now;
  await change('window', 0.95);
  const { out, now } = await posters(page);
  near(out.opacity, 0.05, 0.02, 'the old poster is almost gone at 95 %');
  near(out.x, before.x, 1, 'and has not moved');
  near(out.y, before.y, 1, 'and has not moved');
  assert.equal(out.fit, before.fit, 'with its own fit');
  assert.equal(now.opacity, 1);
  check('13 slide, linear: at 95 % the old poster is at 0.05, where it was, with its own fit');
});

tCase('14', { settings: seed(), viewport: { width: 1920, height: 1080 } }, async ({ page, app }) => {
  const WINDOWS = { marquee: { x: 7.3, y: 14.6, w: 85.6, h: 80.8 }, none: { x: 0, y: 0, w: 100, h: 100 } };
  const outside = (a, b, rect) => page.evaluate(async ({ a, b, rect }) => {
    const pixels = async (data) => {
      const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const c = new OffscreenCanvas(img.width, img.height);
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0);
      return { d: g.getImageData(0, 0, img.width, img.height).data, w: img.width, h: img.height };
    };
    const one = await pixels(a);
    const two = await pixels(b);
    let changed = 0;
    for (let y = 0; y < one.h; y++) {
      for (let x = 0; x < one.w; x++) {
        if (x >= Math.floor(rect.x) && x < Math.ceil(rect.x + rect.w) && y >= Math.floor(rect.y) && y < Math.ceil(rect.y + rect.h)) continue;
        const i = (y * one.w + x) * 4;
        if (one.d[i] !== two.d[i] || one.d[i + 1] !== two.d[i + 1] || one.d[i + 2] !== two.d[i + 2]) changed++;
      }
    }
    return changed;
  }, { a, b, rect });
  const shot = async () => (await page.screenshot()).toString('base64');
  await page.route('**/photo/:/transcode*', (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: SHAPES.window }));
  await page.addInitScript(() => Object.defineProperty(window, 'caches', { configurable: true, value: undefined }));
  const variants = [['push', 'left'], ['push', 'right'], ['push', 'up'], ['push', 'down'], ['slide', 'left'], ['zoom', 'left']];
  for (const [frameId, win] of Object.entries(WINDOWS)) {
    for (const [transition, transitionDirection] of variants) {
      await page.goto('about:blank');
      await page.goto(app.url);
      await page.evaluate((extra) => localStorage.setItem('plexPoster.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('plexPoster.settings')), ...extra })), { transition, transitionDirection, frameId });
      await page.reload();
      await posterShown(page);
      await page.addStyleTag({ content: '#frame, #toast, .controls { visibility: hidden !important; }' });
      await finishFades(page);
      const rect = await page.evaluate((win) => {
        const s = document.getElementById('stage').getBoundingClientRect();
        return { x: s.x + (s.width * win.x) / 100, y: s.y + (s.height * win.y) / 100, w: (s.width * win.w) / 100, h: (s.height * win.h) / 100 };
      }, win);
      const before = await shot();
      const was = await altOf(page);
      await clickRefresh(page);
      await page.waitForFunction(({ was, t }) => {
        const now = document.querySelector('.poster-layer.active');
        if (!now || now.alt === was) return false;
        document.getAnimations().forEach((a) => { a.pause(); a.currentTime = t; });
        return true;
      }, { was, t: 0.5 * L }, { timeout: 15000 });
      assert.equal(await outside(before, await shot(), rect), 0, `${frameId} ${transition} ${transitionDirection}: nothing outside the window changed`);
    }
  }
  // A poster the household made larger than the window: at rest it shows past it, as before; while it moves it is clipped to it.
  const hide = () => page.addStyleTag({ content: '.poster-layer { visibility: hidden !important; }' });
  for (const transition of ['push', 'slide', 'zoom']) {
    await page.goto('about:blank');
    await page.goto(app.url);
    await page.evaluate((transition) => localStorage.setItem('plexPoster.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('plexPoster.settings')), transition, transitionDirection: 'left', frameId: 'marquee', posterScale: 110, posterFit: 'fill' })), transition);
    await page.reload();
    await posterShown(page);
    await page.addStyleTag({ content: '#frame, #toast, .controls { visibility: hidden !important; }' });
    await finishFades(page);
    const rect = await page.evaluate((win) => {
      const s = document.getElementById('stage').getBoundingClientRect();
      return { x: s.x + (s.width * win.x) / 100, y: s.y + (s.height * win.y) / 100, w: (s.width * win.w) / 100, h: (s.height * win.h) / 100 };
    }, WINDOWS.marquee);
    const rest = await shot();
    const was = await altOf(page);
    await clickRefresh(page);
    await page.waitForFunction(({ was, t }) => {
      const now = document.querySelector('.poster-layer.active');
      if (!now || now.alt === was) return false;
      document.getAnimations().forEach((a) => { a.pause(); a.currentTime = t; });
      return true;
    }, { was, t: 0.5 * L }, { timeout: 15000 });
    const moving = await shot();
    const none = await hide();
    const bare = await shot();
    assert.ok((await outside(bare, rest, rect)) > 0, `${transition}: at rest the larger poster shows past the window`);
    assert.equal(await outside(bare, moving, rect), 0, `${transition}: none of it while it moves`);
    await none.evaluate((el) => el.remove());
    await finishFades(page);
    await until(async () => (await outside(bare, await shot(), rect)) > 0, `${transition}: at rest it shows past the window again`);
  }
  check('14 push, slide and zoom paint nothing of a poster outside the window, with and without a frame, also a poster larger than it');
});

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
