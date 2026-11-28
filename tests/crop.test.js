import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ASPECT_TOLERANCE, CANDIDATES, CENTRE_BIAS, FLAT_THRESHOLD, GRADIENT_WEIGHT, SAMPLE_MAX, SATURATION_WEIGHT, TIE_EPSILON,
  cropFocus, focusFor, isFlat, scoreSample, spread,
} from '../js/crop.js';

// A sample is { width, height, data } as getImageData gives it. `paint(x, y)` returns [r, g, b] (alpha is 255).
const sample = (width, height, paint) => {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = paint(x, y);
      data.set([r, g, b, 255], (y * width + x) * 4);
    }
  }
  return { width, height, data };
};
const grey = (v) => [v, v, v];
/** Dark everywhere except the box [x0, x1) x [y0, y1), which holds a one-pixel checker of brightness `amp` (the most detail a grey can have). */
const box = (width, height, [x0, x1, y0, y1], amp = 255) => sample(width, height, (x, y) => (x >= x0 && x < x1 && y >= y0 && y < y1 ? grey((x + y) % 2 ? amp : 0) : grey(0)));
/** Dark with several boxes, each [x0, x1, y0, y1, amp]. */
const boxes = (width, height, list) => sample(width, height, (x, y) => {
  for (const [x0, x1, y0, y1, amp] of list) if (x >= x0 && x < x1 && y >= y0 && y < y1) return grey((x + y) % 2 ? amp : 0);
  return grey(0);
});

// D233 10: every row states the sample size, the target aspect and the expected focus as numbers.
const table = [
  // name, [width, height], target, fixture, expected { x, y }
  ['a uniform image: the centre', [32, 48], 1.5, () => sample(32, 48, () => grey(128)), { x: 0.5, y: 0.5 }],
  ['a uniform image, wider than the target: the centre', [48, 32], 0.75, () => sample(48, 32, () => grey(200)), { x: 0.5, y: 0.5 }],
  ['an image whose aspect is the target: the centre, detail or not', [48, 32], 1.5, () => box(48, 32, [0, 16, 0, 32]), { x: 0.5, y: 0.5 }],
  ['detail only in the top third, a wider target (window 21.3 of 48 rows): the top, the third whole', [32, 48], 1.5, () => box(32, 48, [0, 32, 0, 16]), { x: 0.5, y: 0 }],
  ['detail only in the bottom third, a wider target: the bottom', [32, 48], 1.5, () => box(32, 48, [0, 32, 32, 48]), { x: 0.5, y: 1 }],
  ['detail only at the left, a taller target (window 24 of 48 columns): the left, the strip whole', [48, 32], 0.75, () => box(48, 32, [0, 16, 0, 32]), { x: 0, y: 0.5 }],
  ['detail only at the right, a taller target: the right', [48, 32], 0.75, () => box(48, 32, [32, 48, 0, 32]), { x: 1, y: 0.5 }],
  ['detail only at the left, a 64-pixel wide sample, target 0.5 (window 16 of 64 columns): the left', [64, 32], 0.5, () => box(64, 32, [0, 16, 0, 32]), { x: 0, y: 0.5 }],
  ['detail only in the top third of a square sample, target 1 (a square): nothing to cut, the centre', [40, 40], 1, () => box(40, 40, [0, 40, 0, 13]), { x: 0.5, y: 0.5 }],
  ['detail larger than the window (20 of 40 columns): the window with the most detail in it (a block of 18 columns beats one of 8)', [40, 20], 1, () => boxes(40, 20, [[0, 8, 0, 20, 255], [22, 40, 0, 20, 255]]), { x: 1, y: 0.5 }],
  ['detail larger than the window, the other way round (18 columns at the left, 8 at the right)', [40, 20], 1, () => boxes(40, 20, [[0, 18, 0, 20, 255], [32, 40, 0, 20, 255]]), { x: 0, y: 0.5 }],
  ['a near-black area with a trace of colour (1, 1, 2) in the left 19 columns, one column of real detail at column 30 (D238 1): the detail wins, the focus takes in column 30 (a tinted area counted as fully saturated would have won: 0)', [40, 20], 1, () => sample(40, 20, (x, y) => (x < 19 ? [1, 1, 2] : x === 30 ? grey((x + y) % 2 ? 255 : 0) : grey(0))), { x: 0.5625, y: 0.5 }],
];
for (const [name, [w, h], target, fixture, want] of table) {
  test(`cropFocus, ${name} (${w} x ${h}, target ${target}) is ${JSON.stringify(want)}`, () => {
    assert.ok(Math.max(w, h) <= SAMPLE_MAX);
    const got = cropFocus(fixture(), target);
    assert.deepEqual(got, want);
  });
}

