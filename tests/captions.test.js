import test from 'node:test';
import assert from 'node:assert/strict';
import { captionKind, captionText, createCaption, fitCaption } from '../js/captions.js';
import { FRAMES } from '../js/frames.js';
import { defaults } from '../js/settings.js';

const NOON = new Date(2026, 5, 1, 12); // 2026-06-01, local
const DAY = 86_400_000;
const on = (extra = {}) => ({ ...defaults(), captions: true, ...extra });
const poster = (extra = {}) => ({ ratingKey: '3', title: 'Velvet Curtain', source: 'random', ...extra });
const playing = (extra = {}) => poster({ source: 'now-playing', ...extra });
const session = (extra = {}) => ({ ratingKey: '3', playerTitle: 'Kitchen', playerState: 'playing', ...extra });
const args = (extra = {}) => ({ poster: poster(), session: null, settings: on(), date: NOON, ...extra });
const none = () => null;
/** As much of an element as the overlay uses; its line is 10 px wide for each character. */
function fakeElement() {
  const childNodes = [];
  const ownerDocument = {
    createElement: () => ({ textContent: '', style: {}, get offsetWidth() { return this.textContent.length * 10; } }),
  };
  return {
    ownerDocument,
    childNodes,
    style: {},
    hidden: true,
    append: (node) => childNodes.splice(0, childNodes.length, node), // the only child it is ever given
    replaceChildren: (...nodes) => childNodes.splice(0, childNodes.length, ...nodes),
  };
}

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

test('the caption follows the poster and the first rule that fits wins', () => {
  const occasion = () => ({ years: 54, round: false, text: 'On this day in 1972' });
  const soonPoster = poster({ releaseDate: '2027-01-01' });
  const rows = [
    // [row, arguments, kind, words]
    ['M1', { poster: playing(), session: session() }, 'playing', 'NOW PLAYING'],
    ['M1 paused', { poster: playing(), session: session({ playerState: 'paused' }) }, 'playing', 'NOW PLAYING'],
    ['M1 player', { poster: playing(), session: session(), settings: on({ captionPlayer: true }) }, 'playing', 'NOW PLAYING IN Kitchen'],
    ['M1 player unknown', { poster: playing(), session: session({ playerTitle: '' }), settings: on({ captionPlayer: true }) }, 'playing', 'NOW PLAYING'],
    ['M1 player of spaces', { poster: playing(), session: session({ playerTitle: '  ' }), settings: on({ captionPlayer: true }) }, 'playing', 'NOW PLAYING'],
    ['M1 markup stays text', { poster: playing(), session: session({ playerTitle: '<b>x</b>' }), settings: on({ captionPlayer: true }) }, 'playing', 'NOW PLAYING IN <b>x</b>'],
    ['M1 before M2 and M3', { poster: playing({ releaseDate: '2027-01-01' }), session: session(), occasionOf: occasion }, 'playing', 'NOW PLAYING'],
    ['M2', { occasionOf: occasion }, 'occasion', 'ON THIS DAY IN 1972'],
    ['M2 before M3', { poster: soonPoster, occasionOf: occasion }, 'occasion', 'ON THIS DAY IN 1972'],
    ['M3', { poster: soonPoster }, 'soon', 'COMING SOON'],
    ['M4', { poster: poster({ addedAt: NOON.getTime() - DAY }) }, 'soon', 'COMING SOON'],
    ['M5', {}, 'showing', 'NOW SHOWING'],
    ['M6', { poster: playing({ ratingKey: '4' }), session: session({ ratingKey: '4' }) }, 'playing', 'NOW PLAYING'],
    ['M7', { poster: poster({ source: 'static' }) }, 'showing', 'NOW SHOWING'],
    ['M9', { poster: poster({ source: 'cache', releaseDate: '2027-01-01' }) }, 'soon', 'COMING SOON'],
    ['M9 added', { poster: poster({ source: 'cache', addedAt: NOON.getTime() - DAY }) }, 'soon', 'COMING SOON'],
    ['M11', { poster: poster({ ratingKey: '2' }), settings: on({ captionPlayer: true }) }, 'showing', 'NOW SHOWING'],
    ['M13', { poster: poster({ releaseDate: '2026-06-01' }) }, 'showing', 'NOW SHOWING'],
    ['M14', { poster: null, session: session() }, null, ''],
    ['M18 another title', { poster: playing(), session: session({ ratingKey: '4', playerTitle: 'Bedroom' }), settings: on({ captionPlayer: true }) }, 'showing', 'NOW SHOWING'],
    ['M18 pinned', { poster: poster({ source: 'static' }), session: session({ ratingKey: '4', playerTitle: 'Bedroom' }), settings: on({ captionPlayer: true }) }, 'showing', 'NOW SHOWING'],
  ];
  for (const [row, extra, kind, words] of rows) {
    const a = args({ occasionOf: none, ...extra });
    assert.equal(captionKind(a), kind, row);
    assert.equal(captionText(a), words, row);
    const off = { ...a, settings: { ...a.settings, captions: false } };
    assert.equal(captionText(off), '', `${row}: captions off`);
    assert.equal(captionKind(off), kind, `${row}: the kind does not read captions`);
  }
  // A rule that throws is no occasion (D254 3): the other rules give the words.
  const broken = () => {
    throw new Error('rule fault');
  };
  for (const [extra, kind] of [[{ poster: soonPoster }, 'soon'], [{}, 'showing']]) {
    assert.equal(captionKind(args({ occasionOf: broken, ...extra })), kind, `a throwing rule: ${kind}`);
    assert.equal(captionText(args({ occasionOf: broken, ...extra })), kind === 'soon' ? 'COMING SOON' : 'NOW SHOWING');
  }
  // M2 hands the stand-in the poster, the date and the mode; a settings object is not needed to decide anything.
  const seen = [];
  const p = poster();
  captionKind(args({ poster: p, settings: on({ onThisDay: 'round' }), occasionOf: (...a) => (seen.push(a), null) }));
  assert.deepEqual(seen, [[p, NOON, 'round']]);
  assert.equal(captionKind(args({ settings: undefined, occasionOf: none })), 'showing');
  assert.equal(captionKind({ poster: null }), null);
  // The overlay's element has no child whenever it is hidden: the line is attached only while there are words.
  const el = fakeElement();
  const overlay = createCaption({ el });
  const caption = { x: 0, y: 0, w: 90, h: 7, size: 75, ink: '#ffffff', font: 'serif', plate: '#000000' };
  const ctx = (extra = {}) => ({ ...args({ occasionOf: none }), box: { stage: { w: 1000, h: 1500 } }, frame: { caption }, ...extra });
  const look = () => [el.hidden, el.childNodes.map((n) => n.textContent)];
  assert.deepEqual(look(), [true, []], 'before the first ctx');
  overlay.update(ctx({ settings: on({ captions: false }) }));
  assert.deepEqual(look(), [true, []], 'captions off');
  overlay.update(ctx());
  overlay.update(ctx());
  assert.deepEqual(look(), [false, ['NOW SHOWING']]);
  overlay.update(ctx({ poster: null }));
  assert.deepEqual(look(), [true, []], 'after a caption went away');
  overlay.update(ctx({ frame: { caption: { ...caption, w: 1 } } }));
  assert.deepEqual(look(), [true, []], 'measured and too wide');
});

