// Landscape fill (R-FILL-1, D1): what goes in the empty sides of a landscape screen. A dimmed backdrop made from the
// poster, or a synopsis panel. Pure helpers only; display.js owns the elements. Single-poster layouts only (D1).
//
// The blur is a tiny canvas drawn once per poster and upscaled by CSS, never `filter: blur()` or `backdrop-filter` on a
// full-screen layer: that is the Pi GPU cost pi-stability removed.

import { SAMPLE_MAX, scoreSample } from './crop.js';

/** Intrinsic width of the backdrop canvas. A hard cap (64) applies whatever a caller asks for. */
export const BACKDROP_WIDTH = 48;
const BACKDROP_MAX_WIDTH = 64;
/** The backdrop is never brighter than this fraction (OLED: a large lit area shortens panel life). */
export const BACKDROP_OPACITY = 0.25;
/**
 * The info panel is hidden when its box is narrower than this many em of the title's font size: a column that narrow
 * wraps a title word by word and a synopsis into a ribbon (owner ruling, 2026-10-15). The backdrop is unaffected.
 */
export const PANEL_MIN_EM = 8;
// The title's font size is `clamp(INFO_TITLE_MIN_PX, INFO_TITLE_VMIN vmin, INFO_TITLE_MAX_PX)`. display.js sets it on the
// panel as --info-title-size from infoTitleSize(), so the width rule and the CSS use the one number.
export const INFO_TITLE_VMIN = 4.4;
const INFO_TITLE_MIN_PX = 22;
const INFO_TITLE_MAX_PX = 72;
/** A stored or shown summary is cut to this many characters (plus one ellipsis). */
export const SUMMARY_MAX = 300;

/** Whether the screen is wider than tall as the viewer sees it: a sideways rotation (90/270) swaps width and height. */
export function isLandscape({ w, h, rotation = 0 }) {
  const sideways = rotation === 90 || rotation === 270;
  return (sideways ? h : w) > (sideways ? w : h);
}

/** The fill that applies: 'blur' or 'info' on a landscape screen, otherwise 'none'. */
export function fillState({ mode, w, h, rotation = 0 }) {
  return (mode === 'blur' || mode === 'info') && isLandscape({ w, h, rotation }) ? mode : 'none';
}

/**
 * A synopsis cut to at most `max` characters on a word boundary, then one ellipsis (U+2026): at most max + 1
 * characters. Whitespace is collapsed; anything that is not a string is ''. Never splits a surrogate pair.
 */
export function trimSummary(text, max = SUMMARY_MAX) {
  if (typeof text !== 'string') return '';
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  let cut = flat.slice(0, max);
  if (flat[max] !== ' ') {
    const space = cut.lastIndexOf(' ');
    if (space > 0) cut = cut.slice(0, space);
  }
  const last = cut.charCodeAt(cut.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) cut = cut.slice(0, -1); // half a pair
  return `${cut.replace(/[\s,;:.\-–—]+$/, '')}…`;
}

/**
 * Draws `img` into `canvas` at BACKDROP_WIDTH (capped at 64) pixels wide, keeping its aspect. CSS scales the canvas up
 * and the smooth upscaling is the blur. Returns false, drawing nothing, for an image that has not loaded or a canvas
 * that cannot draw; a backdrop is decoration, so it never throws.
 */
export function drawBackdrop(canvas, img, width = BACKDROP_WIDTH) {
  const nw = img?.naturalWidth;
  const nh = img?.naturalHeight;
  if (!(nw > 0 && nh > 0)) return false;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  const w = Math.max(1, Math.min(BACKDROP_MAX_WIDTH, Math.round(width)));
  const h = Math.max(1, Math.round((w * nh) / nw));
  try {
    canvas.width = w;
    canvas.height = h;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    return true;
  } catch {
    return false;
  }
}

/**
 * The backdrop box in stage pixels (relative to the stage's top-left): the whole screen, centred on the stage, plus
 * `margin` on every side so pixel shift never exposes an edge.
 */
