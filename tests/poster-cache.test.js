import test from 'node:test';
import assert from 'node:assert/strict';
import { createPosterCache } from '../js/poster-cache.js';

globalThis.location ??= { origin: 'http://localhost' };

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

// Minimal Cache API: records every put/delete/match so tests can assert on writes.
function fakeCaches({ matchThrows = false } = {}) {
  const store = new Map();
  const calls = { put: 0, delete: [], match: 0 };
  const cache = {
    async put(url, res) {
      calls.put++;
      store.set(url, res);
    },
    async match(url) {
      calls.match++;
      if (matchThrows) throw new Error('boom');
      const res = store.get(url);
      return res ? res.clone() : undefined;
    },
    async delete(url) {
      calls.delete.push(url);
      return store.delete(url);
    },
  };
  return { caches: { open: async () => cache, delete: async () => true }, store, calls };
}

const poster = (n, thumb = `/t/${n}`, contentRating = undefined) => ({ ratingKey: String(n), title: `P${n}`, year: 2000 + n, thumb, contentRating });
const blob = (text = 'img') => new Blob([text], { type: 'image/jpeg' });
const size = (width, height = width * 1.5) => ({ width, height });

test('hit: same thumb and enough width returns the stored blob', async () => {
  const f = fakeCaches();
  const pc = createPosterCache({ storage: memoryStorage(), caches: f.caches });
  await pc.put(poster(1), blob('one'), size(600));
  const hit = await pc.lookup(poster(1), size(600));
  assert.equal(await hit.text(), 'one');
});

test('miss: nothing stored', async () => {
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  assert.equal(await pc.lookup(poster(1), size(600)), null);
});

test('miss: thumb changed', async () => {
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  await pc.put(poster(1, '/t/old'), blob(), size(600));
  assert.equal(await pc.lookup(poster(1, '/t/new'), size(600)), null);
});

test('miss: stored width smaller than requested', async () => {
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  await pc.put(poster(1), blob(), size(400));
  assert.equal(await pc.lookup(poster(1), size(500)), null);
});

test('hit: stored width larger than requested', async () => {
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  await pc.put(poster(1), blob(), size(800));
  assert.ok(await pc.lookup(poster(1), size(500)));
});

test('miss: entry without a recorded width (older index)', async () => {
  const storage = memoryStorage();
  storage.setItem('plexPoster.posterIndex', JSON.stringify([{ ratingKey: '1', thumb: '/t/1' }]));
  const pc = createPosterCache({ storage, caches: fakeCaches().caches });
  assert.equal(await pc.lookup(poster(1), size(100)), null);
});

test('miss: the Cache API get throwing', async () => {
  const storage = memoryStorage(); // shared, so the second cache sees the index the first wrote
  const good = createPosterCache({ storage, caches: fakeCaches().caches });
  await good.put(poster(1), blob(), size(600));
  const broken = createPosterCache({ storage, caches: fakeCaches({ matchThrows: true }).caches });
  assert.equal(await broken.lookup(poster(1), size(600)), null);
});

test('artwork change: miss, then one put, then served from the cache', async () => {
  const f = fakeCaches();
  const pc = createPosterCache({ storage: memoryStorage(), caches: f.caches });
  await pc.put(poster(1, '/t/old'), blob('old'), size(600));
  const changed = poster(1, '/t/new');
  assert.equal(await pc.lookup(changed, size(600)), null); // the one download
  await pc.put(changed, blob('new'), size(600));
  assert.equal(f.calls.put, 2);
  for (let i = 0; i < 3; i++) assert.equal(await (await pc.lookup(changed, size(600))).text(), 'new');
  assert.equal(f.calls.put, 2); // no further writes
  assert.equal(pc.entries().length, 1);
});

test('a non-numeric or non-finite limit falls back to 100 instead of emptying the cache', async () => {
  for (const bad of [undefined, NaN, 'abc', Infinity, null, '', false, [], 0, -5, '  ']) {
    const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches, limit: () => bad });
    await pc.put(poster(1), blob(), size(600));
    await pc.put(poster(2), blob(), size(600));
    assert.equal(pc.entries().length, 2, `limit ${String(bad)}`);
  }
});

test('delete removes the blob and the index entry', async () => {
  const f = fakeCaches();
  const pc = createPosterCache({ storage: memoryStorage(), caches: f.caches });
  await pc.put(poster(1), blob(), size(600));
  await pc.put(poster(2), blob(), size(600));
  await pc.delete('1');
  assert.deepEqual(pc.entries().map((e) => e.ratingKey), ['2']);
  assert.equal(f.store.size, 1);
});

test('miss: index says stored but the blob is gone', async () => {
  const f = fakeCaches();
  const pc = createPosterCache({ storage: memoryStorage(), caches: f.caches });
  await pc.put(poster(1), blob(), size(600));
  f.store.clear();
  assert.equal(await pc.lookup(poster(1), size(600)), null);
});

test('a hit neither writes the cache nor re-orders or rewrites the index', async () => {
  const f = fakeCaches();
  const storage = memoryStorage();
  let writes = 0;
  const counting = { ...storage, setItem: (k, v) => (writes++, storage.setItem(k, v)) };
  const pc = createPosterCache({ storage: counting, caches: f.caches });
  await pc.put(poster(1), blob(), size(600));
  await pc.put(poster(2), blob(), size(600));
  const putsBefore = f.calls.put;
  const writesBefore = writes;
  const orderBefore = pc.entries().map((e) => e.ratingKey);
  await pc.lookup(poster(1), size(600));
  assert.equal(f.calls.put, putsBefore);
  assert.equal(writes, writesBefore);
  assert.deepEqual(pc.entries().map((e) => e.ratingKey), orderBefore);
});

test('put records width and height in the index entry', async () => {
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  await pc.put(poster(1), blob(), size(600, 900));
  const [e] = pc.entries();
  assert.equal(e.width, 600);
  assert.equal(e.height, 900);
  assert.equal(e.thumb, '/t/1');
});

test('the default limit is 100 when none is given', async () => {
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  for (let i = 1; i <= 40; i++) await pc.put(poster(i), blob(), size(600));
  assert.equal(pc.entries().length, 40);
});

test('limit as a function is re-read on each put', async () => {
  let limit = 3;
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches, limit: () => limit });
  for (let i = 1; i <= 4; i++) await pc.put(poster(i), blob(), size(600));
  assert.equal(pc.entries().length, 3);
  limit = 2;
  await pc.put(poster(5), blob(), size(600));
  assert.deepEqual(pc.entries().map((e) => e.ratingKey), ['5', '4']);
  limit = 10;
  await pc.put(poster(6), blob(), size(600));
  assert.equal(pc.entries().length, 3);
});

test('eviction deletes the evicted entries from the cache', async () => {
  const f = fakeCaches();
  const pc = createPosterCache({ storage: memoryStorage(), caches: f.caches, limit: 2 });
  for (let i = 1; i <= 4; i++) await pc.put(poster(i), blob(), size(600));
  assert.equal(f.calls.delete.length, 2);
  assert.ok(f.calls.delete.some((u) => u.endsWith('/__posters__/1')));
  assert.ok(f.calls.delete.some((u) => u.endsWith('/__posters__/2')));
  assert.equal(f.store.size, 2);
  assert.equal(await pc.lookup(poster(1), size(600)), null);
});

test('unavailable caches: lookup is a miss, put is a no-op', async () => {
  const pc = createPosterCache({ storage: memoryStorage(), caches: undefined });
  assert.equal(pc.available, false);
  assert.equal(await pc.lookup(poster(1), size(600)), null);
  await pc.put(poster(1), blob(), size(600));
});

