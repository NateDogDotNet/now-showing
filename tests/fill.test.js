import test from 'node:test';
import assert from 'node:assert/strict';
import { formatRuntime } from '../js/duration.js';
import { cropFocus, focusFor } from '../js/crop.js';
import { BACKDROP_OPACITY, BACKDROP_WIDTH, PANEL_MIN_EM, SUMMARY_MAX, backdropBox, GAP_BACKDROP_MAX, GAP_BACKDROP_REQUEST, GAP_STYLES, drawBackdrop, drawGapBackdrop, drawGapBlur, drawGapFill, edgeColour, fillState, gapFillKind, cropProfile, gapLayerOpen, infoBox, infoParts, infoTitleSize, isLandscape, sampleImage, swapBackdrop, swapGapFill, trimSummary, visibleRight, wantsBackdrop } from '../js/fill.js';
import { posterBox } from '../js/layout.js';

test('isLandscape is the effective aspect: 90 and 270 swap width and height', () => {
  assert.equal(isLandscape({ w: 1920, h: 1080, rotation: 0 }), true);
  assert.equal(isLandscape({ w: 1920, h: 1080, rotation: 180 }), true);
  assert.equal(isLandscape({ w: 1920, h: 1080, rotation: 90 }), false);
  assert.equal(isLandscape({ w: 1920, h: 1080, rotation: 270 }), false);
  assert.equal(isLandscape({ w: 1080, h: 1920, rotation: 0 }), false);
  assert.equal(isLandscape({ w: 1080, h: 1920, rotation: 90 }), true);
  assert.equal(isLandscape({ w: 1080, h: 1920, rotation: 270 }), true);
  assert.equal(isLandscape({ w: 1000, h: 1000, rotation: 0 }), false, 'square is not landscape');
  assert.equal(isLandscape({ w: 1920, h: 1080 }), true, 'rotation defaults to 0');
  assert.equal(isLandscape({ w: 0, h: 0, rotation: 0 }), false);
});

test('trimSummary leaves a short text alone and collapses its whitespace', () => {
  assert.equal(trimSummary('A short plot.', 300), 'A short plot.');
  assert.equal(trimSummary('  Two\n\nlines   here. ', 300), 'Two lines here.');
  assert.equal(trimSummary('', 300), '');
  assert.equal(trimSummary(undefined, 300), '');
  assert.equal(trimSummary(42, 300), '');
});

test('trimSummary cuts on a word boundary with one ellipsis character', () => {
  const text = 'alpha beta gamma delta epsilon';
  assert.equal(trimSummary(text, 13), 'alpha beta…', 'cut inside "gamma": back to the last whole word');
  assert.equal(trimSummary(text, 16), 'alpha beta gamma…', 'the word ends exactly at the limit: kept');
  assert.equal(trimSummary(text, 30), text, 'exactly at the limit: unchanged, no ellipsis');
  assert.equal(trimSummary('one two. three', 8), 'one two…', 'no stray punctuation before the ellipsis');
  assert.equal(trimSummary('alpha, beta gamma', 7), 'alpha…');
});

test('trimSummary: a long text is at most max + 1 characters and ends in U+2026', () => {
  const long = 'The quick brown fox jumps over the lazy dog. '.repeat(40);
  const out = trimSummary(long, 300);
  assert.ok(out.length <= 301, `length ${out.length}`);
  assert.ok(out.endsWith('…'));
  assert.equal([...out].filter((c) => c === '…').length, 1);
  assert.ok(long.replace(/\s+/g, ' ').startsWith(out.slice(0, -1)), 'a prefix of the text');
  assert.equal(SUMMARY_MAX, 300);
});

test('trimSummary: one huge word is cut hard, and a surrogate pair is never split', () => {
  assert.equal(trimSummary('x'.repeat(50), 10), `${'x'.repeat(10)}…`);
  const pairs = '\u{1F3AC}'.repeat(20); // each is two UTF-16 units
  const out = trimSummary(pairs, 5);
  assert.equal(out, `${'\u{1F3AC}'.repeat(2)}…`, 'a half pair is dropped');
});

test('fillState: blur and info need a landscape screen, none stays none', () => {
  const land = { w: 1920, h: 1080, rotation: 0 };
  assert.equal(fillState({ mode: 'blur', ...land }), 'blur');
  assert.equal(fillState({ mode: 'info', ...land }), 'info');
  assert.equal(fillState({ mode: 'none', ...land }), 'none');
  assert.equal(fillState({ mode: 'blur', w: 1080, h: 1920, rotation: 0 }), 'none');
  assert.equal(fillState({ mode: 'info', ...land, rotation: 90 }), 'none');
  assert.equal(fillState({ mode: 'info', w: 1080, h: 1920, rotation: 270 }), 'info');
  assert.equal(fillState({ mode: 'bogus', ...land }), 'none');
  assert.equal(fillState({ mode: undefined, ...land }), 'none');
});

