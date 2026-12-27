import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanSeasons, MAX_SEASONS, seasonInForce, seasonLimit, seasonsInForce, seasonsWithEffect } from '../js/seasons.js';

// Local times, so the cases hold in any timezone. `day('10-31')` is noon on that day of 2026 unless a year is given.
const day = (md, year = 2026, h = 12, m = 0) => new Date(year, Number(md.slice(0, 2)) - 1, Number(md.slice(3)), h, m);
const season = (from, to, extra = {}) => ({ id: `${from}_${to}`, name: `${from}..${to}`, from, to, frameId: 'gallery', ...extra });
const holds = (list, date) => seasonsInForce({ seasons: list }, date).map((s) => s.id);
const winner = (list, date) => seasonInForce({ seasons: list }, date)?.name ?? null;
const kids = { id: 'k', name: 'Kids', maxContentRating: 'G' };
const src = { kind: 'collection', key: '101', title: 'Double Features' };

test('a season holds both its days and may cross the end of the year', () => {
  const october = [season('10-01', '10-31')];
  assert.deepEqual(holds(october, day('09-30', 2026, 23, 59)), []);
  assert.equal(holds(october, day('10-01', 2026, 0, 0)).length, 1, 'the first day, from its first minute');
  assert.equal(holds(october, day('10-31', 2026, 23, 59)).length, 1, 'the last day, to its last minute');
  assert.deepEqual(holds(october, day('11-01', 2026, 0, 0)), []);
  const winter = [season('12-20', '01-06')];
  for (const md of ['12-20', '12-31', '01-01', '01-06']) assert.equal(holds(winter, day(md)).length, 1, md);
  for (const md of ['12-19', '01-07', '07-01']) assert.deepEqual(holds(winter, day(md)), [], md);
  const oneDay = [season('05-04', '05-04')];
  assert.deepEqual([holds(oneDay, day('05-03')).length, holds(oneDay, day('05-04', 2026, 23, 59)).length, holds(oneDay, day('05-05')).length], [0, 1, 0]);
});

test('a season of 29 February follows the calendar', () => {
  const from = [season('02-29', '03-05')];
  assert.deepEqual([holds(from, day('02-28', 2027)).length, holds(from, day('03-01', 2027)).length], [0, 1], 'as from it begins on 1 March in a common year');
  assert.equal(holds(from, day('02-29', 2028)).length, 1);
  const to = [season('02-20', '02-29')];
  assert.deepEqual([holds(to, day('02-28', 2027)).length, holds(to, day('03-01', 2027)).length], [1, 0], 'as to it ends on 28 February in a common year');
  assert.equal(holds(to, day('02-29', 2028)).length, 1);
  const only = [season('02-29', '02-29')];
  for (const year of [2026, 2027]) for (let d = new Date(year, 0, 1); d.getFullYear() === year; d.setDate(d.getDate() + 1)) assert.deepEqual(holds(only, new Date(d)), [], d.toDateString());
  assert.equal(holds(only, day('02-29', 2028)).length, 1);
});