// ---- content rating (R-FILT-1) ----

test('put records the poster contentRating in the index entry ("" when it has none)', async () => {
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  await pc.put(poster(1, '/t/1', 'PG-13'), blob(), size(600));
  await pc.put(poster(2, '/t/2', 'gb/12A'), blob(), size(600));
  await pc.put(poster(3), blob(), size(600));
  const byKey = Object.fromEntries(pc.entries().map((e) => [e.ratingKey, e.contentRating]));
  assert.deepEqual(byKey, { 1: 'PG-13', 2: 'gb/12A', 3: '' });
});

// C7M2 (D35): a poster seen online refreshes its stored rating, so a re-rated title does not keep its old rating offline.
test('refreshRatings rewrites the stored rating from the poster, keeping the order and the other fields', async () => {
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  await pc.put(poster(1, '/t/1', 'PG'), blob(), size(600, 900));
  await pc.put(poster(2, '/t/2', 'G'), blob(), size(600, 900));
  const before = pc.entries();
  await pc.refreshRatings([poster(1, '/t/1', 'R')]);
  const after = pc.entries();
  assert.deepEqual(after.map((e) => e.ratingKey), before.map((e) => e.ratingKey), 'order unchanged');
  assert.equal(after.find((e) => e.ratingKey === '1').contentRating, 'R');
  assert.equal(after.find((e) => e.ratingKey === '2').contentRating, 'G', 'other entries untouched');
  assert.deepEqual({ ...after.find((e) => e.ratingKey === '1'), contentRating: 'PG' }, before.find((e) => e.ratingKey === '1'), 'every other field kept');
  await pc.refreshRatings([poster(2, '/t/2')]); // now unrated
  assert.equal(pc.entries().find((e) => e.ratingKey === '2').contentRating, '', 'a poster with no rating stores ""');
});

test('refreshRatings makes a re-rated title drop out of the offline draw under the limit', async () => {
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  await pc.put(poster(1, '/t/1', 'PG'), blob(), size(600));
  assert.equal((await pc.random(undefined, 'PG-13'))?.poster.ratingKey, '1');
  await pc.refreshRatings([poster(1, '/t/1', 'R')]);
  assert.equal(await pc.random(undefined, 'PG-13'), null);
});

test('refreshRatings ignores a poster that is not cached and writes nothing when the rating is unchanged', async () => {
  const f = fakeCaches();
  const storage = memoryStorage();
  let writes = 0;
  const counting = { ...storage, setItem: (k, v) => (writes++, storage.setItem(k, v)) };
  const pc = createPosterCache({ storage: counting, caches: f.caches });
  await pc.put(poster(1, '/t/1', 'PG'), blob(), size(600));
  const writesBefore = writes;
  const putsBefore = f.calls.put;
  await pc.refreshRatings([poster(9, '/t/9', 'R')]);
  await pc.refreshRatings([poster(1, '/t/1', 'PG')]);
  assert.equal(writes, writesBefore, 'no index write');
  assert.equal(f.calls.put, putsBefore, 'no cache write');
  assert.deepEqual(pc.entries().map((e) => e.ratingKey), ['1'], 'no entry was added');
});

async function filled(ratings) {
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  for (const [i, r] of ratings.entries()) await pc.put(poster(i + 1, `/t/${i + 1}`, r), blob(`b${i + 1}`), size(600));
  return pc;
}
const drawKeys = async (pc, limit, excludeKey, draws = 60) => {
  const seen = new Set();
  for (let i = 0; i < draws; i++) {
    const hit = await pc.random(excludeKey, limit);
    seen.add(hit ? hit.poster.ratingKey : null);
  }
  return [...seen].sort();
};

test('random() skips entries above the limit while a limit is set', async () => {
  const pc = await filled(['G', 'PG-13', 'R', 'TV-MA', 'NC-17', 'gb/12', 'gb/15']);
  assert.deepEqual(await drawKeys(pc, 'PG-13'), ['1', '2', '6']);
  assert.deepEqual(await drawKeys(pc, 'R'), ['1', '2', '3', '4', '6', '7']);
  assert.deepEqual(await drawKeys(pc, 'G'), ['1']);
});

test('random() skips entries without a stored rating (cached before 2.1) while a limit is set', async () => {
  const storage = memoryStorage();
  storage.setItem('plexPoster.posterIndex', JSON.stringify([{ ratingKey: '9', title: 'Old', thumb: '/t/9', width: 600 }, { ratingKey: '8', title: 'Blank', thumb: '/t/8', width: 600, contentRating: '' }]));
  const f = fakeCaches();
  const pc = createPosterCache({ storage, caches: f.caches });
  await pc.put(poster(1, '/t/1', 'G'), blob(), size(600));
  const cache = await f.caches.open();
  await cache.put('http://localhost/__posters__/9', new Response('x'));
  await cache.put('http://localhost/__posters__/8', new Response('x'));
  assert.deepEqual(await drawKeys(pc, 'NC-17'), ['1']);
  assert.deepEqual(await drawKeys(pc, ''), ['1', '8', '9']);
});

test('random() skips unmapped and non-string ratings while a limit is set', async () => {
  const pc = await filled(['gb/XX', 'Not Rated', 'NR', 'G']);
  assert.deepEqual(await drawKeys(pc, 'NC-17'), ['4']);
});

test('random() with no limit (or none given) draws from every entry', async () => {
  const pc = await filled(['G', 'R', undefined, 'NC-17']);
  assert.deepEqual(await drawKeys(pc, ''), ['1', '2', '3', '4']);
  assert.deepEqual(await drawKeys(pc, undefined), ['1', '2', '3', '4']);
  assert.deepEqual(await drawKeys(pc), ['1', '2', '3', '4']);
});

test('random() returns null when nothing in the cache is allowed', async () => {
  const pc = await filled(['R', 'NC-17', undefined]);
  assert.equal(await pc.random(undefined, 'PG-13'), null);
});

test('random() with a limit still honours excludeKey and returns the blob', async () => {
  const pc = await filled(['G', 'PG', 'R']);
  assert.deepEqual(await drawKeys(pc, 'PG-13', '1'), ['2']);
  const hit = await pc.random('1', 'PG-13');
  assert.equal(hit.poster.ratingKey, '2');
  assert.equal(hit.poster.source, 'cache');
  assert.equal(hit.poster.contentRating, 'PG');
  assert.equal(await hit.blob.text(), 'b2');
  // only one allowed entry and it is the excluded one: it is still the only choice (the same rule as without a limit)
  assert.equal((await pc.random('1', 'G'))?.poster.ratingKey, '1');
});

// D73 (review finding 1): a now-playing episode is keyed by its show, but its own rating is not the show's.
const episodePoster = (n, contentRating) => ({ ...poster(n, `/t/${n}`, contentRating), episodeRating: true });

test('an episode poster never changes the stored rating of its show, through put or refreshRatings', async () => {
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  await pc.put(poster(1, '/t/1', 'TV-MA'), blob(), size(600, 900)); // the show, from the pool
  await pc.put(episodePoster(1, 'TV-PG'), blob(), size(600, 900));
  assert.equal(pc.entries().find((e) => e.ratingKey === '1').contentRating, 'TV-MA', 'put keeps the show rating');
  pc.refreshRatings([episodePoster(1, 'TV-PG')]);
  assert.equal(pc.entries().find((e) => e.ratingKey === '1').contentRating, 'TV-MA', 'refreshRatings keeps the show rating');
  assert.equal(await pc.random(undefined, 'PG'), null, 'the TV-MA show stays hidden under PG offline');
});