test('the backdrop is a tiny canvas drawn at most 25 percent bright', () => {
  assert.ok(BACKDROP_WIDTH <= 64);
  assert.ok(BACKDROP_OPACITY <= 0.25);
});

function fakeCanvas() {
  const calls = [];
  const ctx = { imageSmoothingEnabled: false, imageSmoothingQuality: 'low', drawImage: (...a) => calls.push(a) };
  return { width: 300, height: 150, calls, ctx, getContext: (kind) => (kind === '2d' ? ctx : null) };
}

test('drawBackdrop sizes the canvas to BACKDROP_WIDTH and keeps the poster aspect', () => {
  const canvas = fakeCanvas();
  const img = { naturalWidth: 600, naturalHeight: 900 };
  assert.equal(drawBackdrop(canvas, img), true);
  assert.equal(canvas.width, BACKDROP_WIDTH);
  assert.equal(canvas.height, Math.round((BACKDROP_WIDTH * 900) / 600));
  assert.deepEqual(canvas.calls, [[img, 0, 0, canvas.width, canvas.height]]);
  assert.equal(canvas.ctx.imageSmoothingEnabled, true);
  assert.equal(canvas.ctx.imageSmoothingQuality, 'high');
});

test('drawBackdrop never exceeds the limit, whatever width is asked for', () => {
  const canvas = fakeCanvas();
  drawBackdrop(canvas, { naturalWidth: 100, naturalHeight: 100 }, 5000);
  assert.equal(canvas.width, 64);
});

test('drawBackdrop does nothing for an image that has not loaded, or a canvas without a 2d context', () => {
  const canvas = fakeCanvas();
  assert.equal(drawBackdrop(canvas, { naturalWidth: 0, naturalHeight: 0 }), false);
  assert.equal(canvas.calls.length, 0);
  assert.equal(canvas.width, 300, 'untouched');
  assert.equal(drawBackdrop({ ...canvas, getContext: () => null }, { naturalWidth: 10, naturalHeight: 10 }), false);
  const throwing = { width: 1, height: 1, getContext: () => ({ drawImage() { throw new Error('tainted'); } }) };
  assert.equal(drawBackdrop(throwing, { naturalWidth: 10, naturalHeight: 10 }), false, 'a draw error is not fatal');
});

test('backdropBox covers the screen around the stage, with room for pixel shift', () => {
  assert.deepEqual(backdropBox({ stageW: 691, stageH: 1080, screenW: 1920, screenH: 1080, margin: 0 }), { left: -614.5, top: 0, width: 1920, height: 1080 });
  const b = backdropBox({ stageW: 691, stageH: 1080, screenW: 1920, screenH: 1080, margin: 20 });
  assert.deepEqual(b, { left: -634.5, top: -20, width: 1960, height: 1120 });
});

test('infoBox sits to the right of the stage, inside the empty side, centred on the stage', () => {
  const b = infoBox({ stageW: 691, stageH: 1080, screenW: 1920, screenH: 1080 });
  assert.equal(b.top, 43, 'a margin above, as wide as the left gap');
  assert.equal(b.height, 1080 - 2 * 43, 'and the same below');
  assert.ok(b.left > 691, 'right of the stage');
  assert.ok(b.left + b.width <= 691 + (1920 - 691) / 2, 'inside the side');
  assert.ok(b.width > 300, `wide enough to read: ${b.width}`);
  assert.deepEqual(infoBox({ stageW: 1000, stageH: 600, screenW: 1000, screenH: 600 }).width, 0, 'no side space, no panel width');
});

test('infoParts: title, "rating · runtime · year" and the summary; missing parts are left out', () => {
  const p = { title: 'Velvet Curtain', year: '1972', contentRating: 'PG-13', duration: 8_040_000, summary: 'A plot.' };
  assert.deepEqual(infoParts(p, formatRuntime), { title: 'Velvet Curtain', meta: 'PG-13 · 2 h 14 m · 1972', summary: 'A plot.' });
  assert.deepEqual(infoParts({ title: 'Encore', year: '2023', contentRating: '', duration: 0 }, formatRuntime), { title: 'Encore', meta: '2023', summary: '' });
  assert.deepEqual(infoParts(null, formatRuntime), { title: '', meta: '', summary: '' });
});

