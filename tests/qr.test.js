import test from 'node:test';
import assert from 'node:assert/strict';
import { createQr } from '../js/qr.js';
import { encodeQr } from '../js/qr-encode.js';
import { createEmbyClient } from '../js/sources/emby.js';
import { createJellyfinClient } from '../js/sources/jellyfin.js';
import { createPlexClient } from '../js/sources/plex.js';

const LINK = `https://example.invalid/${'a'.repeat(90)}`; // version 7: 45 modules, 53 with the margin
const tick = () => new Promise((resolve) => setImmediate(resolve));
/** The path data the code of `link` has, to tell which link is drawn. */
const pathOf = (link) => {
  let path = '';
  encodeQr(link).modules.forEach((row, y) => row.forEach((dark, x) => dark && (path += `M${x + 4} ${y + 4}h1v1h-1z`)));
  return path;
};

/** `#qr` as far as createQr uses it, and what it shows: null when hidden, else its side and place. */
function element() {
  const el = { hidden: true, innerHTML: '', style: {}, parentElement: null };
  el.shown = () => (el.hidden ? null : { side: Number(/<svg width="(\d+)"/.exec(el.innerHTML)[1]), left: parseFloat(el.style.left), top: parseFloat(el.style.top) });
  return el;
}
const ctx = (ratingKey, { width = 1000, moving = false, settings = {} } = {}) => ({
  poster: ratingKey === null ? null : { ratingKey, source: 'random' },
  settings: { showQr: true, kioskMode: false, qrInKiosk: false, qrAllowLan: false, ...settings },
  box: { window: { x: 0, y: 0, w: width, h: width * 1.5 }, poster: { x: 0, y: 0, w: width, h: width * 1.5 } },
  moving,
});
function overlay(titleLink = async () => LINK) {
  const el = element();
  const lines = [];
  const client = { titleLink };
  const qr = createQr({ el, getClient: () => client, log: { info: (m) => lines.push(m), warn: (m) => lines.push(m), error: (m) => lines.push(m) } });
  return { el, lines, show: async (c) => (qr.update(c), tick()), qr };
}

/** Runs `fn` with a set of the pending 61 s timeouts (the overlay's next ask for a poster that stays up). Call after the fake timers are on. */
async function withRetries(fn) {
  const retries = new Set();
  const { setTimeout: start, clearTimeout: end } = globalThis;
  globalThis.setTimeout = (run, ms, ...a) => {
    const id = start(() => (retries.delete(id), run()), ms, ...a);
    if (ms === 61_000) retries.add(id);
    return id;
  };
  globalThis.clearTimeout = (id) => (retries.delete(id), end(id));
  try {
    await fn(retries);
  } finally {
    globalThis.setTimeout = start;
    globalThis.clearTimeout = end;
  }
}