test('an episode without a rating never stores "" over the show rating, and a new episode-only entry has no rating (fails closed)', async () => {
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  await pc.put(poster(1, '/t/1', 'PG'), blob(), size(600, 900));
  await pc.put(episodePoster(1, undefined), blob(), size(600, 900));
  pc.refreshRatings([episodePoster(1, undefined)]);
  assert.equal(pc.entries().find((e) => e.ratingKey === '1').contentRating, 'PG');
  assert.equal((await pc.random(undefined, 'PG'))?.poster.ratingKey, '1');
  await pc.put(episodePoster(2, 'G'), blob(), size(600, 900));
  assert.equal(pc.entries().find((e) => e.ratingKey === '2').contentRating, '', 'show never seen: unknown, so hidden under a limit');
});

test('the show rating still follows Plex when the show item itself is seen', async () => {
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  await pc.put(poster(1, '/t/1', 'TV-MA'), blob(), size(600, 900));
  pc.refreshRatings([poster(1, '/t/1', 'TV-PG')]);
  assert.equal(pc.entries().find((e) => e.ratingKey === '1').contentRating, 'TV-PG');
  await pc.put({ ...poster(1, '/t/1', 'TV-14'), episodeRating: false }, blob(), size(600, 900));
  assert.equal(pc.entries().find((e) => e.ratingKey === '1').contentRating, 'TV-14');
});

// D75: a series rating (non-empty) is stored under the show's key; an empty one never overwrites.
test('seriesRating is stored under the show key by put and refreshRatings, even beside a different own rating', async () => {
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  await pc.put({ ...episodePoster(1, 'TV-MA'), episodeRating: undefined, seriesRating: 'TV-PG' }, blob(), size(600, 900));
  assert.equal(pc.entries().find((e) => e.ratingKey === '1').contentRating, 'TV-PG', 'a show first seen through an episode');
  pc.refreshRatings([{ ...episodePoster(1, 'TV-MA'), episodeRating: undefined, seriesRating: 'PG-13' }]);
  assert.equal(pc.entries().find((e) => e.ratingKey === '1').contentRating, 'PG-13', 'follows the series rating');
});

test('an empty seriesRating never overwrites the stored show rating', async () => {
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  await pc.put(poster(1, '/t/1', 'PG'), blob(), size(600, 900));
  const empty = { ...episodePoster(1, 'TV-MA'), seriesRating: '' };
  await pc.put(empty, blob(), size(600, 900));
  pc.refreshRatings([empty]);
  assert.equal(pc.entries().find((e) => e.ratingKey === '1').contentRating, 'PG');
});

// rating-recheck-batch (D80): one index read and at most one index write for a whole list of posters.
function countingStorage() {
  const inner = memoryStorage();
  const counts = { reads: 0, writes: 0 };
  return {
    counts,
    getItem: (k) => (counts.reads++, inner.getItem(k)),
    setItem: (k, v) => (counts.writes++, inner.setItem(k, v)),
    removeItem: (k) => inner.removeItem(k),
  };
}

test('refreshRatings reads the index once and writes it at most once for N cached entries and N posters', async () => {
  const storage = countingStorage();
  const pc = createPosterCache({ storage, caches: fakeCaches().caches });
  const n = 40;
  for (let i = 1; i <= n; i++) await pc.put(poster(i, `/t/${i}`, 'PG'), blob(), size(600, 900));
  storage.counts.reads = 0;
  storage.counts.writes = 0;
  pc.refreshRatings(Array.from({ length: n }, (_, i) => poster(i + 1, `/t/${i + 1}`, 'R')));
  assert.equal(storage.counts.reads, 1, 'one index read');
  assert.equal(storage.counts.writes, 1, 'one index write');
  assert.ok(pc.entries().every((e) => e.contentRating === 'R'), 'every changed rating applied');
});

test('refreshRatings writes nothing when no rating changed, and reads once', async () => {
  const storage = countingStorage();
  const pc = createPosterCache({ storage, caches: fakeCaches().caches });
  for (let i = 1; i <= 5; i++) await pc.put(poster(i, `/t/${i}`, 'PG'), blob(), size(600, 900));
  storage.counts.reads = 0;
  storage.counts.writes = 0;
  pc.refreshRatings([1, 2, 3, 4, 5, 99].map((i) => poster(i, `/t/${i}`, 'PG'))); // 99 is not cached
  assert.equal(storage.counts.reads, 1);
  assert.equal(storage.counts.writes, 0);
  pc.refreshRatings([]);
  assert.equal(storage.counts.writes, 0, 'an empty list writes nothing');
});

test('refreshRatings applies the episode and series rules per poster inside one batch', async () => {
  const storage = countingStorage();
  const pc = createPosterCache({ storage, caches: fakeCaches().caches });
  for (let i = 1; i <= 5; i++) await pc.put(poster(i, `/t/${i}`, 'TV-MA'), blob(), size(600, 900));
  storage.counts.writes = 0;
  pc.refreshRatings([
    episodePoster(1, 'TV-PG'), // episode, no series rating: the show keeps TV-MA (D73)
    { ...episodePoster(2, 'TV-MA'), episodeRating: undefined, seriesRating: 'PG' }, // series rating wins (D75)
    { ...episodePoster(3, 'TV-MA'), seriesRating: '' }, // empty series rating: the stored one is kept
    poster(4, '/t/4', 'G'), // a show seen itself follows Plex
    poster(5, '/t/5'), // no rating: stored as ''
  ]);
  const byKey = new Map(pc.entries().map((e) => [e.ratingKey, e.contentRating]));
  assert.equal(byKey.get('1'), 'TV-MA');
  assert.equal(byKey.get('2'), 'PG');
  assert.equal(byKey.get('3'), 'TV-MA');
  assert.equal(byKey.get('4'), 'G');
  assert.equal(byKey.get('5'), '');
  assert.equal(storage.counts.writes, 1, 'the three changes share one write');
});

test('refreshRatings keeps the order and the other fields, and adds no entry', async () => {
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  await pc.put(poster(1, '/t/1', 'PG'), blob(), size(600, 900));
  await pc.put(poster(2, '/t/2', 'G'), blob(), size(600, 900));
  const before = pc.entries();
  pc.refreshRatings([poster(1, '/t/1', 'R'), poster(9, '/t/9', 'R')]);
  const after = pc.entries();
  assert.deepEqual(after.map((e) => e.ratingKey), before.map((e) => e.ratingKey));
  assert.deepEqual({ ...after.find((e) => e.ratingKey === '1'), contentRating: 'PG' }, before.find((e) => e.ratingKey === '1'));
  assert.equal(after.length, 2, 'the uncached poster was not added');
});

test('there is no per-poster refreshRating: callers use the batch', () => {
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  assert.equal(typeof pc.refreshRatings, 'function');
  assert.equal(pc.refreshRating, undefined);
});

