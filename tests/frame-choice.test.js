import test from 'node:test';
import assert from 'node:assert/strict';
import { frameInForce } from '../js/frame-choice.js';
import { defaults } from '../js/settings.js';

test('with default settings the frame in force is the one chosen in Settings', () => {
  const at = { poster: null, session: null, date: new Date(2026, 5, 1, 12) };
  assert.equal(frameInForce(defaults(), at), 'marquee');
  for (const frameId of ['marquee', 'marquee-narrow', 'marquee-glow', 'none', 'custom']) {
    const settings = { ...defaults(), frameId };
    assert.equal(frameInForce(settings, at), frameId);
    assert.equal(frameInForce(settings, { poster: { title: 'x' }, session: { ratingKey: '1' }, date: at.date }), frameId);
  }
  assert.equal(frameInForce(defaults()), 'marquee', 'it never throws for want of a context');
});

// ---------- Rows F3 to F8 (2.6.0, `frame-styles`) ----------

/** Runs `fn` with the process in the time zone `zone`. */
function inZone(zone, fn) {
  const was = process.env.TZ;
  process.env.TZ = zone;
  try {
    fn();
  } finally {
    if (was === undefined) delete process.env.TZ;
    else process.env.TZ = was;
  }
}
const at = (date) => ({ poster: null, session: null, date });
const local = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min);
const rotating = (mode, frameRotationFrames, extra = {}) => ({ ...defaults(), frameId: 'marquee', frameRotation: mode, frameRotationFrames, ...extra });
const THREE = ['deco', 'minimal', 'neon'];
const next = (id) => THREE[(THREE.indexOf(id) + 1) % THREE.length];

test('the frame of a day or week follows the calendar and not the time of the last change', () => {
  for (const zone of ['Europe/Berlin', 'Europe/London', 'America/New_York']) {
    inZone(zone, () => {
      const settings = rotating('daily', THREE);
      const frame = (date) => frameInForce(settings, at(date));
      assert.notEqual(frame(local(2026, 3, 1, 23, 59)), frame(local(2026, 3, 2, 0, 0)), `${zone}: midnight changes it`);
      assert.equal(frame(local(2026, 3, 2)), next(frame(local(2026, 3, 1, 23, 59))), zone);
      assert.equal(frame(local(2026, 3, 5)), frame(local(2026, 3, 2)), `${zone}: three days later the first is back`);
      // Both clock changes and a year boundary: each calendar day moves by exactly one, whatever the time of day.
      for (const [y, m, d] of [[2026, 3, 6], [2026, 3, 27], [2026, 10, 23], [2026, 12, 28]]) {
        let was = frame(local(y, m, d, 12));
        for (let i = 1; i <= 7; i++) {
          const day = [local(y, m, d + i, 0, 0), local(y, m, d + i, 12), local(y, m, d + i, 23, 59)].map(frame);
          assert.deepEqual(day, [next(was), next(was), next(was)], `${zone}: ${y}-${m}-${d} + ${i}`);
          was = day[0];
        }
      }
      // The order is that of FRAMES, whatever the order of the list, and the same date gives the same frame.
      const reversed = rotating('daily', [...THREE].reverse());
      assert.equal(frameInForce(reversed, at(local(2026, 3, 1))), frame(local(2026, 3, 1)));
    });
  }
});

test('weeks start on Monday', () => {
  for (const zone of ['Europe/Berlin', 'America/New_York']) {
    inZone(zone, () => {
      const settings = rotating('weekly', THREE);
      const frame = (date) => frameInForce(settings, at(date));
      const sunday = frame(local(2026, 3, 1, 23, 59));
      const monday = frame(local(2026, 3, 2, 0, 0));
      assert.notEqual(sunday, monday, zone);
      assert.equal(monday, next(sunday), zone);
      for (let d = 2; d <= 8; d++) assert.equal(frame(local(2026, 3, d, 23, 59)), monday, `${zone}: 2026-03-${d}`);
      assert.equal(frame(local(2026, 3, 9)), next(monday), zone);
      // The week of the autumn clock change, and one that spans a new year.
      for (const [y, m, d] of [[2026, 10, 26], [2026, 12, 28]]) {
        const first = frame(local(y, m, d));
        assert.equal(frame(local(y, m, d + 6, 23, 59)), first, `${zone}: the Sunday of ${y}-${m}-${d}`);
        assert.equal(frame(local(y, m, d + 7)), next(first), zone);
      }
    });
  }
});

