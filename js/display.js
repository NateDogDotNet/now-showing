// Renders the frame and poster: sizing, rotation and the transitions between posters.

import { focusFor } from './crop.js';
import { detectWindow, findFrame, FRAMES, NO_FRAME, CUSTOM_FRAME_ID } from './frames.js';
import { frameInForce } from './frame-choice.js';
import { formatRuntime } from './duration.js';
import { blurPlan, closeGap, gapBands, imageRect, posterBox, shiftOffset, shiftRoom, stageSize } from './layout.js';
import { transitionFor } from './transitions.js';
import { backdropBox, cropProfile, drawGapFill, fillState, gapFillKind, infoBox, infoParts, gapLayerOpen, infoTitleSize, swapBackdrop, swapGapFill, visibleRight, wantsBackdrop } from './fill.js';

const POSTER_ASPECT = 2 / 3;
// Empty border per side while pixel shift is on; the stage moves inside it.
const SHIFT_MARGIN = 0.015;
// A decode that has not settled by now never will (the same bound main.js puts on a poster download).
const DECODE_TIMEOUT_MS = 20000;
// A frame that failed to load is not tried again sooner than this.
const FRAME_RETRY_MS = 60000;
// A poster that is ready during a pixel-shift glide waits for its end, never longer than this (R10).
const GLIDE_WAIT_MS = 2000;
// Where the posters of a slide or a push go, in the stage's own directions.
const MOVES = { left: ['-100%', '0%'], right: ['100%', '0%'], up: ['0%', '-100%'], down: ['0%', '100%'] };
// The classes a change puts on its two layers (css/transitions.css); `from-*` is the start of the incoming one.
const CHANGE_CLASSES = ['tr-in', 'tr-out', 'tr-fadeblack', 'tr-slide', 'tr-push', 'tr-zoom'];
// The styles that move or scale a poster: the box is clipped to the frame's window while one runs (R15).
const MOVING_STYLES = ['slide', 'push', 'zoom'];

/** img.decode() that rejects instead of staying pending when the image cannot settle. */
function decodeWithin(img, ms) {
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Image decode timed out.')), ms);
  });
  return Promise.race([img.decode(), limit]).finally(() => clearTimeout(timer));
}

/**
 * Calls `done` once, when no fade runs on `node` any more: at a transitionend, or at a look (a missed event, a cancelled transition,
 * none ever started). The one timed look comes `first` ms from now. A fade it finds running is waited for by that fade's own
 * `finished` promise, which settles at its end or its cancel, and then looked at again; a paused fade runs. There is no upper limit on
 * a running fade, and no repeated timer: a page whose clock is driven outruns a CSS fade, and paid for every timed look (D245).
 * A finished animation that keeps its end state (`fill: 'forwards'`) is no fade: its `finished` has settled, so to wait for it
 * would look again without end (D246).
 * Returns the function that stops the watch.
 */
function afterFade(node, first, done) {
  let stopped = false;
  const stop = () => {
    stopped = true;
    clearTimeout(timer);
    node.removeEventListener('transitionend', onEnd);
  };
  const fading = () => node.getAnimations().filter((fade) => fade.playState !== 'finished');
  const finish = () => {
    stop();
    done();
  };
  const look = () => {
    if (stopped) return; // a fade waited for settles also after the watch has ended
    const fades = fading();
    if (fades.length) Promise.allSettled(fades.map((fade) => fade.finished)).then(look);
    else finish();
  };
  const onEnd = () => {
    if (!fading().length) finish(); // an end that is not this fade's (a child's, an earlier one's) finds the fade still running
  };
  node.addEventListener('transitionend', onEnd);
  const timer = setTimeout(look, first);
  return stop;
}

/** The fades and glides under way on `node`. Read off the document, so that a watch's own looks at a node stay the only ones on it. */
const fadesOf = (node) => document.getAnimations().filter((a) => a.effect?.target === node && a.playState !== 'finished');

/** Calls `done` once nothing runs on `node`: at once, or when what runs there has ended or been cancelled. */
function whenStill(node, done) {
  const fades = fadesOf(node);
  if (fades.length) Promise.allSettled(fades.map((fade) => fade.finished)).then(() => whenStill(node, done));
  else done();
}

/** Takes a change's classes off `layers` with no transition: each is at its resting look at once. */
function rest(layers) {
  if (!layers.some((layer) => CHANGE_CLASSES.some((name) => layer.classList.contains(name)))) return;
  layers.forEach((layer) => layer.classList.add('still'));
  layers.forEach((layer) => layer.classList.remove(...CHANGE_CLASSES));
  layers.forEach((layer) => void getComputedStyle(layer).opacity);
  layers.forEach((layer) => layer.classList.remove('still'));
}

/** The frame image an id names under `s`, with what is known about it before it loads; `src` '' is no frame. */
function frameSpec(id, s) {
  const custom = id === CUSTOM_FRAME_ID;
  const builtIn = custom ? null : findFrame(id);
  const src = custom ? s.customFrameUrl : (builtIn?.src ?? findFrame('marquee').src); // an unknown id shows the marquee's image, without its declared window
  return { src, window: builtIn?.window ?? null, entry: custom ? null : (FRAMES.find((f) => f.src === src) ?? null) };
}

/** A local calendar day of `date`, as text. It reads only the date passed in: never the clock. */
const dayOf = (date) => date?.toDateString();

