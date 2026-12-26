// Which frame is in force (2.6). The display asks at the moments it gives its overlays their `ctx`, with the same date, and ahead of a change of
// poster for the frame to decode. What is playing or coming comes first (by the caption's own rule), then the season, the profile and the rotation.

import { CUSTOM_FRAME_ID, findFrame, FRAMES } from './frames.js';
import { occasionOf as occasionOfPoster } from './on-this-day.js';
import { isPlausibleClock } from './schedule.js';

const DAY_MS = 86_400_000;
/** A TMDB title's key: TMDB says when a title is released, never when it was added (M10). */
const TMDB_KEY = /^(movie|tv):[0-9]+$/;

const two = (n) => String(n).padStart(2, '0');
/** The local calendar day of `date` as `YYYY-MM-DD`, the form of `releaseDate`. */
const localDay = (date) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;

// The caption's rule (R-CAP-1). It lives here because the frame follows it too, and js/captions.js takes it from here.

/** Rows M3 and M4: released later than today, or added less than `comingSoonDays` days before now. */
function comingSoon(poster, settings, date) {
  if (typeof poster.releaseDate === 'string' && poster.releaseDate > localDay(date)) return true;
  const days = settings?.comingSoonDays;
  if (!(days > 0) || !Number.isFinite(poster.addedAt) || TMDB_KEY.test(String(poster.ratingKey))) return false;
  return date.getTime() - poster.addedAt < days * DAY_MS;
}

/** The occasion of the poster, or null: a rule that throws is read as no occasion, so it never stops a poster or its frame (D254 3). */
function occasionFor(rule, poster, date, mode) {
  try {
    return rule(poster, date, mode);
  } catch {
    return null;
  }
}

/** The first rule that fits: `{ kind, occasion }`, or null with no poster. */
export function captionDecision({ poster, session, settings, date, occasionOf = occasionOfPoster }) {
  if (!poster) return null;
  // M1: the session must be of the same item, or another title's player would be named.
  if (poster.source === 'now-playing' && session && session.ratingKey === poster.ratingKey) return { kind: 'playing' };
  if (isPlausibleClock(date)) {
    const occasion = occasionFor(occasionOf, poster, date, settings?.onThisDay);
    if (occasion) return { kind: 'occasion', occasion };
    if (comingSoon(poster, settings, date)) return { kind: 'soon' };
  }
  return { kind: 'showing' };
}

/**
 * `'playing'`, `'occasion'`, `'soon'`, `'showing'`, or null with no poster. `args` is `{ poster, session, settings, date, occasionOf }`.
 * It does not read `settings.captions`: the caption and the frame per source are two settings.
 */
export function captionKind(args) {
  return captionDecision(args)?.kind ?? null;
}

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

/** The frame for what the poster on screen is: playing (F1) or coming (F2), when one is set for it. The caption's `captions` setting does not matter. */
function sourceFrame(settings, ctx) {
  const kind = captionKind({ poster: ctx?.poster, session: ctx?.session, settings, date: ctx?.date, occasionOf: ctx?.occasionOf });
  return kind === 'playing' ? settings?.frameNowPlaying : kind === 'soon' ? settings?.frameComingSoon : '';
}

/**
 * The frame id in force for `settings` (the settings in force). `ctx` is `{ poster, session, date }` (and `occasionOf`, the caption's rule, when a caller gives its own). It never throws and never reads the clock:
 * the frame for what is playing or coming first, then a season's, a profile's, the rotation's,
 * else the chosen one. An id that does not exist gives the marquee.
 */
export function frameInForce(settings, ctx) {
  const id =
    sourceFrame(settings, ctx) ||
    settings?.seasonFrameId ||
    (settings?.profileName ? settings.frameId || 'marquee' : null) ||
    (settings ? rotationFrame(settings, ctx?.date) : null) ||
    (settings?.frameId ?? 'marquee');
  return id === CUSTOM_FRAME_ID || findFrame(id) ? id : 'marquee';
}