test('the caption stops saying Now Playing when playback is no longer known', () => {
  // M8: the poster is still the one that was playing (source now-playing), and there is no session for it.
  const a = args({ poster: playing(), settings: on({ captionPlayer: true }) });
  assert.equal(captionKind(a), 'showing');
  assert.equal(captionText(a), 'NOW SHOWING');
  assert.equal(captionText({ ...a, poster: playing({ releaseDate: '2027-01-01' }) }), 'COMING SOON');
  // A session alone does not make a poster from another source play.
  for (const source of ['static', 'random', 'cache']) {
    assert.equal(captionKind(args({ poster: poster({ source }), session: session() })), 'showing', source);
  }
});

test('Coming Soon counts days in local time and stops with a clock that is not set', () => {
  const kind = (p, extra = {}) => captionKind(args({ poster: poster(p), occasionOf: none, ...extra }));
  const fourteen = on({ comingSoonDays: 14 });
  assert.equal(kind({ addedAt: NOON.getTime() - (13 * DAY + 23 * 3_600_000) }, { settings: fourteen }), 'soon');
  assert.equal(kind({ addedAt: NOON.getTime() - 14 * DAY }, { settings: fourteen }), 'showing');
  assert.equal(kind({ addedAt: NOON.getTime() + DAY }, { settings: fourteen }), 'soon', 'in the future too');
  const zero = on({ comingSoonDays: 0 });
  assert.equal(kind({ addedAt: NOON.getTime() - 60_000 }, { settings: zero }), 'showing');
  assert.equal(kind({ addedAt: NOON.getTime() + 3_600_000 }, { settings: zero }), 'showing');
  assert.equal(kind({ releaseDate: '2027-01-01' }, { settings: zero }), 'soon', 'a date still to come does not depend on the days');
  assert.equal(kind({ releaseDate: '2026-05-31' }, { settings: zero }), 'showing');
  // M3 in local time: the UTC day differs from the local day on both sides of these moments.
  inZone('America/Los_Angeles', () => {
    const late = new Date(2026, 5, 1, 23, 0); // UTC 2026-06-02
    assert.equal(kind({ releaseDate: '2026-06-02' }, { date: late }), 'soon');
    assert.equal(kind({ releaseDate: '2026-06-01' }, { date: late }), 'showing');
  });
  inZone('Europe/Berlin', () => {
    const early = new Date(2026, 5, 2, 0, 30); // UTC 2026-06-01
    assert.equal(kind({ releaseDate: '2026-06-02' }, { date: early }), 'showing');
    assert.equal(kind({ releaseDate: '2026-06-03' }, { date: early }), 'soon');
  });
  // M12: a clock that is not set stops M2, M3 and M4, and leaves M1.
  const occasion = () => ({ text: 'x' });
  for (const date of [new Date(2020, 0, 1), new Date(NaN), null, undefined]) {
    assert.equal(kind({ releaseDate: '2030-01-01' }, { date }), 'showing', `M3 ${date}`);
    assert.equal(kind({ addedAt: NOON.getTime() }, { date }), 'showing', `M4 ${date}`);
    assert.equal(kind({}, { date, occasionOf: occasion }), 'showing', `M2 ${date}`);
    assert.equal(captionKind(args({ poster: playing(), session: session(), date })), 'playing', `M1 ${date}`);
  }
});

