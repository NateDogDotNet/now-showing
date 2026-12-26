// A small QR code encoder (ISO/IEC 18004), written for this app (2.6, R-QR-1): byte mode, UTF-8, error correction level M,
// versions 1 to 10 (14 to 213 bytes). No dependency.

/** Level M: error correction codewords per block, then [blocks, data codewords] of each group. Index 0 is version 1. */
const BLOCKS = [
  [10, [[1, 16]]], [16, [[1, 28]]], [26, [[1, 44]]], [18, [[2, 32]]], [24, [[2, 43]]],
  [16, [[4, 27]]], [18, [[4, 31]]], [22, [[2, 38], [2, 39]]], [22, [[3, 36], [2, 37]]], [26, [[4, 43], [1, 44]]],
];
/** The centres of the alignment patterns, per version. */
const ALIGNMENT = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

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

// GF(256) with the QR polynomial x^8 + x^4 + x^3 + x^2 + 1.
const EXP = new Uint8Array(510);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x = (x << 1) ^ (x & 0x80 ? 0x11d : 0);
}
const multiply = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

/** The `count` Reed-Solomon error correction codewords of one block of data codewords. */
export function errorCorrection(data, count) {
  // The generator polynomial: the product of (x - 2^i) for i < count, highest power first.
  let generator = [1];
  for (let i = 0; i < count; i++) generator = [...generator, 0].map((c, at) => c ^ (at ? multiply(generator[at - 1], EXP[i]) : 0));
  const rest = new Uint8Array(count);
  for (const byte of data) {
    const factor = byte ^ rest[0];
    rest.copyWithin(0, 1);
    rest[count - 1] = 0;
    for (let i = 0; i < count; i++) rest[i] ^= multiply(generator[i + 1], factor);
  }
  return rest;
}

/** The remainder of `value` shifted up, divided by `poly` (a BCH code). */
function bch(value, shift, poly) {
  let rest = value << shift;
  for (let bit = 31 - Math.clz32(rest); bit >= shift; bit--) if (rest & (1 << bit)) rest ^= poly << (bit - shift);
  return (value << shift) | rest;
}

/** The 15 format bits of level M (00) with mask `mask`. */
export const formatBits = (mask) => bch(mask, 10, 0x537) ^ 0x5412;
/** The 18 version bits, which versions 7 and up carry. */
export const versionBits = (version) => bch(version, 12, 0x1f25);

const dataLength = (version) => BLOCKS[version - 1][1].reduce((sum, [n, length]) => sum + n * length, 0);
const countBits = (version) => (version < 10 ? 8 : 16);

/** The data codewords: mode, length, the bytes, the terminator and the pad bytes. */
function dataCodewords(bytes, version) {
  const bits = [];
  const put = (value, length) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  const room = dataLength(version) * 8;
  put(0b0100, 4);
  put(bytes.length, countBits(version));
  for (const byte of bytes) put(byte, 8);
  put(0, Math.min(4, room - bits.length));
  put(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < room; pad ^= 0xec ^ 0x11) put(pad, 8);
  return Array.from({ length: room / 8 }, (_, i) => bits.slice(i * 8, i * 8 + 8).reduce((byte, bit) => (byte << 1) | bit, 0));
}

/** The blocks of `data` with their error correction, interleaved. */
function interleave(data, version) {
  const [ecLength, groups] = BLOCKS[version - 1];
  let at = 0;
  const blocks = groups.flatMap(([n, length]) => Array.from({ length: n }, () => data.slice(at, (at += length))));
  const checks = blocks.map((block) => errorCorrection(block, ecLength));
  const out = [];
  for (let i = 0; i < Math.max(...blocks.map((b) => b.length)); i++) for (const block of blocks) if (i < block.length) out.push(block[i]);
  for (let i = 0; i < ecLength; i++) for (const check of checks) out.push(check[i]);
  return out;
}