test('a late link is dropped when its poster has gone', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const asked = [];
  const { el, qr, show } = overlay((poster) => new Promise((resolve) => asked.push({ key: poster.ratingKey, resolve })));
  await show(ctx('1'));
  assert.equal(el.shown(), null);
  await show(ctx('2'));
  asked[0].resolve(LINK);
  await tick();
  assert.equal(el.shown(), null, 'the answer for the poster that has gone');
  asked[1].resolve(LINK);
  await tick();
  assert.ok(el.shown());
  qr.update(ctx('3'));
  assert.equal(el.shown(), null, 'gone in the task of the change');
  assert.equal(el.innerHTML, '', 'and nothing of it is kept in the page');
  qr.update(ctx(null));
  assert.equal(el.shown(), null);
  asked[2].resolve(LINK);
  await tick();
  assert.equal(el.shown(), null, 'the answer for a blocked poster');
  await show(ctx('3', { moving: true }));
  asked[3].resolve(LINK);
  await tick();
  assert.equal(el.shown(), null, 'not while the posters move');
  qr.update(ctx('3'));
  assert.ok(el.shown(), 'at once when they have arrived');
  // A change that ends the right takes the code away in the call itself (K11).
  for (const settings of [{ showQr: false }, { kioskMode: true }, { qrAllowLan: true }]) {
    await show(ctx('3'));
    asked.at(-1).resolve(LINK);
    await tick();
    assert.ok(el.shown(), JSON.stringify(settings));
    qr.update(ctx('3', { settings }));
    assert.equal(el.shown(), null, JSON.stringify(settings));
  }
  await show(ctx('3', { settings: { kioskMode: true, qrInKiosk: true } }));
  asked.at(-1).resolve(LINK);
  await tick();
  assert.ok(el.shown(), 'on a kiosk the household allowed');
  // A code that is up goes in the task its poster is blocked or dropped, not only hidden.
  qr.update(ctx(null, { settings: { kioskMode: true, qrInKiosk: true } }));
  assert.equal(el.shown(), null, 'a blocked poster');
  assert.equal(el.innerHTML, '', 'and its code leaves the page');

  // The real clients: two servers that give the same item id and picture (D255 2 and 3).
  const fetchImpl = async () => new Response(JSON.stringify({ Items: [{ Id: '12', Name: 'A Film', Type: 'Movie', ImageTags: { Primary: 't' } }] }));
  for (const create of [createJellyfinClient, createEmbyClient]) {
    const of = (host) => create({ serverUrl: `http://${host}`, token: 'fake', fetchImpl });
    const linkOf = (host) => pathOf(create === createEmbyClient ? `http://${host}/web/index.html#!/item?id=12` : `http://${host}/web/#/details?id=12`);
    const give = async (from) => (await from.pool({ libraryKey: '1', unwatchedOnly: false }))[0];
    let now = of('a.test');
    const lan = element();
    const real = createQr({ el: lan, getClient: () => now, log: { warn() {} } });
    const draw = async (poster) => (real.update({ ...ctx('12', { settings: { qrAllowLan: true } }), poster }), tick());
    const old = await give(now);
    await draw(old);
    assert.ok(lan.innerHTML.includes(linkOf('a.test')), 'the link of the server that gave it');
    now = of('b.test'); // a Save
    await draw(old); // a layout before the new server has given anything
    assert.equal(lan.shown(), null);
    const fresh = await give(now);
    await draw(old); // and one after it has given the same id and picture
    assert.equal(lan.shown(), null, 'the old picture gets no code of the new server');
    await draw(fresh);
    assert.ok(lan.shown(), 'the same title drawn again by the new client has its code');
    assert.ok(lan.innerHTML.includes(linkOf('b.test')), 'with the new link');
    await draw(old); // an old picture that was still loading comes on over it
    assert.equal(lan.shown(), null, 'nor after the new server\'s own poster');
    // The same with the address switched on between: what was said without it does not stand with it.
    now = of('b.test');
    const again = await give(now);
    real.update({ ...ctx('12'), poster: old });
    await tick();
    await draw(old);
    await draw(again);
    assert.ok(lan.innerHTML.includes(linkOf('b.test')), 'the new client\'s own poster after the switch');
    real.update(ctx(null));
  }

  // A poster that waits for its server's identifier takes its next ask with it when its code is no longer wanted (D255 4).
  await withRetries(async (retries) => {
    for (const [what, last] of [['showQr off', ctx('1', { settings: { showQr: false } })], ['the poster blocked or dropped', ctx(null)]]) {
      let asks = 0;
      const titleLink = async () => (asks++, null);
      titleLink.wantsIdent = () => true;
      const client = { titleLink };
      const waiting = createQr({ el: element(), getClient: () => client, log: { warn() {} } });
      waiting.update(ctx('1'));
      await tick();
      assert.equal(retries.size, 1, `${what}: one ask pending`);
      waiting.update(last);
      assert.equal(retries.size, 0, `${what}: no timer left`);
      t.mock.timers.tick(61_000);
      await tick();
      assert.equal(asks, 1, `${what}: nothing asked a minute later`);
    }
  });
});