export function backdropBox({ stageW, stageH, screenW, screenH, margin = 0 }) {
  return {
    left: (stageW - screenW) / 2 - margin,
    top: (stageH - screenH) / 2 - margin,
    width: screenW + 2 * margin,
    height: screenH + 2 * margin,
  };
}

/** The info title's font size in px on a screen `screenW` x `screenH` (vmin is the shorter side as the viewer sees it). */
export function infoTitleSize(screenW, screenH) {
  const px = (INFO_TITLE_VMIN * Math.min(screenW, screenH)) / 100;
  return Math.min(INFO_TITLE_MAX_PX, Math.max(INFO_TITLE_MIN_PX, px));
}

/** The right edge, in stage pixels, of what shows of the poster: the frame (the stage) or the scaled poster box, whichever reaches further. */
export function visibleRight({ stageW, box }) {
  return Math.max(stageW, box.left + box.width);
}

/**
 * The info panel box in stage pixels: from the visible poster's right edge (`posterRight`, default the stage's edge) plus a
 * gap, to the screen's edge minus a gap and `margin` (the pixel-shift glide, which carries the panel with the stage), as tall
 * as the stage less that same gap above and below, so a long synopsis never reaches the screen's top or bottom edge (D85, D95).
 * Width 0 when that is narrower than PANEL_MIN_EM of the title's font size: no panel.
 */
export function infoBox({ stageW, stageH, screenW, screenH, posterRight = stageW, margin = 0 }) {
  const gap = Math.round(screenH * 0.04);
  const left = posterRight + gap;
  const width = Math.floor((stageW + screenW) / 2 - gap - margin - left);
  const tooNarrow = width < PANEL_MIN_EM * infoTitleSize(screenW, screenH);
  return { left, top: gap, width: tooNarrow ? 0 : width, height: Math.max(0, stageH - 2 * gap) };
}

/**
 * What a backdrop change does to the two canvases (one per poster layer). `next` is the index of the canvas for the poster
 * that is coming up: with `enabled` (blur mode) it is drawn from `img` and becomes the active one, the other fades out.
 * When it is not drawn, or the draw fails, NO canvas stays active: a stale image of an earlier poster must never show.
 * Returns whether the new canvas is showing.
 */
export function swapBackdrop(canvases, next, img, enabled) {
  const drew = Boolean(enabled) && drawBackdrop(canvases[next], img);
  canvases[next].classList.toggle('active', drew);
  canvases[1 - next].classList.remove('active');
  return drew;
}

/**
 * What the info panel says: the title, "rating · runtime · year" (missing parts left out) and the trimmed summary.
 * `formatRuntime` is injected (duration.js owns it; fill.js stays free of the server code).
 */
export function infoParts(poster, formatRuntime) {
  if (!poster) return { title: '', meta: '', summary: '' };
  return {
    title: poster.title || '',
    meta: [poster.contentRating, formatRuntime(poster.duration), poster.year].filter(Boolean).join(' · '),
    summary: trimSummary(poster.summary, SUMMARY_MAX),
  };
}

// ---- Gap fill inside the frame window (R-FILL-1, D67) ----
// The same tiny-canvas technique as the backdrop, for the empty bands inside the frame window: 'blur' is the poster at 48 px
// upscaled by CSS; 'matte' is one flat colour from the poster's edge. Both sit at BACKDROP_OPACITY inside the stage.

/** The gap fill's styles; 'none' draws nothing. */
export const GAP_STYLES = ['none', 'blur', 'matte', 'backdrop', 'crop'];
/** The backdrop canvas is never more than this many pixels on its longer side; CSS scales it up (the Pi GPU cost, R-FILL-3). */
export const GAP_BACKDROP_MAX = 256;
/** The width, in pixels, the backdrop is asked of the server at: far under the 480 the ruling allows (D232 2). */
export const GAP_BACKDROP_REQUEST = 256;
/** The share of a poster's width and height, per side, that edgeColour averages. */
export const EDGE_SHARE = 0.02;

/**
 * The average colour of the outermost 2 % of a poster's pixels (a ring at least one pixel thick) as `rgb(r, g, b)`.
 * Pure. Transparent pixels do not count; null when there is nothing to average.
 */