/** An empty symbol with its function patterns: `{ modules, reserved }`, `reserved` marking what holds no data. */
function skeleton(version) {
  const size = 17 + 4 * version;
  const modules = Array.from({ length: size }, () => new Array(size).fill(false));
  const reserved = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x, y, dark) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    modules[y][x] = dark;
    reserved[y][x] = true;
  };
  for (let i = 0; i < size; i++) {
    set(i, 6, i % 2 === 0);
    set(6, i, i % 2 === 0);
  }
  // The finders with their separators.
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let y = -4; y <= 4; y++)
      for (let x = -4; x <= 4; x++) {
        const ring = Math.max(Math.abs(x), Math.abs(y));
        set(cx + x, cy + y, ring !== 2 && ring !== 4);
      }
  }
  for (const cy of ALIGNMENT[version - 1])
    for (const cx of ALIGNMENT[version - 1]) {
      if ((cx === 6 && cy === 6) || (cx === 6 && cy === size - 7) || (cx === size - 7 && cy === 6)) continue; // a finder is there
      for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(cx + x, cy + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
    }
  drawFormat(set, size, 0); // reserves the cells; the mask's bits come later
  if (version >= 7) {
    const bits = versionBits(version);
    for (let i = 0; i < 18; i++) {
      const dark = Boolean((bits >> i) & 1);
      set(size - 11 + (i % 3), Math.floor(i / 3), dark);
      set(Math.floor(i / 3), size - 11 + (i % 3), dark);
    }
  }
  return { size, modules, reserved, set };
}

/** Both copies of the format bits, and the dark module. */
function drawFormat(set, size, bits) {
  const bit = (i) => Boolean((bits >> i) & 1);
  for (let i = 0; i <= 5; i++) set(8, i, bit(i));
  set(8, 7, bit(6));
  set(8, 8, bit(7));
  set(7, 8, bit(8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
  set(8, size - 8, true);
}

/** The penalty of a masked symbol (ISO/IEC 18004 7.8.3); the lowest one reads best. */
function penalty(modules) {
  const size = modules.length;
  let score = 0;
  let darks = 0;
  for (let i = 0; i < size; i++) {
    for (const line of [modules[i], modules.map((row) => row[i])]) {
      let run = 0;
      let window = 0;
      for (let j = 0; j < size; j++) {
        run = j && line[j] === line[j - 1] ? run + 1 : 1;
        if (run === 5) score += 3;
        else if (run > 5) score += 1;
        window = ((window << 1) | (line[j] ? 1 : 0)) & 0x7ff;
        if (j >= 10 && (window === 0b10111010000 || window === 0b00001011101)) score += 40;
      }
    }
    for (let j = 0; j < size; j++) if (modules[i][j]) darks++;
  }
  for (let y = 0; y < size - 1; y++)
    for (let x = 0; x < size - 1; x++) {
      const v = modules[y][x];
      if (modules[y][x + 1] === v && modules[y + 1][x] === v && modules[y + 1][x + 1] === v) score += 3;
    }
  return score + 10 * Math.floor(Math.abs((darks * 100) / (size * size) - 50) / 5);
}

/**
 * `{ version, size, modules }` for `text` (`modules[y][x]` is true for a dark module; the margin is not in it), in the smallest
 * version from 1 to 10 that holds it, with the mask of the lowest penalty. Null for an empty text and for one over 213 bytes.
 */
export function encodeQr(text) {
  const bytes = new TextEncoder().encode(String(text ?? ''));
  if (!bytes.length) return null;
  const version = BLOCKS.findIndex((_, i) => 4 + countBits(i + 1) + bytes.length * 8 <= dataLength(i + 1) * 8) + 1;
  if (!version) return null;
  const words = interleave(dataCodewords(bytes, version), version);
  const { size, modules, reserved } = skeleton(version);
  let bit = 0;
  // Two columns at a time from the right, up and down by turns; the timing column is stepped over.
  for (let right = size - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right = 5;
    for (let i = 0; i < size; i++) {
      const y = up ? size - 1 - i : i;
      for (const x of [right, right - 1]) {
        if (reserved[y][x]) continue;
        modules[y][x] = Boolean((words[bit >> 3] >> (7 - (bit & 7))) & 1); // past the last codeword: light
        bit++;
      }
    }
  }
  let best = null;
  for (const [k, mask] of MASKS.entries()) {
    const masked = modules.map((row, y) => row.map((v, x) => (reserved[y][x] ? v : v !== mask(x, y))));
    drawFormat((x, y, dark) => (masked[y][x] = dark), size, formatBits(k));
    const score = penalty(masked);
    if (!best || score < best.score) best = { score, masked };
  }
  return { version, size, modules: best.masked };
}
