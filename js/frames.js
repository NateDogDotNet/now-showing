// Built-in frame overlays. `window` is the transparent opening the poster sits
// in, as percentages of the frame image (x/y are the top-left corner). `caption` is the box a caption is written in, also in percent
// of the image (null: the style has none): `size` is the font size a caption starts with, in percent of the box's height, `ink` and
// `plate` are opaque colours, the plate drawn over the whole box behind the words. `bright` marks a style with large light areas.
// What each frame file is and who drew it: assets/frames/LICENSES.md.

/** The plate of the three marquees: the brown of their lintel. It also hides the NOW SHOWING drawn into them. */
const MARQUEE_CAPTION = { x: 7.5, w: 85, size: 75, ink: '#f2d9a0', font: "Georgia, 'Times New Roman', serif", plate: '#421700' };
export const FRAMES = [
  {
    id: 'marquee',
    name: 'Marquee – Now Showing',
    src: 'assets/frames/marquee.png',
    window: { x: 7.3, y: 14.6, w: 85.6, h: 80.8 },
    caption: { ...MARQUEE_CAPTION, y: 1.8, h: 7.2 },
  },
  {
    id: 'marquee-narrow',
    name: 'Marquee – Now Showing (narrow)',
    src: 'assets/frames/marquee-narrow.png',
    window: { x: 7.4, y: 15.0, w: 85.5, h: 80.3 },
    caption: { ...MARQUEE_CAPTION, y: 1.8, h: 7.4 },
  },
  {
    id: 'marquee-glow',
    name: 'Marquee – Glow',
    src: 'assets/frames/marquee-glow.png',
    window: { x: 7.3, y: 16.0, w: 85.6, h: 78.9 },
    caption: { ...MARQUEE_CAPTION, y: 2.0, h: 7.8 },
  },
  {
    id: 'deco',
    name: 'Art Deco',
    src: 'assets/frames/deco.svg',
    window: { x: 11, y: 15, w: 78, h: 78 },
    caption: { x: 15, y: 4, w: 70, h: 7, size: 65, ink: '#dcc078', font: "'Century Gothic', Futura, 'Trebuchet MS', sans-serif", plate: '#0b0a08' },
  },
  {
    id: 'minimal',
    name: 'Modern Minimal',
    src: 'assets/frames/minimal.svg',
    window: { x: 4, y: 3, w: 92, h: 92 },
    caption: { x: 20, y: 95.8, w: 60, h: 3.4, size: 75, ink: '#d9d6cf', font: "system-ui, sans-serif", plate: '#0a0a0a' },
  },
  {
    id: 'neon',
    name: 'Retro Neon',
    src: 'assets/frames/neon.svg',
    window: { x: 9, y: 6, w: 82, h: 82 },
    caption: { x: 14, y: 90.5, w: 72, h: 6, size: 75, ink: '#ffb3da', font: "'Trebuchet MS', 'Segoe UI', sans-serif", plate: '#120c18' },
  },
  {
    id: 'drive-in',
    name: 'Drive-In',
    src: 'assets/frames/drive-in.svg',
    window: { x: 11, y: 5, w: 78, h: 78 },
    caption: { x: 14, y: 86, w: 72, h: 9, size: 55, ink: '#f0c66a', font: "'Arial Narrow', Arial, sans-serif", plate: '#0a0f1e' },
  },
  {
    id: 'gallery',
    name: 'Gallery Mat',
    src: 'assets/frames/gallery.svg',
    window: { x: 16, y: 14, w: 68, h: 68 },
    caption: null,
    bright: true,
  },
];

export const NO_FRAME = { id: 'none', name: 'No frame', src: '', window: { x: 0, y: 0, w: 100, h: 100 } };
export const CUSTOM_FRAME_ID = 'custom';

export function findFrame(id) {
  if (id === NO_FRAME.id) return NO_FRAME;
  return FRAMES.find((f) => f.id === id) || null;
}

/**
 * Finds the transparent window in a frame image by walking outwards from the
 * centre along the middle row and column. Returns null when the centre is
 * opaque (nothing to detect) or the pixels can't be read (cross-origin image).
 * @param {{width:number,height:number,data:Uint8ClampedArray}} imageData RGBA pixels
 */
export function detectWindow({ width, height, data }, alphaThreshold = 128) {
  const alpha = (x, y) => data[(y * width + x) * 4 + 3];
  const cx = Math.floor(width / 2);
  const cy = Math.floor(height / 2);
  if (alpha(cx, cy) >= alphaThreshold) return null;

  let left = cx, right = cx, top = cy, bottom = cy;
  while (left > 0 && alpha(left - 1, cy) < alphaThreshold) left--;
  while (right < width - 1 && alpha(right + 1, cy) < alphaThreshold) right++;
  while (top > 0 && alpha(cx, top - 1) < alphaThreshold) top--;
  while (bottom < height - 1 && alpha(cx, bottom + 1) < alphaThreshold) bottom++;

  const pct = (v, total) => Math.round((v / total) * 1000) / 10;
  return {
    x: pct(left, width),
    y: pct(top, height),
    w: pct(right - left + 1, width),
    h: pct(bottom - top + 1, height),
  };
}
