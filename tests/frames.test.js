// The frame registry (js/frames.js): the eight built-in frames, their windows and caption boxes, and the SVG artwork of the five newer ones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { FRAMES } from '../js/frames.js';

const root = new URL('../', import.meta.url);
const fileOf = (src) => new URL(src, root);
const NEW_IDS = ['deco', 'minimal', 'neon', 'drive-in', 'gallery'];
const IDS = ['marquee', 'marquee-narrow', 'marquee-glow', ...NEW_IDS];
const byId = (id) => FRAMES.find((f) => f.id === id);
const newFrames = () => NEW_IDS.map((id) => byId(id) ?? assert.fail(`no frame ${id}`));

// The table of the plan (phase 89), in percent of the image.
const WINDOWS = {
  marquee: [7.3, 14.6, 85.6, 80.8],
  'marquee-narrow': [7.4, 15.0, 85.5, 80.3],
  'marquee-glow': [7.3, 16.0, 85.6, 78.9],
  deco: [11, 15, 78, 78],
  minimal: [4, 3, 92, 92],
  neon: [9, 6, 82, 82],
  'drive-in': [11, 5, 78, 78],
  gallery: [16, 14, 68, 68],
};
const CAPTIONS = {
  marquee: [7.5, 1.8, 85, 7.2, 75],
  'marquee-narrow': [7.5, 1.8, 85, 7.4, 75],
  'marquee-glow': [7.5, 2.0, 85, 7.8, 75],
  deco: [15, 4, 70, 7, 65],
  minimal: [20, 95.8, 60, 3.4, 75],
  neon: [14, 90.5, 72, 6, 75],
  'drive-in': [14, 86, 72, 9, 55],
};
const PLATES = { deco: '#0b0a08', minimal: '#0a0a0a', neon: '#120c18', 'drive-in': '#0a0f1e' };

