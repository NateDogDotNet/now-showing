import test from 'node:test';
import assert from 'node:assert/strict';
import { createInfoCaption, infoLine, placeLine } from '../js/info-caption.js';
import { createPosterCache } from '../js/poster-cache.js';

globalThis.location ??= { origin: 'http://localhost' };

const film = (extra = {}) => ({ ratingKey: '3', title: 'Velvet Curtain', itemType: 'movie', ...extra });
const episode = (extra = {}) => film({ itemType: 'episode', ...extra });
const all = { tagline: 'Nobody leaves early.', cast: ['Ada', 'Ben', 'Cora'], criticScore: 84, audienceRating: 8.1 };

test('the line says the tagline the cast or the score and nothing when the title has none', () => {
  assert.equal(infoLine(film(all), 'tagline'), 'Nobody leaves early.'); // I1
  assert.equal(infoLine(film(all), 'cast'), 'Starring Ada, Ben and Cora'); // I2
  assert.equal(infoLine(film({ cast: ['Ada', 'Ben'] }), 'cast'), 'Starring Ada and Ben'); // D256
  assert.equal(infoLine(film({ cast: ['Ada'] }), 'cast'), 'Starring Ada');
  assert.equal(infoLine(film({ cast: ['Ada', 'Ben', 'Cora', 'Dell'] }), 'cast'), 'Starring Ada, Ben and Cora');
  assert.equal(infoLine(film(all), 'score'), 'Critics 84 %');
  assert.equal(infoLine(film({ tagline: '<i>Once</i> only' }), 'tagline'), '<i>Once</i> only');
  // I5: no other field takes the place of a missing one.
  assert.equal(infoLine(film({ cast: all.cast, criticScore: 84, audienceRating: 8.1 }), 'tagline'), '');
  assert.equal(infoLine(film({ tagline: 'x', criticScore: 84, audienceRating: 8.1 }), 'cast'), '');
  assert.equal(infoLine(film({ tagline: 'x', cast: ['Ada'] }), 'score'), '');
  assert.equal(infoLine(film({ tagline: '   ' }), 'tagline'), '');
  assert.equal(infoLine(film({ cast: [] }), 'cast'), '');
  // I6
  assert.equal(infoLine(film(all), 'none'), '');
  assert.equal(infoLine(film(all), undefined), '');
  assert.equal(infoLine(null, 'tagline'), '');
  assert.equal(infoLine(null, 'score'), '');
});

test('a score names whose it is and 0 is no score', () => {
  assert.equal(infoLine(film({ criticScore: 100 }), 'score'), 'Critics 100 %'); // I3
  assert.equal(infoLine(film({ criticScore: 1, audienceRating: 9 }), 'score'), 'Critics 1 %');
  assert.equal(infoLine(film({ audienceRating: 8.1 }), 'score'), 'Audience 8.1 / 10'); // I4
  assert.equal(infoLine(film({ audienceRating: 8 }), 'score'), 'Audience 8.0 / 10');
  assert.equal(infoLine(film({ audienceRating: 10 }), 'score'), 'Audience 10.0 / 10');
  assert.equal(infoLine(film({ criticScore: 0, audienceRating: 8 }), 'score'), 'Audience 8.0 / 10'); // I7
  assert.equal(infoLine(film({ criticScore: 0 }), 'score'), '');
  assert.equal(infoLine(film({ audienceRating: 0 }), 'score'), '');
  assert.equal(infoLine(film({ audienceRating: 0.04 }), 'score'), '', 'it would read 0.0');
  assert.equal(infoLine(film({ criticScore: 0.4 }), 'score'), '', 'it would read 0 %');
  assert.equal(infoLine(film({ audienceRating: 10.5 }), 'score'), '');
  assert.equal(infoLine(film({ audienceRating: '8' }), 'score'), '');
  assert.equal(infoLine(film({ criticScore: 101, audienceRating: 8 }), 'score'), 'Audience 8.0 / 10');
});

test('an episode shows the score of its series and never its own', () => {
  assert.equal(infoLine(episode({ audienceRating: 9.1, seriesAudienceRating: 7.4 }), 'score'), 'Audience 7.4 / 10'); // I8
  assert.equal(infoLine(episode({ audienceRating: 9.1 }), 'score'), '');
  assert.equal(infoLine(episode({ criticScore: 90 }), 'score'), '', 'nor its own critic score');
  assert.equal(infoLine(episode({ seriesCriticScore: 60, seriesAudienceRating: 7.4 }), 'score'), 'Critics 60 %');
  assert.equal(infoLine(episode({ seriesCriticScore: 0, seriesAudienceRating: 7.4 }), 'score'), 'Audience 7.4 / 10');
  assert.equal(infoLine(episode({ seriesAudienceRating: 0.01 }), 'score'), '');
  assert.equal(infoLine(episode(all), 'tagline'), '', 'an episode has no tagline or cast');
  assert.equal(infoLine(episode(all), 'cast'), '');
  assert.equal(infoLine(film({ seriesCriticScore: 60, seriesAudienceRating: 7.4 }), 'score'), '', 'a film has no series');
});