test('infoParts trims a summary that is too long, whatever produced it', () => {
  const long = 'word '.repeat(200);
  assert.ok(infoParts({ title: 'A', summary: long }, formatRuntime).summary.length <= 301);
});

// ---- r2: the panel starts at the visible poster, and is hidden when too narrow (owner ruling) ----

const MARQUEE_WINDOW = { x: 10, y: 14, w: 80, h: 72 }; // a framed window, as frames.js describes one (percent of the stage)
const NO_FRAME_WINDOW = { x: 0, y: 0, w: 100, h: 100 };

test('infoTitleSize follows the shorter side, clamped to 22..72 px', () => {
  assert.equal(infoTitleSize(1920, 1080), 47.52);
  assert.equal(infoTitleSize(1080, 1920), 47.52, 'the shorter side whichever way round');
  assert.equal(infoTitleSize(400, 200), 22);
  assert.equal(infoTitleSize(7680, 4320), 72);
});

test('infoBox hides the panel below 8 title em and shows it just above', () => {
  const stageW = 691;
  const screenH = 1080;
  const gap = Math.round(screenH * 0.04);
  const min = PANEL_MIN_EM * infoTitleSize(1920, screenH); // 380.16 px
  assert.equal(PANEL_MIN_EM, 8);
  const screenWFor = (panelW) => stageW + 2 * (panelW + 2 * gap); // the screen that leaves exactly this panel width
  const above = infoBox({ stageW, stageH: screenH, screenW: screenWFor(Math.ceil(min) + 1), screenH });
  const below = infoBox({ stageW, stageH: screenH, screenW: screenWFor(Math.floor(min) - 1), screenH });
  assert.equal(above.width, Math.ceil(min) + 1, 'just above: shown');
  assert.equal(below.width, 0, 'just below: no panel');
  assert.equal(infoBox({ stageW, stageH: screenH, screenW: screenWFor(Math.ceil(min)), screenH }).width, Math.ceil(min), 'at or over the threshold: shown');
});

test('infoBox on the screens that are not 16:9: 4:3 and 5:4 are too narrow, 16:10 is not', () => {
  const at = (screenW, screenH) => {
    const stageW = Math.floor(screenH * 0.64);
    return infoBox({ stageW, stageH: screenH, screenW, screenH }).width;
  };
  assert.equal(at(1440, 1080), 0, '4:3');
  assert.equal(at(1280, 1024), 0, '5:4');
  assert.equal(at(1024, 768), 0, '4:3 at 1024');
  assert.ok(at(1280, 800) > 0, '16:10');
  assert.ok(at(1366, 768) > 0 && at(1920, 1080) > 0 && at(1280, 720) > 0, '16:9 and its relatives');
});

test('infoBox starts at the visible poster at poster scale 1, 1.5 and 2, and hides when there is no room left', () => {
  const stageW = 691;
  const stageH = 1080;
  const screen = { screenW: 1920, screenH: 1080 };
  const gap = Math.round(1080 * 0.04);
  const at = (win, scale) => {
    const box = posterBox({ stageW, stageH, win, scale: scale * 100 });
    const posterRight = visibleRight({ stageW, box });
    return { posterRight, panel: infoBox({ stageW, stageH, ...screen, posterRight }) };
  };
  const one = at(MARQUEE_WINDOW, 1);
  assert.equal(one.posterRight, stageW, 'framed at 100 %: the frame is the edge');
  assert.equal(one.panel.left, stageW + gap);
  assert.ok(one.panel.width > 0);
  const big = at(MARQUEE_WINDOW, 1.5);
  assert.ok(big.posterRight > stageW, 'a 150 % poster pokes out of the frame');
  assert.equal(big.panel.left, big.posterRight + gap, 'the panel starts after the scaled poster, never over it');
  assert.ok(big.panel.left > one.panel.left);
  assert.ok(big.panel.width > 0 && big.panel.left + big.panel.width <= (stageW + 1920) / 2 - gap, 'still inside the screen');
  assert.equal(at(MARQUEE_WINDOW, 2).panel.width, 0, '200 %: no room, no panel');
  assert.equal(at(NO_FRAME_WINDOW, 1).panel.width > 0, true, 'no frame at 100 %');
  assert.equal(at(NO_FRAME_WINDOW, 1.5).panel.width, 0, 'no frame at 150 %: the poster takes the side');
  for (const win of [MARQUEE_WINDOW, NO_FRAME_WINDOW]) {
    for (const scale of [1, 1.5, 2]) {
      const { posterRight, panel } = at(win, scale);
      if (panel.width > 0) assert.ok(panel.left >= posterRight, `no overlap (${scale})`);
    }
  }
});

