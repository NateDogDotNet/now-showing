import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { toPoster as plexToPoster, xmlToContainer } from '../js/sources/plex.js';
import { TOKEN as TMDB_TOKEN } from '../scripts/mock-tmdb.mjs';
import { createSource, createSources, needsSources, PLEX_ONLY_MEMBERS, readServerId, signInFlow, SourceError, SOURCE_MEMBERS, KINDS } from '../js/sources/index.js';
import { startMockPlex, TOKEN as PLEX_TOKEN } from '../scripts/mock-plex.mjs';
import { startMockJellyfin, TOKEN as JF_TOKEN, EMBY_TOKEN, EMBY_SERVER_ID, SERVER_ID as JF_SERVER_ID, USER_ID } from '../scripts/mock-jellyfin.mjs';
import { createEngine } from '../js/engine.js';
import { createPosterCache } from '../js/poster-cache.js';
import { allows } from '../js/ratings.js';
import { defaults, load, sanitize, STORAGE_KEY } from '../js/settings.js';
import { createShownStore, DAY_MS } from '../js/weighting.js';

globalThis.location ??= { origin: 'http://localhost' };

const connection = { serverUrl: 'http://s:32400', plexToken: 'tok' };
const jsonResponse = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const memoryStorage = (initial = {}) => {
  const m = new Map(Object.entries(initial));
  const writes = [];
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => (writes.push(k), m.set(k, String(v))), removeItem: (k) => m.delete(k), writes };
};

// ---- createSource ----

test('createSource returns the Plex adapter when serverType is absent or plex', () => {
  for (const settings of [{ ...connection }, { ...connection, serverType: 'plex' }, { ...connection, serverType: undefined }]) {
    const source = createSource(settings);
    assert.equal(source.label, 'Plex');
  }
});

test('createSource refuses an unknown serverType with an error of kind config', () => {
  for (const serverType of ['Plex', 'nonsense', 'Emby', 'EMBY']) {
    assert.throws(
      () => createSource({ ...connection, serverType }),
      (err) => err instanceof SourceError && err.kind === 'config' && err.name === 'SourceError',
      serverType,
    );
  }
  assert.throws(() => signInFlow({ serverType: 'nonsense' }), { kind: 'config' });
});

test('the adapter object has exactly the members the interface lists', () => {
  const source = createSource({ ...connection });
  const expected = ['identity', 'publicIdentity', 'libraries', 'libraryCount', 'sessions', 'pool', 'sourceItems', 'genres', 'houses', 'collections', 'playlists', 'item', 'items', 'imageUrl', 'nowPlaying', 'titleLink', 'label'];
  // The Plex adapter has the common members and, beside them, the members only it has (Play now, D192 4): both lists are pinned, nothing else is there.
  assert.deepEqual(Object.keys(source).sort(), [...expected, ...PLEX_ONLY_MEMBERS].sort());
  assert.deepEqual([...SOURCE_MEMBERS].sort(), [...expected].sort());
  assert.deepEqual([...PLEX_ONLY_MEMBERS], ['savedPosition', 'machineIdentifier', 'play'], 'the members only the Plex adapter has');
  for (const name of expected) assert.equal(typeof source[name], name === 'label' ? 'string' : 'function', name);
  for (const name of PLEX_ONLY_MEMBERS) assert.equal(typeof source[name], 'function', name);
  assert.equal(PLEX_ONLY_MEMBERS.some((name) => SOURCE_MEMBERS.includes(name)), false, 'no member is on both lists');
});

test('the Jellyfin and Emby adapters have exactly the common members and none of the Plex-only ones', () => {
  for (const serverType of ['jellyfin', 'emby']) {
    const source = createSource({ ...connection, serverType, serverUserId: 'u1' });
    assert.deepEqual(Object.keys(source).sort(), [...SOURCE_MEMBERS].sort(), serverType);
    for (const name of PLEX_ONLY_MEMBERS) assert.equal(name in source, false, `${serverType} has no ${name}`);
  }
});

test('createSource builds the adapter from the connection settings and sends them as before', async () => {
  const calls = [];
  const fetchImpl = async (url) => (calls.push(new URL(url)), jsonResponse({ MediaContainer: { friendlyName: 'Den', version: '1.2-x', machineIdentifier: 'm' } }));
  const source = createSource({ ...connection }, { clientId: 'cid', fetchImpl });
  assert.deepEqual(await source.identity(), { name: 'Den', version: '1.2-x', machineIdentifier: 'm' });
  assert.equal(calls[0].origin, 'http://s:32400');
  assert.equal(calls[0].searchParams.get('X-Plex-Token'), 'tok');
  assert.equal(calls[0].searchParams.get('X-Plex-Client-Identifier'), 'cid');
});

test('nowPlaying picks the session by username and includeEpisodes, as the engine used to', () => {
  const source = createSource({ ...connection });
  const sessions = [
    { type: 'movie', ratingKey: '1', title: 'Mine', thumb: '/t/1', User: { title: 'Nate' }, Player: { state: 'playing' } },
    { type: 'episode', ratingKey: '2', grandparentRatingKey: '20', grandparentTitle: 'Show', grandparentThumb: '/t/20', title: 'Ep', User: { title: 'Sam' }, Player: { state: 'playing' } },
  ];
  assert.equal(source.nowPlaying(sessions, { username: 'sam', includeEpisodes: true }).ratingKey, '20');
  assert.equal(source.nowPlaying(sessions, { username: 'sam', includeEpisodes: false }), null);
  assert.equal(source.nowPlaying(sessions, { username: 'nate' }).ratingKey, '1');
  assert.equal(source.nowPlaying([], {}), null);
});

test('the sign-in flow names the server and carries the plex.tv words', () => {
  for (const flow of [signInFlow({}), signInFlow({ serverType: 'plex' }), signInFlow(undefined)]) {
    assert.equal(flow.label, 'Plex');
    for (const fn of ['createPin', 'checkPin', 'discoverServers', 'firstReachable']) assert.equal(typeof flow[fn], 'function', fn);
    assert.equal(flow.words.asking, 'Asking plex.tv for a code…');
    assert.equal(flow.words.ranOut, 'That code ran out. Asking plex.tv for a new one in 5 minutes…');
    assert.equal(flow.words.unreachable, "Can't reach plex.tv. Trying again soon…");
    assert.equal(flow.words.couldNotGet('x'), 'Could not get a sign-in code from plex.tv: x');
    assert.match(flow.words.httpsBlocked, /^This page is https, so the browser will block an http:\/\/ server\. Use the plex\.direct https address/);
  }
});

// ---- the error kinds ----

test('an error from the adapter keeps the kind strings network, timeout, auth, http and parse', async () => {
  const cases = {
    network: async () => { throw new TypeError('Failed to fetch'); },
    timeout: async () => { throw Object.assign(new Error('slow'), { name: 'TimeoutError' }); },
    auth: async () => new Response('', { status: 401 }),
    http: async () => new Response('', { status: 500 }),
    parse: async () => new Response('{not json', { status: 200 }),
  };
  for (const [kind, fetchImpl] of Object.entries(cases)) {
    const source = createSource({ ...connection }, { fetchImpl });
    await assert.rejects(source.libraries(), (err) => err instanceof SourceError && err.kind === kind, kind);
  }
  assert.deepEqual(KINDS, ['network', 'timeout', 'auth', 'http', 'parse', 'config']);
  const gone = createSource({ ...connection }, { fetchImpl: async () => jsonResponse({ MediaContainer: { Metadata: [] } }) });
  await assert.rejects(gone.item('9'), (err) => err.kind === 'http' && err.status === 404);
  assert.equal(new SourceError('x').kind, 'network', 'the default kind is unchanged');
});

// ---- what 2.3.1 stored ----

test('a 2.3.1 settings object loads with serverType plex and is otherwise unchanged', () => {
  const stored = { ...defaults(), plexToken: 't', serverUrl: 'http://s', libraryKey: '1', libraryKeys: ['1'], libraryNames: [''], staticRatingKey: '42', rotateSeconds: 120 };
  delete stored.serverType; // 2.3.1 had no such key
  const storage = memoryStorage({ [STORAGE_KEY]: JSON.stringify(stored) });
  const { settings, source } = load(storage);
  assert.equal(source, 'storage');
  assert.equal(settings.serverType, 'plex');
  const { serverType, ...rest } = settings;
  const { serverType: _absent, ...was } = { ...stored, serverType: undefined };
  assert.deepEqual(rest, was, 'every other key is what 2.3.1 stored');
  assert.equal(rest.staticRatingKey, '42');
  assert.equal(rest.rotateSeconds, 120);
  assert.equal(Object.keys(settings).length, Object.keys(stored).length + 1);
  // A type this build has no adapter for is kept, never turned into Plex (D139 1); a blank or non-text one is the default.
  assert.equal(sanitize({ serverType: 'nonsense' }).serverType, 'nonsense');
  for (const bad of ['', '  ', 7, null, true]) assert.equal(sanitize({ serverType: bad }).serverType, 'plex', String(bad));
});

test('a 2.3.1 poster index is read as Plex entries with no rewrite', async () => {
  const index = [
    { ratingKey: '123', title: 'Velvet Curtain', year: '1972', thumb: '/library/metadata/123/thumb/1', contentRating: 'PG', width: 600, height: 900, savedAt: 5 },
    { ratingKey: '9', title: 'Encore', year: '', thumb: '/t/9', contentRating: '', width: 600, height: 900, savedAt: 4 },
  ];
  const raw = JSON.stringify(index);
  const storage = memoryStorage({ 'plexPoster.posterIndex': raw });
  const blobs = new Map([[new URL('/__posters__/123', 'http://localhost').toString(), 'bytes']]);
  const caches = { open: async () => ({ match: async (url) => (blobs.has(url) ? new Response(blobs.get(url)) : undefined), put: async () => {}, delete: async () => true }), delete: async () => true };
  const cache = createPosterCache({ storage, caches });
  assert.deepEqual(cache.entries(), index);
  const hit = await cache.lookup({ ratingKey: '123', thumb: '/library/metadata/123/thumb/1' }, { width: 600 });
  assert.equal(await hit.text(), 'bytes');
  const random = await cache.random('', 'PG');
  assert.equal(random.poster.ratingKey, '123');
  assert.equal(random.poster.source, 'cache');
  assert.deepEqual(storage.writes, [], 'reading wrote nothing');
  assert.equal(storage.getItem('plexPoster.posterIndex'), raw);
});

