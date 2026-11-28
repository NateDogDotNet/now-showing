// Smart crop (R-FILL-3, D233): where to cut a poster that has to cover a window of another shape. Pure, no dependency.
//
// The poster is read once as a tiny sample (at most SAMPLE_MAX pixels on its longer side). Every pixel gets a detail score (how much
// the brightness changes there, plus how colourful it is, in proportion to its light). The crop slides along the one axis the image overflows; each
// position is scored by the SUM of the detail inside its window (never a single peak pixel), pulled gently towards the centre. The
// result is the CSS `object-position` fraction of the best window: 0 puts the crop at the image's left or top edge, 1 at its right
// or bottom edge, 0.5 is the centre. The title and now-playing overlays are not part of the image and are ignored (D233 12).
// No face or text detector, no model: a face or a title is not protected, only detail and colour are favoured.

/** The longest side, in pixels, of the sample the analysis is meant for (fill.js draws it at this size). */
export const SAMPLE_MAX = 64;
/** The slide's candidate positions: this many, evenly spaced from the start edge (0) to the end edge (1), so 0.5 is always one of them. */
export const CANDIDATES = 33;
/** Weight of the brightness change of a pixel in its score; the brightness (0 to 255) is first scaled to 0 to 1. */
export const GRADIENT_WEIGHT = 1;
/** Weight of the colour of a pixel in its score: its strongest minus its weakest channel, over 255 (0 to 1, so a near-black pixel scores near 0). */
export const SATURATION_WEIGHT = 0.5;
/** How far the score of a column or row is pulled down towards the image's edge: at the very edge it counts (1 - CENTRE_BIAS) of its detail. */
export const CENTRE_BIAS = 0.25;
/** Windows whose scores differ by less than this much (the best one over the mean of all, minus 1) are the same: no crop stands out, so the centre. */
export const FLAT_THRESHOLD = 0.05;
/** An image whose aspect is within this share of the target's is not cropped: the centre (D233 11). */
export const ASPECT_TOLERANCE = 0.01;
/** Scores this close (relative) count as equal; the candidate nearest the centre then wins (D233 11). */
export const TIE_EPSILON = 1e-9;

const centre = () => ({ x: 0.5, y: 0.5 });

/** The relative excess of the best score over the mean: (max - mean) / mean. Zero when there is nothing to compare. */
export function spread(scores) {
  if (!scores.length) return 0;
  const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
  if (!(mean > 0)) return 0;
  return (Math.max(...scores) - mean) / mean;
}

/** Whether the scores are too alike for any crop to stand out (spread below FLAT_THRESHOLD, or nothing to score). */
export function isFlat(scores) {
  return !(spread(scores) >= FLAT_THRESHOLD);
}

/**
 * The detail of an RGBA sample, summed per column and per row: `{ width, height, cols, rows }`. Null for a sample with no size
 * or with fewer bytes than its size says. Done once per poster; focusFor then answers any target aspect from it.
 */
export function scoreSample(sample) {
  const width = sample?.width;
  const height = sample?.height;
  const data = sample?.data;
  if (!(width > 0 && height > 0) || !Number.isInteger(width) || !Number.isInteger(height) || !data || data.length < width * height * 4) return null;
  const luma = new Float64Array(width * height);
  for (let i = 0; i < width * height; i++) luma[i] = (0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]) / 255;
  const cols = new Array(width).fill(0);
  const rows = new Array(height).fill(0);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const dx = x + 1 < width ? Math.abs(luma[i + 1] - luma[i]) : 0; // the change to the pixel on the right and the one below (none at the last column or row)
      const dy = y + 1 < height ? Math.abs(luma[i + width] - luma[i]) : 0;
      const hi = Math.max(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
      const lo = Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
      const saturation = (hi - lo) / 255; // colour counts in proportion to the light the pixel has (D238 1): a near-black pixel with a trace of colour is not saturated
      const score = ((GRADIENT_WEIGHT * (dx + dy) + SATURATION_WEIGHT * saturation) * data[i * 4 + 3]) / 255;
      cols[x] += score;
      rows[y] += score;
    }
  }
  return { width, height, cols, rows };
}

/** The sum of `profile` over [from, from + size) with fractional ends, from its prefix sums (profile[i] covers [i, i + 1)). */
function windowSum(prefix, profile, from, size) {
  const at = (t) => {
    const i = Math.min(profile.length, Math.floor(t));
    return prefix[i] + (i < profile.length ? (t - i) * profile[i] : 0);
  };
  return at(from + size) - at(from);
}

/**
 * The focus `{ x, y }` (each 0 to 1, the CSS object-position fraction) for covering a window of aspect `target` (width over height) with
 * the image `scored` (from scoreSample). The axis the image does not overflow is exactly 0.5. The centre for no scores, no usable
 * target, an aspect within ASPECT_TOLERANCE of the target's, or a flat image. The crop window never leaves the image.
 */
export function focusFor(scored, target) {
  if (!scored || !(target > 0) || !Number.isFinite(target)) return centre();
  const { width, height } = scored;
  const aspect = width / height;
  if (Math.abs(aspect / target - 1) <= ASPECT_TOLERANCE) return centre();
  const horizontal = aspect > target; // the image is wider than the window: it overflows sideways, and slides along x
  const profile = horizontal ? scored.cols : scored.rows;
  const length = profile.length;
  const size = Math.min(length, horizontal ? height * target : width / target); // the crop window, in sample pixels, along the slide
  const biased = profile.map((v, i) => v * (1 - CENTRE_BIAS * Math.abs((2 * (i + 0.5)) / length - 1)));
  const sums = (values) => {
    const prefix = [0];
    for (const v of values) prefix.push(prefix[prefix.length - 1] + v);
    return Array.from({ length: CANDIDATES }, (_, k) => windowSum(prefix, values, (k / (CANDIDATES - 1)) * (length - size), size));
  };
  if (isFlat(sums(profile))) return centre();
  const scores = sums(biased);
  const best = Math.max(...scores);
  let pick = -1;
  for (let k = 0; k < CANDIDATES; k++) {
    if (scores[k] < best - Math.abs(best) * TIE_EPSILON) continue;
    const dist = Math.abs(k / (CANDIDATES - 1) - 0.5);
    if (pick < 0 || dist < Math.abs(pick / (CANDIDATES - 1) - 0.5)) pick = k; // nearest the centre among the best; the lower one on a draw
  }
  const along = pick / (CANDIDATES - 1);
  return horizontal ? { x: along, y: 0.5 } : { x: 0.5, y: along };
}

/** The focus for an RGBA sample `{ width, height, data }` (at most SAMPLE_MAX on its longer side) and a target aspect: scoreSample, then focusFor. Deterministic. */
export function cropFocus(sample, target) {
  return focusFor(scoreSample(sample), target);
}