/** WCAG relative luminance of `#rrggbb`. */
function luminance(colour) {
  assert.match(colour, /^#[0-9a-fA-F]{6}$/, `${colour} is one opaque colour`);
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(colour.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const withCaption = () => FRAMES.filter((f) => f.caption);

test('every built-in frame has an id a name an image and a window inside it', () => {
  assert.deepEqual(FRAMES.map((f) => f.id), IDS);
  assert.equal(new Set(FRAMES.map((f) => f.name)).size, FRAMES.length, 'the names differ');
  for (const f of FRAMES) {
    assert.ok(f.name && f.src.startsWith('assets/frames/'), f.id);
    const { x, y, w, h } = f.window;
    assert.deepEqual([x, y, w, h], WINDOWS[f.id], f.id);
    assert.ok(x > 0 && y > 0 && x + w < 100 && y + h < 100, `${f.id}: the window lies inside the image`);
  }
  for (const f of newFrames()) {
    assert.equal(f.src, `assets/frames/${f.id}.svg`);
    assert.equal(f.window.w, f.window.h, `${f.id}: a 2:3 window of a 2:3 image`);
    const svg = readFileSync(fileOf(f.src), 'utf8');
    const open = /<svg\b[^>]*>/.exec(svg)?.[0] ?? '';
    assert.match(open, /\swidth="1000"/, `${f.id}: a natural width`);
    assert.match(open, /\sheight="1500"/, `${f.id}: a natural height`);
    assert.match(open, /\sviewBox="0 0 1000 1500"/, f.id);
  }
  assert.deepEqual(FRAMES.filter((f) => f.bright).map((f) => f.id), ['gallery']);
});

test('every built-in frame is precached and the new ones keep to the size budget', () => {
  const shell = /const SHELL = \[([\s\S]*?)\];/.exec(readFileSync(new URL('sw.js', root), 'utf8'))[1];
  const listed = new Set([...shell.matchAll(/'([^']+)'/g)].map((m) => m[1]));
  for (const f of FRAMES) {
    assert.ok(listed.has(f.src), `${f.src} is in SHELL`);
    assert.ok(existsSync(fileOf(f.src)), `${f.src} is on disk`);
  }
  let total = 0;
  for (const f of newFrames()) {
    const size = statSync(fileOf(f.src)).size;
    assert.ok(size <= 40_000, `${f.src} is ${size} bytes`);
    total += size;
  }
  assert.ok(total <= 200_000, `together ${total} bytes`);
});

test('every caption box lies inside its image and clear of its window', () => {
  assert.deepEqual(withCaption().map((f) => f.id), IDS.filter((id) => id !== 'gallery'));
  assert.equal(byId('gallery').caption, null);
  for (const f of withCaption()) {
    const c = f.caption;
    const win = f.window;
    assert.deepEqual([c.x, c.y, c.w, c.h, c.size], CAPTIONS[f.id], f.id);
    assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.w <= 100 && c.y + c.h <= 100, `${f.id}: inside the image`);
    const apart = c.y + c.h <= win.y || c.y >= win.y + win.h || c.x + c.w <= win.x || c.x >= win.x + win.w;
    assert.ok(apart, `${f.id}: clear of the window`);
    assert.ok(typeof c.font === 'string' && c.font.length > 0 && !/url\(|https?:/.test(c.font), `${f.id}: a font that needs no download`);
  }
});

test('every ink and every plate keeps to its brightness limit', () => {
  assert.ok(withCaption().length >= 7);
  for (const f of withCaption()) {
    const { ink, plate } = f.caption;
    assert.ok(plate, `${f.id}: a plate, never missing`);
    if (PLATES[f.id]) assert.equal(plate.toLowerCase(), PLATES[f.id], f.id);
    const inkL = luminance(ink);
    const plateL = luminance(plate);
    assert.ok(inkL <= 0.75, `${f.id}: ink ${inkL}`);
    assert.ok(plateL <= 0.05, `${f.id}: plate ${plateL}`);
    const contrast = (Math.max(inkL, plateL) + 0.05) / (Math.min(inkL, plateL) + 0.05);
    assert.ok(contrast >= 4.5, `${f.id}: contrast ${contrast}`);
  }
});

test('every fixed caption fits every caption box at 60 percent of its size', () => {
  const texts = ['NOW SHOWING', 'NOW PLAYING', 'COMING SOON', 'ON THIS DAY IN 1972', '100 YEARS AGO TODAY'];
  assert.ok(withCaption().length >= 7);
  for (const f of withCaption()) {
    const { w, h, size } = f.caption;
    const boxW = (w / 100) * 1000; // an image of 2:3
    const fontPx = (size / 100) * 0.6 * (h / 100) * 1500;
    for (const text of texts) {
      const need = text.length * 0.8 * fontPx;
      assert.ok(need <= boxW, `${f.id}: "${text}" needs ${need.toFixed(0)} of ${boxW}`);
    }
  }
});

test('each new frame puts its window at least 3 points from the marquee window', () => {
  const base = byId('marquee').window;
  for (const f of newFrames()) {
    const apart = ['x', 'y', 'w', 'h'].map((k) => {
      // The four edges: left, top, right, bottom.
      const edge = (win) => ({ x: win.x, y: win.y, w: win.x + win.w, h: win.y + win.h })[k];
      return Math.abs(edge(f.window) - edge(base));
    });
    assert.ok(Math.max(...apart) >= 3, `${f.id}: edges differ by ${apart.map((d) => d.toFixed(1))}`);
  }
});

test('the new artwork holds no text no script no filter and no outside address', () => {
  for (const f of newFrames()) {
    const svg = readFileSync(fileOf(f.src), 'utf8');
    assert.doesNotMatch(svg, /<(text|script|filter|image|foreignObject)\b/i, f.id);
    assert.doesNotMatch(svg, /\son[a-z]+\s*=/i, `${f.id}: no event attributes`);
    assert.doesNotMatch(svg, /href\s*=\s*["'](?!#)/i, `${f.id}: every href is in the file`);
    assert.doesNotMatch(svg, /url\(\s*["']?(?!["']?#)/i, `${f.id}: every url() is in the file`);
    assert.doesNotMatch(svg, /@import|<style\b/i, f.id);
  }
});