test('a 2.3.1 pinned key and no-repeat history are read as Plex ids with no rewrite', async () => {
  const now = 10 * DAY_MS;
  const storage = memoryStorage({ 'plexPoster.shownAt': JSON.stringify({ 77: now - 1000 }) });
  const seen = createShownStore({ storage }).windowed(3, now);
  assert.deepEqual([...seen.keys()], ['77']);
  assert.deepEqual(storage.writes, [], 'reading wrote nothing');

  const asked = [];
  const source = {
    ...createSource({ ...connection }),
    item: async (key) => (asked.push(key), { ratingKey: String(key), title: 'Pinned', thumb: '/t/42', source: 'static', contentRating: '' }),
    sessions: async () => [],
  };
  const settings = { ...defaults(), ...connection, libraryKey: '1', staticRatingKey: '42', showNowPlaying: false };
  const engine = createEngine({ client: source, getSettings: () => settings, storage: memoryStorage() });
  const decision = await engine.decide();
  assert.deepEqual(asked, ['42'], 'the bare key goes to the server as it is');
  assert.equal(decision.poster.ratingKey, '42');
});

// ---- the child-safety path does not move (D5) ----

test('the engine still checks every poster from the adapter against the household limit', async () => {
  const source = {
    ...createSource({ ...connection }),
    sessions: async () => [],
    pool: async () => [{ ratingKey: '1', title: 'Adult', thumb: '/t/1', source: 'random', contentRating: 'R' }],
  };
  const settings = { ...defaults(), ...connection, libraryKey: '1', libraryKeys: ['1'], maxContentRating: 'PG', showNowPlaying: false };
  const engine = createEngine({ client: source, getSettings: () => settings, storage: memoryStorage() });
  await assert.rejects(engine.decide({ force: true }), { kind: 'empty' });
});

// ---- nothing outside js/sources/ imports an adapter ----

const walk = (dir, out = []) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = new URL(e.name + (e.isDirectory() ? '/' : ''), dir);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.js')) out.push(p);
  }
  return out;
};
/** The files under js/ (subfolders too, js/sources/ aside) that import any module of js/sources/ other than its index (every file there is found by listing the folder). */
export function adapterImporters(root, files = walk(root)) {
  const sourcesDir = new URL('sources/', root).href;
  const adapters = readdirSync(new URL('sources/', root)).filter((f) => f.endsWith('.js') && f !== 'index.js').map((f) => f.slice(0, -3));
  const re = new RegExp(`(?:from|import)\\s*\\(?\\s*(['"])[^'"]*sources/(?:${adapters.join('|')})(?:\\.js)?\\1|(?:from|import)\\s*\\(?\\s*(['"])\\./(?:${adapters.join('|')})(?:\\.js)?\\2`);
  return files.filter((f) => !f.href.startsWith(sourcesDir)).filter((f) => re.test(readFileSync(f, 'utf8'))).map((f) => f.pathname);
}

test('no module outside js/sources imports an adapter module directly (any adapter, either quote, any folder)', () => {
  assert.deepEqual(adapterImporters(new URL('../js/', import.meta.url)), []);
});

test('the import guard catches an adapter import in either quote style, a bare import, a dynamic import and a subfolder', () => {
  const probe = (rel, text) => {
    const dir = mkdtempSync(join(tmpdir(), 'src-guard-'));
    mkdirSync(join(dir, 'sources'), { recursive: true });
    mkdirSync(join(dir, 'sub'), { recursive: true });
    for (const f of ['index', 'plex', 'errors', 'other']) writeFileSync(join(dir, 'sources', f + '.js'), '');
    writeFileSync(join(dir, rel), text);
    const r = adapterImporters(pathToFileURL(dir + '/'));
    rmSync(dir, { recursive: true });
    return r.length;
  };
  assert.equal(probe('a.js', "import { x } from './sources/plex.js';"), 1);
  assert.equal(probe('a.js', 'import { x } from "./sources/plex.js";'), 1);
  assert.equal(probe('a.js', "import { x } from './sources/other.js';"), 1, 'any adapter, not only plex');
  assert.equal(probe('a.js', "import { SourceError } from './sources/errors.js';"), 1);
  assert.equal(probe('sub/b.js', "import { x } from '../sources/plex.js';"), 1);
  assert.equal(probe('a.js', "import './sources/plex.js';"), 1);
  assert.equal(probe('a.js', "const m = await import('./sources/plex.js');"), 1);
  assert.equal(probe('a.js', "import { createSource } from './sources/index.js';"), 0, 'the index is the one way in');
});

// ---- no adapter imports another adapter: the shared HTTP helpers are in http.js, SourceError in errors.js ----

const ADAPTERS = ['plex', 'jellyfin', 'emby'];
// The one exception: the Emby adapter builds on the shared MediaBrowser code that lives in the Jellyfin adapter (R-SRC-3, D145).
const ALLOWED_ADAPTER_IMPORTS = new Set(['emby.js>jellyfin']);
/** The "adapter>adapter" pairs in a folder of adapters: a file there importing another adapter's module (either quote, dynamic import too). */
export function adapterCrossImports(dir) {
  const found = [];
  for (const f of readdirSync(dir).filter((n) => ADAPTERS.includes(n.slice(0, -3)) && n.endsWith('.js'))) {
    const src = readFileSync(new URL(f, dir), 'utf8');
    for (const other of ADAPTERS.filter((a) => a + '.js' !== f)) {
      if (new RegExp(`(?:from|import)\\s*\\(?\\s*(['"])\\./${other}(?:\\.js)?\\1`).test(src)) found.push(`${f}>${other}`);
    }
  }
  return found.filter((p) => !ALLOWED_ADAPTER_IMPORTS.has(p));
}

test('no adapter imports another adapter (the generic helpers are in http.js)', () => {
  assert.deepEqual(adapterCrossImports(new URL('../js/sources/', import.meta.url)), []);
});

test('the adapter cross-import guard catches a Jellyfin or Plex adapter importing another adapter, in either quote style', () => {
  const probe = (file, text) => {
    const dir = mkdtempSync(join(tmpdir(), 'src-cross-'));
    for (const f of ADAPTERS) writeFileSync(join(dir, f + '.js'), f === file ? text : '');
    const r = adapterCrossImports(pathToFileURL(dir + '/'));
    rmSync(dir, { recursive: true });
    return r;
  };
  assert.deepEqual(probe('jellyfin', "import { buildUrl } from './plex.js';"), ['jellyfin.js>plex']);
  assert.deepEqual(probe('emby', 'import { buildUrl } from "./plex.js";'), ['emby.js>plex']);
  assert.deepEqual(probe('plex', "const m = await import('./emby.js');"), ['plex.js>emby']);
  assert.deepEqual(probe('emby', "import { request } from './jellyfin.js';"), [], 'the one allowed pair');
  assert.deepEqual(probe('jellyfin', "import { buildUrl } from './http.js';"), []);
});

// ---- the sources folder has no import cycle: errors.js is imported by the index and the adapters, and imports nothing ----