test('of two seasons the shorter wins and then the first', () => {
  const december = season('12-01', '12-31', { name: 'December' });
  const christmas = season('12-20', '12-26', { name: 'Christmas' });
  assert.equal(winner([december, christmas], day('12-24')), 'Christmas');
  assert.equal(winner([christmas, december], day('12-24')), 'Christmas');
  assert.equal(winner([december, christmas], day('12-05')), 'December');
  const a = season('06-01', '06-10', { id: 'a', name: 'A' });
  const b = season('06-05', '06-14', { id: 'b', name: 'B' });
  assert.equal(winner([a, b], day('06-07')), 'A', 'of equals the first');
  assert.equal(winner([b, a], day('06-07')), 'B');
  // The length is counted in days of a leap year: 02-28..03-01 is three days, so 05-01..05-02 (two) is shorter.
  const feb = season('02-28', '03-01', { id: 'f', name: 'F' });
  const long = season('02-28', '02-29', { id: 'g', name: 'G' });
  assert.equal(winner([feb, long], day('02-28', 2027)), 'G');
  // Across the year's end the length counts both parts: 12-30..01-02 is 4 days, 12-31..01-04 is 5.
  assert.equal(winner([season('12-31', '01-04', { id: 'x', name: 'five' }), season('12-30', '01-02', { id: 'y', name: 'four' })], day('01-01')), 'four');
  assert.deepEqual(holds([december, christmas], day('12-24')), [december.id, christmas.id], 'every season of the day, in list order');
  // A season over the year's end is as long as its days, both where it is the longer of two and where it is the shorter.
  const over = season('12-20', '01-06', { id: 'ox', name: 'X' });
  const two = season('12-25', '12-26', { id: 'oy', name: 'Y' });
  assert.equal(winner([over, two], day('12-26')), 'Y', '2 days are shorter than 18');
  assert.equal(winner([two, over], day('12-26')), 'Y');
  const turn = season('12-30', '01-02', { id: 't', name: 'turn' });
  assert.equal(winner([december, turn], day('12-30')), 'turn', '4 days are shorter than 31');
  assert.equal(winner([turn, december], day('12-30')), 'turn');
  const winter = season('11-01', '02-28', { id: 'w', name: 'winter' });
  assert.equal(winner([winter, december], day('12-15')), 'December', '31 days are shorter than 120');
  assert.equal(winner([december, winter], day('12-15')), 'December');
  const later = season('12-31', '01-03', { id: 'l', name: 'later' });
  assert.equal(winner([turn, later], day('01-01')), 'turn', 'of equals over the year\'s end the first');
  assert.equal(winner([later, turn], day('01-01')), 'later');
  const within = season('12-28', '12-31', { id: 'n', name: 'within' });
  assert.equal(winner([within, turn], day('12-30')), 'within', 'of equals, over the year\'s end or not, the first');
  assert.equal(winner([turn, within], day('12-30')), 'turn');
});

test('no season is in force while the clock is not set', () => {
  const s = { seasons: [season('01-01', '12-31')] };
  for (const d of [new Date(1970, 0, 1), new Date(2020, 5, 1), new Date(NaN), null]) {
    assert.deepEqual(seasonsInForce(s, d), [], String(d));
    assert.equal(seasonInForce(s, d), null, String(d));
  }
  assert.equal(seasonInForce({}, day('06-01')), null);
  assert.equal(seasonInForce(null, day('06-01')), null);
});

test('a season that cannot be read is left out and the others stay', () => {
  const good = { id: 'g', name: 'Good', from: '10-01', to: '10-31', profile: 'k' };
  // An entry with a profile and an unreadable date is kept (D260 2); without a profile it is left out.
  const framed = { id: 'f', name: 'Framed', from: '10-01', to: '10-31', frameId: 'gallery' };
  const bad = [
    null,
    7,
    'x',
    [],
    { ...framed, from: '1-1' },
    { ...framed, from: '13-01' },
    { ...framed, to: '04-31' },
    { ...framed, to: '02-30' },
    { ...framed, from: '00-10' },
    { ...framed, from: '10-00' },
    { ...framed, from: undefined },
    { ...framed, to: 1031, profile: null },
    { ...framed, to: 1031, profile: '' },
    { id: 'n', name: 'Nothing', from: '10-01', to: '10-31' },
    { id: 'n2', name: 'Nothing', from: '10-01', to: '10-31', profile: '', source: { kind: 'nope', key: '1' }, frameId: '' },
    { id: 'n3', name: 'Nothing', from: '10-01', to: '10-31', profile: null, frameId: 'no-such-frame' },
  ];
  assert.deepEqual(cleanSeasons([...bad, good]), [{ id: 'g', name: 'Good', from: '10-01', to: '10-31', profile: 'k', frameId: '' }]);
  assert.deepEqual(cleanSeasons(undefined), []);
  // A frame alone, a source alone and a profile alone are each enough; 02-29 is a date.
  assert.equal(cleanSeasons([{ from: '02-29', to: '02-29', frameId: 'gallery' }, { from: '10-01', to: '10-31', source: src }, { from: '10-01', to: '10-31', profile: 7 }]).length, 3);
});