test('refreshRatings keeps going past an unchanged poster and an uncached one, and applies a later change with one write', async () => {
  const storage = countingStorage();
  const pc = createPosterCache({ storage, caches: fakeCaches().caches });
  await pc.put(poster(1, '/t/1', 'PG'), blob(), size(600, 900));
  await pc.put(poster(2, '/t/2', 'PG'), blob(), size(600, 900));
  storage.counts.writes = 0;
  pc.refreshRatings([poster(1, '/t/1', 'PG'), poster(9, '/t/9', 'R'), poster(2, '/t/2', 'R')]); // unchanged, not cached, changed
  assert.equal(pc.entries().find((e) => e.ratingKey === '2').contentRating, 'R', 'the later poster was applied');
  assert.equal(pc.entries().find((e) => e.ratingKey === '1').contentRating, 'PG');
  assert.equal(storage.counts.writes, 1, 'exactly one index write');
});

// ---- the poster selection (R-SEL-1, D107): the entry records where it belongs; a narrowing selection draws only what does ----

import { selectionOf } from '../js/selection.js';

const where = (n, extra) => ({ ...poster(n, `/t/${n}`, 'G'), ...extra });
const two = selectionOf({ libraryKeys: ['1', '3'] });
const drawn = async (pc, selection, limit = '') => {
  const keys = new Set();
  for (let i = 0; i < 40; i++) keys.add((await pc.random(undefined, limit, selection))?.poster.ratingKey ?? null);
  return [...keys].sort();
};

test('put records the library, genres and collection or playlist membership of the poster', async () => {
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  await pc.put(where(1, { libraryKey: '3', genres: ['Comedy'], members: ['collection:101'] }), blob(), size(300));
  const [entry] = pc.entries();
  assert.deepEqual([entry.libraryKey, entry.genres, entry.members], ['3', ['Comedy'], ['collection:101']]);
  await pc.put(where(2), blob(), size(300));
  const plain = pc.entries().find((e) => e.ratingKey === '2');
  assert.deepEqual(['libraryKey' in plain, 'genres' in plain, 'members' in plain], [false, false, false], 'nothing recorded when the poster does not say');
});

test('put keeps what an entry already records when the new poster says nothing, and replaces it when it does', async () => {
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  await pc.put(where(1, { libraryKey: '1', genres: ['Drama'], members: ['playlist:201'] }), blob(), size(300));
  await pc.put(where(1), blob(), size(300)); // e.g. shown again as the playing title
  let e = pc.entries()[0];
  assert.deepEqual([e.libraryKey, e.genres, e.members], ['1', ['Drama'], ['playlist:201']]);
  await pc.put(where(1, { libraryKey: '3', genres: ['Comedy'], members: ['collection:101'] }), blob(), size(300));
  e = pc.entries()[0];
  assert.deepEqual([e.libraryKey, e.genres], ['3', ['Comedy']]);
  assert.deepEqual(e.members, ['playlist:201', 'collection:101'], 'memberships accumulate (r2 gap 8)');
});

test('refreshRatings upgrades an old entry with the membership a poster seen online carries, and writes nothing when it already matches', async () => {
  const storage = memoryStorage();
  const pc = createPosterCache({ storage, caches: fakeCaches().caches });
  await pc.put(where(1), blob(), size(300));
  pc.refreshRatings([where(1, { libraryKey: '1', genres: ['Comedy'] })]);
  let e = pc.entries()[0];
  assert.deepEqual([e.libraryKey, e.genres], ['1', ['Comedy']]);
  const raw = storage.getItem('plexPoster.posterIndex');
  let writes = 0;
  const counting = { ...storage, getItem: (k) => storage.getItem(k), setItem: (k, v) => (writes++, storage.setItem(k, v)) };
  const again = createPosterCache({ storage: counting, caches: fakeCaches().caches });
  again.refreshRatings([where(1, { libraryKey: '1', genres: ['Comedy'] })]);
  assert.equal(writes, 0);
  assert.equal(storage.getItem('plexPoster.posterIndex'), raw);
  pc.refreshRatings([where(1, { members: ['collection:101'] })]);
  e = pc.entries()[0];
  assert.deepEqual([e.libraryKey, e.genres, e.members], ['1', ['Comedy'], ['collection:101']], 'a poster that records only membership leaves the rest');
});

test('random() with no selection, or the 2.2 selection, draws every entry as before, old ones included', async () => {
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  await pc.put(where(1), blob(), size(300));
  await pc.put(where(2, { libraryKey: '1' }), blob(), size(300));
  assert.deepEqual(await drawn(pc, undefined), ['1', '2']);
  assert.deepEqual(await drawn(pc, null), ['1', '2']);
  assert.deepEqual(await drawn(pc, selectionOf({ libraryKey: '1' })), ['1', '2']);
});

test('random() under a narrowing selection never draws an entry without the new fields', async () => {
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  await pc.put(where(1), blob(), size(300)); // cached before 2.3
  await pc.put(where(2, { libraryKey: '3' }), blob(), size(300));
  assert.deepEqual(await drawn(pc, two), ['2']);
  assert.deepEqual(await drawn(pc, selectionOf({ libraryKeys: ['1'], genres: [{ key: '', title: 'Comedy' }] })), [null]);
  assert.deepEqual(await drawn(pc, selectionOf({ libraryKeys: ['1'], ratings: ['G'] })), [null], 'a rating subset narrows too');
  assert.deepEqual(await drawn(pc, selectionOf({ libraryKeys: ['1'], source: { kind: 'playlist', key: '201' } })), [null]);
});

test('random() under a library, genre and rating selection draws only entries that record membership of it', async () => {
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  await pc.put(where(1, { libraryKey: '1', genres: ['Comedy'] }), blob(), size(300));
  await pc.put(where(2, { libraryKey: '1', genres: ['Drama'] }), blob(), size(300));
  await pc.put(where(3, { libraryKey: '3', genres: ['Comedy'] }), blob(), size(300));
  await pc.put({ ...poster(4, '/t/4', 'PG'), libraryKey: '1', genres: ['Comedy'] }, blob(), size(300));
  assert.deepEqual(await drawn(pc, selectionOf({ libraryKeys: ['1'], genres: [{ key: '', title: 'Comedy' }] })), ['1', '4']);
  assert.deepEqual(await drawn(pc, selectionOf({ libraryKeys: ['1'], genres: [{ key: '', title: 'Comedy' }], ratings: ['PG'] })), ['4']);
  assert.deepEqual(await drawn(pc, selectionOf({ libraryKeys: ['1', '3'] })), ['1', '2', '3', '4']);
});

test('random() under a collection or playlist draws only members of it', async () => {
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  await pc.put(where(1, { libraryKey: '1', members: ['collection:101'] }), blob(), size(300));
  await pc.put(where(2, { libraryKey: '1', members: ['playlist:101'] }), blob(), size(300));
  await pc.put(where(3, { libraryKey: '1' }), blob(), size(300));
  assert.deepEqual(await drawn(pc, selectionOf({ libraryKey: '1', source: { kind: 'collection', key: '101' } })), ['1']);
  assert.deepEqual(await drawn(pc, selectionOf({ libraryKey: '1', source: { kind: 'playlist', key: '101' } })), ['2']);
});

test('random(): the household limit still applies on top of the selection, and a selection never relaxes it', async () => {
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  await pc.put({ ...poster(1, '/t/1', 'R'), libraryKey: '1', genres: ['Comedy'] }, blob(), size(300));
  await pc.put({ ...poster(2, '/t/2', 'G'), libraryKey: '1', genres: ['Comedy'] }, blob(), size(300));
  const comedy = selectionOf({ libraryKeys: ['1'], genres: [{ key: '', title: 'Comedy' }] });
  assert.deepEqual(await drawn(pc, comedy, 'PG'), ['2']);
  assert.deepEqual(await drawn(pc, selectionOf({ libraryKeys: ['1'], ratings: ['R'] }), 'PG'), [null], 'the chosen R is above the limit');
});