test('js/sources/errors.js imports nothing and no adapter imports the index', async () => {
  const dir = new URL('../js/sources/', import.meta.url);
  const text = (f) => readFileSync(new URL(f, dir), 'utf8');
  assert.doesNotMatch(text('errors.js'), /^\s*import\s/m);
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.js') && n !== 'index.js')) {
    assert.doesNotMatch(text(f), /from\s+['"]\.\/index\.js['"]/, `${f} must not import the index`);
  }
  assert.match(text('plex.js'), /from '\.\/errors\.js'/);
  const errors = await import('../js/sources/errors.js');
  assert.equal(errors.SourceError, SourceError, 'the index re-exports the one class');
  assert.equal(errors.KINDS, KINDS);
});

// ---- the Jellyfin adapter is the second ----

test('createSource returns the Jellyfin adapter for serverType jellyfin, with the members of the interface', () => {
  const source = createSource({ ...connection, serverType: 'jellyfin' });
  assert.equal(source.label, 'Jellyfin');
  assert.deepEqual(Object.keys(source).sort(), [...SOURCE_MEMBERS].sort());
  for (const name of SOURCE_MEMBERS) assert.equal(typeof source[name], name === 'label' ? 'string' : 'function', name);
});

test('signInFlow for jellyfin is bound to the address and has the members of the Plex flow beside its own', () => {
  const plex = signInFlow({ serverType: 'plex' });
  const flow = signInFlow({ serverType: 'jellyfin', serverUrl: 'http://jf:8096' });
  assert.equal(flow.label, 'Jellyfin');
  assert.equal(flow.serverUrl, 'http://jf:8096');
  assert.equal(flow.needsAddress, true);
  assert.equal(plex.needsAddress, undefined, 'the Plex flow does not change');
  for (const member of Object.keys(plex)) assert.ok(member in flow, member);
  for (const member of ['quickConnectEnabled', 'signInWithPassword']) assert.equal(typeof flow[member], 'function');
  assert.deepEqual(Object.keys(plex.words).sort(), Object.keys(flow.words).sort());
});

test('the Jellyfin adapter keeps its token out of the poster and sends nothing to plex.tv', async () => {
  const seen = [];
  const source = createSource({ serverType: 'jellyfin', serverUrl: 'http://jf.test', plexToken: 'sekrit' }, {
    clientId: 'c',
    fetchImpl: async (url) => (seen.push(String(url)), jsonResponse({ Items: [{ Id: '1', Name: 'T', Type: 'Movie', ImageTags: { Primary: 'x' } }] })),
  });
  const posters = await source.pool({ libraryKey: 'L' });
  assert.equal(JSON.stringify(posters).includes('sekrit'), false);
  assert.ok(seen.every((u) => u.startsWith('http://jf.test/')));
});

// ---- several servers (R-SRC-4, D156, D157): one source over a Plex, a Jellyfin and an Emby server, against the mocks ----

const multi = {};

async function startServers() {
  multi.plex = await startMockPlex({ port: 0 });
  multi.jf = await startMockJellyfin({ port: 0 });
  multi.plexUrl = `http://127.0.0.1:${multi.plex.address().port}`;
  multi.jfUrl = `http://127.0.0.1:${multi.jf.address().port}`;
}
const stopServers = () => Promise.all([multi.plex, multi.jf].map((s) => new Promise((r) => s.close(r))));
const mockPlex = (path) => fetch(`${multi.plexUrl}/__mock/${path}`, { method: 'POST' }).then((r) => r.json());
const mockJf = (path) => fetch(`${multi.jfUrl}${path}`, { method: 'POST' }).then((r) => r.json());

const PLEX_ID = 'mock';
const hex = (prefix, n) => prefix + String(n).padStart(31, '0');
const JF_MOVIES = hex('b', 1);
const JF_KIDS = hex('b', 2);

/** Plex (carried, as 2.4.0 had it), Jellyfin and Emby from the one mock (each with its own id) in one list. */
const household = (extra = {}) => ({
  ...defaults(),
  serverType: 'plex',
  serverUrl: multi.plexUrl,
  plexToken: PLEX_TOKEN,
  serverId: PLEX_ID,
  servers: [
    { id: JF_SERVER_ID, type: 'jellyfin', url: multi.jfUrl, token: JF_TOKEN, userId: '', name: 'Den Jellyfin' },
    { id: EMBY_SERVER_ID, type: 'emby', url: multi.jfUrl, token: EMBY_TOKEN, userId: USER_ID, name: 'Den Emby' },
  ],
  ...extra,
});
/** Is `token` in `text` as a whole token? (The mocks' tokens contain each other: `demo-token` is inside `jf-demo-token`.) */
const hasToken = (text, token) => new RegExp(`(?<![\\w-])${token}(?![\\w-])`).test(text);
/** A fetch that passes everything to the mocks and records the origin, the path and every place a token could be. */
const spy = () => {
  const calls = [];
  const fetchImpl = (url, init = {}) => {
    const u = new URL(url);
    calls.push({ origin: u.origin, path: u.pathname, url: u.toString(), headers: JSON.stringify(init.headers || {}) });
    return fetch(url, init);
  };
  return { calls, fetchImpl };
};

test('needsSources: a 2.4.0 household is the plain adapter; two servers, or a first server told apart by its id, are one source over them', () => {
  assert.equal(needsSources(sanitize({ serverUrl: 'http://p:32400', plexToken: 't', libraryKey: '1' })), false);
  assert.equal(needsSources(sanitize({ serverUrl: 'http://p:32400', plexToken: 't', servers: [{ id: 'jf', type: 'jellyfin', url: 'http://j', token: 'x' }] })), true);
  assert.equal(needsSources(sanitize({ serverUrl: 'http://p:32400', plexToken: 't', serverId: 'p1', serverCarried: false })), true);
});

test('the source over several servers has every member of the interface', async () => {
  await startServers();
  try {
    const source = createSources(household());
    for (const name of SOURCE_MEMBERS) assert.equal(typeof source[name], name === 'label' ? 'string' : 'function', name);
    // The source over several servers routes the Plex-only members by the poster's id, and has nothing else beside the common ones and `multi`.
    for (const name of PLEX_ONLY_MEMBERS) assert.equal(typeof source[name], 'function', name);
    assert.deepEqual(Object.keys(source).sort(), [...SOURCE_MEMBERS, ...PLEX_ONLY_MEMBERS, 'multi'].sort());
    assert.equal(source.multi, true);
  } finally {
    await stopServers();
  }
});

test('each server\'s token goes only to that server (D142 2, D144 1, D157 4)', async () => {
  await startServers();
  try {
    const { calls, fetchImpl } = spy();
    const source = createSources(household(), { clientId: 'cid', version: '1', fetchImpl });
    const libs = await source.libraries();
    await source.sessions();
    for (const lib of libs) {
      await source.libraryCount(lib.key);
      await source.genres(lib.key).catch(() => {});
      await source.collections(lib.key).catch(() => {});
    }
    await source.playlists();
    const jfMovies = libs.find((l) => l.serverType === 'jellyfin' && l.title === 'Movies');
    const posters = await source.pool({ libraryKey: jfMovies.key, size: 3 });
    const plexPosters = await source.pool({ libraryKey: libs.find((l) => l.serverType === 'plex' && l.title === 'Movies').key, size: 3 });
    await source.item(posters[0].ratingKey);
    await source.items([plexPosters[0].ratingKey, posters[0].ratingKey]);
    const images = [source.imageUrl(posters[0].thumb, { width: 100, height: 150 }), source.imageUrl(plexPosters[0].thumb, { width: 100, height: 150 })];
    await Promise.all(images.map((u) => fetch(u)));
    assert.ok(calls.length > 12);
    // The Jellyfin and Emby mocks share one origin: the two tokens there are each other's, never Plex's.
    const jfOrigin = new URL(multi.jfUrl).origin;
    const plexOrigin = new URL(multi.plexUrl).origin;
    for (const c of calls) {
      if (c.origin === plexOrigin) assert.ok(![JF_TOKEN, EMBY_TOKEN].some((t) => hasToken(c.url, t) || hasToken(c.headers, t)), `a Jellyfin or Emby token reached Plex: ${c.path}`);
      if (c.origin === jfOrigin) assert.ok(!hasToken(c.url, PLEX_TOKEN) && !hasToken(c.headers, PLEX_TOKEN), `the Plex token reached the Jellyfin address: ${c.path}`);
    }
    for (const u of images) {
      assert.equal(hasToken(u, PLEX_TOKEN), u.startsWith(plexOrigin), 'the image address carries the token of the server it is at, and no other');
      assert.ok(u.startsWith(plexOrigin) || u.startsWith(jfOrigin));
    }
    // Two servers of one type never share a token: the Jellyfin mock refuses the Emby token on its Jellyfin routes.
    const twoJf = createSources(household({ servers: [{ id: JF_SERVER_ID, type: 'jellyfin', url: multi.jfUrl, token: JF_TOKEN, userId: '', name: 'A' }, { id: 'jf-b', type: 'jellyfin', url: multi.jfUrl, token: 'wrong-token', userId: '', name: 'B' }] }), { fetchImpl });
    const listed = await twoJf.libraries();
    assert.deepEqual([...new Set(listed.map((l) => l.server))], ['Plex', 'A'], 'B, with its own (wrong) token, is refused and A\'s token is not lent to it');
    assert.equal(listed.failed.length, 1);
  } finally {
    await stopServers();
  }
});

test('ids leave the source scoped by their server, except the carried entry\'s, and come back routed by their scope (D156 2, D157 1)', async () => {
  await startServers();
  try {
    const source = createSources(household());
    const libs = await source.libraries();
    const plexLib = libs.find((l) => l.serverType === 'plex' && l.title === 'Kids Movies');
    const jfLib = libs.find((l) => l.serverType === 'jellyfin' && l.title === 'Kids Movies');
    const embyLib = libs.find((l) => l.serverType === 'emby' && l.title === 'Kids Movies');
    assert.equal(plexLib.key, '3', 'the carried entry\'s library key stays as 2.4.0 had it');
    assert.equal(jfLib.key, `@${JF_SERVER_ID}/${JF_KIDS}`);
    assert.equal(embyLib.key, `@${EMBY_SERVER_ID}/${JF_KIDS}`, 'the same library id on the Emby and the Jellyfin mock is two libraries');
    const [fromPlex] = await source.pool({ libraryKey: plexLib.key, size: 2 });
    const [fromJf] = await source.pool({ libraryKey: jfLib.key, size: 2 });
    assert.match(fromPlex.ratingKey, /^\d+$/);
    assert.ok(fromPlex.thumb.startsWith('/library/'), 'a bare thumb');
    assert.ok(fromJf.ratingKey.startsWith(`@${JF_SERVER_ID}/`) && fromJf.thumb.startsWith(`@${JF_SERVER_ID}/`));
    // A bare id goes to the carried entry; a scoped one to its server; an id of a server that is not in the list to none.
    assert.equal((await source.item(fromPlex.ratingKey)).ratingKey, fromPlex.ratingKey, 'the id as asked, so a pin keeps comparing equal');
    assert.equal((await source.item(fromJf.ratingKey)).title, fromJf.title);
    assert.equal((await source.item('13')).title, 'Mini Monster Mash', 'bare 13 is Plex\'s title 13');
    await assert.rejects(() => source.item('@gone-server/13'), (err) => err.kind === 'http' && err.status === 404);
    await assert.rejects(() => source.item(`@${JF_SERVER_ID}/${hex('a', 99)}`), (err) => err.kind === 'http', 'an id the server no longer holds');
    assert.deepEqual(await source.libraryCount('@gone-server/1'), null);
    // After the carried entry is gone, a bare id is nobody's.
    const promoted = createSources(household({ serverType: 'jellyfin', serverUrl: multi.jfUrl, plexToken: JF_TOKEN, serverId: JF_SERVER_ID, serverCarried: false, servers: [] }));
    await assert.rejects(() => promoted.item('13'), (err) => err.kind === 'http' && err.status === 404);
    assert.equal(promoted.label, 'Jellyfin');
  } finally {
    await stopServers();
  }
});

test('a server that does not know its own id is not used, unless it is the carried entry', async () => {
  await startServers();
  try {
    const source = createSources(household({ servers: [{ id: JF_SERVER_ID, type: 'jellyfin', url: multi.jfUrl, token: JF_TOKEN, userId: '', name: 'J' }] }));
    assert.equal(createSources({ ...household(), serverCarried: false, serverId: '' }).multi, true);
    assert.deepEqual([...new Set((await createSources({ ...household(), serverId: '', servers: [] }).libraries()).map((l) => l.serverType))], ['plex'], 'the carried entry needs no id');
    await assert.rejects(() => createSources({ ...household(), serverCarried: false, serverId: '', servers: [] }).libraries(), (err) => err.kind === 'config');
    assert.ok((await source.libraries()).some((l) => l.serverType === 'jellyfin'));
  } finally {
    await stopServers();
  }
});

test('a pool over two servers samples each chosen library in proportion to its title count (D157 10)', async () => {
  await startServers();
  try {
    const source = createSources(household());
    const asked = [];
    const counted = { ...source, pool: async (r) => (asked.push([r.libraryKey, r.size]), source.pool(r)) };
    const engine = createEngine({
      client: counted,
      getSettings: () => ({ ...household({ libraryKey: '3', libraryKeys: ['3', `@${JF_SERVER_ID}/${JF_MOVIES}`], randomPoolSize: 13, unwatchedOnly: false, showNowPlaying: false }) }),
    });
    await engine.decide({ force: true });
    // Plex Kids has 5 titles, the Jellyfin Movies library 8: 13 posters split 5 and 8.
    assert.deepEqual(asked.sort(), [['3', 5], [`@${JF_SERVER_ID}/${JF_MOVIES}`, 8]].sort());
  } finally {
    await stopServers();
  }
});

test('a server that fails leaves the pool to the others, and an empty pool of one is not an empty selection (D157 5, D110 3)', async () => {
  await startServers();
  try {
    const settings = household({ libraryKey: '3', libraryKeys: ['3', `@${JF_SERVER_ID}/${JF_MOVIES}`], unwatchedOnly: false, showNowPlaying: false, servers: [household().servers[0]] });
    const engine = createEngine({ client: createSources(settings), getSettings: () => settings, random: Math.random });
    await mockPlex('down');
    const seen = new Set();
    for (let i = 0; i < 30; i++) {
      engine.invalidate();
      seen.add((await engine.decide({ force: true })).poster.title);
    }
    assert.ok([...seen].every((t) => ['The Grand Marquee', 'Midnight Projector', 'Velvet Curtain', 'Popcorn Skies', 'Neon Matinee', 'Last Reel', 'Silver Screen Serenade', 'Encore'].includes(t)), 'Plex is down: only Jellyfin titles');
    await mockPlex('up');
    const libs = await createSources(settings).libraries();
    assert.equal(libs.failed.length, 0);
    await mockPlex('down');
    const partial = await createSources(settings).libraries();
    assert.deepEqual(partial.failed.map((f) => f.server), ['Plex']);
    assert.ok(partial.length > 0, 'the answering server\'s libraries are still listed');
  } finally {
    await mockPlex('up').catch(() => {});
    await stopServers();
  }
});

test('every poster from every server passes allows() with the limit in force (D5): 80 draws over two servers, none above PG', async () => {
  await startServers();
  try {
    const settings = household({ libraryKey: '1', libraryKeys: ['1', `@${JF_SERVER_ID}/${JF_MOVIES}`], maxContentRating: 'PG', unwatchedOnly: false, showNowPlaying: false, servers: [household().servers[0]] });
    const engine = createEngine({ client: createSources(settings), getSettings: () => settings, random: Math.random });
    const titles = new Map();
    for (let i = 0; i < 80; i++) {
      const { poster } = await engine.decide({ force: true });
      assert.ok(allows('PG', poster.contentRating), `${poster.title} (${poster.contentRating || 'unrated'}) is above PG`);
      titles.set(poster.ratingKey.startsWith('@') ? 'jf' : 'plex', true);
    }
    assert.equal(titles.size, 2, 'both servers were drawn from');
  } finally {
    await stopServers();
  }
});

test('the session that counts is the user filter, then the first one playing, over all servers in list order (D157 8)', async () => {
  await startServers();
  try {
    const source = createSources(household());
    await mockPlex('play?ratingKey=9&user=sam&state=paused'); // Plex: paused, a Kids title
    await mockJf(`/__mock/jellyfin-sessions?kind=movie&id=${hex('a', 2)}&user=demo`); // Jellyfin and Emby: playing Midnight Projector
    let np = source.nowPlaying(await source.sessions(), { username: '', includeEpisodes: true });
    assert.equal(np.title, 'Midnight Projector', 'a playing session beats a paused one that is earlier in the list');
    assert.ok(np.ratingKey.startsWith(`@${JF_SERVER_ID}/`), 'the first server of those that play, in list order, is Jellyfin, not Emby');
    np = source.nowPlaying(await source.sessions(), { username: 'sam', includeEpisodes: true });
    assert.equal(np.title, 'Captain Crayon', 'the user filter picks the one session that is Sam\'s');
    assert.equal(np.ratingKey, '9');
    assert.equal(source.nowPlaying(await source.sessions(), { username: 'nobody' }), null);
    await mockPlex('stop');
    await mockJf('/__mock/jellyfin-sessions?kind=none');
    assert.equal(source.nowPlaying(await source.sessions(), {}), null);
  } finally {
    await stopServers();
  }
});

test('a pin names one server: its id is looked up there only, and the engine says the pin is gone when that server or id is (D122 1)', async () => {
  await startServers();
  try {
    const settings = household({ staticRatingKey: '@gone-server/1', staticTitle: 'Gone', showNowPlaying: false });
    const engine = createEngine({ client: createSources(settings), getSettings: () => settings });
    await assert.rejects(() => engine.decide(), (err) => err.pinGone === true && err.kind === 'http');
    const held = { ...settings, staticRatingKey: `@${JF_SERVER_ID}/${hex('a', 2)}` };
    const ok = await createEngine({ client: createSources(held), getSettings: () => held }).decide();
    assert.equal(ok.poster.title, 'Midnight Projector');
    const missing = { ...settings, staticRatingKey: `@${JF_SERVER_ID}/${hex('a', 77)}` };
    await assert.rejects(() => createEngine({ client: createSources(missing), getSettings: () => missing }).decide(), (err) => err.pinGone === true);
    // One server alone is the adapter itself: its error is not marked, so nothing changes for a one-server household.
    const solo = { ...defaults(), serverUrl: multi.plexUrl, plexToken: PLEX_TOKEN, staticRatingKey: '9999', libraryKey: '1' };
    await assert.rejects(() => createEngine({ client: createSource(solo), getSettings: () => solo }).decide(), (err) => err.pinGone === undefined);
  } finally {
    await stopServers();
  }
});

test('the offline cache re-check asks each server about its own posters, and a server that does not answer leaves its titles unrated (D37)', async () => {
  await startServers();
  try {
    const settings = household({ maxContentRating: 'PG', libraryKey: '3', libraryKeys: ['3', `@${JF_SERVER_ID}/${JF_MOVIES}`], unwatchedOnly: false, showNowPlaying: false, servers: [household().servers[0]] });
    const rated = [];
    const engine = createEngine({
      client: createSources(settings),
      getSettings: () => settings,
      cachedKeys: () => ['9', `@${JF_SERVER_ID}/${hex('a', 2)}`, '@gone-server/1'],
      onRatings: (list) => rated.push(...list),
      random: Math.random,
    });
    await engine.decide({ force: true });
    const byKey = Object.fromEntries(rated.map((p) => [p.ratingKey, p.contentRating]));
    assert.deepEqual(byKey, { 9: 'G', [`@${JF_SERVER_ID}/${hex('a', 2)}`]: 'PG', '@gone-server/1': '' });
  } finally {
    await stopServers();
  }
});

test('genres are matched by title on each server: a genre key of one server means nothing to another', async () => {
  await startServers();
  try {
    const settings = household({ servers: [household().servers[0]] });
    const source = createSources(settings);
    const libs = await source.libraries();
    const jf = libs.find((l) => l.serverType === 'jellyfin' && l.title === 'Movies');
    const plexGenres = await source.genres('1');
    const comedy = plexGenres.find((g) => g.title === 'Comedy');
    assert.match(comedy.key, /^\d+$/, 'Plex lists its genre by a numeric key');
    // The engine sends Plex's key; the Jellyfin side must look the title up in its own list.
    const posters = await source.pool({ libraryKey: jf.key, size: 20, genres: [comedy.key], genreTitles: ['Comedy'], unwatchedOnly: false });
    assert.ok(posters.length > 0 && posters.every((p) => p.genres.includes('Comedy')));
    assert.deepEqual(await source.pool({ libraryKey: jf.key, size: 20, genres: ['99'], genreTitles: ['No Such Genre'], unwatchedOnly: false }), [], 'a server that lists none of the genres contributes nothing');
  } finally {
    await stopServers();
  }
});

// ---- the first server removed, and a first server that is down (D162 1, UX I1) ----

test('a lone server that is not the carried one, or any scoped id in the settings, means the multi-server source, whatever the count (D162 1)', () => {
  const lone = sanitize({ serverType: 'jellyfin', serverUrl: 'http://j', plexToken: 't', serverId: 'jf-1', serverCarried: false, libraryKeys: ['@jf-1/b1'], libraryKey: '@jf-1/b1' });
  assert.equal(needsSources(lone), true);
  assert.equal(needsSources(sanitize({ serverUrl: 'http://p', plexToken: 't', libraryKeys: ['@x-1/5'], libraryKey: '@x-1/5' })), true, 'a carried first server that holds a scoped id');
  assert.equal(needsSources(sanitize({ serverUrl: 'http://p', plexToken: 't', staticRatingKey: '@x-1/5' })), true, 'a scoped pin');
  const season = { id: 's', name: 'S', from: '10-01', to: '10-31', source: { kind: 'collection', key: '@x-1/101', title: 'C' } };
  assert.equal(needsSources(sanitize({ serverUrl: 'http://p', plexToken: 't', seasons: [season] })), true, "a season's scoped source");
  assert.equal(needsSources(sanitize({ serverUrl: 'http://p', plexToken: 't', libraryKeys: ['1'], libraryKey: '1', staticRatingKey: '42' })), false, 'bare ids: a 2.4.0 household');
});

test('a lone promoted server draws from its own scoped library and finds its scoped pin; a bare id is nobody\'s (D162 1)', async () => {
  await startServers();
  try {
    const settings = { ...defaults(), serverType: 'jellyfin', serverUrl: multi.jfUrl, plexToken: JF_TOKEN, serverId: JF_SERVER_ID, serverCarried: false, libraryKey: `@${JF_SERVER_ID}/${JF_MOVIES}`, libraryKeys: [`@${JF_SERVER_ID}/${JF_MOVIES}`], staticRatingKey: `@${JF_SERVER_ID}/${hex('a', 2)}`, unwatchedOnly: false, showNowPlaying: false };
    assert.equal(needsSources(settings), true);
    const engine = createEngine({ client: createSources(settings), getSettings: () => settings });
    assert.equal((await engine.decide()).poster.title, 'Midnight Projector', 'the pin is found on the server that stayed');
    const free = { ...settings, staticRatingKey: '' };
    const pick = await createEngine({ client: createSources(free), getSettings: () => free }).decide({ force: true });
    assert.ok(pick.poster.ratingKey.startsWith(`@${JF_SERVER_ID}/`), 'a poster is drawn from the library that stayed');
  } finally {
    await stopServers();
  }
});

test('identity is the first server that answers, in list order, so Settings still tests with the first server down; the failed servers say their place (UX I1)', async () => {
  await startServers();
  try {
    const source = createSources(household({ servers: [household().servers[0]] }));
    assert.equal((await source.identity()).slot, 0);
    await mockPlex('down');
    const id = await source.identity();
    assert.deepEqual([id.name, id.slot], ['Mock Jellyfin', 1], 'Plex is down: the Jellyfin server answers');
    const libs = await source.libraries();
    assert.deepEqual(libs.failed.map((f) => [f.server, f.slot]), [['Plex', 0]]);
    assert.ok(libs.length > 0);
    await mockPlex('up');
  } finally {
    await mockPlex('up').catch(() => {});
    await stopServers();
  }
});

test('readServerId is the one token-free id read: the id on success, null on any failure', async () => {
  await startServers();
  try {
    assert.equal(await readServerId('plex', multi.plexUrl), PLEX_ID);
    assert.equal(await readServerId('jellyfin', multi.jfUrl), JF_SERVER_ID);
    assert.equal(await readServerId('emby', multi.jfUrl), EMBY_SERVER_ID);
    assert.equal(await readServerId('plex', 'http://127.0.0.1:1'), null);
    assert.equal(await readServerId('nonsense', multi.jfUrl), null);
    const { calls, fetchImpl } = spy();
    await readServerId('plex', multi.plexUrl, { clientId: 'c', fetchImpl });
    assert.ok(calls.every((c) => !hasToken(c.url, PLEX_TOKEN) && !hasToken(c.headers, PLEX_TOKEN)));
  } finally {
    await stopServers();
  }
});

test('a scoped id in any profile also means the multi-server source (D162 1)', () => {
  const base = { serverUrl: 'http://p', plexToken: 't', libraryKeys: ['1'], libraryKey: '1' };
  assert.equal(needsSources(sanitize({ ...base, profiles: [{ id: 'p1', name: 'Kids', libraryKeys: ['1'] }] })), false);
  assert.equal(needsSources(sanitize({ ...base, profiles: [{ id: 'p1', name: 'Kids', libraryKeys: ['1', '@jf-1/b2'] }] })), true);
  assert.equal(needsSources(sanitize({ ...base, profiles: [{ id: 'p1', name: 'Kids', source: { kind: 'collection', key: '@jf-1/d1', title: 'Box' } }] })), true);
});

test('when every server fails the error names every server, and a single server says its own error', async () => {
  const dead = async () => Promise.reject(new TypeError('failed'));
  const two = createSources({ ...defaults(), serverUrl: 'http://127.0.0.1:1', plexToken: 't', serverId: 'p1', servers: [{ id: 'jf-1', type: 'jellyfin', url: 'http://127.0.0.1:2', token: 'x', userId: '', name: 'Den Jellyfin' }] }, { fetchImpl: dead });
  await assert.rejects(() => two.libraries(), (err) => err.kind === 'network' && /Could not reach Plex/.test(err.message) && /Could not reach Den Jellyfin/.test(err.message) && !/Plex: |Jellyfin: /.test(err.message));
  const one = createSources({ ...defaults(), serverType: 'jellyfin', serverUrl: 'http://127.0.0.1:2', plexToken: 't', serverId: 'jf-1', serverCarried: false }, { fetchImpl: dead });
  await assert.rejects(() => one.libraries(), (err) => err.kind === 'network' && !/Jellyfin: /.test(err.message));
});

test('identity with every server down names every server; one server says its own error', async () => {
  const dead = async () => Promise.reject(new TypeError('failed'));
  const two = createSources({ ...defaults(), serverUrl: 'http://127.0.0.1:1', plexToken: 't', serverId: 'p1', servers: [{ id: 'jf-1', type: 'jellyfin', url: 'http://127.0.0.1:2', token: 'x', userId: '', name: 'Den Jellyfin' }] }, { fetchImpl: dead });
  await assert.rejects(() => two.identity(), (err) => err.kind === 'network' && /Could not reach Plex/.test(err.message) && /Could not reach Den Jellyfin/.test(err.message) && !/Plex: |Jellyfin: /.test(err.message));
});

test('tmdb ids: a poster that carries tmdbId keeps it through the combined source', async () => {
  const fetchImpl = async (url) => new Response(JSON.stringify({ MediaContainer: { Metadata: [{ ratingKey: '3', type: 'movie', title: 'A', thumb: '/t/3', Guid: [{ id: 'tmdb://42' }] }] } }), { status: 200 });
  const one = createSources({ ...defaults(), serverUrl: 'http://127.0.0.1:1', plexToken: 't', serverId: 'p1' }, { fetchImpl });
  const [p] = await one.pool({ libraryKey: '1', size: 5 });
  assert.equal(p.tmdbId, '42');
  assert.equal(p.tmdbType, 'movie');
});

test("with several servers a poster's backdrop is scoped like its thumb and asked of the poster's own server, with that server's token (D232 8)", async () => {
  await startServers();
  try {
    const { fetchImpl } = spy();
    const source = createSources(household(), { clientId: 'cid', version: '1', fetchImpl });
    const libs = await source.libraries();
    const pick = async (serverType) => {
      const lib = libs.find((l) => l.serverType === serverType && l.title === 'Movies');
      const posters = await source.pool({ libraryKey: lib.key, size: 20, unwatchedOnly: false });
      const withArt = posters.find((p) => p.backdrop);
      assert.ok(withArt, `${serverType} has a title with background art`);
      assert.ok(posters.some((p) => !('backdrop' in p)), `${serverType} has a title without, and the field is absent from it`);
      return withArt;
    };
    const [plex, jf, emby] = [await pick('plex'), await pick('jellyfin'), await pick('emby')];
    assert.equal(plex.backdrop.startsWith('@'), false, "the carried Plex server's ids stay bare");
    assert.ok(jf.backdrop.startsWith(`@${JF_SERVER_ID}/`), jf.backdrop);
    assert.ok(emby.backdrop.startsWith(`@${EMBY_SERVER_ID}/`), emby.backdrop);
    assert.ok(jf.thumb.startsWith(`@${JF_SERVER_ID}/`), 'scoped like its thumb');
    const ask = (p) => source.imageUrl(p.backdrop, { width: 256, height: 144, backdrop: true });
    const [plexUrl, jfUrl, embyUrl] = [ask(plex), ask(jf), ask(emby)];
    assert.ok(plexUrl.startsWith(multi.plexUrl) && plexUrl.includes('art') && hasToken(plexUrl, PLEX_TOKEN), plexUrl);
    assert.ok(new URL(jfUrl).pathname.endsWith('/Images/Backdrop/0') && hasToken(jfUrl, JF_TOKEN) && !hasToken(jfUrl, EMBY_TOKEN), 'the Jellyfin address carries the Jellyfin token');
    assert.ok(new URL(embyUrl).pathname.endsWith('/Images/Backdrop/0') && hasToken(embyUrl, EMBY_TOKEN) && !hasToken(embyUrl, JF_TOKEN), 'the Emby address carries the Emby token');
    assert.ok(!hasToken(jfUrl, PLEX_TOKEN) && !hasToken(embyUrl, PLEX_TOKEN) && !hasToken(plexUrl, JF_TOKEN), 'no token goes to another server');
    for (const u of [plexUrl, jfUrl, embyUrl]) assert.equal((await fetch(u)).status, 200, 'the art is served');
    assert.throws(() => source.imageUrl('@nobody/x/y', { width: 256, backdrop: true }), SourceError, 'a backdrop of no server asks nobody');
  } finally {
    await stopServers();
  }
});

test('a poster stored in the offline cache keeps no `backdrop`: neither the index entry nor the poster drawn from the cache has one (D232 7)', async () => {
  const storage = memoryStorage();
  const blobs = new Map();
  const caches = {
    open: async () => ({ match: async (url) => (blobs.has(url) ? new Response(blobs.get(url)) : undefined), put: async (url, res) => blobs.set(url, await res.text()), delete: async (url) => blobs.delete(url) }),
    delete: async () => true,
  };
  const cache = createPosterCache({ storage, caches, limit: () => 100 });
  await cache.put({ ratingKey: '3', title: 'Velvet Curtain', year: '1972', thumb: '/library/metadata/3/thumb/1', backdrop: '/library/metadata/3/art/1', contentRating: 'PG', source: 'random' }, new Blob(['bytes']), { width: 600, height: 900 });
  assert.equal(cache.entries().length, 1, 'the poster is stored');
  assert.ok(!JSON.stringify(cache.entries()).includes('backdrop') && !JSON.stringify(cache.entries()).includes('/art/'), 'no art in the index');
  const drawn = await cache.random('', '');
  assert.equal(drawn.poster.source, 'cache');
  assert.equal('backdrop' in drawn.poster, false, 'and none on the poster drawn from the cache');
});

// ---- a server with a name is called by it wherever a failure is told (D242 5) ----

const refuse = async () => Promise.reject(new TypeError('failed'));
const timeOut = async () => Promise.reject(Object.assign(new Error('late'), { name: 'TimeoutError' }));
const answer = (status, body) => async () => new Response(body, { status });
/** The source js/main.js builds for these settings. */
const built = (settings, fetchImpl) => (needsSources(settings) ? createSources : createSource)(settings, { clientId: 'cid', version: '1', fetchImpl });
const decideError = async (settings, client) => {
  const engine = createEngine({ client, getSettings: () => settings, storage: memoryStorage() });
  return engine.decide({ force: true }).then(() => assert.fail('decide() answered'), (err) => err);
};
const alone = (type, name, extra = {}) => ({ ...defaults(), serverType: type, serverUrl: 'http://127.0.0.1:1', plexToken: 't', serverName: name, libraryKey: '1', libraryKeys: ['1'], showNowPlaying: false, ...extra });
const pair = (names, extra = {}) => ({
  ...defaults(),
  serverUrl: 'http://127.0.0.1:1',
  plexToken: 't',
  serverId: 'p1',
  serverName: names[0],
  servers: [{ id: 'jf-1', type: 'jellyfin', url: 'http://127.0.0.1:2', token: 'x', userId: '', name: names[1] }],
  libraryKey: '1',
  libraryKeys: ['1', '@jf-1/b1'],
  showNowPlaying: false,
  ...extra,
});

test('a server name with a dollar sign is shown as written', async () => {
  for (const showNowPlaying of [false, true]) {
    const settings = pair(['A$&B', "A$'B"], { showNowPlaying });
    const err = await decideError(settings, built(settings, refuse));
    assert.equal(err.message, "Could not reach A$&B (network or CORS error). Could not reach A$'B (network or CORS error).", `now playing ${showNowPlaying}`);
  }
  const one = alone('plex', 'A$&B');
  assert.equal((await decideError(one, built(one, refuse))).message, 'Could not reach A$&B (network or CORS error).');
});

test('every kind of failure names the server, not its type', async () => {
  const kinds = [['timeout', timeOut], ['http', answer(500, 'x')], ['parse', answer(200, '{oops')], ['auth', answer(401, '')], ['network', refuse]];
  const routes = [
    ['a library', {}],
    ['now playing', { showNowPlaying: true }],
    ['a collection', { source: { kind: 'collection', key: '7', title: 'Box' } }],
    ['a pinned title', { staticRatingKey: '9' }],
  ];
  for (const [type, label] of [['plex', 'Plex'], ['jellyfin', 'Jellyfin']]) {
    for (const [route, extra] of routes) {
      for (const [kind, fetchImpl] of kinds) {
        const where = `${type}, ${route}, ${kind}`;
        const bare = alone(type, '', extra);
        const unnamed = await decideError(bare, built(bare, fetchImpl));
        assert.ok(unnamed.message.includes(label), `${where}: the adapter's own words name the type: ${unnamed.message}`);
        const settings = alone(type, 'Den', extra);
        const err = await decideError(settings, built(settings, fetchImpl));
        assert.equal(err.message, unnamed.message.replace(label, 'Den'), where);
        assert.deepEqual([err.kind, err.status], [unnamed.kind, unnamed.status], `${where}: the same kind of error`);
      }
    }
  }
  // Several servers, one failing: its pinned title, its collection and its now playing are told with its name too.
  const oneDown = async (url, init) => (String(url).startsWith('http://127.0.0.1:2') ? refuse() : answer(200, '{}')(url, init));
  for (const extra of [{ staticRatingKey: '@jf-1/9' }, { source: { kind: 'collection', key: '@jf-1/7', title: 'Box' } }]) {
    const settings = pair(['Attic', 'Den'], extra);
    assert.equal((await decideError(settings, built(settings, oneDown))).message, 'Could not reach Den (network or CORS error).');
  }
  const onlyJellyfin = built({ ...pair(['Attic', 'Den']), serverUrl: '', plexToken: '', serverId: '', serverCarried: false }, refuse);
  await assert.rejects(() => onlyJellyfin.sessions(), { message: 'Could not reach Den (network or CORS error).' });
  // A name that holds the type's own word is put in once.
  const own = alone('plex', 'Plex Den');
  assert.equal((await decideError(own, built(own, refuse))).message, 'Could not reach Plex Den (network or CORS error).');
  // Two loads at once share one failed genre request, so one error object is told twice: the name still goes in once.
  const shared = built(pair(['Attic', 'Jellyfin Den']), refuse);
  const request = { libraryKey: '@jf-1/b1', genreTitles: ['Animation'], size: 5 };
  for (const r of await Promise.allSettled([shared.pool(request), shared.pool(request)])) {
    assert.deepEqual([r.reason.message, r.reason.serverMessage], Array(2).fill('Could not reach Jellyfin Den (network or CORS error).'));
  }
  // TMDB stays "TMDB", also when an old server name is still stored.
  const tmdb = { ...defaults(), serverType: 'tmdb', tmdbKey: 'k'.repeat(32), serverName: 'Den', libraryKey: 'movie/popular', libraryKeys: ['movie/popular'] };
  assert.equal((await decideError(tmdb, built(tmdb, refuse))).message, 'Could not reach TMDB (network or CORS error).');
});

test('a failure that names no server type keeps its words, with the name in front only when several fail', async () => {
  const xml = answer(200, '<x/>');
  const words = 'Unexpected XML response.';
  for (const name of ['Den', '']) {
    const settings = alone('plex', name);
    assert.equal((await decideError(settings, built(settings, xml))).message, words, `one server ${name || 'unnamed'}`);
  }
  for (const showNowPlaying of [false, true]) {
    const settings = pair(['Den', 'Attic'], { servers: [{ id: 'p2', type: 'plex', url: 'http://127.0.0.1:2', token: 'x', userId: '', name: 'Attic' }], libraryKeys: ['1', '@p2/1'], showNowPlaying });
    assert.equal((await decideError(settings, built(settings, xml))).message, `Den: ${words} Attic: ${words}`, `now playing ${showNowPlaying}`);
  }
});

test('failing servers are told in the stored order, and the same sentence once', async () => {
  const xml = answer(200, '<x/>');
  const plexAt = (id, port, name) => ({ id, type: 'plex', url: `http://127.0.0.1:${port}`, token: 'x', userId: '', name });
  for (const showNowPlaying of [false, true]) {
    const shared = pair(['Den', 'Den'], { servers: [plexAt('p2', 2, 'Den')], libraryKeys: ['1', '@p2/1'], showNowPlaying });
    assert.equal((await decideError(shared, built(shared, xml))).message, 'Den: Unexpected XML response.', `now playing ${showNowPlaying}: several failed, so the name is in front`);
    assert.equal((await decideError(shared, built(shared, refuse))).message, 'Could not reach Den (network or CORS error).', `now playing ${showNowPlaying}`);
    // Attic's library is chosen first; Den is first in the list.
    const three = pair(['Den', 'Den'], { servers: [plexAt('p2', 2, 'Den'), plexAt('p3', 3, 'Attic')], libraryKeys: ['@p3/1', '@p2/1', '1'], libraryKey: '@p3/1', showNowPlaying });
    assert.equal((await decideError(three, built(three, refuse))).message, 'Could not reach Den (network or CORS error). Could not reach Attic (network or CORS error).', `now playing ${showNowPlaying}`);
  }
});

// ---- the 2.6 poster fields ----

const FIVE = ['releaseDate', 'addedAt', 'tagline', 'cast', 'criticScore'];
const only = (p, keys) => Object.fromEntries(keys.filter((k) => k in p).map((k) => [k, p[k]]));
const BASE_SETTINGS = { serverUrl: 'http://s', plexToken: 'tok', serverUserId: 'u1' };
const plexOne = async (m) => (await createSource({ ...BASE_SETTINGS }, { fetchImpl: async () => jsonResponse({ MediaContainer: { Metadata: [m] } }) }).items(['1']))[0];
const mbOne = async (serverType, item) => (await createSource({ ...BASE_SETTINGS, serverType }, { fetchImpl: async () => jsonResponse({ Items: [item] }) }).items([item.Id]))[0];
const tmdbOne = async (reply, type = 'movie') => createSource({ serverType: 'tmdb', tmdbKey: TMDB_TOKEN }, { fetchImpl: async () => jsonResponse({ id: 5, poster_path: '/p.jpg', ...reply }) }).item(`${type}:5`);

const plexFilm = { type: 'movie', ratingKey: '1', title: 'F', thumb: '/t/1' };
const mbFilm = { Type: 'Movie', Id: 'a1', Name: 'F' };

test('every adapter gives the 2.6 poster fields it can and leaves the others off', async () => {
  const fields = { originallyAvailableAt: '1999-03-31', addedAt: 1_700_000_000, tagline: '  A line.  ', Role: [{ tag: 'Ann' }, { tag: ' Bo ' }, { tag: '' }, { tag: 'Cy' }, { tag: 'Di' }], rating: 8.66 };
  const plex = await plexOne({ ...plexFilm, ...fields });
  assert.deepEqual(only(plex, FIVE), { releaseDate: '1999-03-31', addedAt: 1_700_000_000_000, tagline: 'A line.', cast: ['Ann', 'Bo', 'Cy'], criticScore: 87 });
  assert.equal(plex.itemType, 'movie');
  for (const bad of [
    { originallyAvailableAt: '1999', addedAt: 0, tagline: '   ', Role: [], rating: 0 },
    { originallyAvailableAt: '1999-02-30', addedAt: 'x', tagline: 7, Role: [{ tag: ' ' }], rating: 10.1 },
    { originallyAvailableAt: '1900-02-29', addedAt: -5, rating: 'x' },
    {},
  ]) assert.deepEqual(only(await plexOne({ ...plexFilm, ...bad }), FIVE), {}, JSON.stringify(bad));
  assert.equal((await plexOne({ ...plexFilm, originallyAvailableAt: '2000-02-29' })).releaseDate, '2000-02-29');
  assert.equal((await plexOne({ ...plexFilm, type: 'show' })).itemType, 'show');
  assert.equal('itemType' in (await plexOne({ ...plexFilm, type: 'season' })), false);
  const named = await plexOne({ ...plexFilm, Role: [{ tag: 'x'.repeat(150) }, { tag: 'y'.repeat(100) }, { tag: 'word '.repeat(30) }] });
  assert.deepEqual(named.cast.slice(0, 2), [`${'x'.repeat(99)}…`, 'y'.repeat(100)], 'a cast name is at most 100 characters, cut as a tagline is');
  assert.equal(named.cast[2], `${'word '.repeat(20).trim()}…`);
  const long = await plexOne({ ...plexFilm, tagline: 'word '.repeat(80) });
  assert.ok(long.tagline.length <= 200 && long.tagline.length > 150, `a long tagline is cut to 200 (${long.tagline.length})`);

  for (const serverType of ['jellyfin', 'emby']) {
    const item = {
      ...mbFilm, PremiereDate: '1999-03-31T00:00:00.0000000Z', DateCreated: '2026-01-02T12:00:00.0000000Z', Taglines: ['  A line. ', 'Another'],
      People: [{ Name: 'Dee', Type: 'Director' }, { Name: 'Ann', Type: 'Actor' }, { Name: 'Bo', Type: 'Actor' }, { Name: 'Cy', Type: 'Actor' }, { Name: 'Di', Type: 'Actor' }], CriticRating: 86.6,
    };
    const p = await mbOne(serverType, item);
    assert.deepEqual(only(p, FIVE), { releaseDate: '1999-03-31', addedAt: Date.UTC(2026, 0, 2, 12), tagline: 'A line.', cast: ['Ann', 'Bo', 'Cy'], criticScore: 87 }, serverType);
    assert.equal(p.itemType, 'movie');
    for (const bad of [
      { PremiereDate: '1999', DateCreated: 'x', Taglines: [], People: [{ Name: 'Dee', Type: 'Director' }], CriticRating: 0 },
      { PremiereDate: '1999-02-30T00:00:00Z', DateCreated: '1969-12-31T00:00:00Z', Taglines: [''], People: [], CriticRating: 101 },
      {},
    ]) assert.deepEqual(only(await mbOne(serverType, { ...mbFilm, ...bad }), FIVE), {}, `${serverType} ${JSON.stringify(bad)}`);
    assert.equal((await mbOne(serverType, { ...mbFilm, Type: 'Series' })).itemType, 'show');
    for (const Type of ['constructor', 'toString', '__proto__']) assert.equal('itemType' in (await mbOne(serverType, { ...mbFilm, Type })), false, `${serverType} Type ${Type}`);
    assert.equal((await mbOne(serverType, { ...mbFilm, People: [{ Name: 'x'.repeat(150), Type: 'Actor' }] })).cast[0].length, 100);
  }

  const tm = await tmdbOne({ release_date: '1999-03-31', tagline: ' A line. ' });
  assert.deepEqual(only(tm, FIVE), { releaseDate: '1999-03-31', tagline: 'A line.' });
  assert.equal(tm.itemType, 'movie');
  const tv = await tmdbOne({ first_air_date: '2001-04-02' }, 'tv');
  assert.deepEqual(only(tv, FIVE), { releaseDate: '2001-04-02' });
  assert.equal(tv.itemType, 'show');
  for (const bad of [{ release_date: '1999-02-30', tagline: '' }, { release_date: '1999' }]) assert.deepEqual(only(await tmdbOne(bad), FIVE), {}, JSON.stringify(bad));

  // The pool: the tagline comes from the details read the pool already makes.
  const pooled = createSource({ serverType: 'tmdb', tmdbKey: TMDB_TOKEN }, {
    fetchImpl: async (url) => (String(url).includes('/movie/popular') ? jsonResponse({ results: [{ id: 5, poster_path: '/p.jpg', title: 'T', release_date: '1999-03-31' }], total_pages: 1 }) : jsonResponse({ id: 5, tagline: 'Pooled.', release_dates: { results: [] } })),
  });
  const [first] = await pooled.pool({ libraryKey: 'movie/popular' });
  assert.equal(first.tagline, 'Pooled.');
  assert.equal(first.releaseDate, '1999-03-31');
});

test('a release date is never moved to another day by the time zone', () => {
  const script = `
    import { createSource } from ${JSON.stringify(new URL('../js/sources/index.js', import.meta.url).href)};
    const reply = (body) => async () => new Response(JSON.stringify(body));
    const jf = await createSource({ serverType: 'jellyfin', serverUrl: 'http://s', plexToken: 't' }, { fetchImpl: reply({ Items: [{ Type: 'Movie', Id: 'a', Name: 'F', PremiereDate: '1999-03-31T00:00:00.0000000Z' }] }) }).items(['a']);
    const px = await createSource({ serverUrl: 'http://s', plexToken: 't' }, { fetchImpl: reply({ MediaContainer: { Metadata: [{ type: 'movie', ratingKey: '1', originallyAvailableAt: '1999-03-31' }] } }) }).items(['1']);
    console.log(JSON.stringify([new Date(0).getTimezoneOffset(), jf[0].releaseDate, px[0].releaseDate]));
  `;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, TZ: 'America/Los_Angeles' }, encoding: 'utf8' });
  assert.deepEqual(JSON.parse(out), [480, '1999-03-31', '1999-03-31']);
});

