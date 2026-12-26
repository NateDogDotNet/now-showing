// How a poster changes (2.6, R-TRANS-1): which style, how long, which easing and which way. display.js and css/transitions.css move the layers.

/** The styles a change can have; `random` chooses between those of `transitionMix`. */
const STYLES = ['crossfade', 'cut', 'fadeblack', 'slide', 'push', 'zoom'];

/** One of the chosen styles, with equal chances, never `last` twice running when there is another; `crossfade` for an empty mix. */
function draw(mix, last, random) {
  const chosen = (mix ?? []).filter((style) => STYLES.includes(style));
  const pool = chosen.length > 1 ? chosen.filter((style) => style !== last) : chosen;
  return pool[Math.floor(random() * pool.length)] ?? 'crossfade';
}

/**
 * `{ style, ms, easing, direction }` for the next change of poster; `ms` is how long the posters' change takes: 0 for a cut and under reduced motion,
 * where the style is `crossfade` (the posters change at once and the band still fades). `last` (the style before) and `random` are for `random`.
 */
export function transitionFor(settings, { reducedMotion = false, last = null, random = Math.random } = {}) {
  const chosen = settings?.transition === 'random' ? draw(settings.transitionMix, last, random) : (settings?.transition ?? 'crossfade');
  const length = Number(settings?.crossfadeMs) || 0;
  const style = reducedMotion ? 'crossfade' : length ? chosen : 'cut';
  const ms = reducedMotion || style === 'cut' ? 0 : length;
  return { style, ms, easing: settings?.transitionEasing ?? 'ease', direction: settings?.transitionDirection ?? 'left' };
}