/** The Cache API as much as the poster cache uses it. */
function fakeCaches() {
  const store = new Map();
  const cache = {
    put: async (url, res) => void store.set(url, res),
    match: async (url) => store.get(url)?.clone(),
    delete: async (url) => store.delete(url),
  };
  return { open: async () => cache, delete: async () => true };
}
function memory() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

test('a poster from the offline cache keeps its score line', async () => {
  const rows = [
    [film({ audienceRating: 8.1 }), 'Audience 8.1 / 10'],
    [film({ criticScore: 84 }), 'Critics 84 %'],
    [episode({ seriesAudienceRating: 7.4, audienceRating: 9.1 }), 'Audience 7.4 / 10'],
  ];
  for (const [poster, words] of rows) {
    assert.equal(infoLine(poster, 'score'), words, 'online');
    const cache = createPosterCache({ storage: memory(), caches: fakeCaches() });
    await cache.put({ ...poster, thumb: '/t/3' }, new Blob(['i']), { width: 600, height: 900 });
    const drawn = await cache.random();
    assert.equal(drawn.poster.source, 'cache');
    assert.equal(infoLine(drawn.poster, 'score'), words, 'offline');
  }
});

// ---------- where the line stands ----------

/** A window of 1000 x 1500 with the poster box on it: room is from 750 (the middle) down. */
const base = { box: { x: 100, y: 100, w: 1000, h: 1500 }, window: { x: 100, y: 100, w: 1000, h: 1500 }, height: 100, cardTop: null, progressTop: null, keepOff: [] };

test('the line stands at the foot, above the card or the bar, and not at all without room', () => {
  assert.deepEqual(placeLine(base), { left: 0, width: 1000, top: 1360 }); // 40 above the foot
  assert.equal(placeLine({ ...base, progressTop: 1497 }).top, 1360, 'the bar is below the margin already');
  assert.equal(placeLine({ ...base, progressTop: 1440 }).top, 1325, 'above a bar, with the gap');
  assert.equal(placeLine({ ...base, cardTop: 1200 }).top, 1085, 'above the first line of the card');
  assert.equal(placeLine({ ...base, cardTop: 1200, progressTop: 1497 }).top, 1085);
  assert.equal(placeLine({ ...base, height: 600, cardTop: 1365 }).top, 750, 'exactly at the middle');
  assert.equal(placeLine({ ...base, height: 601, cardTop: 1365 }), null, 'above the middle');
  assert.equal(placeLine({ ...base, keepOff: [{ x: 0, y: 1400, w: 100, h: 20 }] }), null, 'would touch');
  assert.equal(placeLine({ ...base, keepOff: [{ x: 0, y: 1340, w: 100, h: 20 }] }), null, 'touching is touching');
  assert.ok(placeLine({ ...base, keepOff: [{ x: 0, y: 1339, w: 100, h: 20 }] }));
  assert.ok(placeLine({ ...base, keepOff: [{ x: 0, y: 1400, w: 0, h: 0 }] }), 'an element with no box touches nothing');
});

test('the line stays inside the window and centred on it, whatever the box does', () => {
  // A box larger than the window (Size above 100 %): the window bounds the line.
  assert.deepEqual(placeLine({ ...base, box: { x: 0, y: -50, w: 1200, h: 1800 } }), { left: 100, width: 1000, top: 1510 });
  // A box moved to the right: the line is narrower, and still centred on the window.
  assert.deepEqual(placeLine({ ...base, box: { x: 300, y: 100, w: 1000, h: 1500 } }), { left: 0, width: 600, top: 1376 });
  // A box wholly below the middle of the window: the line does not stick out above the box, which would clip it.
  assert.equal(placeLine({ ...base, box: { x: 100, y: 900, w: 1000, h: 100 }, height: 90 }), null);
  // A box off the window has no room.
  assert.equal(placeLine({ ...base, box: { x: 700, y: 100, w: 1000, h: 1500 } }), null);

  let cases = 0;
  for (const scale of [0.5, 0.8, 1, 1.2, 1.5])
    for (const dx of [-600, -200, -40, 0, 40, 200, 600])
      for (const dy of [-700, -200, 0, 200, 700])
        for (const height of [30, 200, 900])
          for (const cardTop of [null, 100, 700, 1300]) {
            const box = { x: 100 + dx, y: 100 + dy, w: 1000 * scale, h: 1500 * scale };
            const got = placeLine({ ...base, box, height, cardTop });
            cases++;
            if (!got) continue;
            const x = box.x + got.left;
            const y = box.y + got.top;
            assert.ok(x >= 100 - 1e-6 && x + got.width <= 1100 + 1e-6 && x >= box.x - 1e-6 && x + got.width <= box.x + box.w + 1e-6, `across ${scale} ${dx}`);
            assert.ok(got.top >= 0 && y >= 850 - 1e-6 && y + height <= 1600 && y + height <= box.y + box.h, `down ${scale} ${dy} ${height}`);
            assert.ok(Math.abs(x + got.width / 2 - 600) < 1e-6, `centred ${scale} ${dx}`);
            if (cardTop !== null) assert.ok(got.top + height < cardTop, `above the card ${scale} ${dy} ${height}`);
          }
  assert.equal(cases, 5 * 7 * 5 * 3 * 4);
});