test('infoBox keeps the pixel-shift margin off the screen edge', () => {
  const base = infoBox({ stageW: 691, stageH: 1080, screenW: 1920, screenH: 1080 });
  const shifted = infoBox({ stageW: 691, stageH: 1080, screenW: 1920, screenH: 1080, margin: 30 });
  assert.equal(shifted.left, base.left);
  assert.equal(shifted.width, base.width - 30);
});

function fakeClassList() {
  const set = new Set();
  return {
    add: (c) => set.add(c),
    remove: (c) => set.delete(c),
    toggle: (c, force) => (force ? set.add(c) : set.delete(c)),
    contains: (c) => set.has(c),
  };
}
const fakeLayerCanvas = (drawOk = true) => ({ ...fakeCanvas(), classList: fakeClassList(), getContext: () => (drawOk ? fakeCanvas().ctx : { drawImage() { throw new Error('boom'); } }) });
const loaded = { naturalWidth: 100, naturalHeight: 150 };

test('swapBackdrop shows the drawn canvas and fades the other (blur mode)', () => {
  const [a, b] = [fakeLayerCanvas(), fakeLayerCanvas()];
  a.classList.add('active');
  assert.equal(swapBackdrop([a, b], 1, loaded, true), true);
  assert.equal(b.classList.contains('active'), true);
  assert.equal(a.classList.contains('active'), false);
});

test('swapBackdrop never leaves a stale image showing: a failed draw, an unloaded image or another mode clears both', () => {
  for (const [name, canvases, img, enabled] of [
    ['draw throws', [fakeLayerCanvas(), fakeLayerCanvas(false)], loaded, true],
    ['image not loaded', [fakeLayerCanvas(), fakeLayerCanvas()], { naturalWidth: 0, naturalHeight: 0 }, true],
    ['not blur mode', [fakeLayerCanvas(), fakeLayerCanvas()], loaded, false],
  ]) {
    canvases[0].classList.add('active'); // the previous poster's backdrop
    canvases[1].classList.add('active'); // and a stale one from two draws back
    assert.equal(swapBackdrop(canvases, 1, img, enabled), false, name);
    assert.equal(canvases[0].classList.contains('active'), false, `${name}: the old canvas is off`);
    assert.equal(canvases[1].classList.contains('active'), false, `${name}: the stale canvas is off`);
  }
});

// ---- gap fill (D67) ----

/** RGBA pixels from a function (x, y) -> [r, g, b, a?]. */
function pixels(width, height, fn) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a = 255] = fn(x, y);
      data.set([r, g, b, a], (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

test('edgeColour: a flat image is its own colour, as rgb(r, g, b)', () => {
  assert.equal(edgeColour(pixels(48, 72, () => [200, 100, 50])), 'rgb(200, 100, 50)');
});

test('edgeColour averages only the outermost 2 percent: the interior does not count', () => {
  // 100 x 100: a ring 2 px thick. Edge red, interior blue.
  const img = pixels(100, 100, (x, y) => (x < 2 || x >= 98 || y < 2 || y >= 98 ? [255, 0, 0] : [0, 0, 255]));
  assert.equal(edgeColour(img), 'rgb(255, 0, 0)');
  // Two edge colours in equal measure average out: left half of the ring black, right half white.
  const half = pixels(100, 100, (x, y) => (x < 2 || x >= 98 || y < 2 || y >= 98 ? (x < 50 ? [0, 0, 0] : [255, 255, 255]) : [9, 9, 9]));
  assert.equal(edgeColour(half), 'rgb(128, 128, 128)');
});

test('edgeColour: a small image uses a ring one pixel thick; fully transparent or empty input is null', () => {
  const tiny = pixels(48, 72, (x, y) => (x === 0 || x === 47 || y === 0 || y === 71 ? [10, 20, 30] : [250, 250, 250]));
  assert.equal(edgeColour(tiny), 'rgb(10, 20, 30)');
  assert.equal(edgeColour(pixels(4, 4, () => [1, 2, 3, 0])), null);
  assert.equal(edgeColour({ width: 0, height: 0, data: new Uint8ClampedArray(0) }), null);
  assert.equal(edgeColour({ width: 4, height: 4, data: new Uint8ClampedArray(8) }), null);
});

test('edgeColour does not count transparent pixels', () => {
  const img = pixels(50, 50, (x) => (x === 0 ? [0, 0, 0, 0] : [90, 90, 90]));
  assert.equal(edgeColour(img), 'rgb(90, 90, 90)');
});

test('drawGapFill matte leaves a 1 x 1 canvas of the edge colour; blur is the backdrop draw', () => {
  const calls = [];
  const flat = pixels(48, 72, () => [40, 80, 120]);
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({
      drawImage() {},
      getImageData: () => flat,
      fillRect: (...a) => calls.push(['fillRect', ...a]),
      set fillStyle(v) { calls.push(['fillStyle', v]); },
    }),
  };
  assert.equal(drawGapFill(canvas, loaded, 'matte'), true);
  assert.deepEqual([canvas.width, canvas.height], [1, 1]);
  assert.deepEqual(calls, [['fillStyle', 'rgb(40, 80, 120)'], ['fillRect', 0, 0, 1, 1]]);
  const blur = { width: 0, height: 0, getContext: () => ({ drawImage() {} }) };
  assert.equal(drawGapFill(blur, loaded, 'blur'), true);
  assert.ok(blur.width > 0 && blur.width <= 64, `blur canvas ${blur.width} px wide`);
  assert.equal(drawGapFill(blur, loaded, 'none'), false);
});

test('a tainted canvas (getImageData throws) draws no matte and never throws', () => {
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({ drawImage() {}, getImageData() { throw new Error('SecurityError'); }, fillRect() { throw new Error('must not paint'); } }),
  };
  assert.equal(drawGapFill(canvas, loaded, 'matte'), false);
  assert.equal(drawGapFill(canvas, { naturalWidth: 0, naturalHeight: 0 }, 'matte'), false);
});

