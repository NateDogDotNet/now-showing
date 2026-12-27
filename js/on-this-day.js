// "On this day" (2.6, R-DAY-1): whether a title's release date is today's, rows D1 to D8. Pure: it never reads the clock and never throws.
// The release date is read as text, never through a `Date`, so no time zone can move its day.

import { titleFields } from './poster-cache.js';
import { isPlausibleClock } from './schedule.js';

const isLeap = (year) => year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);

/**
 * `null`, or `{ years, round, text }` for a title that has an occasion on `date` (the display's local day) under `mode`
 * (`all` or `round`; anything else is off). A title of 29 February has its day on 28 February in a common year.
 */
export function occasionOf(poster, date, mode) {
  if ((mode !== 'all' && mode !== 'round') || !isPlausibleClock(date)) return null;
  const released = titleFields({ releaseDate: poster?.releaseDate }).releaseDate; // a real `YYYY-MM-DD`, or nothing
  if (!released) return null;
  const [year, month, releasedDay] = released.split('-').map(Number);
  if (year < 1880) return null; // a server's placeholder such as 0001-01-01, not a date (D259 3)
  const day = month === 2 && releasedDay === 29 && !isLeap(date.getFullYear()) ? 28 : releasedDay;
  if (month !== date.getMonth() + 1 || day !== date.getDate()) return null;
  const years = date.getFullYear() - year;
  if (years < 1) return null;
  const round = years % 10 === 0 || years % 25 === 0;
  if (mode === 'round' && !round) return null;
  return { years, round, text: round ? `${years} Years Ago Today` : `On This Day in ${year}` };
}