test('a season with a fault of form is mended and never dropped', () => {
  const base = { from: '10-01', to: '10-31', profile: 'k' };
  const [spaces, long, empty] = cleanSeasons([{ ...base, id: 'a', name: '  Easter  ' }, { ...base, id: 'b', name: 'abcdefghij'.repeat(4) + 'z' }, { ...base, id: 'c', name: '' }]);
  assert.equal(spaces.name, 'Easter');
  assert.equal(long.name, 'abcdefghij'.repeat(4));
  assert.equal(empty.name, 'Season 3');
  for (const s of [spaces, long, empty]) assert.deepEqual([s.from, s.to, s.profile], ['10-01', '10-31', 'k']);
  assert.equal(cleanSeasons([{ ...base, name: 9 }])[0].name, 'Season 1');
  assert.equal(cleanSeasons([null, { ...base }])[0].name, 'Season 2', 'the place is counted in the stored list');
  assert.equal(MAX_SEASONS, 8);
  const ten = Array.from({ length: 10 }, (_, i) => ({ ...base, id: `s${i}`, name: `N${i}` }));
  assert.equal(cleanSeasons(ten).length, 10, 'an entry past the eighth is kept');
  // The profile: none in three forms; text kept; anything else is false, and stays so.
  for (const none of [undefined, null, '']) assert.equal('profile' in cleanSeasons([{ ...base, profile: none, frameId: 'gallery' }])[0], false, String(none));
  for (const odd of [7, {}, true, false]) {
    const once = cleanSeasons([{ ...base, profile: odd }]);
    assert.equal(once[0].profile, false, JSON.stringify(odd));
    assert.equal(cleanSeasons(JSON.parse(JSON.stringify(once)))[0].profile, false);
  }
  // A source beside a profile is kept (the profile wins at use, not by dropping the source).
  assert.deepEqual(cleanSeasons([{ ...base, source: src }])[0].source, src);
});

test('a season with no id or a repeated one gets an id of its own', () => {
  const base = { from: '10-01', to: '10-31', profile: 'k' };
  const raw = [{ ...base, id: 'a' }, { ...base }, { ...base, id: '' }, { ...base, id: 'a' }, { ...base, id: 'season-2' }];
  const out = cleanSeasons(raw);
  assert.equal(out.length, 5);
  for (const s of out) assert.deepEqual([s.from, s.to, s.profile], ['10-01', '10-31', 'k']);
  const ids = out.map((s) => s.id);
  assert.deepEqual([ids[0], ids[4]], ['a', 'season-2']);
  assert.equal(new Set(ids).size, 5, ids.join(' '));
  assert.deepEqual(ids.slice(1, 4), ['season-3', 'season-4', 'season-5'], 'the first number from the place on that no entry has');
  assert.deepEqual(cleanSeasons(raw).map((s) => s.id), ids, 'the same list gives the same ids');
  assert.deepEqual(cleanSeasons(out).map((s) => s.id), ids, 'and the result read again');
  assert.equal(cleanSeasons([{ ...base, id: 5 }])[0].id, 'season-1');
});

test('the limit of the seasons of a day is the strictest of their profiles', () => {
  const s = (seasons) => ({ seasons, profiles: [kids, { id: 'p', name: 'PG', maxContentRating: 'PG' }, { id: 'n', name: 'NL', maxContentRating: '' }, { id: 'o', name: 'odd', maxContentRating: 'X' }] });
  const g = (profile, extra) => season('10-01', '10-31', { profile, ...extra });
  assert.equal(seasonLimit(s([]), day('10-05')), '');
  assert.equal(seasonLimit(s([g('n', { id: '1' })]), day('10-05')), '');
  assert.equal(seasonLimit(s([g('p', { id: '1' }), season('10-04', '10-06', { id: '2' })]), day('10-05')), 'PG', 'every season counts, not only the winner');
  assert.equal(seasonLimit(s([g('p', { id: '1' }), g('k', { id: '2' })]), day('10-05')), 'G');
  assert.equal(seasonLimit(s([g('gone', { id: '1' })]), day('10-05')), 'G');
  assert.equal(seasonLimit(s([g('o', { id: '1' })]), day('10-05')), 'G');
  assert.equal(seasonLimit(s([g('p', { id: '1' })]), day('11-05')), '', 'not on its days');
  assert.equal(seasonLimit(s([g('p', { id: '1' })]), new Date(2020, 0, 1)), 'PG', 'no clock: every profile a season names');
  assert.equal(seasonLimit(s([season('10-01', '10-31')]), new Date(2020, 0, 1)), '', 'a season with no profile gives no limit');
});