test('swapGapFill shows the new canvas only when it drew; otherwise neither is active (no stale gap fill)', () => {
  const [a, b] = [fakeLayerCanvas(), fakeLayerCanvas()];
  a.classList.add('active');
  assert.equal(swapGapFill([a, b], 1, loaded, 'blur'), true);
  assert.equal(b.classList.contains('active'), true);
  assert.equal(a.classList.contains('active'), false);
  for (const style of ['none', 'bogus']) {
    a.classList.add('active');
    b.classList.add('active');
    assert.equal(swapGapFill([a, b], 1, loaded, style), false, style);
    assert.equal(a.classList.contains('active') || b.classList.contains('active'), false, style);
  }
});

test('gapLayerOpen: the layer shows only with a style on and at least one band (what it fades to with the poster)', () => {
  const band = { left: 0, top: 0, width: 10, height: 10 };
  assert.equal(gapLayerOpen('blur', [band]), true);
  assert.equal(gapLayerOpen('matte', [band, band]), true);
  assert.equal(gapLayerOpen('blur', []), false, 'a poster that leaves no band');
  assert.equal(gapLayerOpen('none', [band]), false, 'the style is off');
  assert.equal(gapLayerOpen('sepia', [band]), false);
  assert.equal(gapLayerOpen('blur', undefined), false);
});

test('infoBox keeps a top and bottom margin equal to its left gap (4 % of the screen height), on every screen that shows it (D95)', () => {
  for (const [screenW, screenH, rotation] of [[1920, 1080, 0], [2560, 1080, 0], [1080, 1920, 90]]) {
    // The effective screen is what the viewer sees: rotation 90 swaps the screen's sides.
    const w = rotation === 90 ? screenH : screenW;
    const h = rotation === 90 ? screenW : screenH;
    const stageW = Math.floor(h * 0.64);
    const b = infoBox({ stageW, stageH: h, screenW: w, screenH: h });
    const gap = Math.round(h * 0.04);
    assert.ok(b.width > 0, `${w}x${h}: shown`);
    assert.equal(b.left - stageW, gap, `${w}x${h}: left gap`);
    assert.equal(b.top, gap, `${w}x${h}: top margin`);
    assert.equal(h - (b.top + b.height), gap, `${w}x${h}: bottom margin`);
  }
  // The margin is vertical only: it never changes which screens show the panel.
  assert.equal(infoBox({ stageW: 691, stageH: 1080, screenW: 1440, screenH: 1080 }).width, 0, '4:3 still has no panel');
  assert.deepEqual(infoBox({ stageW: 10, stageH: 50, screenW: 100, screenH: 2000 }).height, 0, 'a stage shorter than two margins has no height, never a negative one');
});

