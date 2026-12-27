import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeQr, errorCorrection, formatBits, versionBits } from '../js/qr-encode.js';

// The reader below shares no code with js/qr-encode.js: its own tables, its own GF(256), its own function-module map.

/** Level M: error correction codewords per block, then [blocks, data codewords] of each group (ISO/IEC 18004 table 9). */
const M = {
  1: [10, [[1, 16]]], 2: [16, [[1, 28]]], 3: [26, [[1, 44]]], 4: [18, [[2, 32]]], 5: [24, [[2, 43]]],
  6: [16, [[4, 27]]], 7: [18, [[4, 31]]], 8: [22, [[2, 38], [2, 39]]], 9: [22, [[3, 36], [2, 37]]], 10: [26, [[4, 43], [1, 44]]],
};
const ALIGN = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50] };
const CAPACITY = [14, 26, 42, 62, 84, 106, 122, 152, 180, 213];

const exp = [];
const log = [];
for (let i = 0, x = 1; i < 255; i++) {
  exp[i] = x;
  log[x] = i;
  x <<= 1;
  if (x > 255) x ^= 0x11d;
}
const mul = (a, b) => (a && b ? exp[(log[a] + log[b]) % 255] : 0);

const MASKS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** The cells that hold no data: finders with their separators and format bits, timing, alignment, version. */
function functionMap(version) {
  const size = 17 + 4 * version;
  const map = Array.from({ length: size }, () => new Array(size).fill(false));
  const fill = (x0, y0, w, h) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) map[y][x] = true;
  };
  fill(0, 0, 9, 9);
  fill(size - 8, 0, 8, 9);
  fill(0, size - 8, 9, 8);
  fill(6, 0, 1, size);
  fill(0, 6, size, 1);
  for (const cy of ALIGN[version])
    for (const cx of ALIGN[version]) {
      const corner = (cx === 6 && cy === 6) || (cx === 6 && cy === size - 7) || (cx === size - 7 && cy === 6);
      if (!corner) fill(cx - 2, cy - 2, 5, 5);
    }
  if (version >= 7) {
    fill(size - 11, 0, 3, 6);
    fill(0, size - 11, 6, 3);
  }
  return map;
}

/** Where the 15 format bits sit, bit 14 first, for both copies. */
function formatCells(size) {
  const first = [[0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8], [7, 8], [8, 8], [8, 7], [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0]];
  const second = [];
  for (let y = size - 1; y >= size - 7; y--) second.push([8, y]);
  for (let x = size - 8; x < size; x++) second.push([x, 8]);
  return [first, second];
}

const bitsOf = (m, cells) => cells.map(([x, y]) => (m[y][x] ? '1' : '0')).join('');

/** Reads a matrix back: checks its patterns, takes off the mask, de-interleaves, checks every block's syndromes, reads the bytes. */
function read({ version, size, modules }) {
  assert.equal(size, 17 + 4 * version);
  assert.equal(modules.length, size);
  const dark = (x, y) => Boolean(modules[y][x]);
  for (const [ox, oy] of [[0, 0], [size - 7, 0], [0, size - 7]])
    for (let y = 0; y < 7; y++)
      for (let x = 0; x < 7; x++) assert.equal(dark(ox + x, oy + y), Math.max(Math.abs(x - 3), Math.abs(y - 3)) !== 2, `finder ${ox},${oy}`);
  for (let i = 8; i < size - 8; i++) {
    assert.equal(dark(i, 6), i % 2 === 0, 'timing row');
    assert.equal(dark(6, i), i % 2 === 0, 'timing column');
  }
  for (const cy of ALIGN[version])
    for (const cx of ALIGN[version]) {
      if ((cx === 6 && cy === 6) || (cx === 6 && cy === size - 7) || (cx === size - 7 && cy === 6)) continue;
      for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) assert.equal(dark(cx + x, cy + y), Math.max(Math.abs(x), Math.abs(y)) !== 1, 'alignment');
    }
  assert.equal(dark(8, size - 8), true, 'the dark module');
  const [first, second] = formatCells(size).map((cells) => bitsOf(modules, cells));
  assert.equal(first, second, 'both format copies agree');
  const mask = [0, 1, 2, 3, 4, 5, 6, 7].find((k) => formatBits(k).toString(2).padStart(15, '0') === first);
  assert.notEqual(mask, undefined, `level M format bits: ${first}`);
  if (version >= 7) {
    let block = 0;
    for (let i = 17; i >= 0; i--) block = (block << 1) | (dark(size - 11 + (i % 3), Math.floor(i / 3)) ? 1 : 0);
    let other = 0;
    for (let i = 17; i >= 0; i--) other = (other << 1) | (dark(Math.floor(i / 3), size - 11 + (i % 3)) ? 1 : 0);
    assert.equal(block, versionBits(version), 'version block');
    assert.equal(other, versionBits(version), 'version block, second copy');
  }
  const reserved = functionMap(version);
  const bits = [];
  for (let right = size - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right = 5;
    for (let i = 0; i < size; i++) {
      const y = up ? size - 1 - i : i;
      for (const x of [right, right - 1]) if (!reserved[y][x]) bits.push(dark(x, y) !== MASKS[mask](x, y) ? 1 : 0);
    }
  }
  const [ecLength, groups] = M[version];
  const lengths = groups.flatMap(([n, len]) => new Array(n).fill(len));
  const total = lengths.reduce((a, b) => a + b, 0) + ecLength * lengths.length;
  const words = Array.from({ length: total }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8).join(''), 2));
  const blocks = lengths.map(() => []);
  let at = 0;
  for (let i = 0; i < Math.max(...lengths); i++) lengths.forEach((len, b) => i < len && blocks[b].push(words[at++]));
  for (let i = 0; i < ecLength; i++) blocks.forEach((block) => block.push(words[at++]));
  for (const [b, block] of blocks.entries())
    for (let root = 0; root < ecLength; root++) assert.equal(block.reduce((sum, c) => mul(sum, exp[root]) ^ c, 0), 0, `version ${version}: syndrome ${root} of block ${b}`);
  const data = blocks.flatMap((block, b) => block.slice(0, lengths[b]));
  const stream = data.map((w) => w.toString(2).padStart(8, '0')).join('');
  assert.equal(stream.slice(0, 4), '0100', 'byte mode');
  const countBits = version < 10 ? 8 : 16;
  const length = parseInt(stream.slice(4, 4 + countBits), 2);
  const bytes = Array.from({ length }, (_, i) => parseInt(stream.slice(4 + countBits + i * 8, 12 + countBits + i * 8), 2));
  return { text: new TextDecoder().decode(new Uint8Array(bytes)), mask };
}