export function edgeColour({ width, height, data }) {
  if (!(width > 0 && height > 0) || !data || data.length < width * height * 4) return null;
  const t = Math.max(1, Math.ceil(EDGE_SHARE * Math.min(width, height)));
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let y = 0; y < height; y++) {
    const edgeRow = y < t || y >= height - t;
    for (let x = 0; x < width; x++) {
      if (!edgeRow && x >= t && x < width - t) {
        x = Math.max(x, width - t - 1); // skip the interior of this row
        continue;
      }
      const i = (y * width + x) * 4;
      if (data[i + 3] === 0) continue;
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
      n++;
    }
  }
  if (!n) return null;
  return `rgb(${Math.round(r / n)}, ${Math.round(g / n)}, ${Math.round(b / n)})`;
}

/**
 * Draws the blurred gap fill from a layout plan (layout.js blurPlan): the poster, tiny, in the plan's tile, and around it the
 * poster's outermost row and column stretched out to the canvas's edge, corners included. The band beside a poster edge is
 * then that edge's colours continued outward, whatever the band's width, and no feature from inside the poster reaches it (D95).
 * False, drawing nothing, for an image that has not loaded, no plan or a canvas that cannot draw.
 */
export function drawGapBlur(canvas, img, plan) {
  if (!(img?.naturalWidth > 0 && img?.naturalHeight > 0) || !plan) return false;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  const { tile: t, pad, width, height, crop = { x: 0, y: 0, width: 1, height: 1 } } = plan;
  try {
    canvas.width = width;
    canvas.height = height;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const nw = img.naturalWidth;
    const nh = img.naturalHeight;
    ctx.drawImage(img, crop.x * nw, crop.y * nh, crop.width * nw, crop.height * nh, t.x, t.y, t.width, t.height);
    // The sides first, from the tile's edge pixels; then the top and bottom from the full rows, which carries the corners.
    // Copied without smoothing: a smoothed stretch reads past the one-pixel strip and fades the pad into the empty canvas.
    ctx.imageSmoothingEnabled = false;
    if (pad.left) ctx.drawImage(canvas, t.x, t.y, 1, t.height, 0, t.y, pad.left, t.height);
    if (pad.right) ctx.drawImage(canvas, t.x + t.width - 1, t.y, 1, t.height, t.x + t.width, t.y, pad.right, t.height);
    if (pad.top) ctx.drawImage(canvas, 0, t.y, width, 1, 0, 0, width, pad.top);
    if (pad.bottom) ctx.drawImage(canvas, 0, t.y + t.height - 1, width, 1, 0, t.y + t.height, width, pad.bottom);
    return true;
  } catch {
    return false;
  }
}

/**
 * Draws the title's backdrop art into `canvas` so it covers a window of `win.width` x `win.height` (CSS then stretches the canvas over
 * the window): the canvas has the window's aspect and at most GAP_BACKDROP_MAX pixels on its longer side, and the picture is cropped about
 * its centre to that aspect. False, drawing nothing, for an image that has not loaded, no window or a canvas that cannot draw.
 */
export function drawGapBackdrop(canvas, img, win) {
  const nw = img?.naturalWidth;
  const nh = img?.naturalHeight;
  if (!(nw > 0 && nh > 0) || !(win?.width > 0 && win?.height > 0)) return false;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  const scale = GAP_BACKDROP_MAX / Math.max(win.width, win.height);
  const w = Math.max(1, Math.round(win.width * scale));
  const h = Math.max(1, Math.round(win.height * scale));
  let sw = nw;
  let sh = nh;
  if (nw / nh > w / h) sw = (nh * w) / h;
  else sh = (nw * h) / w;
  try {
    canvas.width = w;
    canvas.height = h;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (nw - sw) / 2, (nh - sh) / 2, sw, sh, 0, 0, w, h);
    return true;
  } catch {
    return false;
  }
}

/**
 * The gap fill that is drawn (D232, D233): 'none' | 'blur' | 'matte' | 'backdrop'. The style 'crop' (Smart crop) draws the blur in the bands it
 * leaves (a scale under 100 or an offset). The style 'backdrop' draws the backdrop only when the
 * poster on screen names one, did not come from the offline cache and its backdrop has loaded (`loaded`, for THIS poster); in every other
 * case it is the 'blur' of that poster, never the backdrop of another title. The other styles, and an unknown one ('none'), are themselves.
 */