test('an episode carries none of the five title fields', async () => {
  const plex = await plexOne({ type: 'episode', ratingKey: '501', grandparentRatingKey: '3', title: 'E', originallyAvailableAt: '1999-03-31', addedAt: 1_700_000_000, tagline: 'x', Role: [{ tag: 'Ann' }], rating: 8 });
  assert.deepEqual(only(plex, FIVE), {});
  for (const serverType of ['jellyfin', 'emby']) {
    const p = await mbOne(serverType, { Type: 'Episode', Id: 'e1', SeriesId: 's1', Name: 'E', PremiereDate: '1999-03-31T00:00:00Z', DateCreated: '2026-01-02T12:00:00Z', Taglines: ['x'], People: [{ Name: 'Ann', Type: 'Actor' }], CriticRating: 80 });
    assert.deepEqual(only(p, FIVE), {}, serverType);
  }
});

test('an episode names its series and the score of its series apart from its own', async () => {
  const plex = await plexOne({ type: 'episode', ratingKey: '501', grandparentRatingKey: '3', title: 'E', audienceRating: 9.1 });
  assert.equal(plex.itemType, 'episode');
  assert.equal(plex.seriesKey, '3');
  assert.equal(plex.audienceRating, 9.1);
  const orphan = await plexOne({ type: 'episode', ratingKey: '501', title: 'E' });
  assert.equal('seriesKey' in orphan, false, 'never the episode\'s own key');
  assert.equal('seriesKey' in (await plexOne(plexFilm)), false);

  const SERIES_FIELDS = ['seriesKey', 'seriesTmdbId', 'seriesCriticScore', 'seriesAudienceRating'];
  const episode = { Type: 'Episode', Id: 'e1', SeriesId: 's1', Name: 'E', CommunityRating: 9.1, CriticRating: 12, ProviderIds: { Tmdb: '999' } };
  const series = { Type: 'Series', Id: 's1', Name: 'S', CommunityRating: 7.4, CriticRating: 66.4, ProviderIds: { Tmdb: '77' } };
  const play = async (serverType, seriesItem) => {
    const source = createSource({ ...BASE_SETTINGS, serverType }, {
      fetchImpl: async (url) => jsonResponse(String(url).includes('/Sessions') ? [{ NowPlayingItem: episode }] : { Items: seriesItem ? [episode, seriesItem] : [episode] }),
    });
    return source.nowPlaying(await source.sessions(), {});
  };
  for (const serverType of ['jellyfin', 'emby']) {
    const p = await play(serverType, series);
    assert.deepEqual(only(p, SERIES_FIELDS), { seriesKey: 's1', seriesTmdbId: '77', seriesCriticScore: 66, seriesAudienceRating: 7.4 }, serverType);
    assert.equal(p.itemType, 'episode');
    assert.equal(p.audienceRating, 9.1, 'its own score is unchanged');
    assert.deepEqual(only(await play(serverType, null), SERIES_FIELDS), { seriesKey: 's1' }, `${serverType}: an unread series gives only its key`);
    const unusable = await play(serverType, { ...series, CommunityRating: 0, CriticRating: 0, ProviderIds: { Tmdb: 'tt1' } });
    assert.deepEqual(only(unusable, SERIES_FIELDS), { seriesKey: 's1' });
    assert.deepEqual(only(await play(serverType, { ...series, CommunityRating: 10.5 }), ['seriesAudienceRating']), {});
  }

  const two = createSources(
    { serverType: 'jellyfin', serverUrl: 'http://one', plexToken: 't', serverId: 'aaa', serverCarried: false, servers: [{ id: 'bbb', type: 'jellyfin', url: 'http://two', token: 'u' }] },
    { fetchImpl: async (url) => jsonResponse(String(url).includes('/Sessions') ? [{ NowPlayingItem: episode }] : { Items: [episode] }) },
  );
  const sessions = await two.sessions();
  const p = two.nowPlaying(sessions.filter((g) => g.server === 1), {});
  assert.equal(p.seriesKey, 's1', 'the series key stays bare');
  assert.notEqual(p.ratingKey, 's1', 'while the rating key is scoped');
});

