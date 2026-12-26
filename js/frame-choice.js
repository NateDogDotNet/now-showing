// Which frame is in force (2.6). The display asks at the moments it gives its overlays their `ctx`, with the same date, and ahead of a change of
// poster for the frame to decode. The rotation by day or week is here (`frame-styles`); `marquee-captions` adds what is playing or coming.

import { CUSTOM_FRAME_ID, findFrame, FRAMES } from './frames.js';
import { isPlausibleClock } from './schedule.js';

const DAY_MS = 86_400_000;

/** The number of the local calendar day of `date`: the same for every time of that day, and one more the next day, clock changes or not. */
const dayNumber = (date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS;

/** The number of the week of `date`, weeks starting on Monday (day 0, 1970-01-01, was a Thursday). */
const weekNumber = (date) => Math.floor((dayNumber(date) + 3) / 7);

/** The frame of the day or week of `date` among the chosen ones, or null when rotation does not apply (off, nothing known chosen, no clock). */
function rotationFrame(settings, date) {
  const { frameRotation: mode, frameRotationFrames: chosen } = settings;
  if ((mode !== 'daily' && mode !== 'weekly') || !Array.isArray(chosen) || !isPlausibleClock(date)) return null;
  const list = FRAMES.filter((f) => chosen.includes(f.id)); // in the order of FRAMES
  if (!list.length) return null;
  return list[(mode === 'daily' ? dayNumber(date) : weekNumber(date)) % list.length].id;
}

/**
 * The frame id in force for `settings` (the settings in force). `ctx` is `{ poster, session, date }`. It never throws and never reads the clock:
 * a season's frame first, then a profile's, then the rotation's, else the chosen one. An id that does not exist gives the marquee.
 */
export function frameInForce(settings, ctx) {
  const id =
    settings?.seasonFrameId ||
    (settings?.profileName ? settings.frameId || 'marquee' : null) ||
    (settings ? rotationFrame(settings, ctx?.date) : null) ||
    (settings?.frameId ?? 'marquee');
  return id === CUSTOM_FRAME_ID || findFrame(id) ? id : 'marquee';
}