test('r2 gap 8: put and refreshRatings add a membership without losing the others, and never list one twice', async () => {
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  await pc.put(where(1, { libraryKey: '1', members: ['collection:101'] }), blob(), size(300));
  await pc.put(where(1, { libraryKey: '1', members: ['playlist:201'] }), blob(), size(300));
  await pc.put(where(1, { libraryKey: '1', members: ['playlist:201'] }), blob(), size(300));
  assert.deepEqual(pc.entries()[0].members, ['collection:101', 'playlist:201']);
  pc.refreshRatings([where(1, { members: ['collection:102'] })]);
  pc.refreshRatings([where(1, { members: ['collection:102', 'collection:101'] })]);
  assert.deepEqual(pc.entries()[0].members, ['collection:101', 'playlist:201', 'collection:102']);
  assert.deepEqual(await drawn(pc, selectionOf({ libraryKey: '1', source: { kind: 'collection', key: '101' } })), ['1'], 'still a member of the first source');
  assert.deepEqual(await drawn(pc, selectionOf({ libraryKey: '1', source: { kind: 'playlist', key: '201' } })), ['1']);
});

test('r2 gap 8: a source listing loaded online takes the membership from cached entries that are no longer in it, and touches nothing else', async () => {
  const storage = memoryStorage();
  const pc = createPosterCache({ storage, caches: fakeCaches().caches });
  await pc.put(where(1, { libraryKey: '1', members: ['collection:101', 'playlist:201'] }), blob(), size(300));
  await pc.put(where(2, { libraryKey: '1', members: ['collection:101'] }), blob(), size(300));
  await pc.put(where(3, { libraryKey: '1', genres: ['Drama'] }), blob(), size(300));
  pc.syncMembers('collection:101', ['1', '9']); // title 2 left the collection
  const by = Object.fromEntries(pc.entries().map((e) => [e.ratingKey, e]));
  assert.deepEqual(by[1].members, ['collection:101', 'playlist:201'], 'still listed: kept');
  assert.equal('members' in by[2], false, 'its only membership went, so the field goes');
  assert.deepEqual(by[3].genres, ['Drama'], 'an entry with no membership is untouched');
  pc.syncMembers('playlist:201', []);
  assert.deepEqual(pc.entries().find((e) => e.ratingKey === '1').members, ['collection:101'], 'another source keeps its own');
  assert.deepEqual(await drawn(pc, selectionOf({ libraryKey: '1', source: { kind: 'collection', key: '101' } })), ['1'], 'the title that left is no longer drawn offline');
  let writes = 0;
  const counting = { getItem: (k) => storage.getItem(k), setItem: (k, v) => (writes++, storage.setItem(k, v)) };
  createPosterCache({ storage: counting, caches: fakeCaches().caches }).syncMembers('collection:101', ['1']);
  assert.equal(writes, 0, 'nothing to remove: nothing written');
});

// ---- several servers: every entry carries the id of its server (D156 2, 3, D157 1, 2, 9) ----

const JF_ID = 'jf-1';
const scopedPoster = (n, extra = {}) => ({ ...poster(n), ratingKey: `@${JF_ID}/${n}`, thumb: `@${JF_ID}//t/${n}`, ...extra });

test('clearServer removes one server\'s index entries and blobs and nothing of the others; a bare key is the carried entry\'s (D157 1, 2)', async () => {
  const f = fakeCaches();
  const cache = createPosterCache({ storage: memoryStorage(), caches: f.caches });
  await cache.put(poster(1), blob(), size(300)); // stored by 2.4.0: bare
  await cache.put(poster(2), blob(), size(300));
  await cache.put(scopedPoster(1), blob(), size(300)); // the same title number on another server is another poster
  await cache.put({ ...scopedPoster(5), ratingKey: '@em-1/5' }, blob(), size(300));
  assert.equal(cache.entries().length, 4);

  await cache.clearServer({ id: JF_ID, carried: false });
  assert.deepEqual(cache.entries().map((e) => e.ratingKey).sort(), ['1', '2', '@em-1/5'], 'only the Jellyfin entry is gone; the bare ones are the carried entry\'s');
  assert.equal(await cache.get(`@${JF_ID}/1`), null, 'its blob is gone');
  assert.ok(await cache.get('1'), 'the bare entry\'s blob stays');

  await cache.clearServer({ id: '', carried: true });
  assert.deepEqual(cache.entries().map((e) => e.ratingKey), ['@em-1/5'], 'the carried entry goes with its bare keys, and no scoped one of another server');
  assert.equal(await cache.get('1'), null);
  assert.ok(await cache.get('@em-1/5'));
});

test('clearServer writes nothing when the server has no entry', async () => {
  const writes = [];
  const storage = { ...memoryStorage(), setItem: (k) => writes.push(k) };
  const cache = createPosterCache({ storage, caches: fakeCaches().caches });
  await cache.clearServer({ id: JF_ID, carried: false });
  assert.deepEqual(writes, []);
});

test('an offline draw skips an entry whose server is not in the list, and takes one whose server is only down (D157 9)', async () => {
  const f = fakeCaches();
  const cache = createPosterCache({ storage: memoryStorage(), caches: f.caches });
  await cache.put({ ...poster(1), contentRating: 'G' }, blob(), size(300));
  await cache.put({ ...scopedPoster(2), contentRating: 'G' }, blob(), size(300));
  await cache.put({ ...scopedPoster(3), ratingKey: '@gone-1/3', contentRating: 'G' }, blob(), size(300));
  const inList = (key) => key === '1' || key.startsWith(`@${JF_ID}/`);
  const seen = new Set();
  for (let i = 0; i < 40; i++) seen.add((await cache.random(undefined, 'PG', null, inList)).poster.ratingKey);
  assert.deepEqual([...seen].sort(), ['1', `@${JF_ID}/2`], 'a server that is down is still in the list; a server that is gone is not');
});

test('an entry is rated and drawn under the limit in force whichever server it came from (D37)', async () => {
  const f = fakeCaches();
  const cache = createPosterCache({ storage: memoryStorage(), caches: f.caches });
  await cache.put({ ...poster(1), contentRating: 'G' }, blob(), size(300));
  await cache.put({ ...scopedPoster(2), contentRating: 'R' }, blob(), size(300));
  await cache.put({ ...scopedPoster(3), contentRating: '' }, blob(), size(300));
  for (let i = 0; i < 20; i++) assert.equal((await cache.random(undefined, 'PG')).poster.ratingKey, '1', 'the R and the unrated entry of the second server are never drawn');
});

// ---- a TMDB image or reply older than 180 days is never served (D203 8, D210 6, 7) ----

const DAY = 86_400_000;
const LIFE = 180 * DAY;
const tmdbPoster = (n, thumb = `/tmdb-${n}.jpg`, contentRating = 'PG') => ({ ratingKey: `movie:${n}`, title: `T${n}`, year: '2020', thumb, contentRating });
/** A cache whose clock the test moves. */
const clocked = (start = 1_800_000_000_000) => {
  const clock = { t: start };
  const f = fakeCaches();
  const pc = createPosterCache({ storage: memoryStorage(), caches: f.caches, now: () => clock.t });
  return { clock, pc, f };
};