test('a Plex reply in XML gives the cast too', () => {
  const node = (nodeName, attrs, children = []) => ({ nodeName, attributes: Object.entries(attrs).map(([name, value]) => ({ name, value })), children });
  const root = node('MediaContainer', {}, [node('Video', { type: 'movie', ratingKey: '1', title: 'F', rating: '8.1', addedAt: '1700000000' }, [node('Genre', { tag: 'Drama' }), node('Role', { tag: 'Ann' }), node('Role', { tag: 'Bo' })])]);
  const [m] = xmlToContainer({ documentElement: root, getElementsByTagName: () => [] }).Metadata;
  const p = plexToPoster(m, 'random');
  assert.deepEqual(p.cast, ['Ann', 'Bo']);
  assert.equal(p.criticScore, 81);
  assert.equal(p.addedAt, 1_700_000_000_000);
});

// ---- titleLink (2.6, R-QR-1): the page of a title, for the code of its poster ----

const LINK_TOKEN = 'S3CRET to/ken+x=';
const LINK_TMDB_KEY = '0123456789abcdef0123456789abcdef';
const LINK_HOST = 'media.home.test';
const linkSettings = (serverType, extra = {}) => ({ serverType, serverUrl: `http://${LINK_HOST}:32400`, plexToken: LINK_TOKEN, tmdbKey: LINK_TMDB_KEY, serverUserId: 'u1', ...extra });
/** A fetch that says only who the server is (the one request a link may need), and records what was asked. */
const identFetch = (ident = 'mach 1') => {
  const calls = [];
  return { calls, fetchImpl: async (url) => (calls.push(new URL(url)), jsonResponse({ MediaContainer: { machineIdentifier: ident } })) };
};
const linkSource = (serverType, extra, ident) => {
  const io = identFetch(ident);
  return { ...io, source: createSource(linkSettings(serverType, extra), { fetchImpl: io.fetchImpl }) };
};
const linkOf = (serverType, poster, allowLan = false, extra = {}) => linkSource(serverType, extra).source.titleLink(poster, { allowLan });

