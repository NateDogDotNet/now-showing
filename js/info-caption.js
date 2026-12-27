// The line under a poster: tagline, cast or score (2.6, R-CAP-2): the words from the poster alone, and the overlay on #info-caption that stands
// them at the foot of the poster window. The words are fixed and English; a server's own text is only ever set as text.

/** The part of the window's visible width left below the line when nothing is under it, and between the line and what is. */
const FOOT = 0.04;
const GAP = 0.015;

/** "Starring A", "Starring A and B" or "Starring A, B and C" (D256); '' for none. */
function starring(cast) {
  const names = (Array.isArray(cast) ? cast : []).slice(0, 3);
  if (!names.length) return '';
  const last = names.pop();
  return `Starring ${names.length ? `${names.join(', ')} and ` : ''}${last}`;
}

/** The critics' score, else the audience's, else ''. A score that would read as 0 is no score. */
function scored(critic, audience) {
  const percent = typeof critic === 'number' ? Math.round(critic) : 0;
  if (percent >= 1 && percent <= 100) return `Critics ${percent} %`;
  const out = typeof audience === 'number' && audience > 0 && audience <= 10 ? audience.toFixed(1) : '0.0';
  return out === '0.0' ? '' : `Audience ${out} / 10`;
}

/**
 * The words for `poster` under `mode` (`tagline`, `cast` or `score`), or ''. It reads the poster alone. An episode has a score only, its
 * series'; its own is never shown.
 */
export function infoLine(poster, mode) {
  if (!poster) return '';
  const episode = poster.itemType === 'episode';
  switch (mode) {
    case 'tagline':
      return episode ? '' : String(poster.tagline ?? '').trim();
    case 'cast':
      return episode ? '' : starring(poster.cast);
    case 'score':
      return episode ? scored(poster.seriesCriticScore, poster.seriesAudienceRating) : scored(poster.criticScore, poster.audienceRating);
    default:
      return '';
  }
}

/**
 * Where a line `height` px high stands, as `{ left, width, top }` inside the poster box, or null when it has no room. `window` and `box` (the
 * poster box) are `{ x, y, w, h }` in the stage; the rest is inside the box: `cardTop` the first line of the title card, `progressTop` the
 * progress bar (null: not shown), `keepOff` the rectangles the line must not touch. It is inside both the window and the box, centred on the
 * window, at the foot or above what is there, and never above the middle of the window. Pure.
 */
export function placeLine({ window: win, box, height, cardTop, progressTop, keepOff }) {
  const winLeft = win.x - box.x;
  const winTop = win.y - box.y;
  const centre = winLeft + win.w / 2;
  const half = Math.min(centre - Math.max(0, winLeft), Math.min(box.w, winLeft + win.w) - centre);
  if (!(half > 0)) return null;
  const width = half * 2;
  const left = centre - half;
  let bottom = Math.min(box.h, winTop + win.h) - width * FOOT;
  for (const under of [cardTop, progressTop]) if (under !== null) bottom = Math.min(bottom, under - width * GAP);
  const top = bottom - height;
  if (top < Math.max(0, winTop + win.h / 2)) return null;
  const touches = (r) => r.w > 0 && r.h > 0 && r.x <= left + width && r.x + r.w >= left && r.y <= bottom && r.y + r.h >= top;
  return keepOff.some(touches) ? null : { left, width, top };
}

/**
 * The overlay of the stage (js/display.js, onLayout). It measures the title card, the player label, the progress bar and the code as they
 * are, and again when one of them changes (a logo arrives, the code moves). With no words, or no room, the element is hidden and has no child.
 */
export function createInfoCaption({ el, titleCard, playerLabel, progress, qr }) {
  const line = el.ownerDocument.createElement('span');
  line.dir = 'auto'; // a server's words may be right to left: the text says which way they run
  const view = el.ownerDocument.defaultView;
  let shown = null; // { text, mode, box }: what was last to be said; read only while the observers are on
  let observers = [];

  const hide = () => {
    el.hidden = true;
    el.replaceChildren();
  };

  function draw() {
    const { text, mode, box } = shown;
    const geometry = () => ({
      window: box.window,
      box: box.poster,
      cardTop: titleCard.hidden ? null : titleCard.offsetTop + titleCard.firstElementChild.offsetTop, // a card that shows has a line
      progressTop: progress.hidden ? null : progress.offsetTop,
      keepOff: [playerLabel, qr].filter((node) => !node.hidden).map((node) => ({ x: node.offsetLeft, y: node.offsetTop, w: node.offsetWidth, h: node.offsetHeight })),
    });
    const across = placeLine({ ...geometry(), height: 0 });
    if (!across) return hide();
    Object.assign(el.style, { left: `${across.left}px`, width: `${across.width}px` });
    el.dataset.mode = mode;
    line.textContent = text;
    el.replaceChildren(line);
    el.hidden = false; // shown to be measured: nothing is painted before the end of this task
    const at = placeLine({ ...geometry(), height: el.offsetHeight });
    if (!at) return hide();
    el.style.top = `${at.top}px`;
  }

  /** What the line stands clear of may change with no `ctx`: a title logo that arrives, a label's text, the code's corner. */
  function watch() {
    if (observers.length) return;
    const parts = [titleCard, playerLabel, progress, qr];
    if (view?.ResizeObserver) {
      const sizes = new view.ResizeObserver(draw);
      parts.forEach((node) => sizes.observe(node));
      observers.push(sizes);
    }
    if (view?.MutationObserver) {
      const changes = new view.MutationObserver(draw);
      // The bar's position is set anew at every poll; only its coming and going matters here.
      parts.forEach((node) => changes.observe(node, node === progress ? { attributeFilter: ['hidden'] } : { attributes: true, childList: true, characterData: true, subtree: true }));
      observers.push(changes);
    }
  }

  return {
    update(ctx) {
      const mode = ctx.settings?.infoCaption;
      const text = ctx.box ? infoLine(ctx.poster, mode) : '';
      if (!text) {
        observers.forEach((observer) => observer.disconnect());
        observers = [];
        return hide();
      }
      shown = { text, mode, box: ctx.box };
      watch();
      draw();
    },
  };
}