test('the window with the most detail in it wins, never the single strongest pixel (a spike of 20 beats nothing, a broad faint block of 16 columns wins)', () => {
  // 40 x 20, target 1 (window 20 columns). At the left a 2-column spike, each of its 20 pixels scoring 1; at the right 16 columns of a faint checker, each pixel 0.31.
  const got = cropFocus(boxes(40, 20, [[0, 2, 0, 20, 255], [24, 40, 0, 20, 40]]), 1);
  assert.deepEqual(got, { x: 1, y: 0.5 });
});

test('the tie-break (D233 11): of the windows that tie for the most detail, the one nearest the centre wins', () => {
  // 40 x 20, target 1 (window 20 columns, 33 positions from 0 to 1). A small block that every window of a stretch of positions holds whole.
  assert.deepEqual(cropFocus(box(40, 20, [3, 6, 0, 20]), 1), { x: 0.09375, y: 0.5 }, 'the stretch lies left of the centre: its last position (3 of 32)');
  assert.deepEqual(cropFocus(box(40, 20, [34, 37, 0, 20]), 1), { x: 0.875, y: 0.5 }, 'the stretch lies right of the centre: its first position (28 of 32)');
  assert.deepEqual(cropFocus(box(40, 20, [18, 22, 0, 20]), 1), { x: 0.5, y: 0.5 }, 'the stretch holds the centre: the centre');
  assert.deepEqual(cropFocus(box(20, 40, [0, 20, 3, 6]), 1), { x: 0.5, y: 0.09375 }, 'and the same down the other axis');
  assert.deepEqual(cropFocus(box(20, 40, [0, 20, 34, 37]), 1), { x: 0.5, y: 0.875 });
});

test('a pull towards the centre (CENTRE_BIAS): of two blocks a window can hold, the one nearer the centre wins when it is a little fainter', () => {
  // 40 x 20, target 0.6 (window 12 columns). A block of 3 columns at 2 to 4 (brightness 255) and one at 24 to 26 (232, 9 % fainter, but nearer the centre).
  assert.deepEqual(cropFocus(boxes(40, 20, [[2, 5, 0, 20, 255], [24, 27, 0, 20, 232]]), 0.6), { x: 0.5625, y: 0.5 });
  // The same two at one strength: the pull alone decides, and it picks the one nearer the centre.
  assert.deepEqual(cropFocus(boxes(40, 20, [[2, 5, 0, 20, 255], [24, 27, 0, 20, 255]]), 0.6), { x: 0.5625, y: 0.5 });
  assert.ok(CENTRE_BIAS > 0 && CENTRE_BIAS < 1);
});

test('colour counts as well as brightness change: a saturated half beats a grey half of the same brightness (SATURATION_WEIGHT)', () => {
  // (255, 0, 0) and (76, 76, 76) have the same brightness (76), so the only difference is the saturation: 1 against 0.
  const got = cropFocus(sample(40, 20, (x) => (x < 20 ? [255, 0, 0] : grey(76))), 1);
  assert.deepEqual(got, { x: 0, y: 0.5 });
  assert.ok(SATURATION_WEIGHT > 0 && GRADIENT_WEIGHT > 0);
  // And the right half saturated: the right.
  assert.deepEqual(cropFocus(sample(40, 20, (x) => (x >= 20 ? [255, 0, 0] : grey(76))), 1), { x: 1, y: 0.5 });
});

test('the axis with no overflow is exactly 0.5 and the focus of the overflowing one is between 0 and 1, whatever the detail and the target', () => {
  let n = 0;
  for (const [w, h] of [[64, 40], [40, 64], [64, 64], [10, 64], [64, 10], [1, 64], [64, 1], [3, 3]]) {
    for (const target of [0.2, 0.5, 0.6667, 0.75, 1, 1.3333, 1.7778, 3, 8]) {
      for (const seed of [1, 2, 3]) {
        const s = sample(w, h, (x, y) => grey(((x * 7 + y * 13 + seed * 31) * (x + 2 * seed) * (y + 3)) % 256));
        const { x, y } = cropFocus(s, target);
        n++;
        assert.ok(x >= 0 && x <= 1 && y >= 0 && y <= 1, `${w} x ${h}, ${target}: ${x} ${y}`);
        assert.ok(x === 0.5 || y === 0.5, `one axis stays at 0.5 (${w} x ${h}, ${target}): ${x} ${y}`);
        // The crop rectangle (a window of the image's own proportions to the target) lies inside the image.
        const wide = w / h > target;
        const win = wide ? h * target : w / target;
        const start = wide ? x * (w - win) : y * (h - win);
        if (Math.abs(w / h / target - 1) > ASPECT_TOLERANCE) assert.ok(start >= 0 && start + win <= (wide ? w : h) + 1e-9, `the crop is inside the image: ${start} + ${win}`);
      }
    }
  }
  assert.equal(n, 8 * 9 * 3);
});