test('the code changes corner with each poster and every 10 minutes under one poster', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const { el, show } = overlay();
  await show(ctx('1'));
  const first = el.shown().left;
  await show(ctx('2'));
  const second = el.shown().left;
  assert.notEqual(second, first, 'the other corner at a change of poster');
  t.mock.timers.tick(599_000);
  await show(ctx('2'));
  assert.equal(el.shown().left, second, 'at 9:59 the same corner');
  t.mock.timers.tick(1000);
  assert.equal(el.shown().left, first, 'at 10:00 the other');
  t.mock.timers.tick(600_000);
  assert.equal(el.shown().left, second, 'and back ten minutes later');
  await show(ctx(null));
  await show(ctx('3'));
  assert.equal(el.shown().left, first, 'the other corner for the poster after a blocked one');
  await show(ctx(null));
  await show(ctx('3'));
  assert.equal(el.shown().left, first, 'the same title back keeps its corner: it is not a new poster');

  // Each poster starts opposite to where the one before it started, whatever the timer did meanwhile (D255 1). Twelve posters, each up
  // for the rotation and 2 s of loading.
  for (const rotation of [300, 600, 900, 1200]) {
    const run = overlay();
    const starts = [];
    let inFirst = 0;
    let all = 0;
    for (let n = 0; n < 12; n++) {
      await run.show(ctx(`${rotation}-${n}`));
      starts.push(run.el.shown().left);
      for (let s = 0; s < rotation + 2; s++) {
        t.mock.timers.tick(1000);
        all++;
        if (run.el.shown().left === starts[0]) inFirst++;
      }
    }
    assert.deepEqual(starts, starts.map((_, n) => (n % 2 ? starts[1] : starts[0])), `${rotation} s: the corner at each start alternates`);
    assert.notEqual(starts[1], starts[0], `${rotation} s`);
    assert.ok(inFirst / all >= 0.4 && inFirst / all <= 0.6, `${rotation} s: ${inFirst / all} of the time in one corner`);
    run.qr.update(ctx(null));
  }

  // The timer runs only while a code is wanted (D255 5): never more than one, none once it is not.
  const live = new Set();
  const { setInterval: start, clearInterval: end } = globalThis;
  globalThis.setInterval = (...a) => {
    const id = start(...a);
    live.add(id);
    return id;
  };
  globalThis.clearInterval = (id) => (live.delete(id), end(id));
  try {
    const run = overlay();
    // The same title as the one up where there is one, so it is the setting that stops the timer.
    for (const not of [ctx('2', { settings: { showQr: false } }), ctx('2', { settings: { kioskMode: true } }), ctx(null)]) {
      await run.show(not);
      assert.equal(live.size, 0, `no timer for ${JSON.stringify(not.settings)} and ${not.poster?.ratingKey}`);
      for (const key of ['1', '2', '2']) await run.show(ctx(key));
      assert.equal(live.size, 1, 'one while a code is wanted');
      await run.show(not);
      assert.equal(live.size, 0, 'and none when it is not');
    }
    await run.show(ctx('2'));
    const before = run.el.shown().left;
    t.mock.timers.tick(600_000);
    assert.notEqual(run.el.shown().left, before, 'the timer of a code wanted again still moves it');
    await run.show(ctx(null));
  } finally {
    globalThis.setInterval = start;
    globalThis.clearInterval = end;
  }
});