test('drawGapBlur draws the poster on its tile and stretches its edge rows and columns outward (D95)', () => {
  const calls = [];
  const ctx = { drawImage: (...a) => calls.push(a) };
  const canvas = { width: 0, height: 0, getContext: () => ctx };
  const plan = { width: 20, height: 30, tile: { x: 5, y: 8, width: 10, height: 14 }, pad: { left: 5, right: 5, top: 8, bottom: 8 } };
  assert.equal(drawGapBlur(canvas, loaded, plan), true);
  assert.deepEqual([canvas.width, canvas.height], [20, 30]);
  assert.deepEqual(calls, [
    [loaded, 0, 0, 100, 150, 5, 8, 10, 14],
    [canvas, 5, 8, 1, 14, 0, 8, 5, 14],
    [canvas, 14, 8, 1, 14, 15, 8, 5, 14],
    [canvas, 0, 8, 20, 1, 0, 0, 20, 8],
    [canvas, 0, 21, 20, 1, 0, 22, 20, 8],
  ]);
  // A cropped tile (fit cover) reads only the part of the image the screen shows.
  calls.length = 0;
  drawGapBlur(canvas, loaded, { ...plan, crop: { x: 0.1, y: 0.2, width: 0.8, height: 0.5 } });
  assert.deepEqual(calls[0], [loaded, 10, 30, 80, 75, 5, 8, 10, 14], 'the source is the crop, in the image\'s pixels');
  // A side with no band draws no stretch.
  calls.length = 0;
  drawGapBlur(canvas, loaded, { width: 10, height: 14, tile: { x: 0, y: 0, width: 10, height: 14 }, pad: { left: 0, right: 0, top: 0, bottom: 0 } });
  assert.equal(calls.length, 1);
  assert.equal(drawGapBlur(canvas, { naturalWidth: 0, naturalHeight: 0 }, plan), false);
  assert.equal(drawGapBlur(canvas, loaded, null), false);
  assert.equal(drawGapBlur({ ...canvas, getContext: () => ({ drawImage() { throw new Error('boom'); } }) }, loaded, plan), false, 'never throws');
});

test('drawGapFill blur with a plan is drawGapBlur; without one it is the plain backdrop', () => {
  const canvas = { width: 0, height: 0, getContext: () => ({ drawImage() {} }) };
  const plan = { width: 20, height: 30, tile: { x: 5, y: 8, width: 10, height: 14 }, pad: { left: 5, right: 5, top: 8, bottom: 8 } };
  assert.equal(drawGapFill(canvas, loaded, 'blur', plan), true);
  assert.deepEqual([canvas.width, canvas.height], [20, 30]);
  assert.equal(drawGapFill(canvas, loaded, 'blur'), true);
  assert.equal(canvas.width, BACKDROP_WIDTH);
});

// ---- the Backdrop art gap fill (R-FILL-3, D232) ----

test('GAP_STYLES names the five styles and the request is a small image', () => {
  assert.deepEqual(GAP_STYLES, ['none', 'blur', 'matte', 'backdrop', 'crop']);
  assert.ok(GAP_BACKDROP_REQUEST > 0 && GAP_BACKDROP_REQUEST <= 480, 'the server is asked for at most 480 px (D232 2)');
  assert.equal(GAP_BACKDROP_MAX, 256);
});

test('gapFillKind, the decision table: backdrop only with art, not from the cache, and loaded for this poster; otherwise the blur', () => {
  const art = { backdrop: '/library/metadata/3/art/1', source: 'random' };
  const table = [
    ['backdrop, art, loaded', { style: 'backdrop', poster: art, loaded: true }, 'backdrop'],
    ['backdrop, art, loaded, now playing', { style: 'backdrop', poster: { ...art, source: 'now-playing' }, loaded: true }, 'backdrop'],
    ['backdrop, art, not loaded yet (or failed)', { style: 'backdrop', poster: art, loaded: false }, 'blur'],
    ['backdrop, no art field', { style: 'backdrop', poster: { source: 'random' }, loaded: true }, 'blur'],
    ['backdrop, empty art field', { style: 'backdrop', poster: { backdrop: '', source: 'random' }, loaded: true }, 'blur'],
    ['backdrop, from the offline cache', { style: 'backdrop', poster: { ...art, source: 'cache' }, loaded: true }, 'blur'],
    ['backdrop, no poster', { style: 'backdrop', poster: null, loaded: true }, 'blur'],
    ['blur is itself', { style: 'blur', poster: art, loaded: true }, 'blur'],
    ['matte is itself', { style: 'matte', poster: art, loaded: true }, 'matte'],
    ['none is none', { style: 'none', poster: art, loaded: true }, 'none'],
    ['Smart crop leaves the blur in its bands', { style: 'crop', poster: art, loaded: true }, 'blur'],
    ['an unknown style is none', { style: 'sepia', poster: art, loaded: true }, 'none'],
  ];
  for (const [name, input, want] of table) assert.equal(gapFillKind(input), want, name);
});