test('the axis with no overflow is exactly 0.5 for a wider and for a taller image', () => {
  assert.equal(cropFocus(box(48, 32, [0, 16, 0, 32]), 0.75).y, 0.5, 'wider than the target: y');
  assert.equal(cropFocus(box(32, 48, [0, 32, 0, 16]), 1.5).x, 0.5, 'taller than the target: x');
});

test('the candidates are CANDIDATES positions from 0 to 1 and 0.5 is one of them', () => {
  assert.equal(CANDIDATES, 33);
  const seen = new Set();
  for (let at = 0; at < 62; at++) seen.add(cropFocus(box(64, 20, [at, at + 3, 0, 20]), 1).x);
  for (const x of seen) assert.equal(Number.isInteger(x * (CANDIDATES - 1)), true, `${x} is a multiple of 1/32`);
  assert.ok(seen.has(0) && seen.has(1) && seen.has(0.5), 'the ends and the middle are reached');
});

test('the same input gives the same output, and the input is not changed', () => {
  const s = box(48, 32, [5, 14, 3, 25]);
  const copy = Uint8ClampedArray.from(s.data);
  const first = cropFocus(s, 0.6);
  for (let i = 0; i < 5; i++) assert.deepEqual(cropFocus(s, 0.6), first);
  assert.deepEqual(Array.from(s.data), Array.from(copy));
  assert.deepEqual(focusFor(scoreSample(s), 0.6), first, 'scoring once and asking again is the same as asking at once');
});

test('a sample that cannot be used, or a target that cannot be used, is the centre (never a throw)', () => {
  const centre = { x: 0.5, y: 0.5 };
  const good = box(48, 32, [0, 16, 0, 32]);
  for (const bad of [null, undefined, {}, { width: 0, height: 0, data: [] }, { width: 4, height: 4, data: new Uint8ClampedArray(10) }, { width: 2.5, height: 4, data: new Uint8ClampedArray(100) }, { width: -4, height: 4, data: new Uint8ClampedArray(100) }, { width: 4, height: 4 }]) {
    assert.equal(scoreSample(bad), null, JSON.stringify(bad));
    assert.deepEqual(cropFocus(bad, 0.75), centre);
  }
  assert.deepEqual(focusFor(null, 0.75), centre);
  for (const target of [0, -1, NaN, Infinity, undefined, null, '0.75']) assert.deepEqual(cropFocus(good, target), centre, String(target));
  assert.deepEqual(cropFocus(good, 0.75), { x: 0, y: 0.5 }, 'while the same sample with a usable target is cut');
});

test('a transparent pixel has no detail', () => {
  const s = box(48, 32, [0, 16, 0, 32]);
  for (let i = 3; i < s.data.length; i += 4) s.data[i] = 0;
  assert.deepEqual(cropFocus(s, 0.75), { x: 0.5, y: 0.5 }, 'nothing to see: the centre');
});

test('ASPECT_TOLERANCE (D233 11): an image whose aspect is within 1 % of the target is not cut, one beyond is', () => {
  assert.equal(ASPECT_TOLERANCE, 0.01);
  // 64 x 32 (aspect 2), detail down the first column only: a crop that starts at the left keeps all of it.
  const s = sample(64, 32, (x) => grey(x < 1 ? 255 : 0));
  assert.deepEqual(cropFocus(s, 2 / 1.0099), { x: 0.5, y: 0.5 }, '0.99 % off: the centre');
  assert.deepEqual(cropFocus(s, 2 / 1.0101), { x: 0, y: 0.5 }, '1.01 % off: the left, where the detail is');
  assert.deepEqual(cropFocus(s, 2 * 1.0099), { x: 0.5, y: 0.5 }, '0.99 % off the other way: the centre');
  assert.deepEqual(cropFocus(s, 2 / 1.0101 * 1.0000001), { x: 0, y: 0.5 }, 'just past it: the left');
  const t = sample(32, 64, (x, y) => grey(y < 1 ? 255 : 0));
  assert.deepEqual(cropFocus(t, 0.5 * 1.0099), { x: 0.5, y: 0.5 }, 'taller: the centre');
  assert.deepEqual(cropFocus(t, 0.5 * 1.0103), { x: 0.5, y: 0 }, 'taller, beyond: the top');
});