test('a TMDB entry is served while it is under 180 days old and not from the 180th day on: 180 x 86 400 000 ms exactly is expired (T5)', async () => {
  for (const [age, served] of [[0, true], [1, true], [LIFE - 1, true], [LIFE, false], [LIFE + 1, false], [LIFE * 2, false]]) {
    const { clock, pc } = clocked();
    await pc.put(tmdbPoster(1), blob('art'), size(600));
    clock.t += age;
    const hit = await pc.lookup(tmdbPoster(1), size(600));
    assert.equal(hit !== null, served, `lookup at ${age} ms`);
    const offline = await pc.random(undefined, '', null);
    assert.equal(offline !== null, served, `offline draw at ${age} ms`);
  }
});

test('a TMDB entry with no stored time, a time that is not a finite number, or a time in the future is expired (T6)', async () => {
  for (const savedAt of [undefined, null, 'yesterday', NaN, Infinity, -Infinity, {}, [], 1_800_000_000_001, 1_800_000_000_000 + DAY]) {
    const storage = memoryStorage();
    const f = fakeCaches();
    const pc = createPosterCache({ storage, caches: f.caches, now: () => 1_800_000_000_000 });
    await pc.put(tmdbPoster(1), blob('art'), size(600));
    const index = JSON.parse(storage.getItem('plexPoster.posterIndex'));
    if (savedAt === undefined) delete index[0].savedAt;
    else index[0].savedAt = savedAt;
    storage.setItem('plexPoster.posterIndex', JSON.stringify(index));
    assert.equal(await pc.lookup(tmdbPoster(1), size(600)), null, `lookup, savedAt ${String(savedAt)}`);
    assert.equal(await pc.random(undefined, '', null), null, `offline draw, savedAt ${String(savedAt)}`);
  }
  // A time equal to now is an age of zero: served.
  const { pc } = clocked();
  await pc.put(tmdbPoster(2), blob('art'), size(600));
  assert.ok(await pc.lookup(tmdbPoster(2), size(600)));
});

test('only TMDB entries expire: a Plex, Jellyfin or Emby entry of any age, or with no time, is served as before', async () => {
  const storage = memoryStorage();
  const f = fakeCaches();
  const clock = { t: 1_800_000_000_000 };
  const pc = createPosterCache({ storage, caches: f.caches, now: () => clock.t });
  const others = [poster(1), { ...poster(2), ratingKey: 'e3c4b2a1-0000-4000-8000-000000000002' }, { ...poster(3), ratingKey: '@srv-1/77' }, { ...poster(4), ratingKey: 'movie' }];
  for (const p of others) await pc.put(p, blob('x'), size(600));
  const index = JSON.parse(storage.getItem('plexPoster.posterIndex'));
  delete index[0].savedAt;
  storage.setItem('plexPoster.posterIndex', JSON.stringify(index));
  clock.t += 5 * LIFE;
  for (const p of others) assert.ok(await pc.lookup(p, size(600)), p.ratingKey);
  const seen = new Set();
  for (let i = 0; i < 60; i++) seen.add((await pc.random(undefined, '', null)).poster.ratingKey);
  assert.deepEqual([...seen].sort(), others.map((p) => p.ratingKey).sort());
});

test('an expired TMDB image is fetched again: a fresh put makes it servable, and a fresh entry beside an expired one is the only one drawn offline', async () => {
  const { clock, pc } = clocked();
  await pc.put(tmdbPoster(1), blob('old'), size(600));
  clock.t += LIFE + DAY;
  assert.equal(await pc.lookup(tmdbPoster(1), size(600)), null);
  await pc.put(tmdbPoster(2), blob('new'), size(600));
  for (let i = 0; i < 10; i++) assert.equal((await pc.random(undefined, '', null)).poster.ratingKey, 'movie:2', 'the expired one is never shown, offline included');
  await pc.put(tmdbPoster(1), blob('again'), size(600));
  assert.equal(await (await pc.lookup(tmdbPoster(1), size(600))).text(), 'again');
  assert.equal(JSON.parse(JSON.stringify(pc.entries())).find((e) => e.ratingKey === 'movie:1').savedAt, clock.t, 'the age starts again from the time it was stored');
});

test('with only expired TMDB entries nothing is drawn offline, whatever the limit', async () => {
  const { clock, pc } = clocked();
  for (const n of [1, 2, 3]) await pc.put(tmdbPoster(n), blob('x'), size(600));
  clock.t += LIFE;
  assert.equal(await pc.random(undefined, '', null), null);
  assert.equal(await pc.random(undefined, 'R', null), null);
  assert.equal(pc.entries().length, 3, 'the index still holds them: re-rating and the count read it');
});

test('a TMDB poster is cached under its own key, and the key it was fetched with is in no field of the entry', async () => {
  const { pc } = clocked();
  await pc.put({ ...tmdbPoster(9), tmdbId: '9', tmdbType: 'movie' }, blob('x'), size(600));
  const entry = pc.entries()[0];
  assert.equal(entry.ratingKey, 'movie:9');
  assert.ok(!/api_key|bearer|eyJ/i.test(JSON.stringify(entry)));
  assert.equal(entry.savedAt, 1_800_000_000_000);
});

// ---- D211 3: when a TMDB title's rating was last read (`checkedAt`) ----

test('a TMDB entry records checkedAt beside savedAt when it is stored; no other source\'s entry has one', async () => {
  const { clock, pc } = clocked();
  await pc.put(tmdbPoster(1), blob('a'), size(600));
  await pc.put(poster(2), blob('b'), size(600));
  await pc.put({ ...poster(3), ratingKey: '@srv/77' }, blob('c'), size(600));
  const by = new Map(pc.entries().map((e) => [e.ratingKey, e]));
  assert.deepEqual([by.get('movie:1').checkedAt, by.get('movie:1').savedAt], [clock.t, clock.t]);
  assert.ok(!('checkedAt' in by.get('2')) && !('checkedAt' in by.get('@srv/77')));
});

test('refreshRatings with `checked` stamps the TMDB entries really read, only them, and a change of rating alone stamps nothing', async () => {
  const { clock, pc } = clocked();
  for (const n of [1, 2, 3]) await pc.put(tmdbPoster(n), blob('x'), size(600));
  await pc.put(poster(9), blob('x'), size(600));
  const first = clock.t;
  clock.t += 5000;
  pc.refreshRatings([{ ...tmdbPoster(1), contentRating: 'R' }, { ...tmdbPoster(2), contentRating: 'R' }, { ...poster(9), contentRating: 'R' }], { checked: new Set(['movie:1', '9']) });
  const by = new Map(pc.entries().map((e) => [e.ratingKey, e]));
  assert.deepEqual([by.get('movie:1').contentRating, by.get('movie:1').checkedAt], ['R', clock.t], 'read: re-rated and stamped');
  assert.deepEqual([by.get('movie:2').contentRating, by.get('movie:2').checkedAt], ['R', first], 'not named as read: re-rated, not stamped');
  assert.deepEqual([by.get('movie:3').contentRating, by.get('movie:3').checkedAt], ['PG', first], 'not mentioned: untouched');
  assert.equal('checkedAt' in by.get('9'), false, 'a media server\'s entry records no check time');
  assert.equal(by.get('9').contentRating, 'R', 'and is re-rated as before');
  clock.t += 5000;
  pc.refreshRatings([{ ...tmdbPoster(3), contentRating: 'PG' }]);
  assert.equal(pc.entries().find((e) => e.ratingKey === 'movie:3').checkedAt, first, 'without `checked` the old call stamps nothing');
});