test('wantsBackdrop: asked only for the backdrop style, with art, not from the cache, and while a band shows', () => {
  const art = { backdrop: '/a', source: 'random' };
  assert.equal(wantsBackdrop({ style: 'backdrop', poster: art, open: true }), true);
  assert.equal(wantsBackdrop({ style: 'backdrop', poster: art, open: false }), false, 'no band, no request');
  assert.equal(wantsBackdrop({ style: 'backdrop', poster: { ...art, source: 'cache' }, open: true }), false, 'a cached poster asks nothing');
  assert.equal(wantsBackdrop({ style: 'backdrop', poster: { source: 'random' }, open: true }), false, 'no art named');
  assert.equal(wantsBackdrop({ style: 'backdrop', poster: null, open: true }), false);
  for (const style of ['blur', 'matte', 'none', 'crop']) assert.equal(wantsBackdrop({ style, poster: art, open: true }), false, style);
});

test("drawGapBackdrop: the canvas has the window's aspect, never more than 256 px on its longer side, and the art is cropped about its centre (cover)", () => {
  const windows = [[924, 1218], [1920, 1080], [3840, 2160], [10, 4000], [4000, 10], [1, 1], [255, 256], [256, 255], [100000, 70000], [1, 100000], [100000, 1]];
  const arts = [[1280, 720], [300, 450], [1, 1], [4000, 1000], [1000, 4000]];
  let cases = 0;
  for (const [ww, wh] of windows) {
    for (const [nw, nh] of arts) {
      const canvas = fakeCanvas();
      const img = { naturalWidth: nw, naturalHeight: nh };
      assert.equal(drawGapBackdrop(canvas, img, { width: ww, height: wh }), true);
      assert.ok(canvas.width >= 1 && canvas.height >= 1 && Math.max(canvas.width, canvas.height) <= 256, `${ww}x${wh}: canvas ${canvas.width}x${canvas.height} is at most 256 on its longer side`);
      if (Math.min(ww, wh) >= 2 && Math.max(ww, wh) / Math.min(ww, wh) < 100) assert.equal(Math.max(canvas.width, canvas.height), 256, 'and as large as the cap allows');
      const [, sx, sy, sw, sh, dx, dy, dw, dh] = canvas.calls[0];
      assert.deepEqual([dx, dy, dw, dh], [0, 0, canvas.width, canvas.height]);
      assert.ok(sx >= -1e-9 && sy >= -1e-9 && sx + sw <= nw + 1e-9 && sy + sh <= nh + 1e-9, 'the crop stays inside the art');
      assert.ok(Math.abs(sx + sw / 2 - nw / 2) < 1e-6 && Math.abs(sy + sh / 2 - nh / 2) < 1e-6, 'about the centre');
      assert.ok(Math.abs(sw / sh - canvas.width / canvas.height) < 1e-6 || Math.min(canvas.width, canvas.height) <= 2, 'at the canvas aspect');
      assert.ok(Math.abs(sw - nw) < 1e-6 || Math.abs(sh - nh) < 1e-6, 'it covers: one side is the whole art');
      cases++;
    }
  }
  assert.equal(cases, windows.length * arts.length);
});

test('drawGapBackdrop draws nothing for art that has not loaded, no window or a canvas that cannot draw, and never throws', () => {
  const win = { width: 900, height: 1200 };
  const art = { naturalWidth: 1280, naturalHeight: 720 };
  assert.equal(drawGapBackdrop(fakeCanvas(), { naturalWidth: 0, naturalHeight: 0 }, win), false);
  assert.equal(drawGapBackdrop(fakeCanvas(), null, win), false);
  assert.equal(drawGapBackdrop(fakeCanvas(), art, null), false);
  assert.equal(drawGapBackdrop(fakeCanvas(), art, { width: 0, height: 10 }), false);
  assert.equal(drawGapBackdrop(fakeCanvas(), art, { width: 10, height: 0 }), false);
  assert.equal(drawGapBackdrop({ width: 5, height: 5, getContext: () => null }, art, win), false);
  assert.equal(drawGapBackdrop({ width: 5, height: 5, getContext: () => ({ drawImage() { throw new Error('boom'); } }) }, art, win), false);
});

test('swapGapFill with the backdrop style draws the art when it has the window, and shows no canvas when it has not', () => {
  const [a, b] = [fakeLayerCanvas(), fakeLayerCanvas()];
  a.classList.add('active');
  const art = { naturalWidth: 1280, naturalHeight: 720 };
  assert.equal(swapGapFill([a, b], 1, art, 'backdrop', { width: 924, height: 1218 }), true);
  assert.equal(b.classList.contains('active'), true);
  assert.equal(a.classList.contains('active'), false);
  b.classList.add('active');
  assert.equal(swapGapFill([a, b], 1, art, 'backdrop'), false, 'no window: nothing drawn, nothing active');
  assert.equal(a.classList.contains('active') || b.classList.contains('active'), false);
});

