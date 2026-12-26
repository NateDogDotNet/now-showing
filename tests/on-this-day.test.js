// "On this day" (2.6, R-DAY-1): which titles are of today (rows D1 to D8). Dates are built from local parts, so a case holds in any time zone;
// run it with TZ=America/Los_Angeles and TZ=Pacific/Auckland too.

import test from 'node:test';
import assert from 'node:assert/strict';
import { occasionOf } from '../js/on-this-day.js';

const released = (releaseDate) => ({ ratingKey: '1', title: 'Title', releaseDate });
/** A local time of the display. */
const on = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min);

test('a title is of today when its month and day are today in local time', () => {
  const poster = released('1999-03-31');
  for (const [h, min] of [[0, 0], [12, 0], [23, 59]]) {
    assert.deepEqual(occasionOf(poster, on(2028, 3, 31, h, min), 'all'), { years: 29, round: false, text: 'On This Day in 1999' }, `${h}:${min}`);
  }
  assert.equal(occasionOf(poster, on(2028, 3, 30, 23, 59), 'all'), null, 'the day before');
  assert.equal(occasionOf(poster, on(2028, 4, 1, 0, 0), 'all'), null, 'the day after');
  assert.equal(occasionOf(poster, on(2028, 4, 30), 'all'), null, 'the same day of another month');
  assert.deepEqual(occasionOf(released('2027-01-01'), on(2028, 1, 1, 0, 0), 'all'), { years: 1, round: false, text: 'On This Day in 2027' }, 'one year ago, at the start of a year');
  assert.equal(occasionOf(released('2027-01-01'), on(2027, 12, 31, 23, 59), 'all'), null);
});

test('a round anniversary is a multiple of 10 or 25', () => {
  const at = (years, mode = 'all') => occasionOf(released(`${2100 - years}-05-19`), on(2100, 5, 19), mode);
  for (const years of [10, 20, 25, 30, 50, 75, 100]) {
    assert.deepEqual(at(years), { years, round: true, text: `${years} Years Ago Today` }, `${years}`);
    assert.deepEqual(at(years, 'round'), at(years), `${years} under round`);
  }
  for (const years of [1, 5, 15, 24, 26, 35, 99]) {
    assert.deepEqual(at(years), { years, round: false, text: `On This Day in ${2100 - years}` }, `${years}`);
    assert.equal(at(years, 'round'), null, `${years} under round`);
  }
});

test('a title of 29 February has its day on 28 February in common years', () => {
  const leap = released('2000-02-29');
  const days = (date) => occasionOf(leap, date, 'all') !== null;
  assert.equal(days(on(2027, 2, 28)), true, 'a common year');
  assert.equal(days(on(2027, 3, 1)), false);
  assert.equal(days(on(2027, 2, 27)), false);
  assert.equal(days(on(2028, 2, 29)), true, 'a leap year');
  assert.equal(days(on(2028, 2, 28)), false, 'not on the 28th of a leap year');
  assert.equal(days(on(2100, 2, 28)), true, '2100 is a common year');
  assert.equal(days(on(2400, 2, 29)), true, '2400 is a leap year');
  assert.equal(days(on(2400, 2, 28)), false);
  assert.equal(occasionOf(released('2001-02-28'), on(2028, 2, 29), 'all'), null, 'a title of the 28th does not move to the 29th');
  assert.equal(occasionOf(leap, on(2030, 2, 28), 'all').years, 30);
});

test('a title without a full date or with a clock that is not set is never of today', () => {
  const day = on(2030, 1, 1);
  for (const releaseDate of [undefined, null, '', '2000', '2000-01', 2000, ['2000-01-01'], '2000-01-01T00:00:00Z', ' 2000-01-01', '01/01/2000', '2000-13-01', '1999-02-30', { toString: null, valueOf: null }]) {
    assert.equal(occasionOf(released(releaseDate), day, 'all'), null, `release date ${String(JSON.stringify(releaseDate))}`);
  }
  assert.equal(occasionOf(released('2001-02-29'), on(2030, 2, 28), 'all'), null, 'a 29 February that never was');
  for (const poster of [undefined, null, {}, 'x', 7, []]) assert.equal(occasionOf(poster, day, 'all'), null, `poster ${String(JSON.stringify(poster))}`);
  // D7: the release date is today itself, or later.
  assert.equal(occasionOf(released('2030-01-01'), day, 'all'), null, 'released today');
  assert.equal(occasionOf(released('2031-01-01'), day, 'all'), null, 'released a year from now');
  assert.equal(occasionOf(released('2030-01-01'), day, 'round'), null);
  // D6: a year before 1880 is a server's placeholder, not a date (D259 3).
  assert.equal(occasionOf(released('0001-01-01'), day, 'all'), null, 'the empty date of a server');
  assert.equal(occasionOf(released('1879-05-19'), on(2030, 5, 19), 'all'), null, '1879');
  assert.equal(occasionOf(released('1880-05-19'), on(2030, 5, 19), 'all')?.years, 150, '1880 still has its day');
  // D8: the clock is not set, or the date is not one.
  assert.equal(occasionOf(released('2000-01-01'), on(2025, 1, 1), 'all'), null, 'a clock before 2026');
  for (const date of [new Date(NaN), undefined, null, '2030-01-01', day.getTime()]) assert.equal(occasionOf(released('2000-01-01'), date, 'all'), null, `date ${String(date)}`);
  // D8: off, and a mode it does not know.
  for (const mode of ['off', undefined, '', 'ALL', 'on', true]) assert.equal(occasionOf(released('2000-01-01'), day, mode), null, `mode ${String(mode)}`);
  assert.ok(occasionOf(released('2000-01-01'), day, 'all'), 'the same title and day are of today under all');
});