test('refreshRatings writes nothing when nothing changes, stamped or not', async () => {
  const storage = memoryStorage();
  const pc = createPosterCache({ storage, caches: fakeCaches().caches, now: () => 5 });
  await pc.put(tmdbPoster(1), blob('x'), size(600));
  const written = [];
  const setItem = storage.setItem;
  storage.setItem = (k, v) => (written.push(k), setItem(k, v));
  pc.refreshRatings([tmdbPoster(1)], { checked: new Set(['movie:1']) });
  assert.deepEqual(written, [], 'the same rating at the same time is no write (SD wear)');
});

// ---- production houses (D214 1) ----

test('put records the studios and the TMDB company ids of the poster, non-empty arrays only', async () => {
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  await pc.put(where(1, { libraryKey: '1', studios: ['Pixar'], companyIds: ['3'] }), blob(), size(300));
  await pc.put(where(2, { libraryKey: '1', studios: [], companyIds: [] }), blob(), size(300));
  await pc.put(where(3, { libraryKey: '1' }), blob(), size(300));
  const [one, two2, three] = ['1', '2', '3'].map((k) => pc.entries().find((e) => e.ratingKey === k));
  assert.deepEqual([one.studios, one.companyIds], [['Pixar'], ['3']]);
  assert.deepEqual([['studios' in two2, 'companyIds' in two2], ['studios' in three, 'companyIds' in three]], [[false, false], [false, false]]);
});

test('random() under a house list draws an entry from a chosen studio and refuses one with neither field (D107)', async () => {
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  await pc.put(where(1, { libraryKey: '1', studios: ['Pixar'] }), blob(), size(300));
  await pc.put(where(2, { libraryKey: '1', studios: ['A24'] }), blob(), size(300));
  await pc.put(where(3, { libraryKey: '1' }), blob(), size(300));
  const houses = [{ key: '', title: 'Pixar' }];
  assert.deepEqual(await drawn(pc, selectionOf({ libraryKeys: ['1'], houses })), ['1']);
});

test('random() under a TMDB house list draws an entry whose company ids hold a chosen one', async () => {
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  const list = 'discover/movie?mode=or';
  await pc.put({ ...poster(1, '/t/1', 'G'), ratingKey: 'movie:1', libraryKey: list, companyIds: ['41077', '3'] }, blob(), size(300));
  await pc.put({ ...poster(2, '/t/2', 'G'), ratingKey: 'movie:2', libraryKey: list, companyIds: ['3'] }, blob(), size(300));
  await pc.put({ ...poster(3, '/t/3', 'G'), ratingKey: 'movie:3', libraryKey: list }, blob(), size(300));
  const keys = await drawn(pc, selectionOf({ libraryKeys: [list], houses: [{ key: '41077', title: 'A24' }] }));
  assert.deepEqual(keys, ['movie:1']);
});

test('a re-seen poster teaches its entry the studios and company ids (refreshRatings)', async () => {
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  await pc.put(where(1, { libraryKey: '1' }), blob(), size(300));
  pc.refreshRatings([where(1, { libraryKey: '1', studios: ['Pixar'], companyIds: ['3'] })]);
  const e = pc.entries()[0];
  assert.deepEqual([e.studios, e.companyIds], [['Pixar'], ['3']]);
});

// ---- TMDB art on a server's poster (artwork-sources, D217): it ages like a TMDB entry; the server's own entries do not ----

const artPoster = (n, key = `tmdb-art:movie:60${n}:textless`) => ({ ratingKey: String(n), title: `S${n}`, year: '2020', thumb: key, contentRating: 'PG' });

test('a server poster holding TMDB art is served while it is under 180 days old and not from the 180th day on (art, offline draw included)', async () => {
  for (const [age, served] of [[0, true], [LIFE - 1, true], [LIFE, false], [LIFE + DAY, false]]) {
    const { clock, pc } = clocked();
    await pc.put(artPoster(1), blob('art'), size(600));
    clock.t += age;
    assert.equal((await pc.lookup(artPoster(1), size(600))) !== null, served, `lookup at ${age} ms`);
    assert.equal((await pc.random(undefined, '', null)) !== null, served, `offline draw at ${age} ms`);
  }
});

test('an art entry with no stored time, or one in the future, is expired; the same server poster with its own thumb never is', async () => {
  const storage = memoryStorage();
  const pc = createPosterCache({ storage, caches: fakeCaches().caches, now: () => 1_800_000_000_000 });
  await pc.put(artPoster(1), blob('a'), size(600));
  await pc.put(poster(2), blob('b'), size(600));
  const index = JSON.parse(storage.getItem('plexPoster.posterIndex'));
  for (const e of index) delete e.savedAt;
  storage.setItem('plexPoster.posterIndex', JSON.stringify(index));
  assert.equal(await pc.lookup(artPoster(1), size(600)), null);
  assert.ok(await pc.lookup(poster(2), size(600)), 'a server thumb with no time is served as before');
  for (let i = 0; i < 10; i++) assert.equal((await pc.random(undefined, '', null)).poster.ratingKey, '2');
});

test('art is looked up by its own key: a lookup with the server thumb, or with another art key, misses; the stored width must still reach the request', async () => {
  const { pc } = clocked();
  await pc.put(artPoster(1), blob('art'), size(600));
  assert.ok(await pc.lookup(artPoster(1), size(600)));
  assert.equal(await pc.lookup(artPoster(1, '/library/metadata/1/thumb/9'), size(600)), null, 'the server thumb is another key');
  assert.equal(await pc.lookup(artPoster(1, 'tmdb-art:movie:601:largest'), size(600)), null, 'another mode is another key');
  assert.equal(await pc.lookup(artPoster(1), size(900)), null, 'too narrow');
  await pc.put(poster(1, '/library/metadata/1/thumb/9'), blob('plain'), size(600));
  assert.equal(await pc.lookup(artPoster(1), size(600)), null, 'a poster saved again with the source art no longer answers to the art key');
});

test('a thumb that merely contains the prefix is not art', async () => {
  const { clock, pc } = clocked();
  await pc.put(poster(1, '/x/tmdb-art:movie:1:textless'), blob('a'), size(600));
  clock.t += 5 * LIFE;
  assert.ok(await pc.lookup(poster(1, '/x/tmdb-art:movie:1:textless'), size(600)));
});

// ---- the offline draw is fair: every entry that can be drawn comes up equally often (D242) ----

/** A seeded generator (mulberry32) in place of Math.random, so the counts are the same on every run. */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('random() draws every entry equally often', async (t) => {
  t.mock.method(Math, 'random', seeded(1)); // the test runner restores it when the case ends, passed or failed
  const counts = async (pc, excludeKey) => {
    const by = new Map();
    for (let i = 0; i < 4000; i++) {
      const key = (await pc.random(excludeKey)).poster.ratingKey;
      by.set(key, (by.get(key) ?? 0) + 1);
    }
    return by;
  };
  const even = (by, keys) => {
    const said = JSON.stringify(Object.fromEntries(by));
    assert.deepEqual([...by.keys()].sort(), keys, said);
    for (const n of by.values()) assert.ok(n >= 880 && n <= 1120, said); // 1000 each is expected
  };

  even(await counts(await filled(['G', 'G', 'G', 'G'])), ['1', '2', '3', '4']);

  // Six entries: the second is excluded and the fourth has lost its stored image. Neither is drawn, and neither favours a neighbour.
  const f = fakeCaches();
  const pc = createPosterCache({ storage: memoryStorage(), caches: f.caches });
  for (let i = 1; i <= 6; i++) await pc.put(poster(i), blob(), size(600));
  f.store.delete('http://localhost/__posters__/4');
  even(await counts(pc, '2'), ['1', '3', '5', '6']);
});