const plexFilmPoster = { ratingKey: '3', itemType: 'movie', serverIdent: 'abc123', source: 'random' };
const mbFilmPoster = { ratingKey: 'f1', itemType: 'movie', tmdbId: '603', tmdbType: 'movie', source: 'random' };
const tmdbFilmPoster = { ratingKey: 'movie:603', itemType: 'movie', tmdbId: '603', tmdbType: 'movie', source: 'random' };

test('every adapter links a title in its own form', async () => {
  assert.equal(await linkOf('plex', plexFilmPoster), 'https://app.plex.tv/desktop/#!/server/abc123/details?key=%2Flibrary%2Fmetadata%2F3');
  const asking = linkSource('plex');
  assert.equal(await asking.source.titleLink({ ratingKey: '7', itemType: 'show' }, { allowLan: false }), 'https://app.plex.tv/desktop/#!/server/mach%201/details?key=%2Flibrary%2Fmetadata%2F7', 'the server is asked when the poster has no identifier');
  assert.equal(asking.calls.length, 1);
  assert.equal(await linkSource('plex', {}, '').source.titleLink({ ratingKey: '7', itemType: 'movie' }, {}), null, 'no identifier');
  const down = createSource(linkSettings('plex'), { fetchImpl: async () => { throw new TypeError('down'); } });
  assert.equal(await down.titleLink({ ratingKey: '7', itemType: 'movie' }, {}), null, 'it never throws');
  const cached = linkSource('plex');
  assert.equal(await cached.source.titleLink({ ratingKey: '7', itemType: 'movie', source: 'cache' }, {}), null, 'a cached poster waits for no request');
  assert.equal(cached.calls.length, 0);
  assert.equal(await linkOf('plex', { ratingKey: '7', serverIdent: 'abc' }), null, 'a title of no known type may be an episode');

  assert.equal(await linkOf('tmdb', tmdbFilmPoster), 'https://www.themoviedb.org/movie/603');
  assert.equal(await linkOf('tmdb', { ratingKey: 'tv:1399' }, true), 'https://www.themoviedb.org/tv/1399');
  assert.equal(await linkOf('tmdb', { ratingKey: 'x' }), null);

  for (const type of ['jellyfin', 'emby']) {
    assert.equal(await linkOf(type, mbFilmPoster), 'https://www.themoviedb.org/movie/603', type);
    assert.equal(await linkOf(type, { ratingKey: 'f2', itemType: 'show', tmdbId: '77', tmdbType: 'tv' }), 'https://www.themoviedb.org/tv/77', type);
    assert.equal(await linkOf(type, { ratingKey: 'f1', itemType: 'movie' }), null, `${type}: no TMDB id`);
  }
  assert.equal(await linkOf('jellyfin', mbFilmPoster, true), `http://${LINK_HOST}:32400/web/#/details?id=f1`);
  assert.equal(await linkOf('emby', mbFilmPoster, true), `http://${LINK_HOST}:32400/web/index.html#!/item?id=f1`);
  assert.equal(await linkOf('jellyfin', mbFilmPoster, true, { serverUrl: `http://${LINK_HOST}/jf/` }), `http://${LINK_HOST}/jf/web/#/details?id=f1`, 'a base path stays');

  // One request serves those who ask while it is under way; a failed one is asked again.
  let failing = true;
  let requests = 0;
  const flaky = createSource(linkSettings('plex'), { fetchImpl: async () => (requests++, failing ? jsonResponse({}, 500) : jsonResponse({ MediaContainer: { machineIdentifier: 'm' } })) });
  const wanted = { ratingKey: '7', itemType: 'movie' };
  assert.deepEqual(await Promise.all([flaky.titleLink(wanted, {}), flaky.titleLink(wanted, {})]), [null, null]);
  assert.equal(requests, 1);
  failing = false;
  // No pause after a failed read (D257): the next poster that asks has a read of its own, in the same instant.
  assert.ok(await flaky.titleLink(wanted, {}));
  assert.equal(requests, 2);
  // What was read answers every later poster, for its link and for its own field.
  assert.ok(await flaky.titleLink(wanted, {}));
  assert.equal(await flaky.machineIdentifier({ spare: true }), 'm');
  assert.equal(requests, 2);
  // Play now does not spare: a person's tap reads fresh, and what was read before still answers a poster when that fails.
  failing = true;
  await assert.rejects(flaky.machineIdentifier());
  assert.equal(await flaky.machineIdentifier({ spare: true }), 'm');
  assert.equal(requests, 3);
  // Over several servers the word reaches the poster's own server.
  const spared = createSources({ serverType: 'plex', serverUrl: 'http://one.test', plexToken: 't', serverId: 'aaa', serverCarried: false, servers: [{ id: 'bbb', type: 'plex', url: 'http://two.test', token: 'u' }] }, { fetchImpl: async () => (requests++, jsonResponse({ MediaContainer: { machineIdentifier: 'two' } })) });
  assert.equal(await spared.machineIdentifier({ id: '@bbb/3' }), 'two');
  assert.equal(await spared.machineIdentifier({ id: '@bbb/3', spare: true }), 'two');
  assert.equal(requests, 4, 'one read');

  // `titleLink.gave` (D252): the posters this client has given, and no other.
  const listed = { Metadata: [{ ratingKey: '3', type: 'movie', thumb: '/t/3' }], Items: [{ Id: 'f1', Type: 'Movie', ImageTags: { Primary: 't' } }] };
  const gives = async (url) => jsonResponse(String(url).includes('/Items') ? { Items: listed.Items } : { MediaContainer: { Metadata: listed.Metadata } });
  for (const [type, extra] of [['plex', {}], ['jellyfin', {}], ['emby', {}]]) {
    for (const member of ['pool', 'sourceItems']) {
      const source = createSource(linkSettings(type, extra), { fetchImpl: gives });
      const before = { thumb: type === 'plex' ? '/t/3' : 'f1' };
      assert.equal(source.titleLink.gave(before, { allowLan: true }), false, `${type} ${member}: not yet`);
      const [poster] = await source[member](member === 'pool' ? { libraryKey: '1' } : { kind: 'collection', key: '1' }, { unwatchedOnly: false });
      assert.equal(source.titleLink.gave(poster, { allowLan: true }), true, `${type} ${member}`);
    }
  }
  assert.equal(createSource(linkSettings('jellyfin')).titleLink.gave({ thumb: 'f1' }, { allowLan: false }), true, 'without the address nothing of this server is in the link');
  const both = createSources({ serverType: 'jellyfin', serverUrl: 'http://one.test', plexToken: 't', serverId: 'aaa', serverCarried: false, servers: [{ id: 'bbb', type: 'emby', url: 'http://two.test', token: 'u' }] }, { fetchImpl: gives });
  const [ofTwo] = await both.pool({ libraryKey: '@bbb/1' });
  assert.equal(both.titleLink.gave(ofTwo, { allowLan: true }), true);
  assert.equal(both.titleLink.gave({ ratingKey: '@aaa/f1', thumb: '@aaa/f1' }, { allowLan: true }), false, 'the other server gave nothing');
  // `titleLink.wantsIdent`: over several servers the poster's own says it; only Plex ever does.
  const mixed = createSources({ serverType: 'plex', serverUrl: 'http://one.test', plexToken: 't', serverId: 'aaa', serverCarried: false, servers: [{ id: 'bbb', type: 'emby', url: 'http://two.test', token: 'u' }] }, { fetchImpl: gives });
  assert.equal(mixed.titleLink.wantsIdent({ ratingKey: '@aaa/3', itemType: 'movie' }), true);
  assert.equal(mixed.titleLink.wantsIdent({ ratingKey: '@aaa/3', itemType: 'movie', source: 'cache' }), false);
  assert.equal(mixed.titleLink.wantsIdent({ ratingKey: '@aaa/3', itemType: 'movie', serverIdent: 'x' }), false, 'the poster names its server');
  assert.equal(mixed.titleLink.wantsIdent({ ratingKey: '@bbb/f1', itemType: 'movie' }), undefined);
  assert.equal(mixed.titleLink.wantsIdent({ ratingKey: '@zzz/3', itemType: 'movie' }), undefined, 'a server that is gone');

  // Two servers in one household: the link is of the poster's own server.
  const identities = { 'one.test': 'ident-one', 'two.test': 'ident-two' };
  const fetchImpl = async (url) => jsonResponse({ MediaContainer: { machineIdentifier: identities[new URL(url).hostname] } });
  const plexes = createSources({ serverType: 'plex', serverUrl: 'http://one.test', plexToken: 't', serverId: 'aaa', serverCarried: false, servers: [{ id: 'bbb', type: 'plex', url: 'http://two.test', token: 'u' }] }, { fetchImpl });
  for (const [scope, ident] of [['aaa', 'ident-one'], ['bbb', 'ident-two']]) {
    assert.equal(await plexes.titleLink({ ratingKey: `@${scope}/3`, itemType: 'movie' }, { allowLan: false }), `https://app.plex.tv/desktop/#!/server/${ident}/details?key=%2Flibrary%2Fmetadata%2F3`);
  }
  assert.equal(await plexes.titleLink({ ratingKey: '@zzz/3', itemType: 'movie' }, {}), null, 'a server that is gone');
  const jellies = createSources({ serverType: 'jellyfin', serverUrl: 'http://one.test', plexToken: 't', serverId: 'aaa', serverCarried: false, servers: [{ id: 'bbb', type: 'emby', url: 'http://two.test', token: 'u' }] }, { fetchImpl });
  assert.equal(await jellies.titleLink({ ratingKey: '@aaa/f1', itemType: 'movie' }, { allowLan: true }), 'http://one.test/web/#/details?id=f1');
  assert.equal(await jellies.titleLink({ ratingKey: '@bbb/f1', itemType: 'movie' }, { allowLan: true }), 'http://two.test/web/index.html#!/item?id=f1');
});

