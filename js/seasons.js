// Seasons (R-SEAS-1): a collection or playlist, a profile or a frame by date, "horror in October". Days are `MM-DD`, local time, both ends
// counting, and `from` after `to` runs across the year's end. A season can only tighten the household limit, never loosen it: it gives a
// limit only through its profile, and EVERY season that holds the day counts for that limit, not only the one that wins the frame and the
// selection. Pure functions, no DOM and no clock: callers pass `date`. js/limit-schedule.js and js/settings.js import this file, so it
// imports neither.

import { FRAMES } from './frames.js';
import { LIMITS } from './ratings.js';
import { isPlausibleClock } from './schedule.js';
import { cleanSource } from './selection.js';

/** The editor offers at most this many; a stored or imported list with more is kept whole, because dropping one could remove a limit. */
export const MAX_SEASONS = 8;
/** A name is at most this many characters. */
export const SEASON_NAME_MAX = 40;

const FRAME_IDS = FRAMES.map((f) => f.id);
/** The days of each month in a leap year, so 02-29 is a day. */
const MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** Is `v` a day written `MM-DD`? */
export function isMonthDay(v) {
  const m = typeof v === 'string' ? /^(\d\d)-(\d\d)$/.exec(v) : null;
  return Boolean(m) && Number(m[2]) >= 1 && Number(m[2]) <= (MONTH_DAYS[Number(m[1]) - 1] ?? 0);
}

const WHOLE_YEAR = { from: '01-01', to: '12-31' };
const textId = (e) => (e && typeof e === 'object' && typeof e.id === 'string' ? e.id.trim() : '');

/**
 * The seasons as stored: `{ id, name, from, to, profile?, source?, frameId }`. An entry that names a profile and has a date that cannot be
 * read is kept as a season of the whole year, with no source and no frame, so its limit holds until it is mended or removed (D260 2); a
 * stored value that is neither absent, `null` nor a list is one such season whose profile cannot be read. Any other entry that cannot be read
 * (a bad date, or neither a profile, a source nor a frame) is left out; every other fault is mended. `profile` is absent for none, a profile id, or `false` for a
 * value that is neither (it names a profile nobody has, so the season gives G, however often it is read). The same list always gets the
 * same names and ids, and the result read again is itself.
 */
export function cleanSeasons(raw) {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) return [{ id: 'season-1', name: 'Season 1', ...WHOLE_YEAR, profile: false, frameId: '' }];
  const listed = new Set(raw.map(textId).filter(Boolean));
  const used = new Set();
  const out = [];
  raw.forEach((e, i) => {
    if (!e || typeof e !== 'object' || Array.isArray(e)) return;
    const dated = isMonthDay(e.from) && isMonthDay(e.to);
    const none = e.profile === undefined || e.profile === null || e.profile === '';
    const profile = typeof e.profile === 'string' ? e.profile : false;
    const source = dated ? cleanSource(e.source) : null;
    const frameId = dated && FRAME_IDS.includes(e.frameId) ? e.frameId : '';
    if (none && (!dated || (!source && !frameId))) return;
    let id = textId(e);
    if (!id || used.has(id)) {
      let n = i + 1;
      while (listed.has(`season-${n}`) || used.has(`season-${n}`)) n++;
      id = `season-${n}`;
    }
    used.add(id);
    const name = (typeof e.name === 'string' ? e.name.trim().slice(0, SEASON_NAME_MAX).trim() : '') || `Season ${i + 1}`;
    out.push({ id, name, ...(dated ? { from: e.from, to: e.to } : WHOLE_YEAR), ...(none ? {} : { profile }), ...(source ? { source } : {}), frameId });
  });
  return out;
}

const two = (n) => String(n).padStart(2, '0');

/** Does the season hold the day `md`? Text order is calendar order, so 02-29 needs no rule of its own in a common year. */
const holds = ({ from, to }, md) => (from <= to ? from <= md && md <= to : md >= from || md <= to);

/** The place of `md` in a leap year, from 1. */
const dayOfLeapYear = (md) => MONTH_DAYS.slice(0, Number(md.slice(0, 2)) - 1).reduce((a, b) => a + b, Number(md.slice(3)));

/** How many days of a leap year the season holds. */
const lengthOf = ({ from, to }) => dayOfLeapYear(to) - dayOfLeapYear(from) + 1 + (from <= to ? 0 : 366);

/** Every season that holds the day of `date`, in list order; none while the clock is not set. `list` is the clean list, for a caller that asks often. */
export function seasonsInForce(settings, date, list = cleanSeasons(settings?.seasons)) {
  if (!isPlausibleClock(date)) return [];
  const md = `${two(date.getMonth() + 1)}-${two(date.getDate())}`;
  return list.filter((s) => holds(s, md));
}

/** The season that gives the frame and the selection: the shortest of those that hold the day, of equals the first; or null. */
export function seasonInForce(settings, date) {
  return seasonsInForce(settings, date).reduce((best, s) => (!best || lengthOf(s) < lengthOf(best) ? s : best), null);
}

/** The profile a season names, or undefined when there is no such profile. */
const profileNamed = (settings, season) =>
  (Array.isArray(settings?.profiles) ? settings.profiles : []).find((p) => p && typeof p === 'object' && typeof season.profile === 'string' && season.profile !== '' && p.id === season.profile);

/** The seasons whose profiles count now: those that hold the day, and, while the clock is not set, all there are. */
const counted = (settings, date, list = cleanSeasons(settings?.seasons)) => (isPlausibleClock(date) ? seasonsInForce(settings, date, list) : list);

/** The limit a season's profile gives: the profile's own; G when there is no such profile or its limit cannot be read. */
export function seasonProfileLimit(settings, season) {
  const profile = profileNamed(settings, season);
  const limit = profile?.maxContentRating;
  return limit === '' || LIMITS.includes(limit) ? limit : LIMITS[0];
}

/**
 * The strictest limit that the profiles of the seasons give: of all that hold the day, and, while the clock is not set, of all there are.
 * '' when none gives one. The household toggle is not read here: `limitInForce` (js/limit-schedule.js) does that.
 */
export function seasonLimit(settings, date, list) {
  const rank = (limit) => (limit === '' ? LIMITS.length : LIMITS.indexOf(limit));
  return counted(settings, date, list).filter((s) => s.profile !== undefined).map((s) => seasonProfileLimit(settings, s)).reduce((a, b) => (rank(b) < rank(a) ? b : a), '');
}

/**
 * Does the profile of any season that counts switch the now-playing rule on (D260 1)? A profile that is missing or cannot be read counts as
 * on. The household toggle is not read here.
 */
export function seasonNowPlaying(settings, date) {
  return counted(settings, date).some((s) => {
    const rule = profileNamed(settings, s)?.limitNowPlaying;
    return s.profile !== undefined && rule !== false && rule !== 'false';
  });
}

/**
 * The seasons the editor marks "In force now": each that holds the day and has an effect, a profile while the household toggle is on, or the
 * frame or collection that the winner gives. `slotHasProfile`: the slot in force names a profile, which keeps its own selection.
 */
export function seasonsWithEffect(settings, date, slotHasProfile) {
  const winner = seasonInForce(settings, date);
  const limited = (settings?.maxContentRating ?? '') !== '';
  return seasonsInForce(settings, date).filter(
    (s) => (limited && s.profile !== undefined) || (s.id === winner.id && Boolean(s.frameId || (s.source && s.profile === undefined && !slotHasProfile))),
  );
}