export function createDisplay(root = document, { log = console } = {}) {
  const el = {
    stage: root.getElementById('stage'),
    box: root.getElementById('poster-box'),
    layers: [root.getElementById('poster-a'), root.getElementById('poster-b')],
    frame: root.getElementById('frame'),
    caption: root.getElementById('caption'),
    title: root.getElementById('title-card'),
    backdrop: root.getElementById('fill-backdrop'),
    canvases: [root.getElementById('fill-a'), root.getElementById('fill-b')], // one per poster layer: they cross-fade together
    gap: root.getElementById('gap-fill'),
    gapCanvases: [root.getElementById('gap-a'), root.getElementById('gap-b')], // the gap fill's pair, cross-fading with the poster layers
    artCanvases: [root.getElementById('gap-art-a'), root.getElementById('gap-art-b')], // the backdrop art's pair, one over each gap canvas: the art fades in over the blur, and leaves with its poster's slot
    info: root.getElementById('info-panel'),
    infoTitle: root.getElementById('info-title'),
    infoMeta: root.getElementById('info-meta'),
    infoSummary: root.getElementById('info-summary'),
    progress: root.getElementById('progress'),
    playerLabel: root.getElementById('player-label'),
  };
  let settings = null;
  let nowPlaying = null; // { session, at }: what setNowPlaying last drew, so a settings change can redraw it
  // The frame on screen. `src` null: none has been put on yet (so "no frame", '', is still to be applied).
  let frame = { src: null, window: NO_FRAME.window, aspect: POSTER_ASPECT, entry: null };
  let named = null; // the frame `frameInForce` named at the last `ctx`; only that one is put on once it has decoded
  let date = null; // the one that came with the last apply() or checkFrame()
  let session = null; // the session of the poster on screen, for `ctx`
  let pending = null; // the show() that is waiting, so the end of a session reaches it too
  let geometry = null; // { stage, window, poster } of the last layout, in stage pixels before rotation
  // The change of poster whose transition is under way, or null: { style, ms, easing, inLayer, outLayer (null: no poster left), watched, done }.
  let running = null;
  let cutting = false; // in the task of a cut, whose length counts as 0 (W1)
  let lastStyle = null; // the style of the change before, for `random`
  let stepDue = false; // a pixel-shift step that fell due during a transition (R9)
  let showRun = 0; // the latest show(); an earlier one still waiting is replaced
  const layoutFns = [];
  const complained = new WeakSet(); // overlay functions that threw: one log line each
  const loads = new Map(); // src -> the load under way
  const failures = new Map(); // src -> when it last failed (performance.now())
  let loggedSrc = null; // the failed frame that has had its log line
  let front = 0;
  const objectUrls = new WeakMap();
  // The watch that takes each outgoing layer's image away, and ends a transition. A draw that takes the layer back ends it: removing src before a load
  // finishes leaves decode() pending forever, which stalled rotation, and a watch left on a layer that fades again never ends (D245).
  const imageWatches = new WeakMap(); // layer -> stop
  let shiftStep = 0;
  let shiftTimer = null;
  let shiftEveryMs = 0;
  let fill = 'none'; // the landscape fill in force: 'none' | 'blur' | 'info' (fillMode on a landscape screen)
  let infoRoom = false; // the empty side is wide enough for the info panel
  let gapHandBack = null; // stops the watch on a band's fade-out: while it is set the box is still transparent over the fading tint
  let fitSettings = ''; // the Poster fit and Gap fill of the last layout: a change of either refits the outgoing poster too
  let gapStyle = 'none'; // the gap fill in force: 'none' | 'blur' | 'matte' | 'backdrop' | 'crop' (the gapFill setting; the layer shows only while a band does)
  // Smart crop (R-FILL-3, D233): the detail of each poster, read once from a tiny sample and kept with the layer it was read for (its `src`), so each
  // poster has its own focus and no layout reads the image again. `null` profile: the sample could not be read, and the crop is about the centre.
  const crops = new WeakMap(); // layer -> { src, profile }
  let sampler = null; // the one small canvas the samples are drawn on
  const cropProfileOf = (layer) => {
    const held = crops.get(layer);
    if (held && held.src === layer.src) return held.profile;
    sampler ||= document.createElement('canvas');
    const profile = cropProfile(sampler, layer);
    crops.set(layer, { src: layer.src, profile });
    return profile;
  };
  // The backdrop art of the gap fill (R-FILL-3, D232). It belongs to ONE poster: `shownPoster` is the poster on screen (set in show(), cleared by
  // dropBackdrop() when it is blocked), `backdropHeld` the decoded art of that poster ({ img }), `backdropAsked` the poster it was last asked for, and `backdropFaded`
  // the poster whose art has faded in. Art is used only while its poster is the one on screen, so another title's is never drawn.
  let shownPoster = null;
  let backdropHeld = null; // { img }: the art of shownPoster
  let backdropAsked = null;
  let wantBackdrop = () => {}; // called with the poster whose backdrop is to be asked of its server (main.js)
  let infoText = false; // the poster on screen has a title for the panel to show
  let titleLogo = null; // { poster, url, failed }: the logo art of the poster on screen (R-ART-2), drawn by an <img> from a same-origin object URL; never inlined into the page
  const useLogo = (poster, blob) => {
    if (titleLogo) URL.revokeObjectURL(titleLogo.url);
    titleLogo = poster && blob instanceof Blob ? { poster, url: URL.createObjectURL(blob), failed: false } : null;
  };

  /** Runs the pixel-shift step timer while `pixelShift` is on, restarting it only when the interval changes. */
  function syncShiftTimer() {
    const every = settings?.pixelShift ? Math.max(1, settings.pixelShiftMinutes) * 60000 : 0;
    if (every === shiftEveryMs) return;
    clearInterval(shiftTimer);
    shiftTimer = null;
    shiftEveryMs = every;
    if (every) {
      shiftTimer = setInterval(() => {
        if (running) {
          stepDue = true; // one step, however many fall due, taken when the transition ends
          return;
        }
        shiftStep++;
        layout();
      }, every);
    }
  }

  /** The length for the bands and the watches: the setting, or 0 in the task of a cut. A transition under way keeps what it began with (R12). */
  const fadeMs = () => (cutting ? 0 : (settings?.crossfadeMs ?? 0));

  function syncFade() {
    const style = document.documentElement.style;
    style.setProperty('--fade-ms', `${fadeMs()}ms`);
    style.setProperty('--fade-easing', settings?.transitionEasing ?? 'ease');
  }

  const due = (src) => !failures.has(src) || performance.now() - failures.get(src) >= FRAME_RETRY_MS;

  /** Decodes a frame image, once however many wait for it. Rejects (an error already logged) when it fails or takes too long. */
  function load(spec) {
    const { src } = spec;
    if (loads.has(src)) return loads.get(src);
    const img = new Image();
    img.decoding = 'async';
    img.src = src;
    const loading = decodeWithin(img, DECODE_TIMEOUT_MS)
      .then(
        () => {
          failures.delete(src);
          if (loggedSrc === src) loggedSrc = null;
          return { src, window: spec.window || detectFromImage(img) || NO_FRAME.window, aspect: img.naturalWidth / img.naturalHeight };
        },
        () => {
          failures.set(src, performance.now());
          const error = Object.assign(new Error(`Could not load frame image "${src}".`), { logged: true });
          if (loggedSrc !== src) log.warn(error.message);
          loggedSrc = src;
          throw error;
        },
      )
      .finally(() => loads.delete(src));
    loads.set(src, loading);
    return loading;
  }

  function putFrame(loaded, entry) {
    frame = { ...loaded, entry };
    if (loaded.src) {
      el.frame.src = loaded.src;
      el.frame.hidden = false;
    } else {
      el.frame.hidden = true;
      el.frame.removeAttribute('src');
    }
  }
  const noFrame = { src: '', window: NO_FRAME.window, aspect: POSTER_ASPECT };

  /**
   * The frame `spec` names is the one wanted now: put it on as soon as it has decoded, if it is still the one named then. Returns the load
   * under way, or null when there is nothing to wait for. `again` (a change of settings, D250 6) tries a failed frame at once; the
   * once-a-second check and a draw wait FRAME_RETRY_MS.
   */
  function wantFrame(spec, again = false) {
    if (spec.src !== named && spec.src !== loggedSrc) loggedSrc = null; // another frame is named: the failed one gets a new line if it fails again
    named = spec.src;
    if (spec.src === frame.src) {
      frame.entry = spec.entry;
      return null;
    }
    if (!spec.src) {
      putFrame(noFrame, null);
      arrange();
      notify();
      return null;
    }
    if (!again && !due(spec.src)) return null;
    const waited = load(spec).then((loaded) => {
      if (named !== loaded.src || frame.src === loaded.src) return;
      putFrame(loaded, spec.entry);
      arrange();
      notify();
    });
    waited.catch(() => {}); // only apply() waits for it, and takes the rejection itself
    return waited;
  }

  /**
   * Gives every overlay its `ctx` in this task, then asks for the frame in force if it is not the one on screen. One overlay that throws
   * never keeps the poster or the others from theirs. Returns the load under way, or null. `again` is wantFrame's.
   */
  function notify(again = false) {
    if (!settings) return null;
    const poster = api.currentPoster;
    const spec = frameSpec(frameInForce(settings, { poster, session: poster ? session : null, date }), settings);
    if (spec.src === frame.src) frame.entry = spec.entry;
    const ctx = { poster, session: poster ? session : null, settings, date, frame: frame.entry, box: geometry, rotation: settings.rotation, moving: running !== null };
    for (const fn of layoutFns) {
      try {
        fn(ctx);
      } catch (err) {
        if (!complained.has(fn)) log.warn(`An overlay failed: ${err.message}`);
        complained.add(fn);
      }
    }
    return wantFrame(spec, again);
  }

  /** A change of the session of the poster on screen reaches the overlays in this task. Returns whether it was one. */
  function setSession(next) {
    if (JSON.stringify(next) === JSON.stringify(session)) return false;
    session = next;
    notify();
    return true;
  }

  /** The transition is over: the layers are at rest, and a step that fell due meanwhile is taken (R9). The caller gives the overlays their `ctx`. */
  function settle() {
    running = null;
    rest(el.layers);
    el.box.style.removeProperty('clip-path');
    if (stepDue) {
      stepDue = false;
      shiftStep++;
      arrange();
    }
  }

  /**
   * Watches `layer` (the outgoing one) for the end of its fade, then `inLayer` for the end of what still runs there, and calls `done`.
   * Returns the function that stops it.
   */
  function watchEnd(layer, inLayer, done) {
    let stopped = false;
    const stopFade = afterFade(layer, fadeMs() + 200, () => whenStill(inLayer, () => stopped || done()));
    return () => {
      stopped = true;
      stopFade();
    };
  }

  /** Takes the running transition of the posters to its end at once (R7). The bands and the art go on fading: a slot taken again is redrawn (D235 2). */
  function endRunning() {
    const change = running;
    if (!change) return;
    el.layers.forEach((layer) => fadesOf(layer).forEach((fade) => fade.finish()));
    imageWatches.get(change.watched)?.();
    if (change.done) change.done();
    else {
      settle(); // its drawing threw before it had a watch
      notify();
    }
  }

  function detectFromImage(img) {
    try {
      // Sample at reduced size: plenty of precision for percentages, much cheaper.
      const scale = Math.min(1, 600 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * scale));
      c.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, c.width, c.height);
      return detectWindow(ctx.getImageData(0, 0, c.width, c.height));
    } catch {
      return null; // cross-origin frame: canvas is tainted
    }
  }

  /** The gap fill of the poster on screen (after the style changed), drawn from its decoded layer; none when there is none to draw. */
  function drawFrontGap() {
    const img = el.layers[front];
    const style = img.classList.contains('active') ? gapStyle : 'none';
    // The blur needs the layout (its plan), so layoutGap draws it; it is never drawn from here, whole and ghost-making (D95).
    swapGapFill(el.gapCanvases, front, img, style === 'blur' ? 'none' : style);
  }

  /**
   * How `img` is drawn in the planned `box` of the window `win` under the settings: the box with a thin gap closed, the fit, and
   * the Smart crop focus (the object-position fraction, null when it is not in force). `known`: the image is there to be measured.
   */
  function posterShape(img, known, win, box) {
    let fit = settings.posterFit;
    let focus = null;
    const aspect = known ? img.naturalWidth / img.naturalHeight : POSTER_ASPECT;
    if (settings.gapFill === 'crop' && fit !== 'fill') {
      // Smart crop (D233 2): the poster covers the window, aligned to its focus. Fit "fill" (stretch) is left as it is.
      fit = 'cover';
      focus = known ? focusFor(cropProfileOf(img), win.width / win.height) : { x: 0.5, y: 0.5 };
    }
    return { aspect, focus, ...closeGap({ win, box, aspect, fit }) };
  }

  /** The poster going out keeps the fit it was shown with, until Poster fit or Gap fill changes: then it gets the new result for its own shape. */
  function refitOutgoing(win, box) {
    const img = el.layers[1 - front];
    const now = `${settings.posterFit} ${gapStyle}`;
    if (now === fitSettings) return;
    fitSettings = now;
    const { fit, focus } = gapStyle === 'none' ? { fit: settings.posterFit, focus: null } : posterShape(img, img.naturalWidth > 0, win, box);
    img.style.setProperty('--poster-fit', fit);
    if (focus) img.style.objectPosition = `${focus.x * 100}% ${focus.y * 100}%`;
  }

  /**
   * Fits the poster box to the frame window and shows the gap fill in the bands the poster leaves (D67). A gap under 4 px is
   * closed, never filled: a contained poster grows evenly about its centre until it meets the window, and is cropped a few pixels
   * only when the box's own bands are under 4 px. Returns the box to use.
   * With gapFill off nothing changes: the box is the one posterBox gave and the gap layer stays hidden.
   */
  function layoutGap(stageW, stageH, box) {
    const want = ['blur', 'matte', 'backdrop', 'crop'].includes(settings.gapFill) ? settings.gapFill : 'none';
    let fit = settings.posterFit;
    let focus = null; // Smart crop: where the poster is aligned in its box (the object-position fraction), null when it is not in force
    let out = box;
    let open = false;
    const was = gapStyle;
    gapStyle = want;
    let plan = null;
    const kind = want === 'backdrop' || want === 'crop' ? 'blur' : want; // what is drawn in the gap canvas: the backdrop style keeps the blur under its art, which has a layer of its own; Smart crop's bands are the blur
    let art = false;
    if (want !== 'none') {
      const win = posterBox({ stageW, stageH, win: frame.window });
      const img = el.layers[front];
      const known = img.classList.contains('active') && img.naturalWidth > 0;
      const shape = posterShape(img, known, win, box);
      const { aspect } = shape;
      ({ box: out, fit, focus } = shape);
      open = gapLayerOpen(want, gapBands({ win, box: out, aspect, fit }));
      art = gapFillKind({ style: want, poster: shownPoster, loaded: backdropHeld !== null }) === 'backdrop';
      if (wantsBackdrop({ style: want, poster: shownPoster, open }) && backdropAsked !== shownPoster) {
        backdropAsked = shownPoster; // one request per shown poster, made only while a band shows
        wantBackdrop(shownPoster); // main.js fetchBackdrop: async, and it never throws
      }
      Object.assign(el.gap.style, { left: `${win.left}px`, top: `${win.top}px`, width: `${win.width}px`, height: `${win.height}px` });
      // The blurred copy continues the poster: the poster sits on its tile and the poster's edge rows and columns are stretched
      // out to the window, so a wide band shows no inner detail of the poster (D95). Drawn again here, as the layout decides it.
      plan = kind === 'blur' && known ? blurPlan({ win, shown: imageRect({ box: out, aspect, fit }), imageAspect: aspect, fit, ...(focus ? { focus } : {}) }) : null;
      if (plan) {
        swapGapFill(el.gapCanvases, front, img, 'blur', plan);
        Object.assign(el.gapCanvases[front].style, { left: `${plan.rect.left}px`, top: `${plan.rect.top}px`, width: `${plan.rect.width}px`, height: `${plan.rect.height}px` });
      } else {
        // The matte (one pixel) and a blur with no plan cover the whole window: a rectangle left over from an earlier blur would
        // leave part of the bands black after a resize (D89: the matte is unchanged).
        Object.assign(el.gapCanvases[front].style, { left: '0px', top: '0px', width: `${win.width}px`, height: `${win.height}px` });
      }
      // The art has its own canvas over this slot's blur, which stays drawn underneath. The art covers the whole window, at most 256 px on
      // its longer side, stretched by CSS. Marking it active starts a CSS opacity fade from 0 over the blur (never from black); a redraw of
      // art already active starts nothing. A style change or a poster without art takes it away.
      const layer = el.artCanvases[front];
      if (art && drawGapFill(layer, backdropHeld.img, 'backdrop', { width: win.width, height: win.height })) {
        Object.assign(layer.style, { left: '0px', top: '0px', width: `${win.width}px`, height: `${win.height}px` });
        layer.classList.add('active');
      } else {
        layer.classList.remove('active');
      }
    }
    if (want === 'none') el.artCanvases.forEach((canvas) => canvas.classList.remove('active')); // the style is off: no art stays current
    // A change of style redraws the matte or clears the canvas. A blur drawn from its plan above is not touched again: it would be
    // cleared and drawn once more (or left cleared) for the want of the plan that only this function has (D95).
    if (want !== was && !plan) drawFrontGap();
    // The layer stays in the page while the style is on; its tint fades with the poster (css/app.css), so a poster with no band
    // fades it out and one with a band fades it in, instead of either switching at once. Its black window stays opaque to the
    // end of the fade, and the poster box stays transparent over it, so nothing behind the window (the landscape backdrop) shows.
    el.gap.classList.toggle('open', open);
    if (want !== 'none') el.gap.hidden = false;
    // No band now (a poster with none, or the style turned off): the tint fades out first, and the box stays transparent over the
    // layer until that fade ends, so the dim band does not snap to black. Then the box takes its black back, and the layer
    // goes too when the style is off. A later layout leaves the watch as it is (its time counts from the change); a band cancels it.
    if (!open && (want !== 'none' ? el.box.classList.contains('gap-open') : !el.gap.hidden)) {
      const fade = fadeMs();
      gapHandBack ||= afterFade(el.gap.firstElementChild, fade + 500, () => {
        gapHandBack = null;
        if (gapStyle === 'none') el.gap.hidden = true;
        el.box.classList.remove('gap-open');
      });
    } else {
      gapHandBack?.();
      gapHandBack = null;
      if (open) el.box.classList.add('gap-open');
    }
    return { box: out, fit, focus };
  }

  /** The backdrop of the poster on screen, drawn from its (already decoded) layer; nothing shows when there is none to draw. */
  function drawFrontBackdrop() {
    const img = el.layers[front];
    swapBackdrop(el.canvases, front, img, img.classList.contains('active'));
  }

  /** Forgets the backdrop art and what it was asked for: the poster it belonged to is no longer on screen. The canvases are emptied only when art was drawn. */
  function forgetBackdrop() {
    const drawn = backdropHeld !== null;
    shownPoster = null;
    backdropHeld = null;
    backdropAsked = null;
    if (!drawn) return;
    [...el.gapCanvases, ...el.artCanvases].forEach((canvas) => { // the art's layers and the blur beneath: a blocked poster keeps nothing
      canvas.classList.remove('active');
      canvas.width = 1; // clears what was drawn
    });
  }

  /**
   * Cuts a backdrop canvas with its poster layer. main.js hides a poster that is fading out and no longer allowed with
   * `.cut` (K20, C7M1); the canvas of the same index gets `.cut` in the same task (a mutation observer's microtask), so
   * a blurred copy of the title the limit just disallowed does not finish its fade.
   */
  function mirrorCut() {
    el.layers.forEach((layer, i) => {
      const cut = layer.classList.contains('cut');
      el.canvases[i].classList.toggle('cut', cut);
      el.gapCanvases[i].classList.toggle('cut', cut); // the gap fill is a copy of the poster too
      el.artCanvases[i].classList.toggle('cut', cut); // and so is its art
    });
  }
  if (typeof MutationObserver === 'function') {
    const watcher = new MutationObserver(mirrorCut);
    el.layers.forEach((layer) => watcher.observe(layer, { attributes: true, attributeFilter: ['class'] }));
  }

  function syncInfoVisibility() {
    el.info.hidden = !(fill === 'info' && infoRoom && infoText);
  }

  /**
   * Lets the synopsis take the lines left under the title and the facts, so a long one ends in an ellipsis inside the box
   * instead of running off its bottom. Measured, so it runs only while the panel shows (on a change of box or text).
   */
  function fitInfoSummary() {
    const summary = el.infoSummary;
    summary.style.removeProperty('--info-lines');
    if (el.info.hidden || summary.hidden) return;
    const lineHeight = parseFloat(getComputedStyle(summary).lineHeight);
    if (!(lineHeight > 0)) return;
    const parts = [el.infoTitle, el.infoMeta].filter((part) => !part.hidden);
    const gap = parseFloat(getComputedStyle(el.infoTitle.parentElement).rowGap) || 0;
    const used = parts.reduce((sum, part) => sum + part.offsetHeight, 0) + parts.length * gap;
    summary.style.setProperty('--info-lines', String(Math.max(1, Math.floor((el.info.clientHeight - used) / lineHeight))));
  }

  /**
   * Places the landscape fill (stage pixels; the stage's rotation and pixel shift carry it) and shows the one that applies.
   * `posterRight` is where the visible poster ends, in stage pixels: the info panel starts after it.
   */
  function layoutFill(stageW, stageH, screenW, screenH, posterRight) {
    const mode = fillState({ mode: settings.fillMode, w: window.innerWidth, h: window.innerHeight, rotation: settings.rotation });
    const was = fill;
    fill = mode;
    el.backdrop.hidden = mode !== 'blur';
    // Room for the pixel-shift glide, so an edge of the screen is never bare and the panel never slides off it.
    const margin = settings.pixelShift ? Math.ceil(SHIFT_MARGIN * Math.max(screenW, screenH)) + 2 : 0;
    if (mode === 'blur') {
      const b = backdropBox({ stageW, stageH, screenW, screenH, margin });
      Object.assign(el.backdrop.style, { left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px` });
      if (was !== 'blur') drawFrontBackdrop();
    }
    if (mode === 'info') {
      const b = infoBox({ stageW, stageH, screenW, screenH, posterRight, margin });
      Object.assign(el.info.style, { left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px` });
      el.info.style.setProperty('--info-title-size', `${infoTitleSize(screenW, screenH)}px`);
      infoRoom = b.width > 0;
    }
    syncInfoVisibility();
    fitInfoSummary();
  }

  /** Sizes and places everything for the frame on screen and the settings; tells nobody. */
  function arrange() {
    if (!settings) return null;
    const { width, height } = stageSize({
      viewportW: window.innerWidth,
      viewportH: window.innerHeight,
      aspect: frame.aspect,
      rotation: settings.rotation,
      margin: settings.pixelShift ? SHIFT_MARGIN : 0,
    });
    el.stage.style.width = `${width}px`;
    el.stage.style.height = `${height}px`;
    const sideways = settings.rotation === 90 || settings.rotation === 270;
    if (settings.pixelShift) {
      // Room left on the tighter axis, in screen pixels (the stage is rotated into place by CSS).
      const room = shiftRoom({ viewportW: window.innerWidth, viewportH: window.innerHeight, stageW: width, stageH: height, rotation: settings.rotation });
      const { x, y } = shiftOffset(shiftStep, room);
      el.stage.style.translate = `${x}px ${y}px`;
    } else {
      el.stage.style.removeProperty('translate');
    }
    el.stage.style.setProperty('--rotation', `${settings.rotation}deg`);

    // The UI shell follows the stage unless rotateUi is off (OS-level rotation). --vw/--vh are the
    // screen's size as the viewer sees it, used by the controls, toast and top-layer dialogs.
    const uiRotation = settings.rotateUi === false ? 0 : settings.rotation;
    const uiSideways = uiRotation === 90 || uiRotation === 270;
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--ui-rotation', `${uiRotation}deg`);
    rootStyle.setProperty('--vw', `${uiSideways ? window.innerHeight : window.innerWidth}px`);
    rootStyle.setProperty('--vh', `${uiSideways ? window.innerWidth : window.innerHeight}px`);

    const planned = posterBox({
      stageW: width,
      stageH: height,
      win: frame.window,
      scale: settings.posterScale,
      offsetX: settings.posterOffsetX,
      offsetY: settings.posterOffsetY,
    });
    const { box, fit, focus } = layoutGap(width, height, planned);
    Object.assign(el.box.style, {
      left: `${box.left}px`,
      top: `${box.top}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
    });
    el.box.style.setProperty('--poster-fit', fit);
    // While a poster moves or is scaled, nothing of it shows outside the frame's window (R15); at rest the box shows what it did.
    if (running && MOVING_STYLES.includes(running.style)) {
      const win = posterBox({ stageW: width, stageH: height, win: frame.window });
      const past = (length) => `${Math.max(0, length)}px`;
      el.box.style.clipPath = `inset(${past(win.top - box.top)} ${past(box.left + box.width - win.left - win.width)} ${past(box.top + box.height - win.top - win.height)} ${past(win.left - box.left)})`;
    } else {
      el.box.style.removeProperty('clip-path');
    }
    el.layers[front].style.setProperty('--poster-fit', fit); // a layer's own wins over its box's, so the poster going out keeps its own
    // Smart crop aligns the poster on screen to its own focus; the poster fading out keeps the one it was shown with. Off, both are back at the centre.
    if (focus) el.layers[front].style.objectPosition = `${focus.x * 100}% ${focus.y * 100}%`;
    else el.layers.forEach((layer) => layer.style.removeProperty('object-position'));
    refitOutgoing(posterBox({ stageW: width, stageH: height, win: frame.window }), planned);
    syncFade();
    layoutFill(width, height, sideways ? window.innerHeight : window.innerWidth, sideways ? window.innerWidth : window.innerHeight, visibleRight({ stageW: width, box }));
    const rect = ({ left, top, width: w, height: h }) => ({ x: left, y: top, w, h });
    geometry = { stage: { w: width, h: height }, window: rect(posterBox({ stageW: width, stageH: height, win: frame.window })), poster: rect(box) };
    return box;
  }

  /** A layout, and the overlays' `ctx` at its end. */
  function layout() {
    const box = arrange();
    notify();
    return box;
  }

  function drawNowPlaying(session, elapsed) {
    const bar = el.progress;
    const showBar = Boolean(settings?.showProgress && session && session.duration > 0);
    bar.hidden = !showBar;
    bar.style.transition = 'none';
    if (showBar) {
      const playing = session.playerState === 'playing'; // paused and buffering sit still
      const offset = Math.min(session.duration, session.viewOffset + (playing ? elapsed : 0));
      bar.style.transform = `scaleX(${offset / session.duration})`;
      if (playing && offset < session.duration) {
        void bar.offsetWidth; // commit the start position, so the transition begins from it
        bar.style.transition = `transform ${session.duration - offset}ms linear`;
        bar.style.transform = 'scaleX(1)';
      }
    } else {
      bar.style.transform = 'scaleX(0)';
    }
    const label = settings?.showPlayer && session?.playerTitle ? `Playing in ${session.playerTitle}` : '';
    el.playerLabel.hidden = !label;
    el.playerLabel.textContent = label;
  }

  const api = {
    /**
     * Sets the brightness filter on the frame or the whole stage and clears it on the other. Never the poster
     * layers or #poster-box. No transition or animation: callers change it once a minute.
     */
    setBrightness(level, target) {
      const value = level < 1 ? `brightness(${level})` : '';
      const stage = target === 'stage';
      el.stage.style.filter = stage ? value : '';
      // The caption is drawn on the frame, so it carries the frame's filter (the stage's reaches it by itself).
      for (const node of [el.frame, el.caption]) node.style.filter = stage ? '' : value;
    },
    /**
     * Takes `s`, the settings in force at `when`. The layout, the title card and the overlays have it in this task; a frame it names that
     * is not on screen comes when it has decoded. Rejects when that frame cannot be loaded (the frame on screen stays).
     */
    async apply(s, when = date) {
      const barOrLabelChanged = settings && (settings.showProgress !== s.showProgress || settings.showPlayer !== s.showPlayer);
      settings = s;
      date = when;
      syncShiftTimer();
      // The bar and the label follow their settings at once, a live preview included; the poster on screen is unchanged.
      if (barOrLabelChanged) this.redrawNowPlaying();
      // Before the first frame has come there is nothing to lay out: a layout in the whole stage first would change how the first poster's bands fade in.
      if (frame.src !== null) arrange();
      this.setTitle(this.currentPoster);
      try {
        await notify(true);
      } catch (err) {
        if (frame.src === null) {
          // No frame to keep: the stage is laid out without one.
          putFrame(noFrame, null);
          arrange();
          notify();
        }
        throw err;
      }
    },

    /**
     * `fn(ctx)` runs at the end of every layout, after a change of poster, session or settings, when the player label or the progress bar
     * appears or goes, when a frame has come on, on a new day and when a transition has ended. `ctx.box` is null only before the first layout.
     */
    onLayout(fn) {
      layoutFns.push(fn);
    },

    /** Called once a second: works out the frame and the `ctx` again on a new local day, or when a frame that failed is due to be tried again. */
    checkFrame(when) {
      const newDay = dayOf(when) !== dayOf(date);
      date = when;
      if (newDay || (named && failures.has(named) && !loads.has(named) && due(named))) notify();
    },

    /** The session of the poster on screen is over (C14). The progress bar and the player label stay with setNowPlaying. */
    endSession() {
      if (pending) pending.session = null;
      setSession(null);
    },

    /** The poster on screen was taken off (the limit or the selection): the overlays have `poster: null` in this task. */
    dropPoster() {
      this.currentPoster = null;
      session = null;
      if (running) settle();
      notify();
    },

    layout,

    /** main.js gives the function that fetches a poster's backdrop; layout calls it once for a poster whose gap layer shows a band. */
    onBackdropWanted(fn) {
      wantBackdrop = typeof fn === 'function' ? fn : () => {};
    },

    /**
     * The backdrop art of `poster` (a Blob), arriving after the draw. It replaces the blur of
     * that poster at once (D232 1); a poster that is no longer the one on screen (the next one came up, or it was blocked) drops it. Nothing or an
     * image that cannot be decoded leaves the blur. Never throws. Resolves whether it was drawn.
     */
    async setBackdrop(poster, source) {
      if (!(source instanceof Blob)) return false;
      const img = new Image(); // never put in the page
      const url = URL.createObjectURL(source);
      try {
        img.src = url;
        await decodeWithin(img, DECODE_TIMEOUT_MS);
      } catch {
        return false;
      } finally {
        URL.revokeObjectURL(url);
      }
      if (poster !== shownPoster) return false; // the next poster came up, or this one was blocked, while the art loaded
      backdropHeld = { img };
      layout();
      return true;
    },

    /** The poster on screen was taken off (the limit or the selection blocked it): its backdrop goes with it, at once. */
    dropBackdrop: forgetBackdrop,

    /** Current poster box size in CSS pixels (used to request a right-sized image). */
    posterSize() {
      const b = layout();
      return b ? { width: b.width, height: b.height } : { width: 600, height: 900 };
    },

    currentPoster: null,

    /**
     * Shows an image (Blob or URL) with the chosen transition. `session` is the session that belongs to the poster, or null. The frame the
     * poster names is decoded first, and frame and poster change in one task; `allowed()` is asked in that task, after every wait. A
     * transition under way is taken to its end first, and a pixel-shift glide is waited for (at most GLIDE_WAIT_MS). Resolves
     * `'shown'`, `'refused'` (`allowed()` said no: the poster is not put on) or `'replaced'` (a later call took its place while it
     * waited). Rejects when the image cannot be decoded.
     */
    async show(poster, image, { logo, session: own = null, allowed } = {}) {
      const run = ++showRun;
      const mine = (pending = { session: own });
      const next = el.layers[1 - front];
      const prev = el.layers[front];
      const url = image instanceof Blob ? URL.createObjectURL(image) : image;
      const release = () => {
        if (image instanceof Blob) URL.revokeObjectURL(url);
      };
      const alt = poster.title ? `Poster: ${poster.title}` : 'Poster';
      const replaced = () => {
        release();
        return 'replaced';
      };
      /** Decodes `img`; 'replaced' when a later call came meanwhile, else true. Throws when it cannot be decoded. */
      const decode = async (img) => {
        try {
          await decodeWithin(img, DECODE_TIMEOUT_MS);
        } catch {
          release();
          if (run !== showRun) return 'replaced'; // a later call took this layer, which ends this decode
          throw new Error('Poster image could not be decoded.');
        }
        return run === showRun ? true : replaced();
      };
      /**
       * Gives the layer the new picture. A waiting poster is never painted (D250 1): the layer is out of sight, with no fade, from here to the
       * task of the change, so its image is not seen whether the layer was still fading out or not. `waiting` comes off only there.
       */
      const take = () => {
        imageWatches.get(next)?.(); // from here no earlier draw's cleanup may clear this layer
        next.classList.add('waiting');
        next.classList.remove(...CHANGE_CLASSES);
        void getComputedStyle(next).opacity; // the style is worked out now: an image ready before the next style pass still fades in from 0 (D251 2)
        // The change whose watch was on this layer goes on for the poster still coming in: that one is watched instead.
        if (running?.watched === next) {
          running.watched = running.inLayer;
          imageWatches.set(running.inLayer, watchEnd(running.inLayer, running.inLayer, running.done));
        }
        const stale = objectUrls.get(next); // its earlier draw's cleanup will now skip it, so release here
        if (stale) {
          URL.revokeObjectURL(stale);
          objectUrls.delete(next);
        }
        next.src = url;
        next.alt = '';
      };
      /** The layer has the refused picture and is not on screen: it loses it again. */
      const refuse = () => {
        release();
        next.removeAttribute('src');
        return 'refused';
      };
      let ready = null; // { src, window, aspect } to put on with the poster
      let readyEntry = null;
      const specNow = () => frameSpec(frameInForce(settings, { poster, session: mine.session, date }), settings);

      // The layer this poster will use is still leaving (R16): the picture is loaded outside the page, and the leaving poster keeps its own
      // and its transition. A poster that is refused or cannot be decoded before the layer is taken disturbs nothing.
      if (running?.outLayer === next) {
        const outside = new Image();
        outside.alt = alt;
        outside.src = url;
        if ((await decode(outside)) !== true) return 'replaced';
        if (allowed && !allowed()) {
          release();
          return 'refused';
        }
        // With a frame still to load, the leaving poster goes now and the incoming one fades on until the frame is there (D250 1, Q15).
        // With none to load (none named, or one that failed too recently to be tried), the running transition ends first (R16).
        const { src } = specNow();
        if (src === frame.src || !src || !due(src)) endRunning();
      }
      take();
      if ((await decode(next)) !== true) return 'replaced';

      // The frame this poster names, decoded before anything changes (a frame that cannot be loaded leaves the one on screen), then the end of
      // the running transition (R7), then the end of a glide (R10). Each wait may change what comes before it, so it starts again.
      let patience = null;
      let gaveUp = false;
      for (;;) {
        if (settings) {
          const spec = specNow();
          readyEntry = spec.entry;
          if (spec.src === frame.src) ready = null;
          else if (!spec.src) ready = noFrame;
          else if (ready?.src !== spec.src) {
            ready = null;
            if (due(spec.src)) {
              try {
                ready = await load(spec);
              } catch {
                // logged by load()
              }
              if (run !== showRun) return replaced();
              if (ready) continue; // is it still the one named?
            }
          }
        }
        // A transition is ended only for a poster that is then put on: one refused here leaves it running (R16).
        if (running) {
          if (allowed && !allowed()) return refuse();
          endRunning();
          continue;
        }
        const glides = gaveUp ? [] : fadesOf(el.stage).filter((a) => a.transitionProperty === 'translate');
        if (!glides.length) break;
        patience ||= new Promise((resolve) => setTimeout(() => {
          gaveUp = true;
          resolve();
        }, GLIDE_WAIT_MS));
        await Promise.race([Promise.allSettled(glides.map((a) => a.finished)), patience]);
        if (run !== showRun) return replaced();
      }
      // Nothing may be awaited from here to the change: what is allowed now is what is put on screen.
      if (allowed && !allowed()) return refuse();
      if (ready) putFrame(ready, readyEntry);
      if (image instanceof Blob) objectUrls.set(next, url);
      if (settings?.gapFill === 'crop') cropProfileOf(next); // the focus is worked out before the poster shows, so it never moves after it appears (D233 4)
      const hadPrev = prev.classList.contains('active');
      next.alt = alt;
      const change = transitionFor(settings, { reducedMotion: Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches), last: lastStyle });
      lastStyle = change.style;
      cutting = change.style === 'cut';
      running = change.ms > 0 ? { ...change, inLayer: next, outLayer: hadPrev ? prev : null, watched: null, done: null } : null;
      syncFade();
      const styled = running !== null && change.style !== 'crossfade';
      if (styled) {
        const [x, y] = MOVES[change.direction] ?? MOVES.left;
        el.box.style.setProperty('--tr-x', x);
        el.box.style.setProperty('--tr-y', y);
        next.classList.add(`from-${change.style}`);
        void getComputedStyle(next).transform; // its start is worked out while it has no transition
        next.classList.add('tr-in', `tr-${change.style}`);
        if (hadPrev) prev.classList.add('tr-out', `tr-${change.style}`);
      }
      next.classList.replace('waiting', 'active'); // one change of the layer's class: it was waiting, now it is on
      if (styled) next.classList.remove(`from-${change.style}`); // only then: to remove an absent class is a write of the attribute all the same
      prev.classList.remove('active');
      // A new poster starts with no art, asked for or drawn: what was held belonged to the poster before (setBackdrop only holds art for the poster on screen).
      shownPoster = poster;
      backdropHeld = null;
      backdropAsked = null;
      // The art of the poster before leaves with its slot: its layer loses `active` in this task and fades out with the poster (no snap, no clear until it is drawn again).
      el.artCanvases.forEach((canvas) => canvas.classList.remove('active'));
      // The slot taking this poster may still hold the art of the poster two back (a second change inside one cross-fade): empty it at once, so no title's art is drawn for another.
      const incomingArt = el.artCanvases[1 - front];
      incomingArt.width = 1;
      incomingArt.height = 1;
      // The backdrop changes in the same task as the poster, through the same transition, so the two stay in step.
      swapBackdrop(el.canvases, 1 - front, next, fill === 'blur');
      // and the gap fill, through the same transition: the matte now, the blur by arrange() just below, which knows where it goes
      swapGapFill(el.gapCanvases, 1 - front, next, gapStyle === 'blur' ? 'none' : gapStyle);
      front = 1 - front;
      this.currentPoster = poster;
      session = mine.session;
      arrange(); // this poster's shape decides which bands it leaves
      this.setTitle(poster, logo ?? null);
      notify();

      // The outgoing image goes when its own fade has ended, not at a time (a slow device may still be fading it), and the transition is over
      // when nothing runs on the incoming layer either. One watch does both.
      const old = objectUrls.get(prev);
      const mineNow = running;
      const done = () => {
        if (old && objectUrls.get(prev) === old) {
          URL.revokeObjectURL(old);
          objectUrls.delete(prev);
          prev.removeAttribute('src');
        }
        if (mineNow && running === mineNow) {
          settle();
          notify();
        }
      };
      if (old || mineNow) {
        const watched = old || hadPrev ? prev : next;
        if (mineNow) Object.assign(mineNow, { watched, done });
        imageWatches.set(watched, watchEnd(watched, next, done));
      }
      void getComputedStyle(next).opacity; // worked out while a cut's length is still 0, or a layout before the next style pass would fade it
      cutting = false;
      return 'shown';
    },

    /**
     * The logo art of the poster on screen (a Blob), or none (null), arriving after the draw (Title as logo turned on while a poster shows). Another poster's is dropped.
     */
    setLogo(poster, blob) {
      if (!poster || poster !== this.currentPoster) return;
      useLogo(poster, blob);
      this.setTitle(poster);
    },

    /** Is a logo held for this poster (so the title card needs no request for one)? */
    hasLogo(poster) {
      return Boolean(poster && titleLogo && titleLogo.poster === poster && !titleLogo.failed);
    },

    /**
     * The overlay slot: the 2.0.0 title line when `showTitle`, and "rating · runtime · year" when `showMeta`.
     * With `titleLogo` on and a logo for this poster the title line is its logo art, an `<img>` whose `alt` is the title (R-ART-2); with none, or when the logo cannot be drawn, it is text.
     * `logo` (a Blob or null) is the poster's logo when the poster is being drawn; left out, what is held stays. It also fills the landscape info panel
     * (title, the same meta line, the trimmed summary) from the same poster.
     */
    setTitle(poster, logo) {
      if (logo !== undefined) useLogo(poster, logo);
      else if (titleLogo && titleLogo.poster !== poster) useLogo(null, null);
      const info = infoParts(poster, formatRuntime);
      el.infoTitle.textContent = info.title;
      el.infoMeta.textContent = info.meta;
      el.infoMeta.hidden = !info.meta;
      el.infoSummary.textContent = info.summary;
      el.infoSummary.hidden = !info.summary;
      infoText = Boolean(info.title);
      syncInfoVisibility();
      fitInfoSummary();
      const lines = [];
      if (settings?.showTitle && poster?.title) {
        const text = [poster.title, poster.year && `(${poster.year})`].filter(Boolean).join(' ');
        lines.push(settings.titleLogo && titleLogo?.poster === poster && !titleLogo.failed ? { logo: titleLogo, alt: poster.title } : text);
      }
      if (settings?.showMeta && poster) {
        const meta = [poster.contentRating, formatRuntime(poster.duration), poster.year].filter(Boolean).join(' · ');
        if (meta) lines.push(meta);
      }
      el.title.hidden = !lines.length;
      el.title.replaceChildren(
        ...lines.map((text) => {
          const line = document.createElement('div');
          if (typeof text === 'string') {
            line.textContent = text;
            return line;
          }
          // The logo takes the title line's place: the line keeps a box of its own height and the image fits inside it, so it never overflows the line (css/app.css).
          const mark = document.createElement('img');
          mark.className = 'title-logo';
          mark.alt = text.alt;
          mark.decoding = 'async';
          mark.addEventListener('error', () => {
            if (titleLogo !== text.logo) return;
            titleLogo.failed = true; // a logo that will not draw leaves the title as text
            this.setTitle(poster);
          });
          mark.src = text.logo.url;
          line.className = 'title-logo-line';
          line.append(mark);
          return line;
        }),
      );
    },

    /**
     * The playback progress bar and the optional player label for the session on screen (null: neither).
     * The bar is set to where the session is (`viewOffset` of `duration`) and then given ONE linear transition to
     * the end lasting the remaining time, so it advances between polls with no timer; only a `playing` session moves (paused and buffering sit still).
     * The next poll sets it again, which is where a jump shows (Plex reports `viewOffset` every ~10 s).
     */
    setNowPlaying(current) {
      nowPlaying = current ? { session: current, at: Date.now() } : null;
      const was = [el.progress.hidden, el.playerLabel.hidden];
      drawNowPlaying(current, 0);
      // An overlay works from where the label and the bar are now: one that appeared or went gives a `ctx`, after they are drawn (D250 4).
      if (!setSession(this.currentPoster ? current : null) && (el.progress.hidden !== was[0] || el.playerLabel.hidden !== was[1])) notify();
    },

    /** Draws the last session again under the current settings, moved on by the time since it was drawn while it plays. */
    redrawNowPlaying() {
      if (nowPlaying) drawNowPlaying(nowPlaying.session, Date.now() - nowPlaying.at);
    },
  };
  return api;
}