test('a season with a profile and an unreadable date holds the whole year, with no source and no frame', () => {
  const e = { id: 'h', name: 'Kids month', from: '10-01', to: '10-31', profile: 'k', source: src, frameId: 'gallery' };
  const kept = { id: 'h', name: 'Kids month', from: '01-01', to: '12-31', profile: 'k', frameId: '' };
  for (const bad of [{ from: '10-1' }, { from: '10/01' }, { from: ' 10-01' }, { from: 1001 }, { from: null }, { to: null }, { to: '10-32' }, { from: undefined }]) {
    const once = cleanSeasons([{ ...e, ...bad }]);
    assert.deepEqual(once, [kept], JSON.stringify(bad));
    assert.deepEqual(cleanSeasons(JSON.parse(JSON.stringify(once))), once, 'the same at the second read');
  }
  assert.deepEqual(cleanSeasons([{ ...e, from: 'x', profile: 7 }]), [{ ...kept, profile: false }]);
  // Name and id are mended as ever.
  assert.deepEqual(cleanSeasons([null, { from: 'x', profile: 'k' }]), [{ id: 'season-2', name: 'Season 2', from: '01-01', to: '12-31', profile: 'k', frameId: '' }]);
});

test('a stored list that is not a list is one season of the whole year that gives G', () => {
  const stand = [{ id: 'season-1', name: 'Season 1', from: '01-01', to: '12-31', profile: false, frameId: '' }];
  for (const raw of [{}, { 0: { from: '10-01' } }, 'x', '', 7, 0, true, false]) assert.deepEqual(cleanSeasons(raw), stand, JSON.stringify(raw));
  assert.deepEqual(cleanSeasons(stand), stand);
  for (const none of [null, undefined]) assert.deepEqual(cleanSeasons(none), []);
});

test('the rows in force are every season of the day that has an effect', () => {
  const at = new Date(2026, 9, 5, 12);
  const of = (id, extra, span = { from: '10-01', to: '10-31' }) => ({ id, name: id, frameId: '', ...span, ...extra });
  const short = { from: '10-04', to: '10-06' };
  const marks = (seasons, limit = 'PG', slotHasProfile = false) => seasonsWithEffect({ maxContentRating: limit, seasons }, at, slotHasProfile).map((s) => s.id);
  const month = of('month', { profile: 'k' });
  const week = of('week', { frameId: 'gallery' }, short);
  assert.deepEqual(marks([month, week]), ['month', 'week'], 'the winner by its frame, the other by its profile');
  assert.deepEqual(marks([month, week], ''), ['week'], 'a profile has no effect with the limit off');
  assert.deepEqual(marks([of('long', { frameId: 'neon' }), week]), ['week'], 'a loser gives no frame');
  assert.deepEqual(marks([of('c', { source: src })]), ['c']);
  assert.deepEqual(marks([of('c', { source: src })], 'PG', true), [], "a slot's profile keeps its selection");
  assert.deepEqual(marks([of('c', { source: src, profile: 'k' })], ''), [], 'the source beside a profile is not used');
  assert.deepEqual(marks([of('f', { frameId: 'deco' })], '', true), ['f']);
  assert.deepEqual(marks([of('p', { profile: 'gone' })]), ['p']);
  assert.deepEqual(seasonsWithEffect({ maxContentRating: 'PG', seasons: [month] }, new Date(2026, 10, 5), false), []);
});