export function gapFillKind({ style, poster, loaded }) {
  if (style === 'backdrop') return loaded && poster?.backdrop && poster.source !== 'cache' ? 'backdrop' : 'blur';
  if (style === 'crop') return 'blur';
  return style === 'blur' || style === 'matte' ? style : 'none';
}

/**
 * Whether the backdrop is to be asked of the server now (D232 10): the style is 'backdrop', the poster names art and did not come from
 * the offline cache, and the gap layer shows a band (`open`). Otherwise no request.
 */
export function wantsBackdrop({ style, poster, open }) {
  return style === 'backdrop' && open === true && Boolean(poster?.backdrop) && poster.source !== 'cache';
}

/**
 * Draws the gap fill for `img` into `canvas`. 'backdrop' is drawGapBackdrop, `plan` being the window `{ width, height }`.
 * 'blur' is drawBackdrop, or drawGapBlur once the layout (`plan`) is known.
 * 'matte' reads the poster at 48 px, takes edgeColour and leaves a 1 x 1 canvas of that colour. A canvas the browser will not
 * let us read (a cross-origin poster) draws nothing: false, never a throw, so the matte shows nothing rather than a guess.
 */
export function drawGapFill(canvas, img, style, plan = null) {
  if (style === 'blur') return plan ? drawGapBlur(canvas, img, plan) : drawBackdrop(canvas, img);
  if (style === 'backdrop') return plan ? drawGapBackdrop(canvas, img, plan) : false;
  if (style !== 'matte') return false;
  if (!drawBackdrop(canvas, img)) return false;
  try {
    const ctx = canvas.getContext('2d');
    const colour = edgeColour(ctx.getImageData(0, 0, canvas.width, canvas.height));
    if (!colour) return false;
    canvas.width = 1;
    canvas.height = 1;
    ctx.fillStyle = colour;
    ctx.fillRect(0, 0, 1, 1);
    return true;
  } catch {
    try {
      canvas.width = 1; // a tainted canvas keeps nothing readable; clear it
    } catch {
      // nothing more to do
    }
    return false;
  }
}

/** swapBackdrop for the gap fill: `style` 'blur' or 'matte' draws the canvas for the poster coming up, anything else shows none. */
export function swapGapFill(canvases, next, img, style, plan = null) {
  const drew = drawGapFill(canvases[next], img, style, plan);
  canvases[next].classList.toggle('active', drew);
  canvases[1 - next].classList.remove('active');
  return drew;
}

/** Whether the gap layer shows: a style is on and the poster leaves at least one band. The layer fades to this with the poster. */
export function gapLayerOpen(style, bands) {
  return (style === 'blur' || style === 'matte' || style === 'backdrop' || style === 'crop') && Array.isArray(bands) && bands.length > 0;
}

// ---- Smart crop (R-FILL-3, D233) ----

/**
 * Reads `img` as a sample of at most SAMPLE_MAX pixels on its longer side (never enlarged): `{ width, height, data }` as getImageData
 * gives it. Null, never a throw, for an image that has not loaded, a canvas that cannot draw, or one the browser will not let us read
 * (a cross-origin poster): the caller then crops about the centre.
 */
export function sampleImage(canvas, img) {
  const nw = img?.naturalWidth;
  const nh = img?.naturalHeight;
  if (!(nw > 0 && nh > 0)) return null;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const scale = Math.min(1, SAMPLE_MAX / Math.max(nw, nh));
  const w = Math.max(1, Math.round(nw * scale));
  const h = Math.max(1, Math.round(nh * scale));
  try {
    canvas.width = w;
    canvas.height = h;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);
    return { width: w, height: h, data };
  } catch {
    return null;
  }
}

/** The detail of `img` for Smart crop (crop.js scoreSample of its sample); null when it cannot be read. Once per poster: focusFor answers any aspect from it. */
export function cropProfile(canvas, img) {
  return scoreSample(sampleImage(canvas, img));
}
