// Which frame is in force (2.6). The display asks at the moments it gives its overlays their `ctx`, with the same date, and ahead of a change of
// poster for the frame to decode. `frame-styles` (the rotation by day or week) and `marquee-captions` (what is playing or coming) fill this in.

/** The frame id in force for `settings` (the settings in force). `ctx` is `{ poster, session, date }`. It never throws. */
export function frameInForce(settings, { poster = null, session = null, date = null } = {}) {
  return settings?.frameId ?? 'marquee';
}