test('gapLayerOpen shows the layer for Smart crop when it leaves a band, and not when it leaves none (D233 3)', () => {
  assert.equal(gapLayerOpen('crop', [{ left: 0, top: 0, width: 5, height: 5 }]), true);
  assert.equal(gapLayerOpen('crop', []), false);
});

test('gapLayerOpen shows the layer for the backdrop style too', () => {
  const band = { left: 0, top: 0, width: 10, height: 10 };
  assert.equal(gapLayerOpen('backdrop', [band]), true);
  assert.equal(gapLayerOpen('backdrop', []), false);
});

// ---- Smart crop (R-FILL-3, D233) ----

// A canvas whose 2d context hands back the pixels it is given (`pixels`), or throws as a tainted one does (`taint`).
const readableCanvas = ({ pixels, taint = false, noContext = false } = {}) => {
  const log = { draws: [], contexts: [] };
  const ctx = {
    imageSmoothingEnabled: false,
    drawImage: (...a) => log.draws.push(a),
    getImageData: (x, y, w, h) => {
      if (taint) throw new DOMException('tainted', 'SecurityError');
      return { width: w, height: h, data: pixels ? pixels(w, h) : new Uint8ClampedArray(w * h * 4).fill(255) };
    },
  };
  return { width: 300, height: 150, log, getContext: (kind, opts) => { log.contexts.push([kind, opts]); return noContext ? null : ctx; } };
};

test('sampleImage draws the poster at most 64 px on its longer side, keeping its aspect and never enlarging it', () => {
  const table = [[600, 900, 43, 64], [900, 600, 64, 43], [64, 64, 64, 64], [128, 32, 64, 16], [10, 20, 10, 20], [1, 1, 1, 1], [4000, 1, 64, 1], [1, 4000, 1, 64]];
  for (const [nw, nh, w, h] of table) {
    const canvas = readableCanvas();
    const got = sampleImage(canvas, { naturalWidth: nw, naturalHeight: nh });
    assert.deepEqual([got.width, got.height, canvas.width, canvas.height], [w, h, w, h], `${nw} x ${nh}`);
    assert.equal(got.data.length, w * h * 4);
    assert.equal(canvas.log.draws.length, 1);
    assert.deepEqual(canvas.log.draws[0].slice(1), [0, 0, w, h]);
  }
});

test('sampleImage gives null, never a throw, for an image or a canvas that cannot be read', () => {
  const img = { naturalWidth: 600, naturalHeight: 900 };
  assert.equal(sampleImage(readableCanvas({ taint: true }), img), null, 'a cross-origin poster');
  assert.equal(sampleImage(readableCanvas({ noContext: true }), img), null, 'no 2d context');
  assert.equal(sampleImage(readableCanvas(), { naturalWidth: 0, naturalHeight: 0 }), null, 'not loaded');
  assert.equal(sampleImage(readableCanvas(), null), null, 'no image');
  const noDraw = readableCanvas();
  noDraw.getContext = () => ({ drawImage() { throw new Error('boom'); }, getImageData() { throw new Error('boom'); } });
  assert.equal(sampleImage(noDraw, img), null, 'a draw that fails');
});

test('cropProfile scores the sample once, and null when it cannot be read: the focus is then the centre (D233 5)', () => {
  const img = { naturalWidth: 640, naturalHeight: 640 };
  // 64 x 64, detail down the left 16 columns: a taller target keeps the left.
  const pixels = (w, h) => {
    const d = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(x < 16 && (x + y) % 2 ? [255, 255, 255, 255] : [0, 0, 0, 255], (y * w + x) * 4);
    return d;
  };
  const canvas = readableCanvas({ pixels });
  const profile = cropProfile(canvas, img);
  assert.equal(canvas.log.draws.length, 1, 'one draw');
  assert.deepEqual(cropFocus({ width: 64, height: 64, data: pixels(64, 64) }, 0.5), { x: 0, y: 0.5 });
  assert.deepEqual(focusFor(profile, 0.5), { x: 0, y: 0.5 }, 'what cropProfile scored gives the same focus as the sample itself');
  assert.deepEqual(focusFor(cropProfile(readableCanvas({ taint: true }), img), 0.5), { x: 0.5, y: 0.5 }, 'unreadable: the centre');
  assert.equal(cropProfile(readableCanvas({ taint: true }), img), null, 'unreadable: null, and no throw');
  assert.equal(cropProfile(readableCanvas({ noContext: true }), img), null);
});