test('a module is a whole number of pixels and at least 3 or there is no code and one log line', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'] });
  assert.equal(encodeQr(LINK).size, 45);
  const { el, lines, show } = overlay();
  await show(ctx('1', { width: 1000 }));
  assert.equal(el.shown().side, 159, '3 px, not 3.8');
  await show(ctx('1', { width: 2000 }));
  assert.equal(el.shown().side, 371, '7 px: the largest within 20 %');
  await show(ctx('1', { width: 530 }));
  assert.equal(el.shown().side, 159, '159 px is 30 % of 530');
  assert.equal(lines.length, 0);
  for (const key of ['2', '3', '4']) await show(ctx(key, { width: 480 }));
  assert.equal(el.shown(), null);
  assert.equal(lines.length, 1, 'one line for three posters');
  assert.equal(lines[0].includes('example.invalid'), false, 'the link is not logged');
  await show(ctx('5', { width: 1000 }));
  await show(ctx('6', { width: 480 }));
  assert.equal(lines.length, 1, 'no new line for a code that fitted between (D255 6)');
  t.mock.timers.tick(599_999);
  await show(ctx('6b', { width: 480 }));
  assert.equal(lines.length, 1, 'still within the ten minutes');
  t.mock.timers.tick(1);
  await show(ctx('6c', { width: 480 }));
  await show(ctx('6d', { width: 480 }));
  assert.equal(lines.length, 2, 'a line again after ten minutes');
  t.mock.timers.setTime(0); // the clock of the wall can be set back
  await show(ctx('6e', { width: 480 }));
  assert.equal(lines.length, 3, 'a clock set back does not hold the line back');

  // It must fit the part of the window the poster box covers, below the player label.
  const low = ctx('7');
  low.box.poster = { x: 0, y: 0, w: 1000, h: 200 };
  await show(low);
  assert.ok(el.shown(), 'fits a short box');
  el.parentElement = { querySelector: () => ({ hidden: false, offsetTop: 0, offsetHeight: 90 }) };
  await show(low);
  assert.equal(el.shown(), null, 'not below the label of a short box');
  await show(ctx('7'));
  assert.equal(el.shown().top, 90, 'below the label');
  const narrow = ctx('7');
  narrow.box.poster = { x: 420, y: 0, w: 160, h: 1500 };
  await show(narrow);
  assert.equal(el.shown(), null, 'wider than the box');
  const long = overlay(async () => 'x'.repeat(214));
  await long.show(ctx('1'));
  assert.equal(long.el.shown(), null, 'a link longer than a code holds');
});

