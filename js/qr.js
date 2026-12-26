// The QR code of the poster on screen (2.6, R-QR-1): an overlay on #qr that opens the title's page on a phone.
// The link comes from the source's `titleLink`, which never holds a token or a key; the link is drawn and nothing else: it is
// never logged and never put in an attribute. `#qr` is inside the poster box, so it rotates, glides, dims and sleeps with it.

import { encodeQr } from './qr-encode.js';

const MARGIN = 4; // modules of quiet zone on every side
const MIN_MODULE = 3; // CSS pixels
const INSET = 0.02; // of the window's width, between the code and the window's edges
const CORNER_MS = 10 * 60_000; // no pixel is held for hours under one poster
const SMALL_LINE_MS = 10 * 60_000; // between two log lines about a window too small
const IDENT_AGAIN_MS = 61_000; // about a minute: a pinned poster has no next one to have the identifier read again
const LIGHT = '#bdbdbd'; // about 10 to 1 against the dark modules, and dimmer than white
const DARK = '#101010';

/**
 * The CSS pixels of one module for a code of `modules` (margin included) in a window `width` wide: a whole number, at least 3, the
 * largest whose code is at most 20 % of the width, else 3 while that is at most 30 %; 0 when there is none.
 */
function moduleSize(width, modules) {
  const most = Math.floor(width / (5 * modules));
  if (most >= MIN_MODULE) return most;
  return 10 * MIN_MODULE * modules <= 3 * width ? MIN_MODULE : 0;
}

function svg({ size, modules }, side) {
  let path = '';
  modules.forEach((row, y) => row.forEach((dark, x) => dark && (path += `M${x + MARGIN} ${y + MARGIN}h1v1h-1z`)));
  const all = size + 2 * MARGIN;
  return `<svg width="${side}" height="${side}" viewBox="0 0 ${all} ${all}" shape-rendering="crispEdges"><rect width="${all}" height="${all}" fill="${LIGHT}"/><path d="${path}" fill="${DARK}"/></svg>`;
}