test('FLAT_THRESHOLD (D233 11): scores within it of each other are flat, scores beyond it are not', () => {
  assert.equal(FLAT_THRESHOLD, 0.05);
  // One position scoring m and n - 1 scoring 1: spread = (m - 1)(n - 1) / (n - 1 + m); solve for the spread that is asked for.
  const n = 33;
  const withSpread = (s) => {
    const m = ((n - 1) * (1 + s)) / (n - 1 - s);
    return [m, ...Array(n - 1).fill(1)];
  };
  assert.ok(Math.abs(spread(withSpread(0.05)) - 0.05) < 1e-12);
  assert.equal(isFlat(withSpread(0.05 * 0.999)), true, 'just under: flat');
  assert.equal(isFlat(withSpread(0.05 * 1.001)), false, 'just over: not flat');
  assert.equal(spread([21, 19]), 0.05);
  assert.equal(isFlat([21, 19]), false, 'exactly at the threshold: not flat');
  assert.equal(isFlat([3, 3, 3, 3]), true, 'equal scores');
  assert.equal(isFlat([0, 0, 0]), true, 'nothing at all');
  assert.equal(isFlat([]), true, 'no scores');
  assert.equal(spread([]), 0);
  assert.equal(spread([0, 0]), 0);
});

test('no flat-image fallback is not an option: detail that is almost the same everywhere is the centre, detail that is not is cut', () => {
  // 40 x 20, target 1 (window 20 columns): one-pixel checkers, brightness 255 in the left half and 245 (4 % less) in the right: no window stands out.
  const half = (right) => boxes(40, 20, [[0, 20, 0, 20, 255], [20, 40, 0, 20, right]]);
  assert.deepEqual(cropFocus(half(245), 1), { x: 0.5, y: 0.5 }, '4 % apart: flat, the centre');
  assert.deepEqual(cropFocus(half(128), 1), { x: 0, y: 0.5 }, 'half as much in the right half: the left');
  assert.deepEqual(cropFocus(half(255), 1), { x: 0.5, y: 0.5 }, 'the same everywhere: the centre');
  // The pull towards the centre is not what the flat test measures (or a flat image would be called cut): the same checks on the other axis.
  const tall = (bottom) => boxes(20, 40, [[0, 20, 0, 20, 255], [0, 20, 20, 40, bottom]]);
  assert.deepEqual(cropFocus(tall(245), 1), { x: 0.5, y: 0.5 });
  assert.deepEqual(cropFocus(tall(128), 1), { x: 0.5, y: 0 });
});

test('the constants are what the ruling says', () => {
  assert.equal(SAMPLE_MAX, 64);
  assert.ok(TIE_EPSILON > 0 && TIE_EPSILON < 1e-6);
});

test('TIE_EPSILON (D233 11): windows whose scores differ by less than it tie and the one nearer the centre wins; windows that differ by more do not tie', () => {
  // 40 x 20, target 1 (window 20 columns, 33 positions). Three columns at 3 to 5 (value 1 each) lie whole inside the windows at positions 0 to 4,
  // so these tie exactly; column 0 adds a little, and only the windows at positions 0 and 1 hold any of it, so position 0 is the highest.
  const scored = (extra) => ({ width: 40, height: 20, cols: Array.from({ length: 40 }, (_, i) => (i >= 3 && i < 6 ? 1 : i === 0 ? extra : 0)), rows: new Array(20).fill(0) });
  assert.equal(TIE_EPSILON, 1e-9);
  assert.deepEqual(focusFor(scored(1e-12), 1), { x: 0.125, y: 0.5 }, 'ahead by about 4e-13 (relative), under 1e-9: a tie, so position 4 (nearest the centre), not position 0');
  assert.deepEqual(focusFor(scored(1e-5), 1), { x: 0, y: 0.5 }, 'ahead by about 4e-6 (relative), over 1e-9: no tie, position 0');
});