test('an identifier that comes later, and a source that is rebuilt', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'] });
  const el = element();
  const asked = [];
  const source = (gave) => {
    const titleLink = (poster) => new Promise((resolve) => asked.push({ poster, resolve }));
    titleLink.gave = () => gave;
    return { titleLink };
  };
  let client = source(true);
  const qr = createQr({ el, getClient: () => client, log: { warn() {} } });
  const show = async (poster) => (qr.update({ ...ctx('1'), poster: { ratingKey: '1', source: 'random', ...poster } }), tick());
  await show({});
  await show({ serverIdent: 'm' });
  assert.equal(asked.length, 2, 'asked again with the identifier');
  asked[1].resolve(LINK);
  await tick();
  assert.ok(el.shown());
  asked[0].resolve(null);
  await tick();
  assert.ok(el.shown(), 'the older answer does not undo the newer');

  client = source(true);
  qr.update({ ...ctx('1'), poster: { ratingKey: '1', source: 'random', serverIdent: 'm' } });
  assert.equal(el.shown(), null, 'a rebuilt source is asked again, and the old link is not kept meanwhile');
  assert.equal(asked.length, 3);
  asked[2].resolve(LINK);
  await tick();
  assert.ok(el.shown());

  client = source(false);
  await show({});
  assert.equal(el.shown(), null, 'another source: the code of the old one goes');
  assert.equal(asked.length, 3, 'and it is not asked about a poster it did not give');
  await show({ serverIdent: 'm' });
  assert.equal(asked.length, 4, 'a poster with its identifier names its own server');
  client = source(false);
  await show({ source: 'cache' });
  assert.equal(asked.length, 5, 'a cached poster is for the adapter to judge');

  // A pool that loads later, holding the same picture path, does not make the picture on screen this client's own.
  let gives = false;
  client = source(false);
  client.titleLink.gave = () => gives;
  const up = { ratingKey: '1', source: 'random' };
  qr.update({ ...ctx('1'), poster: up });
  gives = true;
  qr.update({ ...ctx('1'), poster: up });
  await tick();
  assert.equal(asked.length, 5, 'still not asked about it');

  // A pinned Plex poster whose identifier could not be read: no other poster comes, so the overlay asks again itself (D255 4).
  await withRetries(async (retries) => {
    let reads = 0;
    let failing = true;
    const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    const fetchImpl = async (url) => {
      if (new URL(url).pathname !== '/') return json({ MediaContainer: { Metadata: [{ ratingKey: '3', type: 'movie', thumb: '/t/3' }] } });
      reads++;
      return json({ MediaContainer: { machineIdentifier: 'm' } }, failing ? 503 : 200);
    };
    const plex = createPlexClient({ serverUrl: 'http://p.test', token: 'fake', fetchImpl });
    const [pinned] = await plex.pool({ libraryKey: '1', unwatchedOnly: false });
    const box = element();
    const own = createQr({ el: box, getClient: () => plex, log: { warn() {} } });
    const settle = async () => {
      for (let i = 0; i < 5; i++) await tick();
    };
    const draw = async (poster, settings = {}) => (own.update({ ...ctx('3', { settings }), poster }), settle());
    const run = async (ms) => (t.mock.timers.tick(ms), settle());
    await draw(pinned);
    assert.equal(reads, 1);
    assert.equal(box.shown(), null);
    await run(30_000);
    await draw(pinned); // a layout asks nothing
    await run(29_999);
    assert.equal(reads, 1, 'the overlay waits its minute');
    await run(1001);
    assert.equal(reads, 2, 'asked again after it, with the poster still up');
    assert.equal(box.shown(), null);
    failing = false;
    await run(60_000);
    assert.equal(reads, 2);
    await run(1000);
    assert.equal(reads, 3, 'and again while it fails');
    assert.ok(box.shown(), 'the code comes');
    assert.ok(box.innerHTML.includes(pathOf('https://app.plex.tv/desktop/#!/server/m/details?key=%2Flibrary%2Fmetadata%2F3')));
    assert.equal(retries.size, 0, 'no timer left once the code is there');

    // Nothing is left running when no code is wanted, and none starts where the identifier is not what is wanting.
    failing = true;
    const ends = [
      ['showQr off', () => ({ settings: { showQr: false } })],
      ['a kiosk', () => ({ settings: { kioskMode: true } })],
      ['no poster', () => ({ poster: null })],
      ['the identifier on the poster', (poster) => ({ poster: { ...poster, serverIdent: 'm' } })],
      ['a title with no page', (poster) => ({ poster: { ...poster, ratingKey: '4', itemType: undefined } })],
      ['a picture of another client', (poster) => ({ poster: { ...poster, ratingKey: '5', thumb: '/t/5' } })],
    ];
    for (const [what, change] of ends) {
      const source = createPlexClient({ serverUrl: 'http://p.test', token: 'fake', fetchImpl });
      const [poster] = await source.pool({ libraryKey: '1', unwatchedOnly: false });
      const one = createQr({ el: element(), getClient: () => source, log: { warn() {} } });
      const base = { ...ctx('3'), poster };
      one.update(base);
      await settle();
      assert.equal(retries.size, 1, `${what}: one while the identifier is wanting`);
      const next = change(poster);
      one.update({ ...base, ...('poster' in next ? { poster: next.poster } : {}), settings: { ...base.settings, ...next.settings } });
      await settle();
      assert.equal(retries.size, 0, `${what}: none left`);
      one.update(ctx(null));
    }
  });
});