/** `update(ctx)` is called with the display's `ctx`. `getClient()` is the source of now. */
export function createQr({ el, getClient, log }) {
  let ctx = null;
  let wanted = null; // { id, ident, turn, link, code }: the link of the poster on screen
  let key = null; // the title on screen, for the corner
  let lastKey = null;
  let corner = 0;
  let started = 0; // the corner the poster on screen, or the last one, started in
  let timer = null; // the 10-minute move: it runs only while a code is wanted
  let drawn = ''; // what `el` holds, so a layout that changes nothing rewrites nothing
  let saidSmallAt = -Infinity;
  let seen = null; // { poster, client, allowLan, own }: did this client give this poster object
  let retry = null; // the next ask, while the poster up has no code because the server has not said who it is
  const clients = new WeakMap(); // source -> its number: a rebuilt source is another one
  let clientCount = 0;
  const numberOf = (client) => clients.get(client) ?? (clients.set(client, ++clientCount), clientCount);

  function hide() {
    el.hidden = true;
    if (drawn) el.innerHTML = '';
    drawn = '';
  }

  function render() {
    if (!wanted?.link || ctx.moving) return hide();
    wanted.code ??= encodeQr(wanted.link);
    if (!wanted.code) return hide(); // longer than a code holds
    const { window: frame, poster } = ctx.box;
    // The part of the window the poster box covers, in the box's own pixels: the box clips what is outside it.
    const left = Math.max(0, frame.x - poster.x);
    const right = Math.min(poster.w, frame.x + frame.w - poster.x);
    const bottom = Math.min(poster.h, frame.y + frame.h - poster.y);
    const inset = Math.round(frame.w * INSET);
    let top = Math.max(0, frame.y - poster.y) + inset;
    const label = el.parentElement?.querySelector('#player-label');
    if (label && !label.hidden) top = Math.max(top, label.offsetTop + label.offsetHeight);
    const modules = wanted.code.size + 2 * MARGIN;
    const side = moduleSize(frame.w, modules) * modules;
    if (!side || side + 2 * inset > right - left || top + side > bottom) {
      const since = Date.now() - saidSmallAt;
      if (!(since >= 0 && since < SMALL_LINE_MS)) {
        saidSmallAt = Date.now();
        log.warn('The window is too small for the QR code, so it is not shown.');
      }
      return hide();
    }
    const mark = `${side} ${wanted.link}`;
    if (mark !== drawn) el.innerHTML = svg(wanted.code, side);
    drawn = mark;
    el.style.left = `${Math.round(corner ? right - inset - side : left + inset)}px`;
    el.style.top = `${Math.round(top)}px`;
    el.hidden = false;
  }

  function stopRetry() {
    clearTimeout(retry);
    retry = null;
  }

  /** Asks the source for the link of `poster`. An answer for a poster that has gone, or for rights since lost, is dropped. */
  async function ask(client, poster, options) {
    const mine = wanted;
    const turn = ++mine.turn;
    stopRetry();
    // A link that would ask this source about the poster, or hold its address, is only for a poster this source gave (D252).
    const stranger = !poster.serverIdent && poster.source !== 'cache' && client.titleLink.gave?.(poster, options) === false;
    const link = stranger ? null : await client.titleLink(poster, options);
    if (mine !== wanted || turn !== mine.turn) return;
    if (link !== mine.link) Object.assign(mine, { link, code: null });
    render();
    // A pinned poster has no next one, so a link that lacks only the server's identifier is asked for again while it is up (D255 4).
    if (!link && !stranger && client.titleLink.wantsIdent?.(poster)) retry = setTimeout(() => void ask(client, poster, options), IDENT_AGAIN_MS);
  }

  function stopTimer() {
    clearInterval(timer);
    timer = null;
  }

  /** A new title takes the corner opposite to the one the title before it started in, and its ten minutes start again. */
  function follow(next) {
    if (next === key) return;
    key = next;
    stopTimer();
    if (next === null) return;
    if (lastKey !== null && next !== lastKey) started = corner = started ^ 1;
    lastKey = next;
  }

  return {
    update(next) {
      ctx = next;
      const { poster, settings, box } = ctx;
      follow(poster ? String(poster.ratingKey) : null);
      const client = getClient();
      // In kiosk mode only when the household said so: the saved values, in a preview too (they are no live keys).
      if (!poster || !box || !client || !settings.showQr || (settings.kioskMode && !settings.qrInKiosk)) {
        wanted = null;
        stopTimer();
        stopRetry();
        return hide();
      }
      timer ??= setInterval(() => {
        corner ^= 1;
        render();
      }, CORNER_MS);
      const options = { allowLan: Boolean(settings.qrAllowLan) };
      // Asked once for a poster object: a pool that loads later does not make the picture on screen this client's own, while the
      // same title drawn again does (a new object), and a picture another client gave is told from it (D255 2 and 3).
      if (seen?.poster !== poster || seen.client !== client || seen.allowLan !== options.allowLan) {
        seen = { poster, client, allowLan: options.allowLan, own: client.titleLink.gave?.(poster, options) !== false };
      }
      const id = JSON.stringify([numberOf(client), poster.ratingKey, poster.source, poster.itemType, poster.seriesKey, poster.tmdbId, poster.tmdbType, poster.seriesTmdbId, options.allowLan, seen.own]);
      if (wanted?.id !== id) {
        wanted = { id, ident: poster.serverIdent, turn: 0, link: null, code: null };
        render();
        void ask(client, poster, options);
        return;
      }
      // The identifier came for the same poster: the link is worked out again, and what is up stays meanwhile.
      if (wanted.ident !== poster.serverIdent) {
        wanted.ident = poster.serverIdent;
        void ask(client, poster, options);
      }
      render();
    },
  };
}