// ---------- the overlay ----------

/** As much of the elements as the overlay uses. */
function page({ cardLines = null } = {}) {
  const observers = [];
  class Observer {
    constructor(fn) {
      this.fn = fn;
      this.targets = new Set();
      observers.push(this);
    }
    observe(node) {
      this.targets.add(node);
    }
    disconnect() {
      this.targets.clear();
    }
  }
  const node = (extra = {}) => ({ hidden: true, offsetLeft: 0, offsetTop: 0, offsetWidth: 0, offsetHeight: 0, firstElementChild: null, ...extra });
  const childNodes = [];
  const el = {
    hidden: true,
    style: {},
    childNodes,
    dataset: {},
    offsetHeight: 60,
    ownerDocument: { createElement: () => ({ textContent: '' }), defaultView: { MutationObserver: Observer, ResizeObserver: Observer } },
    replaceChildren: (...nodes) => childNodes.splice(0, childNodes.length, ...nodes),
  };
  const titleCard = node(cardLines === null ? {} : { hidden: false, offsetTop: cardLines - 20, firstElementChild: { offsetTop: 20 } });
  const parts = { el, titleCard, playerLabel: node(), progress: node(), qr: node() };
  const watched = () => observers.reduce((n, o) => n + o.targets.size, 0);
  const fire = () => observers.filter((o) => o.targets.size).forEach((o) => o.fn([]));
  return { ...parts, watched, fire, overlay: createInfoCaption(parts) };
}
const ctx = (poster, mode = 'tagline') => ({ poster, settings: { infoCaption: mode }, box: { window: { x: 0, y: 0, w: 1000, h: 1500 }, poster: { x: 0, y: 0, w: 1000, h: 1500 } } });

test('the element is hidden and empty, and watches nothing, when there is nothing to say', () => {
  for (const nothing of [ctx(null), ctx(film({})), ctx(film(all), 'none'), { ...ctx(film(all)), box: null }]) {
    const p = page();
    p.overlay.update(ctx(film(all)));
    assert.equal(p.el.hidden, false);
    assert.equal(p.el.childNodes.length, 1);
    assert.ok(p.watched() > 0);
    const once = p.watched();
    p.overlay.update(ctx(film(all)));
    assert.equal(p.watched(), once, 'watched once, however many ctx come');
    p.overlay.update(nothing);
    assert.equal(p.el.hidden, true);
    assert.equal(p.el.childNodes.length, 0);
    assert.equal(p.watched(), 0);
  }
});

test('the words are set as text and the line is placed by what is on screen', () => {
  const p = page({ cardLines: 1300 });
  p.overlay.update(ctx(film({ tagline: '<i>x</i>' })));
  assert.equal(p.el.childNodes[0].textContent, '<i>x</i>');
  assert.equal(p.el.childNodes[0].dir, 'auto', 'right-to-left words are set right to left');
  assert.equal(p.el.style.left, '0px');
  assert.equal(p.el.style.width, '1000px');
  assert.equal(p.el.style.top, '1225px'); // 1300 - 15 - 60
  Object.assign(p.titleCard, { hidden: true });
  p.fire();
  assert.equal(p.el.style.top, '1400px', 'the card went: the foot');
  Object.assign(p.progress, { hidden: false, offsetTop: 1440 });
  p.fire();
  assert.equal(p.el.style.top, '1365px');
});

test('a line that only its height would make touch something is hidden too', () => {
  const p = page({ cardLines: 1300 });
  Object.assign(p.qr, { hidden: false, offsetTop: 1230, offsetWidth: 90, offsetHeight: 10 }); // above the line's foot, below its head
  p.overlay.update(ctx(film(all)));
  assert.equal(p.el.hidden, true);
  assert.equal(p.el.childNodes.length, 0);
});

test('a line with no room is hidden and empty, and comes back when there is room', () => {
  const p = page({ cardLines: 1300 });
  Object.assign(p.qr, { hidden: false, offsetTop: 1200, offsetWidth: 90, offsetHeight: 90 });
  p.overlay.update(ctx(film(all)));
  assert.equal(p.el.hidden, true);
  assert.equal(p.el.childNodes.length, 0);
  assert.ok(p.watched() > 0, 'it waits for room');
  p.qr.hidden = true;
  p.fire();
  assert.equal(p.el.hidden, false);
  assert.equal(p.el.childNodes[0].textContent, all.tagline);
  Object.assign(p.playerLabel, { hidden: false, offsetTop: 1200, offsetWidth: 90, offsetHeight: 90 });
  p.fire();
  assert.equal(p.el.hidden, true);
});