test('a season frame then a profile frame come before the rotation', () => {
  const date = local(2026, 6, 1, 12);
  const settings = rotating('daily', ['deco'], { frameId: 'marquee-glow' });
  assert.equal(frameInForce(settings, at(date)), 'deco', 'rotation alone');
  assert.equal(frameInForce({ ...settings, profileName: 'Kids' }, at(date)), 'marquee-glow', 'the profile wins over the rotation');
  assert.equal(frameInForce({ ...settings, seasonFrameId: 'neon' }, at(date)), 'neon', 'the season wins over the rotation');
  assert.equal(frameInForce({ ...settings, seasonFrameId: 'neon', profileName: 'Kids' }, at(date)), 'neon', 'and over the profile');
  assert.equal(frameInForce({ ...settings, seasonFrameId: '' }, at(date)), 'deco', 'an empty season frame is none');
  assert.equal(frameInForce({ ...settings, profileName: 'Kids', frameId: 'custom' }, at(date)), 'custom');
  for (const frameId of [undefined, null, '']) {
    assert.equal(frameInForce({ ...settings, profileName: 'Kids', frameId }, at(date)), 'marquee', 'a profile without a frame never takes the rotation');
  }
  assert.equal(frameInForce({ ...settings, seasonFrameId: 'neon' }, at(local(2020, 6, 1))), 'neon', 'a season frame needs no clock');
});

test('rotation with no frame chosen or no clock uses the chosen frame', () => {
  const date = local(2026, 6, 1, 12);
  for (const mode of ['daily', 'weekly']) {
    for (const frameId of ['marquee-glow', 'none', 'custom']) {
      for (const list of [[], ['x'], undefined, 'deco']) {
        assert.equal(frameInForce(rotating(mode, list, { frameId }), at(date)), frameId, `${mode} ${JSON.stringify(list)}`);
      }
      const settings = rotating(mode, ['deco', 'neon'], { frameId });
      for (const bad of [local(2020, 6, 1), local(2025, 12, 31, 23, 59), new Date(NaN), null, undefined]) {
        assert.equal(frameInForce(settings, at(bad)), frameId, `${mode}: ${bad}`);
      }
      // With no date it never takes the clock's: a build that reads it gets a frame of the list.
      assert.equal(frameInForce(settings), frameId);
      assert.equal(frameInForce(settings, null), frameId);
      assert.ok(['deco', 'neon'].includes(frameInForce(settings, at(date))), 'with a clock it rotates, custom and none included');
    }
    assert.equal(frameInForce(rotating(mode, ['x', 'neon']), at(date)), 'neon', 'an unknown entry does not count');
  }
  assert.equal(frameInForce(rotating('off', ['deco'], { frameId: 'custom' }), at(date)), 'custom', 'rotation off');
});

test('an unknown frame id gives the marquee', () => {
  const date = local(2026, 6, 1, 12);
  const d = defaults();
  assert.equal(frameInForce({ ...d, frameId: 'from-a-newer-version' }, at(date)), 'marquee');
  assert.equal(frameInForce({ ...d, seasonFrameId: 'nope', frameId: 'deco' }, at(date)), 'marquee', 'a season\'s');
  assert.equal(frameInForce({ ...d, profileName: 'Kids', frameId: 'nope' }, at(date)), 'marquee', 'a profile\'s');
  assert.equal(frameInForce(rotating('daily', [], { frameId: 'nope' }), at(date)), 'marquee');
  assert.equal(frameInForce(undefined, at(date)), 'marquee');
  assert.equal(frameInForce({ ...d, frameId: 'gallery' }, at(date)), 'gallery');
});
