// The caption on the marquee (2.6, R-CAP-1): what the frame's sign says about the poster on screen, and the overlay on #caption that writes it.
// The words are fixed and English. A player's name is the household's own text: it is only ever set as text, and never logged.

// The namespace, not names: the module still links when `js/frame-choice.js` is replaced by one with `frameInForce` only (tests/e2e/marquee-core).
import * as choice from './frame-choice.js';

/** The sizes a text may shrink to, as a part of the size it starts with (L2): a line with a player's name may go further (D254 2). */
const MIN_SCALE = 0.6;
const NAMED_MIN_SCALE = 0.5;
/** The part of the caption box a line may take, so the letters do not touch the plate's edge. */
const BOX_FILL = 0.96;

/** `captionKind` of js/frame-choice.js, where the rule lives: the frame choice must not depend on this overlay's module. */
export const captionKind = (args) => choice.captionKind(args);

/** The words as `{ text, tail }`: `text` stays whole, `tail` is the player's name, which alone may be shortened. Null: no caption. */
function words(args) {
  const { session, settings } = args;
  const found = settings?.captions ? choice.captionDecision(args) : null;
  if (!found) return null;
  switch (found.kind) {
    case 'playing': {
      const player = settings.captionPlayer ? String(session.playerTitle ?? '').trim() : '';
      return player ? { text: 'NOW PLAYING IN', tail: player } : { text: 'NOW PLAYING', tail: '' };
    }
    case 'occasion':
      return { text: String(found.occasion.text ?? '').toUpperCase(), tail: '' };
    case 'soon':
      return { text: 'COMING SOON', tail: '' };
    default:
      return { text: 'NOW SHOWING', tail: '' };
  }
}

/** The words of the caption, or '' (no poster, or `captions` off). Same arguments as `captionKind`. */
export function captionText(args) {
  const parts = words(args);
  if (!parts) return '';
  return parts.tail ? `${parts.text} ${parts.tail}` : parts.text;
}

/**
 * Fits one line into `width`. The line is `text`, followed by a space and `tail` when there is one. It starts at `size` and goes down only as far
 * as needed, never below 60 % of it (50 % with a `tail`); still too wide there, only `tail` is shortened, with "…". `measure(line, size)` gives a width.
 * Returns `{ text, size }`, or null when the line does not fit. Pure.
 */
export function fitCaption({ text, tail = '', width, size, measure }) {
  const line = tail ? `${text} ${tail}` : text;
  const fits = (value, at) => measure(value, at) <= width;
  if (fits(line, size)) return { text: line, size };
  const min = size * (tail ? NAMED_MIN_SCALE : MIN_SCALE);
  if (fits(line, min)) {
    let low = min;
    let high = size;
    for (let i = 0; i < 20; i++) {
      const mid = (low + high) / 2;
      if (fits(line, mid)) low = mid;
      else high = mid;
    }
    return { text: line, size: low };
  }
  const chars = Array.from(tail);
  for (let n = chars.length - 1; n > 0; n--) {
    const short = `${text} ${chars.slice(0, n).join('').trimEnd()}…`;
    if (fits(short, min)) return { text: short, size: min };
  }
  return null;
}

/**
 * The overlay of the stage (js/display.js, onLayout): it writes the words into the caption box of the frame on screen, over the box's plate,
 * in the frame's ink and font. The box is in percent of the frame image, and #caption lies in the stage as the frame does, so it turns, glides
 * and dims with it (L4, L5). No words, no frame with a box, or no layout yet: the element is hidden and has no child.
 */
export function createCaption({ el }) {
  const line = el.ownerDocument.createElement('span');
  const hide = () => {
    el.hidden = true;
    el.replaceChildren();
  };
  return {
    update(ctx) {
      const box = ctx.frame?.caption;
      const parts = box && ctx.box ? words(ctx) : null;
      if (!parts) return hide();
      Object.assign(el.style, { left: `${box.x}%`, top: `${box.y}%`, width: `${box.w}%`, height: `${box.h}%`, color: box.ink, backgroundColor: box.plate, fontFamily: box.font });
      el.append(line);
      el.hidden = false; // shown to be measured: nothing is painted before the end of this task
      const fitted = fitCaption({
        ...parts,
        width: (ctx.box.stage.w * box.w * BOX_FILL) / 100,
        size: (ctx.box.stage.h * box.h * box.size) / 10_000,
        // The line as it will be drawn, capitals and letter spacing included.
        measure: (text, size) => {
          line.textContent = text;
          line.style.fontSize = `${size}px`;
          return line.offsetWidth;
        },
      });
      if (!fitted) return hide();
      line.textContent = fitted.text;
      line.style.fontSize = `${fitted.size}px`;
    },
  };
}