test('random() tries each entry once and returns null when every stored image is missing', async () => {
  const f = fakeCaches();
  const pc = createPosterCache({ storage: memoryStorage(), caches: f.caches });
  for (let i = 1; i <= 4; i++) await pc.put(poster(i), blob(), size(600));
  f.store.clear();
  const cache = await f.caches.open();
  const match = cache.match;
  cache.match = async (url) => {
    assert.ok(f.calls.match < 4, 'an entry was tried a second time'); // without this a draw that keeps tried entries would never end
    return match(url);
  };
  assert.equal(await pc.random(), null);
  assert.equal(f.calls.match, 4);
});

// ---- the 2.6 fields ----

const film = (ratingKey, extra = {}) => ({ ratingKey, title: `T${ratingKey}`, year: '1999', thumb: `/t/${ratingKey}`, contentRating: 'PG', ...extra });
/** An entry as 2.5 wrote it: none of the new fields. */
const old25 = (ratingKey) => ({ ratingKey, title: `T${ratingKey}`, year: '1999', thumb: `/t/${ratingKey}`, contentRating: 'PG', width: 600, height: 900, savedAt: Date.now() });
const stored = async (poster) => {
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  await pc.put(poster, blob(), size(600));
  return (await pc.random()).poster;
};
const refreshed = async (poster) => {
  const storage = memoryStorage();
  storage.setItem('plexPoster.posterIndex', JSON.stringify([old25(poster.ratingKey)]));
  const f = fakeCaches();
  await (await f.caches.open()).put(new URL(`/__posters__/${encodeURIComponent(poster.ratingKey)}`, 'http://localhost').toString(), new Response('x'));
  const pc = createPosterCache({ storage, caches: f.caches });
  pc.refreshRatings([poster]);
  return (await pc.random()).poster;
};
const pick = (p, keys) => Object.fromEntries(keys.filter((k) => k in p).map((k) => [k, p[k]]));
const TITLE = { releaseDate: '1999-03-31', addedAt: 1_700_000_000_000, tagline: 'A line.', cast: ['Ann', 'Bo'], criticScore: 87 };

test('a cached poster keeps its 2.6 fields and an entry from 2.5 has none', async () => {
  const keys = Object.keys(TITLE);
  assert.deepEqual(pick(await stored(film('1', TITLE)), keys), TITLE);
  assert.deepEqual(pick(await refreshed(film('1', TITLE)), keys), TITLE);
  const storage = memoryStorage();
  storage.setItem('plexPoster.posterIndex', JSON.stringify([old25('1')]));
  const f = fakeCaches();
  await (await f.caches.open()).put(new URL('/__posters__/1', 'http://localhost').toString(), new Response('x'));
  const got = (await createPosterCache({ storage, caches: f.caches }).random()).poster;
  assert.deepEqual(pick(got, [...keys, 'itemType', 'audienceRating', 'tmdbId', 'serverIdent']), {});
  // A later draw that says nothing keeps what the entry has.
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  await pc.put(film('1', TITLE), blob(), size(600));
  await pc.put(film('1'), blob(), size(600));
  assert.deepEqual(pick((await pc.random()).poster, keys), TITLE);
});

test('a cached poster keeps what its code needs', async () => {
  const cases = [
    [film('1', { itemType: 'movie', tmdbId: '2001', tmdbType: 'movie' }), ['itemType', 'tmdbId', 'tmdbType']],
    [film('tv:1399', { itemType: 'show', tmdbId: '1399', tmdbType: 'tv' }), ['itemType', 'tmdbId', 'tmdbType']],
    [film('3', { itemType: 'movie', serverIdent: 'abc' }), ['itemType', 'serverIdent']],
    [film('4', { itemType: 'episode', seriesKey: '4', episodeRating: true, contentRating: 'TV-G' }), ['itemType', 'seriesKey']],
    [film('5', { itemType: 'episode', seriesKey: '5', seriesTmdbId: '77', episodeRating: true }), ['itemType', 'seriesKey', 'seriesTmdbId']],
  ];
  for (const [poster, keys] of cases) {
    const want = pick(poster, keys);
    assert.equal(Object.keys(want).length, keys.length);
    assert.deepEqual(pick(await stored(poster), keys), want, `put ${poster.ratingKey}`);
    assert.deepEqual(pick(await refreshed(poster), keys), want, `refresh ${poster.ratingKey}`);
  }
  // The server's identifier can be learnt after the entry was stored, or before it is.
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  await pc.put(film('3'), blob(), size(600));
  pc.noteServerIdent('3', 'late');
  assert.equal(pc.entries()[0].serverIdent, 'late');
  pc.noteServerIdent('9', 'early');
  await pc.put(film('9'), blob(), size(600));
  assert.equal(pc.entries().find((e) => e.ratingKey === '9').serverIdent, 'early');
  await pc.clear();
  await pc.put(film('9'), blob(), size(600));
  assert.equal('serverIdent' in pc.entries()[0], false, 'a cleared cache forgets it');
  // A server that leaves the list takes what was learnt of it, an identifier still waiting for its entry too.
  pc.noteServerIdent('@jf-1/7', 'gone');
  await pc.clearServer({ id: 'jf-1', carried: false });
  await pc.put(film('@jf-1/7', { thumb: '@jf-1//t/7' }), blob(), size(600));
  assert.equal('serverIdent' in pc.entries().find((e) => e.ratingKey === '@jf-1/7'), false, 'a cleared server is forgotten');
});

test('a cached poster keeps what its score line needs', async () => {
  const only = film('1', { audienceRating: 8.1, itemType: 'movie' });
  for (const poster of [only, film('movie:5', { audienceRating: 8.1, itemType: 'movie', tmdbId: '5', tmdbType: 'movie' }), film('a1', { audienceRating: 8.1, itemType: 'movie' })]) {
    assert.equal((await stored(poster)).audienceRating, 8.1, `put ${poster.ratingKey}`);
    assert.equal((await refreshed(poster)).audienceRating, 8.1, `refresh ${poster.ratingKey}`);
  }
  const scores = { seriesAudienceRating: 7.4, seriesCriticScore: 66 };
  for (const rated of [{ episodeRating: true }, { seriesRating: 'TV-PG' }]) {
    const episode = film('s1', { itemType: 'episode', seriesKey: 's1', audienceRating: 9.1, ...scores, ...rated });
    for (const got of [await stored(episode), await refreshed(episode)]) {
      assert.deepEqual(pick(got, ['seriesAudienceRating', 'seriesCriticScore', 'audienceRating']), scores);
    }
  }
  // An entry that held a film's own score loses it when the key turns out to be an episode's series.
  const pc = createPosterCache({ storage: memoryStorage(), caches: fakeCaches().caches });
  await pc.put(film('s1', { audienceRating: 5, releaseDate: '1999-03-31', itemType: 'show' }), blob(), size(600));
  await pc.put(film('s1', { itemType: 'episode', audienceRating: 9.1, episodeRating: true }), blob(), size(600));
  assert.deepEqual(pick(pc.entries()[0], ['audienceRating', 'releaseDate']), {});
  // A rating of the episode alone still changes nothing about the stored rating (D75).
  pc.refreshRatings([film('s1', { itemType: 'episode', seriesKey: 's1', contentRating: 'R', episodeRating: true })]);
  assert.equal(pc.entries()[0].contentRating, 'PG', 'the stored rating is the one it had');
  assert.equal(pc.entries()[0].seriesKey, 's1');
});