const EVERY_POSTER = [
  plexFilmPoster,
  { ratingKey: '501', itemType: 'episode', seriesKey: '3', seriesTmdbId: '1399' },
  mbFilmPoster,
  tmdbFilmPoster,
  { ratingKey: '9', itemType: 'movie' },
];
/** Every link every adapter gives for every poster above, `allowLan` both ways. */
async function everyLink(extra = {}) {
  const links = [];
  for (const type of ['plex', 'jellyfin', 'emby', 'tmdb'])
    for (const poster of EVERY_POSTER)
      for (const allowLan of [false, true]) links.push({ type, allowLan, link: await linkOf(type, poster, allowLan, extra) });
  return links;
}

test('a title link never holds a token or a key', async () => {
  const links = (await everyLink()).filter((l) => l.link !== null);
  assert.ok(links.length > 15);
  for (const { type, link } of links) {
    for (const secret of [LINK_TOKEN, LINK_TMDB_KEY]) {
      for (const form of [secret, encodeURIComponent(secret), encodeURI(secret), encodeURIComponent(encodeURIComponent(secret)), new URLSearchParams({ s: secret }).toString().slice(2)]) {
        assert.equal(link.includes(form), false, `${type}: ${link}`);
      }
    }
  }
});

test('a title link holds a home address only when it is allowed', async () => {
  const links = await everyLink();
  for (const { type, allowLan, link } of links) if (!allowLan) assert.equal(String(link).includes(LINK_HOST), false, `${type}: ${link}`);
  assert.ok(links.some((l) => l.allowLan && String(l.link).includes(LINK_HOST)), 'and the check can see it');
  assert.equal(await linkOf('jellyfin', { ratingKey: 'f1', itemType: 'movie' }), null, 'no fall back to the address');

  // A cached Jellyfin or Emby title gets TMDB's page or none, also with the address allowed (D255 2).
  const items = async () => jsonResponse({ Items: [{ Id: 'f1', Type: 'Movie', ImageTags: { Primary: 't' } }] });
  for (const type of ['jellyfin', 'emby']) {
    assert.equal(await linkOf(type, { ...mbFilmPoster, source: 'cache' }, true), 'https://www.themoviedb.org/movie/603', type);
    assert.equal(await linkOf(type, { ratingKey: 'f1', itemType: 'movie', source: 'cache' }, true), null, type);
    // Two servers, one id and one picture path: each client knows only the posters it gave itself.
    const [one, two] = ['one.test', 'two.test'].map((host) => createSource(linkSettings(type, { serverUrl: `http://${host}` }), { fetchImpl: items }));
    const [ofOne] = await one.pool({ libraryKey: '1' });
    const [ofTwo] = await two.pool({ libraryKey: '1' });
    assert.equal(ofOne.thumb, ofTwo.thumb);
    assert.equal(one.titleLink.gave({ ...ofOne }, { allowLan: true }), true, `${type}: a copy is still its poster`);
    assert.equal(two.titleLink.gave(ofOne, { allowLan: true }), false, `${type}: not the other server's`);
  }
});