/** The penalty of ISO/IEC 18004 7.8.3, written again here. */
function penalty(m) {
  const n = m.length;
  let score = 0;
  const lines = [];
  for (let i = 0; i < n; i++) {
    lines.push(m[i].map((v) => (v ? 1 : 0)));
    lines.push(m.map((row) => (row[i] ? 1 : 0)));
  }
  for (const line of lines) {
    const s = line.join('');
    for (const run of s.match(/0+|1+/g)) if (run.length >= 5) score += run.length - 2;
    for (let i = 0; i + 11 <= n; i++) if (s.slice(i, i + 11) === '10111010000' || s.slice(i, i + 11) === '00001011101') score += 40;
  }
  for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) if (m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) score += 3;
  const darkCount = m.flat().filter(Boolean).length;
  return score + 10 * Math.floor(Math.abs((darkCount * 100) / (n * n) - 50) / 5);
}

/** The matrix `qr` would have been under each of the eight masks. */
function underEachMask(qr, chosen) {
  const { version, size, modules } = qr;
  const reserved = functionMap(version);
  return MASKS.map((mask, k) => {
    const out = modules.map((row, y) => row.map((v, x) => (reserved[y][x] ? Boolean(v) : Boolean(v) !== (MASKS[chosen](x, y) !== mask(x, y)))));
    const bits = formatBits(k).toString(2).padStart(15, '0');
    for (const cells of formatCells(size)) cells.forEach(([x, y], i) => (out[y][x] = bits[i] === '1'));
    return out;
  });
}

test('the error correction of the standard example is right', () => {
  const data = [0x10, 0x20, 0x0c, 0x56, 0x61, 0x80, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11];
  assert.deepEqual([...errorCorrection(data, 10)], [0xa5, 0x24, 0xd4, 0xc1, 0xed, 0x36, 0xc7, 0x87, 0x2c, 0x55]);
});

test('the format and version bits match the standard', () => {
  assert.equal(formatBits(5).toString(2).padStart(15, '0'), '100000011001110');
  assert.equal(versionBits(7).toString(2).padStart(18, '0'), '000111110010010100');
});

test('every version from 1 to 10 reads back to the same text', () => {
  const ascii = (n) => 'https://example.invalid/'.repeat(10).slice(0, n);
  CAPACITY.forEach((cap, i) => {
    const version = i + 1;
    for (const length of [i ? CAPACITY[i - 1] + 1 : 1, cap]) {
      const qr = encodeQr(ascii(length));
      assert.equal(qr.version, version, `${length} bytes`);
      const { text, mask } = read(qr);
      assert.equal(text, ascii(length));
      const scores = underEachMask(qr, mask).map(penalty);
      assert.equal(scores[mask], Math.min(...scores), `version ${version}: the mask with the lowest penalty, of ${scores}`);
    }
  });
  const other = 'Amélie ☕ 映画 🎬';
  assert.equal(read(encodeQr(other)).text, other);
});

test('a text that is too long or empty gives no code', () => {
  assert.equal(encodeQr('a'.repeat(213)).version, 10);
  assert.equal(encodeQr('a'.repeat(214)), null);
  assert.equal(encodeQr('é'.repeat(107)), null, '214 bytes of UTF-8');
  assert.equal(encodeQr(''), null);
});