test('TMDB titles are Coming Soon by date only', () => {
  for (const ratingKey of ['movie:603', 'tv:1399']) {
    const k = (p) => captionKind(args({ poster: poster({ ratingKey, ...p }), occasionOf: none }));
    assert.equal(k({ releaseDate: '2027-01-01' }), 'soon', ratingKey);
    assert.equal(k({ releaseDate: '2026-06-01' }), 'showing', ratingKey);
    assert.equal(k({ addedAt: NOON.getTime() - 60_000 }), 'showing', `${ratingKey}: never M4`);
    assert.equal(k({ source: 'cache', addedAt: NOON.getTime() }), 'showing', `${ratingKey}: offline neither`);
  }
  // The same added date does count for another server's title.
  assert.equal(captionKind(args({ poster: poster({ addedAt: NOON.getTime() }), occasionOf: none })), 'soon');
});

test('a caption shrinks to 60 percent and then only the player name is shortened', () => {
  const measure = (text, size) => ([...text].length * 10 * size) / 20; // 10 px a character at size 20
  const fit = (text, width, tail = '') => fitCaption({ text, tail, width, size: 20, measure });
  // L1: it fits at its own size.
  assert.deepEqual(fit('NOW SHOWING', 200), { text: 'NOW SHOWING', size: 20 });
  // L2: 20 characters are 200 px; in 150 px the size goes down exactly as far as needed.
  const down = fit('ABCDEFGHIJKLMNOPQRST', 150);
  assert.equal(down.text, 'ABCDEFGHIJKLMNOPQRST');
  assert.ok(Math.abs(down.size - 15) < 0.01, `${down.size}`);
  const floor = fit('ABCDEFGHIJKLMNOPQRST', 120);
  assert.ok(Math.abs(floor.size - 12) < 0.01, `${floor.size}: 60 % of 20`);
  // A line with a player's name may go down to 50 % (D254 2): 26 characters fit 143 px at size 11, whole.
  const named = fit('NOW PLAYING IN', 143, 'Living Room');
  assert.equal(named.text, 'NOW PLAYING IN Living Room');
  assert.ok(Math.abs(named.size - 11) < 0.01, `${named.size}: 55 % of 20`);
  // A fixed text still stops at 60 %: the same 55 % is no caption.
  assert.equal(fit('ABCDEFGHIJKLMNOPQRST', 110), null);
  // L3: 37 characters at size 10 are 185 px; 125 px holds 25, of which "NOW PLAYING IN " and the ellipsis are 16.
  assert.deepEqual(fit('NOW PLAYING IN', 125, 'Living Room Television'), { text: 'NOW PLAYING IN Living Ro…', size: 10 });
  // A space before the ellipsis goes with it.
  assert.deepEqual(fit('NOW PLAYING IN', 115, 'Living Room Television'), { text: 'NOW PLAYING IN Living…', size: 10 });
  // The head stays whole: no room for the head with a letter of the name is no caption (L7).
  assert.deepEqual(fit('NOW PLAYING IN', 85, 'Living Room'), { text: 'NOW PLAYING IN L…', size: 10 });
  assert.equal(fit('NOW PLAYING IN', 84, 'Living Room'), null);
  // A fixed text is never cut.
  assert.equal(fit('NOW SHOWING', 60), null);
  // A name that fits once the size goes down is not cut.
  const whole = fit('NOW PLAYING IN', 200, 'Kitchen');
  assert.equal(whole.text, 'NOW PLAYING IN Kitchen');
  assert.ok(whole.size < 20 && whole.size >= 10);
});

test('every fixed caption fits every built-in style and a text that cannot fit is not shown', () => {
  const measure = (text, size) => [...text].length * 0.8 * size;
  const styled = FRAMES.filter((f) => f.caption);
  assert.ok(styled.length >= 7);
  for (const frame of styled) {
    const { w, h, size } = frame.caption; // percent of a 1000 x 1500 image
    const width = w * 10;
    const start = h * 15 * (size / 100);
    for (const text of ['NOW SHOWING', 'NOW PLAYING', 'COMING SOON', 'ON THIS DAY IN 1972', '100 YEARS AGO TODAY']) {
      const got = fitCaption({ text, tail: '', width, size: start, measure });
      assert.notEqual(got, null, `${frame.id} ${text}`);
      assert.equal(got.text, text, `${frame.id} ${text}`);
      assert.ok(got.size >= 0.6 * start - 1e-9 && got.size <= start && measure(got.text, got.size) <= width + 1e-9, `${frame.id} ${text} ${got.size}`);
    }
  }
  assert.equal(fitCaption({ text: 'NOW PLAYING IN', tail: 'Kitchen', width: 100, size: 50, measure }), null);
});