test('a title link leaves out a name and password in the address', async () => {
  const serverUrl = `https://someuser:hunter2@${LINK_HOST}:8920/base?api_key=abc#frag`;
  assert.equal(await linkOf('jellyfin', mbFilmPoster, true, { serverUrl }), `https://${LINK_HOST}:8920/base/web/#/details?id=f1`);
  assert.equal(await linkOf('emby', mbFilmPoster, true, { serverUrl }), `https://${LINK_HOST}:8920/base/web/index.html#!/item?id=f1`);
  for (const bad of ['not an address', '', 'file:///etc/passwd', 'javascript:alert(1)']) assert.equal(await linkOf('jellyfin', mbFilmPoster, true, { serverUrl: bad }), null, bad);
});

test('an episode links its series in every form and never itself', async () => {
  const episode = { ratingKey: '501', itemType: 'episode', seriesKey: '3', seriesTmdbId: '1399', serverIdent: 'abc' };
  const plex = await linkOf('plex', episode);
  assert.ok(plex.endsWith('%2F3'), plex);
  assert.equal(plex.includes('501'), false);
  const mb = { ratingKey: 's3', itemType: 'episode', seriesKey: 's3', seriesTmdbId: '1399' };
  const own = { ...mb, ratingKey: 'e501' };
  for (const type of ['jellyfin', 'emby']) {
    assert.equal(await linkOf(type, own), 'https://www.themoviedb.org/tv/1399', type);
    const lan = await linkOf(type, own, true);
    assert.ok(lan.endsWith('=s3'), lan);
    assert.equal(await linkOf(type, { ...own, seriesTmdbId: undefined }), null, `${type}: no series TMDB id`);
    assert.equal(await linkOf(type, { ...own, seriesTmdbId: undefined, tmdbId: '999', tmdbType: 'movie' }), null, `${type}: an episode's own TMDB id is not its series'`);
    assert.equal(await linkOf(type, { ...own, seriesKey: undefined }, true), null, `${type}: no series id`);
  }
  assert.equal(await linkOf('plex', { ...episode, seriesKey: undefined }), null);
});
