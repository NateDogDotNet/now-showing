// How a poster changes (2.6, R-TRANS-1). `poster-transitions` fills this in: today every change is the cross-fade.

/**
 * `{ style, ms, easing, direction }` for the next change of poster; `ms` is how long the posters' change takes, 0 under reduced motion.
 * `last` (the style before) and `random` are for the `random` style; nothing reads them yet.
 */
export function transitionFor(settings, { reducedMotion = false, last = null, random = Math.random } = {}) {
  return { style: 'crossfade', ms: reducedMotion ? 0 : Number(settings?.crossfadeMs) || 0, easing: 'ease', direction: settings?.transitionDirection ?? 'left' };
}
