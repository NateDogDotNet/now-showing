import test from 'node:test';
import assert from 'node:assert/strict';
import { addressOf, cleanServer, defaults, earlySettings, followNames, fromImport, importWithConnection, isConfigured, LOCAL_KEYS, load, MAX_SERVERS, NO_SERVER_MEANING, oldTokenMayGo, PLAYER_STATES, playerRows, removedServers, sanitize, save, SECRET_KEYS, serverList, serversDroppedByTmdbImport, setAllowed, settleServers, STORAGE_KEY, tmdbDroppedByImport, toExport, withoutSecrets, withoutServers } from '../js/settings.js';

function memoryStorage(initial = {}) {
  const m = new Map(Object.entries(initial));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    keys: () => [...m.keys()],
  };
}

test('sanitize fills defaults, clamps numbers and drops unknown keys', () => {
  const s = sanitize({ rotateSeconds: 1, posterScale: 'abc', rotation: 45, serverUrl: 'http://x:32400///', bogus: 1 });
  assert.equal(s.rotateSeconds, 10);
  assert.equal(s.posterScale, defaults().posterScale);
  assert.equal(s.rotation, 0);
  assert.equal(s.serverUrl, 'http://x:32400');
  assert.equal('bogus' in s, false);
});

test('booleans accept string forms', () => {
  assert.equal(sanitize({ showNowPlaying: 'false' }).showNowPlaying, false);
  assert.equal(sanitize({ showNowPlaying: 'nope' }).showNowPlaying, true);
});

test('isConfigured needs token, server and a library or pinned item', () => {
  assert.equal(isConfigured(defaults()), false);
  assert.equal(isConfigured({ ...defaults(), plexToken: 't', serverUrl: 'http://s', libraryKey: '1' }), true);
  assert.equal(isConfigured({ ...defaults(), plexToken: 't', serverUrl: 'http://s', staticRatingKey: '9' }), true);
});

test('load migrates the original per-key localStorage format', () => {
  const storage = memoryStorage({
    PLEX_TOKEN: 'tok',
    PLEX_SERVER_URL: 'http://192.168.1.2:32400',
    PLEX_USERNAME: 'nate',
    LIBRARY_KEY: '1',
    REFRESH_INTERVAL_MS: '120000',
    POSTER_SCALE: '90',
  });
  const { settings, source } = load(storage);
  assert.equal(source, 'legacy');
  assert.equal(settings.plexToken, 'tok');
  assert.equal(settings.username, 'nate');
  assert.equal(settings.rotateSeconds, 120);
  assert.equal(settings.posterScale, 100);
  assert.deepEqual(storage.keys(), [STORAGE_KEY]);
});

test('load survives corrupt JSON', () => {
  const { settings, source } = load(memoryStorage({ [STORAGE_KEY]: '{oops' }));
  assert.equal(source, 'defaults');
  assert.deepEqual(settings, defaults());
});

test('save + load round-trips', () => {
  const storage = memoryStorage();
  save(storage, { ...defaults(), plexToken: 'abc', rotation: 90 });
  const { settings } = load(storage);
  assert.equal(settings.plexToken, 'abc');
  assert.equal(settings.rotation, 90);
});

test('export omits the token unless asked', () => {
  const s = { ...defaults(), plexToken: 'secret' };
  assert.equal('plexToken' in toExport(s).settings, false);
  assert.equal(toExport(s, { includeSecrets: true }).settings.plexToken, 'secret');
});

test('import merges over current settings and keeps the existing token', () => {
  const current = { ...defaults(), plexToken: 'keep' };
  const file = JSON.stringify(toExport({ ...defaults(), rotation: 180, rotateSeconds: 60 }));
  const s = fromImport(file, current);
  assert.equal(s.plexToken, 'keep');
  assert.equal(s.rotation, 180);
  assert.equal(s.rotateSeconds, 60);
});

test('import accepts a bare object and the old CONFIG shape', () => {
  const s = fromImport({ PLEX_TOKEN: 't', PLEX_SERVER_URL: 'http://s:32400', LIBRARY_KEY: '3', REFRESH_INTERVAL_MS: 300000 });
  assert.equal(s.plexToken, 't');
  assert.equal(s.libraryKey, '3');
  assert.equal(s.rotateSeconds, 300);
});

test('import rejects bad files with a readable message', () => {
  assert.throws(() => fromImport('not json'), /not valid JSON/);
  assert.throws(() => fromImport('[]'), /JSON object/);
  assert.throws(() => fromImport('{"format":"other"}'), /Unknown file format/);
  assert.throws(() => fromImport('{"hello":1}'), /No recognised settings/);
  assert.throws(() => fromImport(JSON.stringify({ format: 'plex-poster-display/settings', version: 99, settings: {} })), /newer version/);
});

// ---- settings-and-schedule-core: new keys ----

import { NEVER_EXPORT_KEYS, EXPORT_VERSION } from '../js/settings.js';

const NEW_DEFAULTS = {
  rotateUi: true, statusIndicator: 'dot', posterCacheLimit: 100, maxContentRating: '', limitNowPlaying: true,
  sleepEnabled: false, sleepStart: '01:00', sleepEnd: '07:00', idleSleepHours: 0, wakeOnPlayback: true,
  pixelShift: true, pixelShiftMinutes: 3, frameBrightness: 100, nightDim: false, nightDimStart: '22:00',
  nightDimEnd: '07:00', nightDimLevel: 60, nightDimTarget: 'frame', dailyReload: true, dailyReloadTime: '04:00',
  kioskMode: false, disableShortcuts: false, settingsPinHash: '', settingsPinSalt: '', deviceHelper: false,
  controlLabels: 'auto', limitSlots: [], seasons: [], showMeta: false, showProgress: true, showPlayer: false, fillMode: 'none', gapFill: 'none',
};

test('defaults table for the new keys', () => {
  const d = defaults();
  for (const [k, v] of Object.entries(NEW_DEFAULTS)) assert.deepEqual(d[k], v, k);
});

test('deferred keys do not exist', () => {
  const d = defaults();
  for (const k of ['bulbAnimation', 'frameRotationIds', 'frameIdRandom', 'fillCount']) assert.equal(k in d, false, k);
  assert.equal(sanitize({ fillMode: 'multi' }).fillMode, 'none');
});

test('hhmm sanitiser accepts HH:MM and falls back otherwise', () => {
  assert.equal(sanitize({ sleepStart: '00:00' }).sleepStart, '00:00');
  assert.equal(sanitize({ sleepStart: '23:59' }).sleepStart, '23:59');
  for (const bad of ['24:00', '12:60', '7:00', '0700', 'ab:cd', '', 5, true, '12:00:00', ' 1:00']) {
    assert.equal(sanitize({ sleepStart: bad }).sleepStart, '01:00', String(bad));
    assert.equal(sanitize({ nightDimEnd: bad }).nightDimEnd, '07:00', String(bad));
    assert.equal(sanitize({ dailyReloadTime: bad }).dailyReloadTime, '04:00', String(bad));
  }
});

test('hhmm sanitiser pins each boundary case for every HH:MM key', () => {
  for (const [bad, name] of [['24:00', '24:00'], ['9:00', '9:00'], ['09:60', '09:60'], ['', 'empty'], [null, 'null'], [900, 'number']]) {
    assert.equal(sanitize({ dailyReloadTime: bad }).dailyReloadTime, '04:00', name);
  }
  assert.equal(sanitize({ dailyReloadTime: '00:00' }).dailyReloadTime, '00:00');
  assert.equal(sanitize({ dailyReloadTime: '23:59' }).dailyReloadTime, '23:59');
});

test('numeric ranges clamp finite numbers; junk falls back to the default; counts round', () => {
  assert.equal(sanitize({ posterCacheLimit: 1 }).posterCacheLimit, 10);
  assert.equal(sanitize({ posterCacheLimit: 9999 }).posterCacheLimit, 300);
  assert.equal(sanitize({ idleSleepHours: 99 }).idleSleepHours, 48);
  assert.equal(sanitize({ idleSleepHours: -1 }).idleSleepHours, 0);
  assert.equal(sanitize({ pixelShiftMinutes: 0 }).pixelShiftMinutes, 1);
  assert.equal(sanitize({ pixelShiftMinutes: 500 }).pixelShiftMinutes, 60);
  assert.equal(sanitize({ frameBrightness: 0 }).frameBrightness, 10);
  assert.equal(sanitize({ nightDimLevel: 1000 }).nightDimLevel, 100);
  assert.equal(sanitize({ nightDimLevel: 'x' }).nightDimLevel, 60);
  // numeric strings (form fields) are accepted
  assert.equal(sanitize({ posterCacheLimit: '50' }).posterCacheLimit, 50);
  // junk -> default, not the minimum
  for (const junk of ['', '  ', true, false, [], [5], {}, 'abc', NaN, Infinity, -Infinity]) {
    const s = sanitize({ posterCacheLimit: junk, idleSleepHours: junk, pixelShiftMinutes: junk, frameBrightness: junk, nightDimLevel: junk });
    assert.equal(s.posterCacheLimit, 100, `posterCacheLimit ${String(junk)}`);
    assert.equal(s.idleSleepHours, 0, `idleSleepHours ${String(junk)}`);
    assert.equal(s.pixelShiftMinutes, 3, `pixelShiftMinutes ${String(junk)}`);
    assert.equal(s.frameBrightness, 100, `frameBrightness ${String(junk)}`);
    assert.equal(s.nightDimLevel, 60, `nightDimLevel ${String(junk)}`);
  }
  // count keys round to integers
  assert.equal(sanitize({ posterCacheLimit: 10.5 }).posterCacheLimit, 11);
  assert.equal(sanitize({ posterCacheLimit: '99.4' }).posterCacheLimit, 99);
  assert.equal(sanitize({ idleSleepHours: 2.6 }).idleSleepHours, 3);
  assert.equal(sanitize({ pixelShiftMinutes: 2.2 }).pixelShiftMinutes, 2);
  // existing 2.0 keys keep their clamping behaviour
  assert.equal(sanitize({ rotateSeconds: 1 }).rotateSeconds, 10);
});

test('enumerations fall back to the default', () => {
  assert.equal(sanitize({ statusIndicator: 'text' }).statusIndicator, 'dot');
  assert.equal(sanitize({ statusIndicator: 'off' }).statusIndicator, 'off');
  for (const r of ['', 'G', 'PG', 'PG-13', 'R', 'NC-17']) assert.equal(sanitize({ maxContentRating: r }).maxContentRating, r);
  // K21 (D31): an unknown limit fails closed to PG-13, never to "no limit"; absent or null still means no limit.
  for (const junk of ['X', 'PG13', 'pg13', 'pg-13', 'R18', ' R ', 'NC17', 5, true, {}, []]) {
    assert.equal(sanitize({ maxContentRating: junk }).maxContentRating, 'PG-13', `maxContentRating ${JSON.stringify(junk)}`);
  }
  assert.equal(sanitize({}).maxContentRating, '');
  assert.equal(sanitize({ maxContentRating: null }).maxContentRating, '');
  assert.equal(sanitize({ maxContentRating: undefined }).maxContentRating, '');
  assert.equal(defaults().maxContentRating, '');
  assert.equal(sanitize({ nightDimTarget: 'stage' }).nightDimTarget, 'stage');
  assert.equal(sanitize({ nightDimTarget: 'x' }).nightDimTarget, 'frame');
  for (const c of ['auto', 'always', 'never']) assert.equal(sanitize({ controlLabels: c }).controlLabels, c);
  assert.equal(sanitize({ controlLabels: 'x' }).controlLabels, 'auto');
  for (const f of ['none', 'blur', 'info']) assert.equal(sanitize({ fillMode: f }).fillMode, f);
});

test('PIN material sanitiser accepts hex only', () => {
  assert.equal(sanitize({ settingsPinHash: 'ab12' }).settingsPinHash, 'ab12');
  assert.equal(sanitize({ settingsPinHash: 'zz' }).settingsPinHash, '');
  assert.equal(sanitize({ settingsPinSalt: 5 }).settingsPinSalt, '');
});

test('NEVER_EXPORT_KEYS is exactly the two PIN keys and export drops them', () => {
  assert.deepEqual(NEVER_EXPORT_KEYS, ['settingsPinHash', 'settingsPinSalt']);
  const s = { ...defaults(), plexToken: 't', settingsPinHash: 'a'.repeat(64), settingsPinSalt: 'bb' };
  for (const opts of [undefined, { includeSecrets: true }]) {
    const o = toExport(s, opts).settings;
    for (const k of NEVER_EXPORT_KEYS) assert.equal(k in o, false, k);
  }
  assert.equal(toExport(s, { includeSecrets: true }).settings.plexToken, 't');
  assert.equal(EXPORT_VERSION, 1);
});

test('import cannot plant or clear a PIN', () => {
  const file = JSON.stringify({ format: 'plex-poster-display/settings', version: 1, settings: { settingsPinHash: 'a'.repeat(64), settingsPinSalt: 'b', rotateSeconds: 60 } });
  const s = fromImport(file);
  assert.equal(s.settingsPinHash, '');
  assert.equal(s.settingsPinSalt, '');
  assert.equal(s.rotateSeconds, 60);
  assert.equal(s.pixelShift, true);
  const kept = fromImport(file, { ...defaults(), settingsPinHash: 'cc', settingsPinSalt: 'dd' });
  assert.equal(kept.settingsPinHash, 'cc');
  assert.equal(kept.settingsPinSalt, 'dd');
  // only PIN keys in the file: nothing recognised
  assert.throws(() => fromImport({ settingsPinHash: 'aa' }), /No recognised settings/);
});

test('a 2.0.0 export imports with the new keys at their defaults', () => {
  const old = { format: 'plex-poster-display/settings', version: 1, settings: { rotateSeconds: 90, rotation: 180 } };
  const s = fromImport(JSON.stringify(old));
  assert.equal(s.rotation, 180);
  for (const [k, v] of Object.entries(NEW_DEFAULTS)) assert.deepEqual(s[k], v, k);
});

test('stored 2.0.0 settings load with new keys filled', () => {
  const { settings } = load(memoryStorage({ [STORAGE_KEY]: JSON.stringify({ rotateSeconds: 60 }) }));
  assert.equal(settings.rotateSeconds, 60);
  assert.equal(settings.pixelShift, true);
});

test('gapFill: default none; none, blur, matte, backdrop and crop are kept, anything else falls back to none', () => {
  assert.equal(defaults().gapFill, 'none');
  for (const v of ['none', 'blur', 'matte', 'backdrop', 'crop']) assert.equal(sanitize({ gapFill: v }).gapFill, v);
  for (const bad of ['info', 'BLUR', 'Backdrop', 'Crop', 'smart-crop', '', null, 7, true, undefined]) assert.equal(sanitize({ gapFill: bad }).gapFill, 'none', String(bad));
});

test('gapFill migrates: stored settings without it load as none; one saved with it round-trips; imports and exports carry it', () => {
  const old = load(memoryStorage({ [STORAGE_KEY]: JSON.stringify({ rotateSeconds: 60 }) })).settings;
  assert.equal(old.gapFill, 'none');
  const storage = memoryStorage();
  save(storage, { ...defaults(), gapFill: 'matte' });
  assert.equal(load(storage).settings.gapFill, 'matte');
  const exported = toExport({ ...defaults(), gapFill: 'blur' });
  assert.equal(exported.settings.gapFill, 'blur');
  assert.equal(fromImport(JSON.stringify(exported)).gapFill, 'blur');
  const bad = { format: 'plex-poster-display/settings', version: 1, settings: { rotateSeconds: 60, gapFill: 'sepia' } };
  assert.equal(fromImport(JSON.stringify(bad)).gapFill, 'none');
});

// ---- R-FILT-2 (D101): the time slots ----

test('limitSlots survives save and load, an export and an import', () => {
  const slots = [{ start: '06:00', limit: 'G' }, { start: '15:00', limit: 'PG-13', days: [1, 2, 3, 4, 5] }, { start: '22:00', limit: '' }];
  const storage = memoryStorage();
  save(storage, { ...defaults(), maxContentRating: 'PG-13', limitSlots: slots });
  assert.deepEqual(load(storage).settings.limitSlots, slots);
  const file = toExport({ ...defaults(), limitSlots: slots });
  assert.deepEqual(file.settings.limitSlots, slots);
  assert.deepEqual(fromImport(JSON.stringify(file), defaults()).limitSlots, slots);
});

test('limitSlots from storage written before 2.3 (no key) is no slots, which changes nothing', () => {
  const storage = memoryStorage({ [STORAGE_KEY]: JSON.stringify({ maxContentRating: 'PG' }) });
  const s = load(storage).settings;
  assert.deepEqual(s.limitSlots, []);
  assert.equal(s.maxContentRating, 'PG');
});

test('limitSlots from a hand-edited or corrupt file fails closed through the sanitiser', () => {
  const bad = (limitSlots) => fromImport({ limitSlots }, defaults()).limitSlots;
  assert.deepEqual(bad('06:00'), [{ start: '00:00', limit: 'G' }], 'not a list: the strictest limit all day');
  assert.deepEqual(bad([{ start: '06:00', limit: 'bogus' }]), [{ start: '06:00', limit: 'G' }], 'unknown limit -> G');
  assert.deepEqual(bad([{ start: '06:00', limit: 'R' }, { start: '25:00', limit: '' }]), [{ start: '00:00', limit: 'G' }], 'an unreadable time: the whole schedule is G all day, no slot dropped');
  assert.deepEqual(bad(Array.from({ length: 20 }, (_, i) => ({ start: `${String(i).padStart(2, '0')}:00`, limit: 'PG' }))), [{ start: '00:00', limit: 'G' }], 'more than 8 slots: G all day');
  const storage = memoryStorage({ [STORAGE_KEY]: JSON.stringify({ maxContentRating: 'R', limitSlots: { start: '06:00' } }) });
  assert.deepEqual(load(storage).settings.limitSlots, [{ start: '00:00', limit: 'G' }]);
});

test('limitSlots: the default list is not shared between callers', () => {
  const a = defaults();
  a.limitSlots.push({ start: '06:00', limit: 'G' });
  assert.deepEqual(defaults().limitSlots, []);
  const b = sanitize({});
  b.limitSlots.push({ start: '06:00', limit: 'G' });
  assert.deepEqual(sanitize({}).limitSlots, []);
});

// ---- the poster selection (R-SEL-1, D107) ----

import { selectionOf } from '../js/selection.js';

test('the selection keys default to nothing chosen', () => {
  const d = defaults();
  assert.deepEqual([d.libraryKeys, d.libraryNames, d.genres, d.ratings, d.source], [[], [], [], [], null]);
});

test('settings saved before 2.3 with only libraryKey load as that one library and nothing else changes', () => {
  const storage = memoryStorage({ 'plexPoster.settings': JSON.stringify({ plexToken: 't', serverUrl: 'http://s', libraryKey: '1', libraryName: 'Movies', maxContentRating: 'PG' }) });
  const { settings, source } = load(storage);
  assert.equal(source, 'storage');
  assert.deepEqual([settings.libraryKeys, settings.libraryNames, settings.libraryKey, settings.libraryName], [['1'], ['Movies'], '1', 'Movies']);
  assert.deepEqual([settings.genres, settings.ratings, settings.source], [[], [], null]);
  const before = { ...defaults(), plexToken: 't', serverUrl: 'http://s', libraryKey: '1', libraryName: 'Movies', maxContentRating: 'PG' };
  for (const k of Object.keys(before)) if (!['libraryKeys', 'libraryNames'].includes(k)) assert.deepEqual(settings[k], before[k], `${k} unchanged`);
  assert.deepEqual(selectionOf(settings), { libraries: [{ key: '1', name: 'Movies' }], genres: [], houses: [], ratings: [], source: null });
});

test('a library list sets libraryKey and libraryName to its first library, and the names line up with the keys', () => {
  const s = sanitize({ libraryKeys: ['3', '1'], libraryNames: ['Kids Movies', 'Movies'], libraryKey: '9', libraryName: 'Old' });
  assert.deepEqual([s.libraryKey, s.libraryName], ['3', 'Kids Movies']);
  assert.deepEqual(sanitize({ libraryKeys: ['1', '3'], libraryNames: ['A'] }).libraryNames, ['A', '']);
  assert.deepEqual(sanitize({ libraryKeys: ['1'], libraryNames: ['A', 'B', 'C'] }).libraryNames, ['A']);
  const unnamed = sanitize({ libraryKeys: ['1'], libraryName: 'Movies' });
  assert.equal(unnamed.libraryName, 'Movies', 'a first library with no recorded name keeps the stored name');
  assert.deepEqual(sanitize({ libraryKeys: ['', ' '] }).libraryKeys, []);
});

test('an empty library list leaves libraryKey alone (that is a 2.2 file)', () => {
  const s = sanitize({ libraryKeys: [], libraryKey: '4', libraryName: 'Four' });
  assert.deepEqual([s.libraryKeys, s.libraryNames, s.libraryKey], [['4'], ['Four'], '4']);
});

test('genres, ratings and a source survive save and load, an export and an import', () => {
  const chosen = {
    libraryKeys: ['1', '3'], libraryNames: ['Movies', 'Kids Movies'],
    genres: [{ key: '12', title: 'Comedy' }], houses: [{ key: '', title: 'Pixar' }, { key: '41077', title: 'A24' }], ratings: ['G', 'PG'], source: { kind: 'collection', key: '102', title: 'Top Rated' },
  };
  const storage = memoryStorage();
  save(storage, { ...defaults(), ...chosen });
  const back = load(storage).settings;
  for (const [k, v] of Object.entries(chosen)) assert.deepEqual(back[k], v, k);
  const file = toExport({ ...defaults(), ...chosen });
  for (const [k, v] of Object.entries(chosen)) assert.deepEqual(file.settings[k], v, `export ${k}`);
  const imported = fromImport(JSON.stringify(file), defaults());
  for (const [k, v] of Object.entries(chosen)) assert.deepEqual(imported[k], v, `import ${k}`);
});

test('junk in the selection keys is nothing chosen', () => {
  const s = sanitize({ libraryKeys: 'x', libraryNames: 4, genres: 'Comedy', ratings: ['XX', 3], source: { kind: 'album', key: '1' } });
  assert.deepEqual([s.libraryKeys, s.libraryNames, s.genres, s.ratings, s.source], [[], [], [], [], null]);
  assert.deepEqual(sanitize({ ratings: ['R', 'G', 'G'] }).ratings, ['G', 'R']);
});

test('a hand-written 2.2 file that sets libraryKey replaces a chosen library list instead of being overruled by it', () => {
  const current = sanitize({ ...defaults(), libraryKeys: ['1', '3'], libraryNames: ['Movies', 'Kids Movies'] });
  const s = fromImport(JSON.stringify({ libraryKey: '3' }), current);
  assert.deepEqual([s.libraryKey, s.libraryKeys], ['3', ['3']]);
  const both = fromImport(JSON.stringify({ libraryKey: '9', libraryKeys: ['1'] }), current);
  assert.deepEqual(both.libraryKeys, ['1'], 'a file that sends the list is the list');
  const other = fromImport(JSON.stringify({ rotateSeconds: 60 }), current);
  assert.deepEqual(other.libraryKeys, ['1', '3'], 'a file that says nothing about the library leaves it');
});

test('library names with no library are dropped, and a stale libraryName never labels another library', () => {
  assert.deepEqual(sanitize({ libraryNames: ['Orphan'] }).libraryNames, []);
  const s = sanitize({ libraryKey: '9', libraryName: 'Old nine', libraryKeys: ['1'] });
  assert.deepEqual([s.libraryKey, s.libraryName, s.libraryNames], ['1', '', ['']]);
});

test('r2 gap 3: a 2.2 file that sets only libraryKey replaces the whole selection: that library, no genres, no rating subset, no source', () => {
  const current = sanitize({
    ...defaults(), libraryKeys: ['1', '3'], libraryNames: ['Movies', 'Kids Movies'], genres: [{ key: '12', title: 'Comedy' }], ratings: ['G'], source: { kind: 'collection', key: '102', title: 'Top Rated' },
  });
  const s = fromImport(JSON.stringify({ libraryKey: '3', libraryName: 'Kids Movies' }), current);
  assert.deepEqual([s.libraryKey, s.libraryKeys, s.libraryNames, s.genres, s.ratings, s.source], ['3', ['3'], ['Kids Movies'], [], [], null]);
  // The legacy per-key shape is a 2.2 file too.
  const legacy = fromImport(JSON.stringify({ LIBRARY_KEY: '1' }), current);
  assert.deepEqual([legacy.libraryKeys, legacy.genres, legacy.ratings, legacy.source], [['1'], [], [], null]);
  // A file that sends any selection key keeps what it does not send, and one that says nothing about the library changes nothing.
  assert.deepEqual(fromImport(JSON.stringify({ libraryKey: '3', genres: [{ key: '', title: 'Drama' }] }), current).genres, [{ key: '', title: 'Drama' }]);
  const other = fromImport(JSON.stringify({ rotateSeconds: 60 }), current);
  assert.deepEqual([other.genres, other.ratings, other.source.key], [[{ key: '12', title: 'Comedy' }], ['G'], '102']);
});

test('r2 gap 7: a collection or playlist is enough to be configured, a library or a pin is not needed', () => {
  const base = { ...defaults(), plexToken: 't', serverUrl: 'http://s' };
  assert.equal(isConfigured({ ...base, source: { kind: 'collection', key: '102', title: 'Top Rated' } }), true);
  assert.equal(isConfigured(sanitize({ ...base, source: { kind: 'playlist', key: '201' } })), true);
  assert.equal(isConfigured({ ...base, source: null }), false);
  assert.equal(isConfigured({ ...base, source: { kind: 'collection', key: '' } }), false, 'no key: not a source');
  assert.equal(isConfigured({ plexToken: '', serverUrl: 'http://s', source: { kind: 'collection', key: '1' } }), false, 'still needs the connection');
});

// ---- weighting and the no-repeat window (R-SEL-2, D113) ----

test('weighting defaults to off and the no-repeat window to 0 days, and a 2.2 object loads with exactly those', () => {
  const d = defaults();
  assert.equal(d.weighting, 'off');
  assert.equal(d.noRepeatDays, 0);
  const old = sanitize({ plexToken: 't', serverUrl: 'http://x', libraryKey: '1' });
  assert.equal(old.weighting, 'off');
  assert.equal(old.noRepeatDays, 0);
});

test('weighting is one of off / unwatched / rated; anything else is off', () => {
  for (const v of ['off', 'unwatched', 'rated']) assert.equal(sanitize({ weighting: v }).weighting, v);
  for (const v of ['Rated', 'on', '', 3, true, ['rated'], {}]) assert.equal(sanitize({ weighting: v }).weighting, 'off', JSON.stringify(v));
});

test('the no-repeat window is whole days, clamped to 0 to 30; junk is 0', () => {
  assert.equal(sanitize({ noRepeatDays: 3 }).noRepeatDays, 3);
  assert.equal(sanitize({ noRepeatDays: '14' }).noRepeatDays, 14);
  assert.equal(sanitize({ noRepeatDays: 2.5 }).noRepeatDays, 3);
  assert.equal(sanitize({ noRepeatDays: -1 }).noRepeatDays, 0);
  assert.equal(sanitize({ noRepeatDays: 99 }).noRepeatDays, 30);
  for (const v of ['', 'soon', true, [], {}, NaN]) assert.equal(sanitize({ noRepeatDays: v }).noRepeatDays, 0, JSON.stringify(v));
});

test('the two keys are saved, loaded, exported and imported with the other settings; the shown record is not a setting', () => {
  const storage = memoryStorage();
  save(storage, { ...defaults(), weighting: 'rated', noRepeatDays: 7 });
  const { settings } = load(storage);
  assert.deepEqual([settings.weighting, settings.noRepeatDays], ['rated', 7]);
  const exported = toExport(settings);
  assert.deepEqual([exported.settings.weighting, exported.settings.noRepeatDays], ['rated', 7]);
  const back = fromImport(JSON.stringify(exported), defaults());
  assert.deepEqual([back.weighting, back.noRepeatDays], ['rated', 7]);
  assert.ok(!/shownAt/.test(JSON.stringify(exported)), 'the last-shown record is never exported');
  assert.ok(!Object.keys(settings).some((k) => /shownAt|history/i.test(k)));
});

// ---- serverType and the access token (D134, D139 1, D141 2, 8) ----

test('serverType: plex and jellyfin are kept, a missing or blank one is plex, an unknown one is kept (never turned into Plex)', () => {
  assert.equal(defaults().serverType, 'plex');
  assert.equal(sanitize({ serverType: 'jellyfin' }).serverType, 'jellyfin');
  assert.equal(sanitize({ serverType: ' jellyfin ' }).serverType, 'jellyfin');
  assert.equal(sanitize({}).serverType, 'plex');
  for (const blank of ['', '   ', null, undefined, 3, false, {}]) assert.equal(sanitize({ serverType: blank }).serverType, 'plex', String(blank));
  assert.equal(sanitize({ serverType: 'emby' }).serverType, 'emby');
  assert.equal(sanitize({ serverType: 'x'.repeat(100) }).serverType.length, 40);
});

test('an object saved by 2.3.1, with no serverType, loads as plex and is not a switch', () => {
  const stored = { ...defaults(), plexToken: 't', serverUrl: 'http://s', libraryKey: '1' };
  delete stored.serverType;
  const storage = memoryStorage({ [STORAGE_KEY]: JSON.stringify(stored) });
  const { settings } = load(storage);
  assert.equal(settings.serverType, 'plex');
  assert.equal(settings.serverType, defaults().serverType);
  assert.equal(isConfigured(settings), true);
});

test('the access token is a secret: never exported without the secrets option; the password and the device id are no setting at all', () => {
  assert.ok(SECRET_KEYS.includes('plexToken'));
  const s = { ...defaults(), serverType: 'jellyfin', plexToken: 'jf-secret', serverUrl: 'http://jf:8096' };
  const plain = toExport(s);
  assert.equal(JSON.stringify(plain).includes('jf-secret'), false);
  assert.equal(plain.settings.serverType, 'jellyfin');
  assert.equal(toExport(s, { includeSecrets: true }).settings.plexToken, 'jf-secret');
  const keys = Object.keys(defaults());
  assert.deepEqual(keys.filter((k) => /pass|pw|secret|deviceId|clientId/i.test(k)), []);
  assert.equal(JSON.stringify(save(memoryStorage(), { ...s, password: 'hunter2', Pw: 'hunter2', deviceId: 'd' })).includes('hunter2'), false);
});

test('a Jellyfin export imports back as Jellyfin, and a file with an unknown type keeps it', () => {
  const back = fromImport(JSON.stringify(toExport({ ...defaults(), serverType: 'jellyfin', serverUrl: 'http://jf:8096' })));
  assert.equal(back.serverType, 'jellyfin');
  assert.equal(fromImport(JSON.stringify({ serverType: 'emby', serverUrl: 'http://e' })).serverType, 'emby');
});

test('an import that names a connection but no server type is a Plex file; one that names none leaves the type alone (D142 2)', () => {
  const onJellyfin = { ...defaults(), serverType: 'jellyfin', serverUrl: 'http://jf:8096', plexToken: 'jf-secret' };
  assert.equal(fromImport(JSON.stringify({ serverUrl: 'http://plex:32400', libraryKey: '1' }), onJellyfin).serverType, 'plex');
  assert.equal(fromImport(JSON.stringify({ PLEX_SERVER_URL: 'http://plex:32400' }), onJellyfin).serverType, 'plex');
  assert.equal(fromImport(JSON.stringify({ rotation: 90 }), onJellyfin).serverType, 'jellyfin');
  assert.equal(fromImport(JSON.stringify({ serverType: 'jellyfin', serverUrl: 'http://x' }), { ...defaults() }).serverType, 'jellyfin');
});

// ---- an import never sends this display's token to another server (D142 2, D144 1) ----

for (const type of ['plex', 'jellyfin', 'emby']) {
  const here = { ...defaults(), serverType: type, serverUrl: 'http://mine:8096', plexToken: `${type}-secret`, serverName: 'Mine' };
  const file = (settings) => JSON.stringify({ format: 'plex-poster-display/settings', version: 1, settings });

  test(`${type}: an import that names another server address and brings no token leaves no token and asks to sign in (D144 1)`, () => {
    const { settings, setAside } = importWithConnection(file({ serverType: type, serverUrl: 'http://friend:8096', rotation: 90 }), here);
    assert.equal(setAside, true);
    assert.equal(settings.plexToken, '', 'the friend\'s address never receives this display\'s token');
    assert.equal(settings.serverUrl, 'http://friend:8096');
    assert.equal(settings.serverName, '');
    assert.equal(settings.rotation, 90);
    assert.equal(isConfigured(settings), false);
  });

  test(`${type}: a bare settings file (a config.json) behaves the same, and a legacy file names no type`, () => {
    assert.equal(importWithConnection({ serverType: type, serverUrl: 'http://friend:8096' }, here).settings.plexToken, '');
    if (type === 'plex') assert.equal(importWithConnection({ PLEX_SERVER_URL: 'http://friend:32400' }, here).settings.plexToken, '');
  });

  test(`${type}: an import that brings its own token keeps it; one for the same address, or none, keeps this display's`, () => {
    const own = importWithConnection(file({ serverType: type, serverUrl: 'http://friend:8096', plexToken: 'theirs' }), here);
    assert.equal(own.settings.plexToken, 'theirs');
    assert.equal(own.setAside, true, 'the old token is still set aside');
    for (const same of [{ serverType: type, serverUrl: 'http://mine:8096' }, { serverType: type, serverUrl: 'http://mine:8096/' }, { rotation: 90 }]) {
      const r = importWithConnection(file(same), here);
      assert.equal(r.settings.plexToken, `${type}-secret`, JSON.stringify(same));
      assert.equal(r.setAside, false);
    }
  });
}

test('an import for another server type brings no token and no address unless the file has them (D142 2)', () => {
  const here = { ...defaults(), serverType: 'plex', serverUrl: 'http://mine:32400', plexToken: 'plex-secret' };
  const bare = importWithConnection(JSON.stringify({ serverType: 'emby', rotation: 90 }), here);
  assert.equal(bare.setAside, true);
  assert.equal(bare.settings.plexToken, '');
  assert.equal(bare.settings.serverUrl, '');
  const named = importWithConnection(JSON.stringify({ serverType: 'emby', serverUrl: 'http://e:8096' }), here);
  assert.equal(named.settings.serverUrl, 'http://e:8096');
  assert.equal(named.settings.plexToken, '');
});

test('an Emby token is a secret: an export without secrets leaves it out, one with secrets keeps it, and an import restores it', () => {
  const s = { ...defaults(), serverType: 'emby', serverUrl: 'http://e:8096', plexToken: 'emby-secret' };
  assert.ok(SECRET_KEYS.includes('plexToken'));
  assert.equal('plexToken' in toExport(s).settings, false);
  assert.equal(toExport(s, { includeSecrets: true }).settings.plexToken, 'emby-secret');
  assert.equal(fromImport(JSON.stringify(toExport(s, { includeSecrets: true }))).plexToken, 'emby-secret');
  assert.equal(sanitize({ serverType: 'emby' }).serverType, 'emby');
});

// ---- the user id an Emby sign-in returns (C1, D145 2): a setting, not a secret, that goes with the token ----

test('serverUserId: kept as written (trimmed), empty by default, saved, exported without secrets, and not a secret', () => {
  assert.equal(defaults().serverUserId, '');
  assert.equal(sanitize({ serverUserId: '  u-1  ' }).serverUserId, 'u-1');
  assert.equal(sanitize({ serverUserId: 7 }).serverUserId, '');
  assert.ok(!SECRET_KEYS.includes('serverUserId'));
  const s = { ...defaults(), serverType: 'emby', serverUrl: 'http://e:8096', plexToken: 'emby-secret', serverUserId: 'u-1' };
  assert.equal(toExport(s).settings.serverUserId, 'u-1');
  assert.equal(load({ getItem: () => JSON.stringify(save({ setItem() {} }, s)) }).settings.serverUserId, 'u-1');
});

for (const type of ['plex', 'jellyfin', 'emby']) {
  test(`${type}: an import that sets the token aside sets the user id aside with it; one that brings a token keeps the file's id (C1)`, () => {
    const here = { ...defaults(), serverType: type, serverUrl: 'http://mine:8096', plexToken: 'mine-secret', serverUserId: 'my-user' };
    const file = (settings) => JSON.stringify({ format: 'plex-poster-display/settings', version: 1, settings });
    const away = importWithConnection(file({ serverType: type, serverUrl: 'http://friend:8096' }), here);
    assert.equal(away.settings.plexToken, '');
    assert.equal(away.settings.serverUserId, '', 'the old server\'s user id does not stay with a display that has no token for it');
    const own = importWithConnection(file({ serverType: type, serverUrl: 'http://friend:8096', plexToken: 'theirs', serverUserId: 'their-user' }), here);
    assert.equal(own.settings.serverUserId, 'their-user');
    const same = importWithConnection(file({ rotation: 90 }), here);
    assert.equal(same.settings.serverUserId, 'my-user', 'no move: the id stays with its token');
  });
}

// ---- the user id takes the file's only with the file's own token (D149 2) ----

for (const type of ['plex', 'jellyfin', 'emby']) {
  const here = { ...defaults(), serverType: type, serverUrl: 'http://mine:8096', plexToken: 'mine-secret', serverUserId: 'my-user' };
  const file = (settings) => JSON.stringify({ format: 'plex-poster-display/settings', version: 1, settings });

  test(`${type}: a same-address file with no token keeps this display's token AND its own user id, whatever id the file names (D149 2)`, () => {
    for (const same of [{ serverUserId: 'their-user' }, { serverType: type, serverUrl: 'http://mine:8096', serverUserId: 'their-user', rotation: 90 }]) {
      const r = importWithConnection(file(same), here);
      assert.equal(r.settings.plexToken, 'mine-secret', JSON.stringify(same));
      assert.equal(r.settings.serverUserId, 'my-user', 'the file\'s id does not replace the id that belongs to this display\'s token');
      assert.equal(r.setAside, false);
    }
  });

  test(`${type}: a file with its own token for another address brings the file's user id, or none, never this display's old one (D149 2)`, () => {
    const withId = importWithConnection(file({ serverType: type, serverUrl: 'http://friend:8096', plexToken: 'theirs', serverUserId: 'their-user' }), here);
    assert.deepEqual([withId.settings.plexToken, withId.settings.serverUserId], ['theirs', 'their-user']);
    const noId = importWithConnection(file({ serverType: type, serverUrl: 'http://friend:8096', plexToken: 'theirs' }), here);
    assert.deepEqual([noId.settings.plexToken, noId.settings.serverUserId], ['theirs', ''], 'the old id does not stay with the file\'s token');
    const sameAddressOwnToken = importWithConnection(file({ plexToken: 'theirs' }), here);
    assert.deepEqual([sameAddressOwnToken.settings.plexToken, sameAddressOwnToken.settings.serverUserId], ['theirs', ''], 'a new token for this address does not keep the old token\'s id');
  });
}

// ---- several servers (R-SRC-4, D156, D157) ----

const JF = (extra = {}) => ({ id: 'jf-id-1', type: 'jellyfin', url: 'http://jf:8096', token: 'jf-token', userId: '', name: 'Den Jellyfin', ...extra });
const EM = (extra = {}) => ({ id: 'em-id-1', type: 'emby', url: 'http://em:8096', token: 'em-token', userId: 'u1', name: 'Den Emby', ...extra });
/** A settings object as 2.4.0 stored it: no server list, no server id, bare keys. */
const v240 = () => ({ serverType: 'plex', serverUrl: 'http://plex:32400', plexToken: 'plex-token', libraryKey: '1', libraryKeys: ['1', '3'], libraryNames: ['Movies', 'Kids'], staticRatingKey: '42', staticTitle: 'Pinned' });

test('a 2.4.0 settings object loads as a one-server list, and nothing is stored or rewritten (D156 2)', () => {
  const raw = JSON.stringify(v240());
  const writes = [];
  const storage = { getItem: (k) => (k === STORAGE_KEY ? raw : null), setItem: (k) => writes.push(k), removeItem: (k) => writes.push(k) };
  const { settings, source } = load(storage);
  assert.equal(source, 'storage');
  assert.deepEqual(writes, [], 'loading writes and removes nothing');
  const list = serverList(settings);
  assert.equal(list.length, 1);
  assert.deepEqual([list[0].type, list[0].url, list[0].token, list[0].carried, list[0].id], ['plex', 'http://plex:32400', 'plex-token', true, ''], 'the entry carried over from 2.4.0, with no id yet');
  assert.deepEqual([settings.libraryKeys, settings.staticRatingKey, settings.servers], [['1', '3'], '42', []], 'the bare keys are what 2.4.0 stored');
});

test('a fourth server is refused: only three are kept, and a fourth stored entry is dropped on load (D156 7, D157 11)', () => {
  assert.equal(MAX_SERVERS, 3);
  const many = [JF({ id: 'a1' }), EM({ id: 'a2' }), JF({ id: 'a3', url: 'http://third' }), JF({ id: 'a4', url: 'http://fourth' })];
  const s = sanitize({ ...v240(), servers: many });
  assert.deepEqual(s.servers.map((e) => e.id), ['a1', 'a2'], 'the first server plus two more');
  assert.equal(serverList(s).length, 3);
  const storage = { getItem: () => JSON.stringify({ ...v240(), servers: many }), setItem() {}, removeItem() {} };
  assert.equal(serverList(load(storage).settings).length, 3, 'a fourth stored entry is dropped on load');
});

test('a server with no id, type or address is not a server', () => {
  const s = sanitize({ servers: [JF({ id: '' }), JF({ type: '' }), JF({ url: '' }), 'x', null, JF()] });
  assert.deepEqual(s.servers.map((e) => e.id), ['jf-id-1']);
});

test('a duplicate server id is refused: the later entry is dropped, also against the first server\'s id (D157 6)', () => {
  assert.deepEqual(sanitize({ servers: [JF(), JF({ url: 'http://other' })] }).servers.map((e) => e.url), ['http://jf:8096']);
  assert.deepEqual(sanitize({ ...v240(), serverId: 'jf-id-1', servers: [JF()] }).servers, [], "the first server's id counts");
});

test('every entry has its own token in SECRET_KEYS, and an export without secrets carries none of them (D157 4)', () => {
  assert.ok(SECRET_KEYS.includes('plexToken') && SECRET_KEYS.includes('servers.token'));
  const s = sanitize({ ...v240(), servers: [JF(), EM()] });
  const plain = toExport(s).settings;
  assert.equal('plexToken' in plain, false);
  assert.deepEqual(plain.servers.map((e) => 'token' in e), [false, false]);
  assert.deepEqual(plain.servers.map((e) => e.url), ['http://jf:8096', 'http://em:8096'], 'the addresses stay in the file');
  const full = toExport(s, { includeSecrets: true }).settings;
  assert.deepEqual([full.plexToken, ...full.servers.map((e) => e.token)], ['plex-token', 'jf-token', 'em-token']);
  assert.equal(JSON.stringify(toExport(s)).includes('jf-token'), false);
  assert.deepEqual(withoutSecrets({ plexToken: 'a', servers: [{ token: 'b', url: 'u' }] }), { servers: [{ url: 'u' }] });
});

test('an export carries no server id and no carried flag, and an import never takes them from a file (D157 1)', () => {
  const s = sanitize({ ...v240(), serverId: 'mine', servers: [JF()] });
  const out = toExport(s).settings;
  for (const k of LOCAL_KEYS) assert.equal(k in out, false, k);
  const merged = fromImport({ serverId: 'theirs', serverCarried: false, serverUrl: 'http://x:32400' }, s);
  assert.deepEqual([merged.serverId, merged.serverCarried], ['mine', true]);
});

test('an import keeps the token of a server only when it is the same server at the same address (D157 4)', () => {
  const current = sanitize({ ...v240(), servers: [JF()] });
  const same = fromImport({ servers: [{ ...JF(), token: undefined }] }, current);
  assert.equal(same.servers[0].token, 'jf-token', 'same id, type and address: the token stays');
  const moved = fromImport({ servers: [{ ...JF({ url: 'http://elsewhere:8096' }), token: undefined }] }, current);
  assert.equal(moved.servers[0].token, '', 'another address: no token travels there');
  const given = fromImport({ servers: [JF({ url: 'http://elsewhere:8096', token: 'own' })] }, current);
  assert.equal(given.servers[0].token, 'own');
});

test('removedServers: the carried entry is the same entry while it stays carried, a server is the same by its id (D157 1)', () => {
  const before = serverList(sanitize({ ...v240(), servers: [JF()] }));
  assert.deepEqual(removedServers(before, serverList(sanitize({ ...v240(), servers: [JF()] }))), []);
  assert.deepEqual(removedServers(before, serverList(sanitize({ ...v240() }))).map((e) => e.id), ['jf-id-1'], 'removing the second server');
  const promoted = sanitize({ serverType: 'jellyfin', serverUrl: 'http://jf:8096', plexToken: 'jf-token', serverId: 'jf-id-1', serverCarried: false });
  assert.deepEqual(removedServers(before, serverList(promoted)).map((e) => e.carried), [true], 'removing the carried entry: its bare keys go with it, and the promoted server inherits none');
});

test('withoutServers takes a removed server\'s libraries, collection, pin and profile libraries, and nothing of the others (D157 1, 2)', () => {
  const s = sanitize({
    ...v240(),
    libraryKeys: ['1', '@jf-id-1/b1', '@em-id-1/c1'],
    libraryNames: ['Movies', 'JF', 'EM'],
    source: { kind: 'collection', key: '@jf-id-1/d1', title: 'Box' },
    staticRatingKey: '@jf-id-1/a1',
    staticTitle: 'Pinned JF',
    servers: [JF(), EM()],
    profiles: [{ id: 'p1', name: 'Kids', libraryKeys: ['3', '@jf-id-1/b2'] }],
  });
  const jf = serverList(s)[1];
  const out = withoutServers(s, [jf]);
  assert.deepEqual(out.libraryKeys, ['1', '@em-id-1/c1']);
  assert.deepEqual(out.libraryNames, ['Movies', 'EM']);
  assert.equal(out.source, null);
  assert.deepEqual([out.staticRatingKey, out.staticTitle], ['', '']);
  assert.deepEqual(out.profiles[0].libraryKeys, ['3']);
  const carried = withoutServers(s, [serverList(s)[0]]);
  assert.deepEqual(carried.libraryKeys, ['@jf-id-1/b1', '@em-id-1/c1'], 'removing the carried entry takes the bare keys and no scoped one');
  assert.equal(carried.staticRatingKey, '@jf-id-1/a1', 'a pin of another server stays');
  const bare = withoutServers({ ...s, staticRatingKey: '42' }, [jf]);
  assert.equal(bare.staticRatingKey, '42', 'a bare pin is the carried entry\'s, not the removed server\'s');
});

// settleServers: who answers at an address is read WITHOUT a token, and the token goes only to the server it was made for.
const reader = (answers) => {
  const asked = [];
  const read = async (type, url) => (asked.push(`${type} ${url}`), answers[url] ?? null);
  return { read, asked };
};
const settled = (s) => sanitize(s);

test('settle: a new address whose server has the same id keeps the entries, the pin and the token (D156 3, D157 2)', async () => {
  const prev = settled({ ...v240(), serverId: 'plex-id' });
  const { read, asked } = reader({ 'http://new:32400': 'plex-id' });
  const r = await settleServers(prev, settled({ ...prev, serverUrl: 'http://new:32400' }), read);
  assert.deepEqual([r.removed, r.gone, r.sameRecorded, r.next.plexToken, r.next.serverCarried, r.next.serverId], [[], [], true, 'plex-token', true, 'plex-id']);
  assert.deepEqual(asked, ['plex http://new:32400'], 'the id is read at the new address, with no token');
});

test('settle: a different id, or none on Save, makes it another server: its entries go and its token is set aside (D156 3, D157 2, 3)', async () => {
  const prev = settled({ ...v240(), serverId: 'plex-id', libraryKeys: ['1'], libraryKey: '1' });
  for (const answer of ['other-id', null]) {
    const r = await settleServers(prev, settled({ ...prev, serverUrl: 'http://new:32400' }), reader({ 'http://new:32400': answer }).read);
    assert.equal(r.gone.length, 1, `answer ${answer}: the old server's entries are cleared`);
    assert.equal(r.gone[0].carried, true);
    assert.deepEqual([r.next.plexToken, r.next.serverUserId, r.next.serverId], ['', '', answer || ''], `answer ${answer}: the token is not kept for another server`);
    assert.equal(r.sameRecorded, false);
  }
});

test('settle: a change of type is always another server, even with the same id (D157 2)', async () => {
  const prev = settled({ ...v240(), serverId: 'same-id' });
  const r = await settleServers(prev, settled({ ...prev, serverType: 'jellyfin', serverUrl: 'http://jf:8096' }), reader({ 'http://jf:8096': 'same-id' }).read);
  assert.equal(r.gone.length, 1);
  assert.equal(r.sameRecorded, false);
});

test('settle: an entry whose id was never recorded (2.4.0) is compared with the id read at its old address (D157 5)', async () => {
  const prev = settled(v240()); // no serverId
  const same = await settleServers(prev, settled({ ...prev, serverUrl: 'http://new:32400' }), reader({ 'http://plex:32400': 'm', 'http://new:32400': 'm' }).read);
  assert.deepEqual([same.gone.length, same.next.serverId, same.next.plexToken, same.sameRecorded], [0, 'm', 'plex-token', false], 'the same server: it is recorded, the token stays; the pin still goes as in 2.4.0 (sameRecorded is false)');
  const differ = await settleServers(prev, settled({ ...prev, serverUrl: 'http://new:32400' }), reader({ 'http://plex:32400': 'm', 'http://new:32400': 'n' }).read);
  assert.deepEqual([differ.gone.length, differ.next.plexToken], [1, '']);
  const unsure = await settleServers(prev, settled({ ...prev, serverUrl: 'http://new:32400' }), reader({ 'http://new:32400': 'n' }).read);
  assert.deepEqual([unsure.gone.length, unsure.next.plexToken], [1, ''], 'the old address does not answer: it cannot be confirmed, so it is another server');
});

test('settle: an upgrade that changes nothing reads nothing and clears nothing (D156 2)', async () => {
  const prev = settled(v240());
  const { read, asked } = reader({});
  const r = await settleServers(prev, settled({ ...prev, rotateSeconds: 60 }), read);
  assert.deepEqual([asked, r.gone, r.removed, r.next.serverCarried, r.next.serverId, r.next.libraryKeys, r.next.staticRatingKey], [[], [], [], true, '', ['1', '3'], '42']);
});

test('settle: adding a server records the first one\'s id and keeps the new one only when it answers with its id (D157 6)', async () => {
  const prev = settled(v240());
  const next = settled({ ...prev, servers: [JF()] });
  const ok = await settleServers(prev, next, reader({ 'http://plex:32400': 'plex-id', 'http://jf:8096': 'jf-id-1' }).read);
  assert.deepEqual([ok.next.serverId, ok.next.servers.map((e) => e.id), ok.notes], ['plex-id', ['jf-id-1'], []]);
  const liar = await settleServers(prev, next, reader({ 'http://plex:32400': 'plex-id', 'http://jf:8096': 'someone-else' }).read);
  assert.deepEqual([liar.next.servers, liar.notes.length], [[], 1]);
  const twin = await settleServers(prev, next, reader({ 'http://plex:32400': 'jf-id-1', 'http://jf:8096': 'jf-id-1' }).read);
  assert.deepEqual([twin.next.servers, twin.notes.length], [[], 1], 'the same server twice is not added');
});

test('settle: another server in the first place is the carried entry when alone, and told apart by its id beside others', async () => {
  const prev = settled({ ...v240(), serverId: 'plex-id', libraryKey: '1', libraryKeys: ['1'], libraryNames: ['Movies'] });
  const alone = await settleServers(prev, settled({ ...prev, serverType: 'jellyfin', serverUrl: 'http://jf:8096', plexToken: 'jf-token' }), reader({ 'http://jf:8096': 'jf-id-1' }).read);
  assert.deepEqual([alone.next.serverCarried, alone.next.serverId, alone.next.libraryKeys], [true, 'jf-id-1', ['1']], 'alone it keeps bare keys: nothing else is in the list');
  const beside = await settleServers(prev, settled({ ...prev, serverType: 'jellyfin', serverUrl: 'http://jf:8096', plexToken: 'jf-token', servers: [EM()] }), reader({ 'http://jf:8096': 'jf-id-1', 'http://em:8096': 'em-id-1' }).read);
  assert.deepEqual([beside.next.serverCarried, beside.next.serverId, beside.next.libraryKeys], [false, 'jf-id-1', ['@jf-id-1/1']], 'beside others its ids move to its own id');
});

test('settle: a first connection (no address before) reads nothing and clears nothing', async () => {
  const prev = settled({});
  const { read, asked } = reader({});
  const r = await settleServers(prev, settled({ ...prev, serverUrl: 'http://plex:32400', plexToken: 't', libraryKey: '1' }), read);
  assert.deepEqual([asked, r.gone, r.next.serverCarried, r.next.plexToken], [[], [], true, 't']);
});

// ---- removing the FIRST server (D162 1, 2, 3) ----

/** The settings the sheet hands to Save after Remove on the first row: the first extra server in the first place, the old first one gone. */
const afterRemovingFirst = (prev, rest = {}) => {
  const e = prev.servers[0];
  return sanitize({ ...prev, serverType: e.type, serverUrl: e.url, plexToken: e.token, serverUserId: e.userId, serverName: e.name, serverId: e.id, serverCarried: false, servers: prev.servers.slice(1), ...rest });
};
const noRead = async () => assert.fail('a server moved into the first place is not read again');

test('removing the first of two: the server that stays is never carried, keeps its scoped ids, its pin and its own token, and the old first one is removed (D162 1, 3)', async () => {
  const prev = sanitize({
    ...v240(),
    serverId: 'plex-id',
    plexToken: 'shared-account-token',
    libraryKeys: ['1', '@jf-id-1/b1'],
    libraryNames: ['Movies', 'JF Movies'],
    staticRatingKey: '@jf-id-1/a1',
    servers: [JF({ token: 'shared-account-token' })], // an account token two servers share
  });
  const r = await settleServers(prev, afterRemovingFirst(prev, { libraryKeys: ['@jf-id-1/b1'], libraryNames: ['JF Movies'], libraryKey: '@jf-id-1/b1' }), noRead);
  assert.deepEqual([r.next.serverCarried, r.next.serverId, r.next.serverType, r.next.servers, r.promoted], [false, 'jf-id-1', 'jellyfin', [], true]);
  assert.equal(r.next.plexToken, 'shared-account-token', 'its own token stays, even when it equals the old first server\'s');
  assert.deepEqual(r.removed.map((e) => [e.id, e.carried]), [['plex-id', true]], 'the old first server is the one removed');
  assert.deepEqual(r.gone, r.removed);
  const out = withoutServers(r.next, r.removed);
  assert.deepEqual([out.libraryKeys, out.staticRatingKey], [['@jf-id-1/b1'], '@jf-id-1/a1'], 'its libraries and its pin survive');
  assert.equal(serverList(out)[0].carried, false);
});

test('removing the first: the removed server\'s libraries leave every profile, with two servers and with three, and nothing is moved to another server (D162 2, D157 1)', async () => {
  const profile = (libraryKeys) => ({ id: 'p1', name: 'Kids', libraryKeys, libraryNames: libraryKeys.map(() => 'L') });
  // two servers
  const two = sanitize({ ...v240(), serverId: 'plex-id', libraryKeys: ['1'], libraryKey: '1', servers: [JF()], profiles: [profile(['1', '@jf-id-1/b2'])] });
  const r2 = await settleServers(two, afterRemovingFirst(two, { libraryKeys: [], libraryKey: '' }), noRead);
  assert.deepEqual(withoutServers(r2.next, r2.removed).profiles[0].libraryKeys, ['@jf-id-1/b2'], 'the bare key was the removed first server\'s: it is gone, and it was not given to the server that stays');
  // three servers
  const three = sanitize({ ...v240(), serverId: 'plex-id', libraryKeys: ['1'], libraryKey: '1', servers: [JF(), EM()], profiles: [profile(['1', '@jf-id-1/b2', '@em-id-1/c1'])] });
  const r3 = await settleServers(three, afterRemovingFirst(three, { libraryKeys: [], libraryKey: '' }), noRead);
  assert.deepEqual([r3.next.serverCarried, r3.next.servers.map((e) => e.id)], [false, ['em-id-1']]);
  assert.deepEqual(withoutServers(r3.next, r3.removed).profiles[0].libraryKeys, ['@jf-id-1/b2', '@em-id-1/c1'], 'with three servers the bare key is not rewritten into the promoted server\'s scope');
});

// ---- Remove the first server, then retype the promoted server's address (D162 1, 2, 3; D157 3) ----

const retyped = (prev, url, rest = {}) => afterRemovingFirst(prev, { serverUrl: url, libraryKeys: [], libraryKey: '', ...rest });
const promoteBase = () => sanitize({
  ...v240(),
  serverId: 'plex-id',
  libraryKeys: ['1', '@jf-id-1/b1'],
  libraryNames: ['Movies', 'JF Movies'],
  libraryKey: '1',
  servers: [JF()],
  profiles: [{ id: 'p1', name: 'Kids', libraryKeys: ['1', '@jf-id-1/b2'], libraryNames: ['A', 'B'] }],
});

test('remove the first, retype the promoted server\'s address to another server: its token is set aside, it is not carried and inherits no bare key, and the old first server is removed (D162 1, 2, 3)', async () => {
  const prev = promoteBase();
  for (const answer of ['other-server-id', null]) {
    const { read, asked } = reader({ 'http://elsewhere:8096': answer });
    const r = await settleServers(prev, retyped(prev, 'http://elsewhere:8096', { libraryKeys: ['@jf-id-1/b1'], libraryKey: '@jf-id-1/b1' }), read);
    assert.deepEqual(asked, ['jellyfin http://elsewhere:8096'], 'the id is read at the new address without a token');
    assert.equal(r.next.plexToken, '', `answer ${answer}: its token is not kept for the new address`);
    assert.equal(r.next.serverCarried, false, `answer ${answer}: it is never carried`);
    assert.equal(r.next.serverId, answer || '');
    assert.deepEqual(r.removed.map((e) => e.carried).sort(), [false, true], 'the old first server and the server that was retyped are both removed');
    assert.ok(r.gone.some((e) => e.carried), 'the old first server is counted as removed');
    const out = withoutServers(r.next, r.removed);
    assert.deepEqual(out.profiles[0].libraryKeys, [], `answer ${answer}: the removed first server's bare profile key '1' is gone, the retyped server's own key is gone, and nothing moved onto the new server (D163 1)`);
    assert.equal(r.promoted, false);
  }
});

test('remove the first, retype the promoted server\'s address to the same server: the id read there matches, so it keeps its token, its pin and its scoped ids (D157 3)', async () => {
  const prev = promoteBase();
  const r = await settleServers(prev, retyped(prev, 'http://other-name:8096', { libraryKeys: ['@jf-id-1/b1'], libraryKey: '@jf-id-1/b1', staticRatingKey: '@jf-id-1/a1' }), reader({ 'http://other-name:8096': 'jf-id-1' }).read);
  assert.deepEqual([r.next.plexToken, r.next.serverCarried, r.next.serverId, r.promoted, r.next.staticRatingKey], ['jf-token', false, 'jf-id-1', true, '@jf-id-1/a1']);
  assert.deepEqual(r.removed.map((e) => e.carried), [true], 'only the old first server is removed');
  assert.deepEqual(withoutServers(r.next, r.removed).profiles[0].libraryKeys, ['@jf-id-1/b2'], 'the bare key of the removed first server is gone; the staying server keeps its own');
});

test('a Save that changes nothing about any server asks no server anything when the first server\'s id is known, or when there are no other servers (cold M1)', async () => {
  const known = settled({ ...v240(), serverId: 'plex-id', servers: [JF()] });
  const a = reader({});
  const r = await settleServers(known, settled({ ...known, rotateSeconds: 60, staticRatingKey: '' }), a.read);
  assert.deepEqual([a.asked, r.removed, r.gone], [[], [], []]);
  const alone = settled(v240()); // one server, id never recorded
  const b = reader({});
  await settleServers(alone, settled({ ...alone, rotateSeconds: 60 }), b.read);
  assert.deepEqual(b.asked, [], 'a one-server household reads nothing');
});

test('a duplicate added while the first server was down is removed at the first Save at which the first server answers (D162 7)', async () => {
  const prev = settled({ ...v240(), servers: [JF({ id: 'aaa', url: 'http://a2:32400', name: 'Same as first' })] }); // the first server's id was never recorded
  const { read, asked } = reader({ 'http://plex:32400': 'aaa' });
  const r = await settleServers(prev, settled({ ...prev, rotateSeconds: 60 }), read);
  assert.deepEqual(asked, ['plex http://plex:32400'], 'the first server is asked who it is');
  assert.deepEqual([r.next.serverId, r.next.servers, r.notes.length], ['aaa', [], 1]);
  assert.match(r.notes[0], /same server as your first one/);
});

test('when the first server turns out to be another server: in a household with several servers no profile key moves onto it and its keys leave every profile; a one-server household keeps its profiles as stored (D163)', async () => {
  const profile = { id: 'p1', name: 'Kids', libraryKeys: ['5'], libraryNames: ['Kids'] };
  const multi = sanitize({ ...v240(), serverId: 'plex-id', libraryKeys: ['5'], libraryKey: '5', servers: [JF()], profiles: [profile] });
  const m = await settleServers(multi, settled({ ...multi, serverUrl: 'http://new:32400' }), reader({ 'http://new:32400': 'new-id' }).read);
  assert.deepEqual(m.next.profiles[0].libraryKeys, [], 'the Plex profile key 5 does not become @new-id/5');
  assert.equal(m.gone.length > 0, true);
  const scopedOnly = sanitize({ ...v240(), serverId: 'plex-id', libraryKeys: ['5'], libraryKey: '5', profiles: [{ ...profile, libraryKeys: ['5', '@jf-id-1/b2'] }] });
  const sc = await settleServers(scopedOnly, settled({ ...scopedOnly, serverUrl: 'http://new:32400' }), reader({ 'http://new:32400': 'new-id' }).read);
  assert.deepEqual(sc.next.profiles[0].libraryKeys, ['@jf-id-1/b2'], 'a scoped id stored means several servers: the first server\'s key leaves, another server\'s stays');
  const one = sanitize({ ...v240(), serverId: 'plex-id', libraryKeys: ['5'], libraryKey: '5', profiles: [profile] });
  const o = await settleServers(one, settled({ ...one, serverUrl: 'http://new:32400' }), reader({ 'http://new:32400': 'new-id' }).read);
  assert.deepEqual([o.next.profiles[0].libraryKeys, o.next.serverCarried, o.next.libraryKeys], [['5'], true, ['5']], 'one server: the 2.4.0 behaviour');
});

test('several servers: the old token goes when the first server is found to be another server, whatever changed, the type included; a fresh sign-in is kept (cold r3 N1, D163 3)', async () => {
  const prev = settled({ ...v240(), serverId: 'plex-id', servers: [JF()] });
  const r = await settleServers(prev, settled({ ...prev, serverType: 'jellyfin', serverUrl: 'http://jf2:8096' }), reader({ 'http://jf2:8096': 'jf-id-2' }).read);
  assert.equal(r.next.plexToken, '', 'the Plex token is not left on the Jellyfin server');
  const unknown = await settleServers(prev, settled({ ...prev, serverType: 'kodi', serverUrl: 'http://k:1' }), reader({}).read);
  assert.equal(unknown.next.plexToken, '', 'with several servers an unknown type does not keep the old token either');
  const fresh = await settleServers(prev, settled({ ...prev, serverType: 'jellyfin', serverUrl: 'http://jf2:8096', plexToken: 'signed-in-fresh' }), reader({ 'http://jf2:8096': 'jf-id-2' }).read);
  assert.equal(fresh.next.plexToken, 'signed-in-fresh', 'a sign-in made for the new server is kept');
});

test('one server: a Save that changes only the type keeps the token as in 2.4.0, and an address change to another server still sets it aside (D163 2, Q5)', async () => {
  const prev = settled({ ...v240(), serverId: 'plex-id' });
  const kodi = await settleServers(prev, settled({ ...prev, serverType: 'kodi', serverUrl: 'http://k:1' }), reader({}).read);
  assert.deepEqual([kodi.next.serverType, kodi.next.plexToken], ['kodi', 'plex-token'], 'the imported type and the token stay as written (jellyfin.spec 13b)');
  const jf = await settleServers(prev, settled({ ...prev, serverType: 'jellyfin', serverUrl: 'http://jf:8096' }), reader({ 'http://jf:8096': 'jf-id-1' }).read);
  assert.equal(jf.next.plexToken, 'plex-token', 'a one-server household keeps the 2.4.0 behaviour on a type change');
  const moved = await settleServers(prev, settled({ ...prev, serverUrl: 'http://new:32400' }), reader({ 'http://new:32400': 'other-id' }).read);
  assert.equal(moved.next.plexToken, '', 'another address of the same type that answers as another server sets the token aside (D157 3)');
});

// ---- the token rule, one table (D142 2, D157 3, D162 3, D163, D165 3) ----
// Each row is a household, a change and the answers that come back. `settle` is what Save does with the old token (kept or set aside) and the
// ids it asks for; `sheet` is what Test connection does (may the token go to the address, true or false) and the ids it asks for.
// The two agree on whether the server is the same one. They differ in one case: the type changes in a one-server household (D163 2).
const TOKEN_ROWS = [
  {
    name: 'same server, same address: nothing is asked',
    prev: () => settled({ ...v240(), serverId: 'plex-id' }), change: { rotateSeconds: 60 }, answers: {},
    settle: { keeps: true, asked: [] }, sheet: { go: true, asked: [] },
  },
  {
    name: 'same server at another address (recorded id): the id there matches',
    prev: () => settled({ ...v240(), serverId: 'plex-id' }), change: { serverUrl: 'http://new:32400' }, answers: { 'http://new:32400': 'plex-id' },
    settle: { keeps: true, asked: ['plex http://new:32400'] }, sheet: { go: true, asked: ['plex http://new:32400'] },
  },
  {
    name: 'same server at another address (id never recorded): both addresses are read and match',
    prev: () => settled(v240()), change: { serverUrl: 'http://new:32400' }, answers: { 'http://plex:32400': 'm', 'http://new:32400': 'm' },
    settle: { keeps: true, asked: ['plex http://new:32400', 'plex http://plex:32400'] }, sheet: { go: true, asked: ['plex http://new:32400', 'plex http://plex:32400'] },
  },
  {
    name: 'another address that answers as another server (one server)',
    prev: () => settled({ ...v240(), serverId: 'plex-id' }), change: { serverUrl: 'http://new:32400' }, answers: { 'http://new:32400': 'other-id' },
    settle: { keeps: false, asked: ['plex http://new:32400'] }, sheet: { go: false, asked: ['plex http://new:32400'] },
  },
  {
    name: 'another address that does not answer (one server)',
    prev: () => settled({ ...v240(), serverId: 'plex-id' }), change: { serverUrl: 'http://new:32400' }, answers: {},
    settle: { keeps: false, asked: ['plex http://new:32400'] }, sheet: { go: false, asked: ['plex http://new:32400'] },
  },
  {
    name: 'another address, id never recorded, the old address does not answer: it cannot be confirmed',
    prev: () => settled(v240()), change: { serverUrl: 'http://new:32400' }, answers: { 'http://new:32400': 'n' },
    settle: { keeps: false, asked: ['plex http://new:32400', 'plex http://plex:32400'] }, sheet: { go: false, asked: ['plex http://new:32400', 'plex http://plex:32400'] },
  },
  {
    name: 'type change in a one-server household, the old token: Save keeps it (D163 2), the sheet sets it aside',
    prev: () => settled({ ...v240(), serverId: 'plex-id' }), change: { serverType: 'jellyfin', serverUrl: 'http://jf:8096' }, answers: { 'http://jf:8096': 'jf-id-1' },
    settle: { keeps: true, asked: ['jellyfin http://jf:8096'] }, sheet: { go: false, asked: [] },
  },
  {
    name: 'type change in a one-server household, id never recorded: the old address is not read',
    prev: () => settled(v240()), change: { serverType: 'jellyfin', serverUrl: 'http://jf:8096' }, answers: { 'http://jf:8096': 'jf-id-1' },
    settle: { keeps: true, asked: ['jellyfin http://jf:8096'] }, sheet: { go: false, asked: [] },
  },
  {
    name: 'type change beside other servers, the new type answers with the id the old server has: still another server',
    prev: () => settled({ ...v240(), serverId: 'plex-id', servers: [JF()] }), change: { serverType: 'emby', serverUrl: 'http://em2:8096' }, answers: { 'http://em2:8096': 'plex-id' },
    settle: { keeps: false, asked: ['emby http://em2:8096'] }, sheet: { go: false, asked: [] },
  },
  {
    name: 'type change to a type nobody knows in a one-server household: the same split',
    prev: () => settled({ ...v240(), serverId: 'plex-id' }), change: { serverType: 'kodi', serverUrl: 'http://k:1' }, answers: {},
    settle: { keeps: true, asked: ['kodi http://k:1'] }, sheet: { go: false, asked: [] },
  },
  {
    name: 'type change beside other servers: set aside in both',
    prev: () => settled({ ...v240(), serverId: 'plex-id', servers: [JF()] }), change: { serverType: 'jellyfin', serverUrl: 'http://jf2:8096' }, answers: { 'http://jf2:8096': 'jf-id-2' },
    settle: { keeps: false, asked: ['jellyfin http://jf2:8096'] }, sheet: { go: false, asked: [] },
  },
  {
    name: 'type change with a scoped id held (no server in the list): set aside in both (D163 3)',
    prev: () => settled({ ...v240(), serverId: 'plex-id', libraryKeys: ['1', '@jf-id-1/b1'], libraryNames: ['Movies', 'JF Movies'] }),
    change: { serverType: 'jellyfin', serverUrl: 'http://jf:8096' }, answers: { 'http://jf:8096': 'jf-id-1' },
    settle: { keeps: false, asked: ['jellyfin http://jf:8096'] }, sheet: { go: false, asked: [] },
  },
  {
    name: 'a pasted token (not the old one) at another server of the same type: it goes where it is typed (D142 2)',
    prev: () => settled({ ...v240(), serverId: 'plex-id' }), change: { serverUrl: 'http://new:32400', plexToken: 'pasted' }, answers: { 'http://new:32400': 'other-id' },
    settle: { keeps: true, asked: ['plex http://new:32400'] }, sheet: { go: true, asked: [] },
  },
  {
    name: 'a pasted token with a type change, beside other servers: it goes where it is typed',
    prev: () => settled({ ...v240(), serverId: 'plex-id', servers: [JF()] }), change: { serverType: 'jellyfin', serverUrl: 'http://jf2:8096', plexToken: 'pasted' }, answers: { 'http://jf2:8096': 'jf-id-2' },
    settle: { keeps: true, asked: ['jellyfin http://jf2:8096'] }, sheet: { go: true, asked: [] },
  },
  {
    name: 'no token at all: nothing to set aside',
    prev: () => settled({ ...v240(), serverId: 'plex-id', plexToken: '' }), change: { serverUrl: 'http://new:32400' }, answers: { 'http://new:32400': 'other-id' },
    settle: { keeps: true, asked: ['plex http://new:32400'] }, sheet: { go: true, asked: [] },
  },
  {
    name: 'the server Remove moved into the first place, retyped to the same server: its own token stays (D162 3)',
    prev: () => promoteBase(), promote: true, change: { serverUrl: 'http://other-name:8096' }, answers: { 'http://other-name:8096': 'jf-id-1' },
    settle: { keeps: true, asked: ['jellyfin http://other-name:8096'] }, sheet: { go: true, asked: ['jellyfin http://other-name:8096'] },
  },
  {
    name: 'the server Remove moved into the first place, retyped to another server: its token is set aside',
    prev: () => promoteBase(), promote: true, change: { serverUrl: 'http://elsewhere:8096' }, answers: { 'http://elsewhere:8096': 'other-server-id' },
    settle: { keeps: false, asked: ['jellyfin http://elsewhere:8096'] }, sheet: { go: false, asked: ['jellyfin http://elsewhere:8096'] },
  },
  // addressOf is idempotent ("x /" gives "x"). An extra server's address is stored cleaned (cleanServer), so a promoted server stored as "x /" is "x" and
  // equals its retyping: Save finds no change on the address and reads nothing (D178 2). The first server's own `serverUrl` is stored cleaned the same way
  // (D242 8), so "x / /" is "x" there too.
  {
    name: 'a promoted server stored as "http://jf:8096 /", retyped to "http://jf:8096": its address is stored cleaned, so Save reads nothing, keeps its id and the sheet sees the same address',
    prev: () => sanitize({ ...promoteBase(), servers: [JF({ url: 'http://jf:8096 /' })] }), promote: true, change: { serverUrl: 'http://jf:8096' }, answers: { 'http://jf:8096': 'jf-id-1' },
    settle: { keeps: true, asked: [], after: { serverId: 'jf-id-1', promoted: true, sameRecorded: false, gone: ['plex-id'] } }, sheet: { go: true, asked: [] },
  },
  {
    name: 'a first address stored as "http://plex:32400 / /" (kept as "http://plex:32400"), corrected to "http://plex:32400" (recorded id): it is the same address, so Save reads nothing and the recorded id stays',
    prev: () => settled({ ...v240(), serverId: 'plex-id', serverUrl: 'http://plex:32400 / /' }), change: { serverUrl: 'http://plex:32400' }, answers: { 'http://plex:32400': 'plex-id' },
    settle: { keeps: true, asked: [], after: { serverId: 'plex-id', promoted: false, sameRecorded: false, gone: [] } }, sheet: { go: true, asked: [] },
  },
  {
    name: 'the same, id never recorded: Save reads nothing and records no id',
    prev: () => settled({ ...v240(), serverUrl: 'http://plex:32400 / /' }), change: { serverUrl: 'http://plex:32400' }, answers: { 'http://plex:32400': 'm' },
    settle: { keeps: true, asked: [], after: { serverId: '', promoted: false, sameRecorded: false, gone: [] } }, sheet: { go: true, asked: [] },
  },
];
/** The settings before a row's Save, the settings it hands in, and the server the sheet's sign-in was made for (the promoted one after Remove). */
const rowInputs = (row) => {
  const prev = row.prev();
  const basis = serverList(prev)[row.promote ? 1 : 0];
  const next = row.promote ? retyped(prev, row.change.serverUrl, { libraryKeys: ['@jf-id-1/b1'], libraryKey: '@jf-id-1/b1' }) : settled({ ...prev, ...row.change });
  return { prev, basis: { type: basis.type, url: basis.url, token: basis.token, id: basis.id }, next };
};

test('addressOf is idempotent: cleaning a cleaned address changes nothing (table)', () => {
  const rows = [['x /', 'x'], ['x/ ', 'x'], ['x//', 'x'], ['  x  ', 'x'], ['http://h:1/ /', 'http://h:1'], ['', ''], ['/', ''], [' / / ', ''], [undefined, '']];
  for (const [raw, clean] of rows) {
    assert.equal(addressOf(raw), clean, `${JSON.stringify(raw)} is cleaned`);
    assert.equal(addressOf(addressOf(raw)), addressOf(raw), `${JSON.stringify(raw)} is idempotent`);
  }
});

test('the token rule, Save: the old token is kept or set aside in each household and change (table)', async () => {
  for (const row of TOKEN_ROWS) {
    const { prev, next } = rowInputs(row);
    const { read, asked } = reader(row.answers);
    const r = await settleServers(prev, next, read);
    assert.equal(r.next.plexToken, row.settle.keeps ? next.plexToken : '', `${row.name}: token ${row.settle.keeps ? 'kept' : 'set aside'}`);
    assert.deepEqual(asked, row.settle.asked, `${row.name}: ids asked`);
    if (row.settle.after) {
      const { serverId, promoted, sameRecorded, gone } = row.settle.after;
      assert.deepEqual([r.next.serverId, r.promoted, r.sameRecorded, r.gone.map((e) => e.id)], [serverId, promoted, sameRecorded, gone], `${row.name}: the id recorded, what is kept and what goes`);
    }
  }
});

test('the token rule, Test connection: the sign-in may go to the address or is set aside, and the ids asked (table)', async () => {
  for (const row of TOKEN_ROWS) {
    const { basis, next } = rowInputs(row);
    const { read, asked } = reader(row.answers);
    const verdict = await oldTokenMayGo({ basis, type: next.serverType || 'plex', url: next.serverUrl, token: next.plexToken }, read);
    assert.equal(verdict.go, row.sheet.go, `${row.name}: may go`);
    assert.deepEqual(asked, row.sheet.asked, `${row.name}: ids asked`);
  }
});

test('the token rule: what the caller asks for changes what is read and what a change of type alone does, never whether the server is the same one', async () => {
  const basis = { type: 'plex', url: 'http://plex:32400', token: 'plex-token', id: 'plex-id' };
  const ask = async (input, answers) => {
    const { read, asked } = reader(answers);
    return { verdict: await oldTokenMayGo({ basis, token: 'plex-token', ...input }, read), asked };
  };
  // the same type at the same address: the same server, nothing read. Save (needsAnswer) never takes this shortcut and reads the id (D178 1)
  const idle = await ask({ type: 'plex', url: 'http://plex:32400/' }, {});
  assert.deepEqual([idle.verdict, idle.asked], [{ go: true, same: true, answered: undefined }, []]);
  const reads = await ask({ type: 'plex', url: 'http://plex:32400/', needsAnswer: true }, { 'http://plex:32400/': 'plex-id' });
  assert.deepEqual([reads.verdict, reads.asked], [{ go: true, same: true, answered: 'plex-id' }, ['plex http://plex:32400/']]);
  // a token that is not the basis's: it may go. Save still wants the id read there; the sheet reads nothing
  const pasted = { type: 'plex', url: 'http://new:32400', token: 'pasted' };
  const save = await ask({ ...pasted, needsAnswer: true }, { 'http://new:32400': 'other-id' });
  assert.deepEqual([save.verdict, save.asked], [{ go: true, same: false, answered: 'other-id' }, ['plex http://new:32400']]);
  const sheet = await ask(pasted, { 'http://new:32400': 'other-id' });
  assert.deepEqual([sheet.verdict, sheet.asked], [{ go: true, same: false, answered: undefined }, []]);
  // a change of type alone: kept only when the caller says so; the server is another one either way
  const retyped = { type: 'jellyfin', url: 'http://jf:8096' };
  const keeps = await ask({ ...retyped, keepsTypeChange: true, needsAnswer: true }, { 'http://jf:8096': 'plex-id' });
  assert.deepEqual([keeps.verdict, keeps.asked], [{ go: true, same: false, answered: 'plex-id' }, ['jellyfin http://jf:8096']]);
  const sets = await ask({ ...retyped, needsAnswer: true }, { 'http://jf:8096': 'plex-id' });
  assert.deepEqual([sets.verdict.go, sets.verdict.same], [false, false]);
  // the same type at another address: the caller's keepsTypeChange does not decide it
  const elsewhere = await ask({ type: 'plex', url: 'http://new:32400', keepsTypeChange: true }, { 'http://new:32400': 'other-id' });
  assert.deepEqual([elsewhere.verdict.go, elsewhere.verdict.same], [false, false]);
});

test('the token rule: a verdict that needs no read is returned at once, one that needs a read as a promise (Open settings scrolls the sheet right after it opens)', () => {
  // The sheet's Test connection starts when Settings opens. If this answered a turn later, its redraw would land after the scroll that
  // Open settings makes in js/main.js and move the server section out of place (the preset spec, "server section at the top").
  const basis = { type: 'plex', url: 'http://plex:32400', token: 'plex-token', id: 'plex-id' };
  const never = () => assert.fail('nothing is read in these cases');
  const at = (input, readId = never) => oldTokenMayGo({ basis, token: 'plex-token', ...input }, readId);
  const same = at({ type: 'plex', url: 'http://plex:32400/' });
  assert.deepEqual([same instanceof Promise, same.go], [false, true], 'the same address');
  const pasted = at({ type: 'plex', url: 'http://new:32400', token: 'pasted' });
  assert.deepEqual([pasted instanceof Promise, pasted.go], [false, true], 'a token that is not the basis\'s');
  const retyped = at({ type: 'jellyfin', url: 'http://jf:8096' });
  assert.deepEqual([retyped instanceof Promise, retyped.go], [false, false], 'a change of type reads nothing');
  const recorded = at({ type: 'plex', url: 'http://new:32400' }, async () => 'plex-id');
  assert.equal(recorded instanceof Promise, true, 'another address of the same type is read');
  const save = at({ type: 'plex', url: 'http://plex:32400', needsAnswer: true, keepsTypeChange: false }, async () => 'plex-id');
  assert.equal(save instanceof Promise, true, 'Save always reads');
});

test('several servers, a retype to another server: the main selection follows the new server only with a fresh sign-in; with the old token the old first server\'s keys leave the main selection too (D163 1)', async () => {
  const prev = sanitize({ ...v240(), serverId: 'plex-id', libraryKeys: ['5'], libraryKey: '5', libraryNames: ['Kids'], servers: [JF()] });
  const answers = { 'http://new:32400': 'new-id' };
  const stale = await settleServers(prev, settled({ ...prev, serverUrl: 'http://new:32400' }), reader(answers).read);
  assert.deepEqual([stale.next.libraryKeys, stale.next.libraryKey], [[], ''], 'saved with the old token and no test: the old first server\'s key 5 is gone');
  const fresh = await settleServers(prev, settled({ ...prev, serverUrl: 'http://new:32400', plexToken: 'signed-in-fresh' }), reader(answers).read);
  assert.deepEqual(fresh.next.libraryKeys, ['@new-id/5'], 'a sign-in made in the sheet: the ticks made there follow the new server');
});

test('a promoted server stored with serverCarried: true is stored not carried, and no profile keeps the removed first server\'s bare key (the carried guard)', async () => {
  const prev = promoteBase();
  const next = afterRemovingFirst(prev, { libraryKeys: ['@jf-id-1/b1'], libraryKey: '@jf-id-1/b1', serverCarried: true });
  assert.equal(next.serverCarried, true, 'the sheet handed in a carried flag');
  const r = await settleServers(prev, next, noRead);
  assert.equal(r.next.serverCarried, false);
  assert.deepEqual(withoutServers(r.next, r.removed).profiles[0].libraryKeys, ['@jf-id-1/b2'], 'the bare key of the removed first server is gone');
});

test('several servers, a retype to another server saved with a FRESH sign-in: the main selection follows the new server, and no profile keeps the old first server\'s key or gains a moved copy of it (D163 1)', async () => {
  const prev = sanitize({
    ...v240(),
    serverId: 'plex-id',
    libraryKeys: ['5'],
    libraryKey: '5',
    libraryNames: ['Kids'],
    servers: [JF()],
    profiles: [{ id: 'p1', name: 'Kids', libraryKeys: ['5', '@jf-id-1/b2'], libraryNames: ['Kids', 'JF Kids'] }],
  });
  const r = await settleServers(prev, settled({ ...prev, serverUrl: 'http://new:32400', plexToken: 'signed-in-fresh' }), reader({ 'http://new:32400': 'new-id' }).read);
  assert.deepEqual(r.next.libraryKeys, ['@new-id/5'], 'the main selection, ticked in the sheet from the new server, follows it');
  assert.deepEqual(r.next.profiles[0].libraryKeys, ['@jf-id-1/b2'], 'the profile keeps no key of the old first server, and no @new-id/5 was made from it; another server\'s key stays');
});

// ---- earlySettings: what the display shows while a Save reads who answers at the first server (D162 5, D165 1, D165 4, D172, D173) ----

/** Before the Save: Plex first (the old selection and an old pin of its own), Jellyfin second, the first id recorded. */
const heldBase = () =>
  sanitize({
    ...v240(),
    serverId: 'plex-id',
    libraryKey: '1',
    libraryKeys: ['1', '@jf-id-1/b1'],
    libraryNames: ['Movies', 'JF Movies'],
    genres: ['Drama'],
    houses: [{ key: '', title: 'Pixar' }],
    ratings: ['PG'],
    source: { kind: 'collection', key: '77', title: 'Old collection' },
    staticRatingKey: '42',
    staticTitle: 'Old pin',
    maxContentRating: 'PG-13',
    servers: [JF()],
  });
/** What the sheet hands in for a Save: the new selection and pin (ids of the new server), the connection keys as typed. */
const newPicks = { libraryKey: '5', libraryKeys: ['5'], libraryNames: ['New Movies'], genres: ['Horror'], houses: [{ key: '', title: 'A24' }], ratings: ['R'], source: { kind: 'playlist', key: '88', title: 'New list' }, staticRatingKey: '99', staticTitle: 'New pin' };
const SELECTION = ['libraryKey', 'libraryName', 'libraryKeys', 'libraryNames', 'genres', 'houses', 'ratings', 'source'];
const PIN = ['staticRatingKey', 'staticTitle'];
const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));
const CONNECTION = ['serverType', 'serverUrl', 'plexToken', 'serverUserId', 'serverName', 'serverId', 'serverCarried', 'servers'];

test('early: a first server at another address holds the old selection and the old pin together, and the old connection (D172 1, 2)', () => {
  const prev = heldBase();
  const next = sanitize({ ...prev, ...newPicks, serverUrl: 'http://new:32400' });
  const early = earlySettings(prev, next);
  assert.deepEqual(pick(early, SELECTION), pick(prev, SELECTION), 'the old selection, in full');
  assert.deepEqual(pick(early, PIN), pick(prev, PIN), 'the old pin');
  assert.deepEqual(pick(early, CONNECTION), pick(prev, CONNECTION), 'the old connection');
});

test('early: the first server\'s type, or a different server in the first place, holds the same set (D172 1)', () => {
  const prev = heldBase();
  const retyped = sanitize({ ...prev, ...newPicks, serverType: 'jellyfin' });
  const swapped = sanitize({ ...prev, ...newPicks, serverUrl: 'http://jf:8096', serverId: 'jf-id-1', serverType: 'jellyfin', plexToken: 'jf-token', serverCarried: false, servers: [] });
  for (const [what, next] of [['type', retyped], ['another server first', swapped]]) {
    const early = earlySettings(prev, next);
    assert.deepEqual([pick(early, SELECTION), pick(early, PIN)], [pick(prev, SELECTION), pick(prev, PIN)], `${what}: the old selection and pin`);
  }
});

test('early: a different server in the first place at the same address and type holds the same set (D172 1)', () => {
  const prev = heldBase();
  const next = sanitize({ ...prev, ...newPicks, serverId: 'another-id', serverCarried: false });
  const early = earlySettings(prev, next);
  assert.deepEqual([pick(early, SELECTION), pick(early, PIN)], [pick(prev, SELECTION), pick(prev, PIN)]);
});

test('early: an address that addressOf reads as the same (trailing slashes, spaces) holds nothing (D172 1)', () => {
  const prev = heldBase();
  const next = sanitize({ ...prev, ...newPicks, serverUrl: ' http://plex:32400/// ' });
  const early = earlySettings(prev, next);
  assert.deepEqual(pick(early, [...SELECTION, ...PIN]), pick(next, [...SELECTION, ...PIN]), 'the new selection and pin apply at once');
});

test('early: a token-only or name-only change, a change to the second or third server only, and an unknown first id hold nothing (D172 1)', () => {
  const prev = heldBase();
  const unknownId = sanitize({ ...prev, serverId: '' });
  const changes = [
    ['token', sanitize({ ...prev, ...newPicks, plexToken: 'another-token' })],
    ['name', sanitize({ ...prev, ...newPicks, serverName: 'Renamed' })],
    ['second server address', sanitize({ ...prev, ...newPicks, servers: [JF({ url: 'http://jf-moved:8096' })] })],
    ['second server removed', sanitize({ ...prev, ...newPicks, servers: [] })],
    ['a third server added', sanitize({ ...prev, ...newPicks, servers: [JF(), EM()] })],
  ];
  for (const [what, next] of changes) {
    const early = earlySettings(prev, next);
    assert.deepEqual(pick(early, [...SELECTION, ...PIN]), pick(next, [...SELECTION, ...PIN]), `${what}: the new selection and pin apply at once`);
  }
  const unknownNext = sanitize({ ...unknownId, ...newPicks, servers: [JF(), EM()] });
  const unknown = earlySettings(unknownId, unknownNext);
  assert.deepEqual(pick(unknown, [...SELECTION, ...PIN]), pick(unknownNext, [...SELECTION, ...PIN]), 'an unknown first id with no first-entry change: no hold');
});

test('early: a first configure (the old settings unconfigured) holds nothing (D172 1)', () => {
  const prev = sanitize({ ...defaults() });
  assert.equal(isConfigured(prev), false);
  const next = sanitize({ ...prev, ...newPicks, serverType: 'plex', serverUrl: 'http://new:32400', plexToken: 'fresh' });
  const early = earlySettings(prev, next);
  assert.deepEqual(pick(early, [...SELECTION, ...PIN]), pick(next, [...SELECTION, ...PIN]), 'the new selection and pin apply at once');
  assert.deepEqual(pick(early, ['serverUrl', 'plexToken']), pick(prev, ['serverUrl', 'plexToken']), 'the connection still waits for the reads');
});

test('early: an unpin applies at once even while the selection is held (D173 1)', () => {
  const prev = heldBase();
  const next = sanitize({ ...prev, ...newPicks, staticRatingKey: '', staticTitle: '', serverUrl: 'http://new:32400' });
  const early = earlySettings(prev, next);
  assert.deepEqual(pick(early, SELECTION), pick(prev, SELECTION), 'the selection is held');
  assert.deepEqual(pick(early, PIN), { staticRatingKey: '', staticTitle: '' }, 'the pin is gone at once');
});

test('early: a Save that keeps the pin holds it, and one that sets a pin where there was none holds none (D173 1)', () => {
  const prev = heldBase();
  const kept = earlySettings(prev, sanitize({ ...prev, ...newPicks, staticRatingKey: '42', staticTitle: 'Old pin', serverUrl: 'http://new:32400' }));
  assert.deepEqual(pick(kept, PIN), pick(prev, PIN), 'the kept pin');
  const unpinned = sanitize({ ...prev, staticRatingKey: '', staticTitle: '' });
  const fresh = earlySettings(unpinned, sanitize({ ...unpinned, ...newPicks, serverUrl: 'http://new:32400' }));
  assert.deepEqual(pick(fresh, PIN), { staticRatingKey: '', staticTitle: '' }, 'a new pin from the new server does not show during the read');
  assert.deepEqual(pick(fresh, SELECTION), pick(unpinned, SELECTION));
});

test('early: every other setting, the limit first, applies at once in a held Save (D162 5, D172 3)', () => {
  const prev = heldBase();
  const next = sanitize({ ...prev, ...newPicks, serverUrl: 'http://new:32400', maxContentRating: 'G', rotateSeconds: 77, showNowPlaying: false });
  const early = earlySettings(prev, next);
  assert.deepEqual(pick(early, ['maxContentRating', 'rotateSeconds', 'showNowPlaying']), pick(next, ['maxContentRating', 'rotateSeconds', 'showNowPlaying']));
  assert.equal(early.maxContentRating, 'G');
});

test('early: a Save that only lowers the limit applies it at once with the selection, pin and connection as they were (D162 5)', () => {
  const prev = heldBase();
  const next = sanitize({ ...prev, maxContentRating: 'G' });
  const early = earlySettings(prev, next);
  assert.equal(early.maxContentRating, 'G');
  assert.deepEqual(pick(early, [...SELECTION, ...PIN, ...CONNECTION]), pick(prev, [...SELECTION, ...PIN, ...CONNECTION]));
});

test('early: the display stays configured when a Save cleared the selection and the pin and only a second server changed (the 2.4.1 fallback)', () => {
  const prev = heldBase();
  const next = sanitize({ ...prev, libraryKey: '', libraryKeys: [], libraryNames: [], source: null, staticRatingKey: '', staticTitle: '', servers: [JF(), EM()] });
  const early = earlySettings(prev, next);
  assert.equal(isConfigured(early), true);
  assert.deepEqual(pick(early, SELECTION), pick(prev, SELECTION));
});

// ---- earlySettings and the viewer profiles / rating-schedule slots (D174 1) ----

const kidsProfile = (extra = {}) => ({ id: 'p1', name: 'Kids', maxContentRating: 'G', limitNowPlaying: true, libraryKeys: ['1'], libraryNames: ['Movies'], genres: ['Drama'], ratings: ['G'], source: { kind: 'collection', key: '77', title: 'Old collection' }, weighting: 'off', noRepeatDays: 0, frameId: 'marquee', ...extra });
const PROFILE_SELECTION = ['libraryKeys', 'libraryNames', 'genres', 'ratings', 'source'];
const withProfile = () => sanitize({ ...heldBase(), maxContentRating: 'PG', limitSlots: [{ start: '00:00', profile: 'p1' }], profiles: [kidsProfile()] });
const sheetProfile = (extra = {}) => kidsProfile({ libraryKeys: ['5'], libraryNames: ['New Movies'], genres: ['Horror'], ratings: ['R'], source: { kind: 'playlist', key: '88', title: 'New list' }, ...extra });

test('early: a held Save keeps the old selection of each profile in force, and the profile\'s limit and other settings apply at once (D174 1, D162 5)', () => {
  const prev = withProfile();
  const next = sanitize({ ...prev, ...newPicks, serverUrl: 'http://new:32400', profiles: [sheetProfile({ maxContentRating: 'PG', weighting: 'unwatched', frameId: 'other' })] });
  const early = earlySettings(prev, next);
  assert.deepEqual(pick(early.profiles[0], PROFILE_SELECTION), pick(prev.profiles[0], PROFILE_SELECTION), 'the profile draws from the old selection');
  assert.deepEqual(pick(early.profiles[0], ['id', 'name', 'maxContentRating', 'weighting', 'frameId']), pick(next.profiles[0], ['id', 'name', 'maxContentRating', 'weighting', 'frameId']), 'its limit and the rest of its bundle apply at once');
});

test('early: a held Save leaves the slots as handed in, so a lowered slot limit applies at once, and a profile made in this Save is not shown (D174 1, D162 5)', () => {
  const prev = withProfile();
  const made = sheetProfile({ id: 'p2', name: 'New one' });
  const next = sanitize({ ...prev, ...newPicks, serverUrl: 'http://new:32400', limitSlots: [{ start: '00:00', profile: 'p2' }, { start: '20:00', limit: 'G' }], profiles: [sheetProfile(), made] });
  const early = earlySettings(prev, next);
  assert.deepEqual(early.limitSlots, next.limitSlots);
  assert.deepEqual(early.profiles.map((p) => p.id), ['p1'], 'a profile that did not exist before the Save has only the new server\'s selection, so it waits');
});

test('early: without a first-entry change the profiles apply at once (D174 1)', () => {
  const prev = withProfile();
  const next = sanitize({ ...prev, ...newPicks, plexToken: 'another-token', profiles: [sheetProfile(), sheetProfile({ id: 'p2', name: 'New one' })] });
  const early = earlySettings(prev, next);
  assert.deepEqual(early.profiles, next.profiles);
  assert.deepEqual(early.limitSlots, next.limitSlots);
});

test('early: a first configure holds no profile (D174 1)', () => {
  const prev = sanitize({ ...defaults() });
  const next = sanitize({ ...prev, ...newPicks, serverUrl: 'http://new:32400', plexToken: 'fresh', profiles: [sheetProfile()] });
  assert.deepEqual(earlySettings(prev, next).profiles, next.profiles);
});

// ---- the stay-configured rule wins in every branch (D176 1) ----

/** A display configured by its pin alone: a connection, no library, no collection, a pin of its own. */
const pinOnly = () => sanitize({ ...heldBase(), libraryKey: '', libraryKeys: [], libraryNames: [], genres: [], ratings: [], source: null, profiles: [], limitSlots: [] });

test('early: a pin-only display saved with a first-server change and an unpin is never stored unconfigured; the old pin waits for the settle (D176 1)', () => {
  const prev = pinOnly();
  assert.equal(isConfigured(prev), true);
  const next = sanitize({ ...prev, ...newPicks, staticRatingKey: '', staticTitle: '', serverUrl: 'http://new:32400' });
  const early = earlySettings(prev, next);
  assert.equal(isConfigured(early), true, 'the first-run card never opens during the read');
  assert.deepEqual(pick(early, PIN), pick(prev, PIN), 'the pin is restored for the read');
  assert.deepEqual(pick(early, SELECTION), pick(prev, SELECTION), 'and the old (empty) selection is held');
});

test('early: a pin-only display with a first-server change that keeps its pin is configured, and an unpin that leaves a library is applied at once (D176 1, D173 1)', () => {
  const prev = pinOnly();
  const kept = earlySettings(prev, sanitize({ ...prev, ...newPicks, serverUrl: 'http://new:32400' }));
  assert.deepEqual([isConfigured(kept), kept.staticRatingKey], [true, '42']);
  const held = heldBase();
  const unpinned = earlySettings(held, sanitize({ ...held, ...newPicks, staticRatingKey: '', staticTitle: '', serverUrl: 'http://new:32400' }));
  assert.deepEqual(pick(unpinned, PIN), { staticRatingKey: '', staticTitle: '' }, 'the old selection keeps the display configured, so the unpin stands');
});

test('early: addresses that differ only as addressOf trims them (a trailing slash, surrounding spaces) hold nothing, compared without sanitize (D172 1)', () => {
  const prev = heldBase();
  for (const typed of ['http://plex:32400/', '  http://plex:32400  ', ' http://plex:32400// ']) {
    const next = { ...prev, ...newPicks, serverUrl: typed };
    const early = earlySettings(prev, next);
    assert.deepEqual(pick(early, [...SELECTION, ...PIN]), pick(next, [...SELECTION, ...PIN]), `"${typed}": the new selection and pin apply at once`);
  }
});

test('early: the stay-configured restore brings back only the old selection and pin, and leaves the limit, the slots and the profiles as the Save handed them in (D176 1, D162 5)', () => {
  const prev = sanitize({ ...pinOnly(), maxContentRating: 'PG-13', limitSlots: [{ start: '08:00', limit: 'PG' }, { start: '20:00', profile: 'p1' }], profiles: [kidsProfile({ maxContentRating: 'PG' })] });
  assert.equal(isConfigured(prev), true);
  const next = sanitize({
    ...prev,
    ...newPicks,
    staticRatingKey: '',
    staticTitle: '',
    serverUrl: 'http://new:32400',
    maxContentRating: 'G',
    limitSlots: [{ start: '09:00', limit: 'G' }, { start: '21:00', profile: 'p1' }],
    profiles: [sheetProfile({ maxContentRating: 'G', weighting: 'unwatched' })],
  });
  const early = earlySettings(prev, next);
  assert.equal(isConfigured(early), true, 'the restore ran');
  assert.deepEqual([pick(early, PIN), pick(early, SELECTION)], [pick(prev, PIN), pick(prev, SELECTION)], 'the old pin and selection came back');
  assert.equal(early.maxContentRating, 'G', 'the lowered limit applies at once');
  assert.deepEqual(early.limitSlots, next.limitSlots, 'the slots are the Save\'s');
  assert.deepEqual(early.profiles.map((p) => [p.id, p.maxContentRating, p.weighting]), [['p1', 'G', 'unwatched']], 'the profile\'s limit and bundle are the Save\'s');
  assert.deepEqual(pick(early.profiles[0], PROFILE_SELECTION), pick(prev.profiles[0], PROFILE_SELECTION), 'a profile still draws from its old selection');
});


// ---- the allowed devices (R-PLAY-1, D181, D186) ----

const TV = { id: 'tv-living', name: 'Living Room TV' };
const TABLET = { id: 'tab-1', name: 'Old Tablet' };
const listedTv = (extra = {}) => ({ ...TV, present: true, ...extra });

test('allowedPlayers: a new display allows nothing, and an allow-list with nothing in it allows nothing (D186 7)', () => {
  assert.deepEqual(defaults().allowedPlayers, []);
  assert.deepEqual(sanitize({}).allowedPlayers, []);
  assert.deepEqual(load({ getItem: () => null, setItem() {}, removeItem() {} }).settings.allowedPlayers, []);
  const a = defaults();
  a.allowedPlayers.push(TV);
  assert.deepEqual(defaults().allowedPlayers, [], 'a default that is a list is copied: no caller changes the schema\'s own');
});

test('allowedPlayers is sanitised on load: malformed entries are dropped, an identifier is kept once, an entry holds an id and a name and nothing else', () => {
  const s = sanitize({ allowedPlayers: [TV, { ...TV, name: 'Renamed' }, { id: '  tv-2  ', name: '  Den  ', token: 'secret', address: 'http://192.0.2.5' }, { id: '' }, { name: 'no id' }, { id: 7 }, 'tv-3', null, [], { id: 'tv-4' }, { id: 'x'.repeat(201), name: 'too long' }] });
  assert.deepEqual(s.allowedPlayers, [TV, { id: 'tv-2', name: 'Den' }, { id: 'tv-4', name: '' }]);
  for (const junk of ['tv-1', 5, true, {}, { id: 'tv-1' }]) assert.deepEqual(sanitize({ allowedPlayers: junk }).allowedPlayers, [], JSON.stringify(junk));
  assert.equal(sanitize({ allowedPlayers: Array.from({ length: 40 }, (_, i) => ({ id: `p${i}`, name: `P${i}` })) }).allowedPlayers.length, 40, 'more than one player may be allowed, with no limit');
  const stored = JSON.stringify({ allowedPlayers: [TV] });
  assert.deepEqual(load({ getItem: () => stored }).settings.allowedPlayers, [TV], 'and it is read back from storage as it was saved');
});

test('allowedPlayers is in LOCAL_KEYS: absent from every export, with and without secrets (D186 6)', () => {
  assert.ok(LOCAL_KEYS.includes('allowedPlayers'));
  const s = sanitize({ plexToken: 't', serverUrl: 'http://p:32400', libraryKey: '1', allowedPlayers: [TV, TABLET] });
  for (const includeSecrets of [false, true]) {
    const file = toExport(s, { includeSecrets });
    assert.equal('allowedPlayers' in file.settings, false, `includeSecrets ${includeSecrets}`);
    assert.equal(JSON.stringify(file).includes('tv-living'), false, `no identifier anywhere in the file (includeSecrets ${includeSecrets})`);
    assert.equal(JSON.stringify(file).includes('Living Room TV'), false, `no name anywhere in the file (includeSecrets ${includeSecrets})`);
  }
});

test('an import leaves this display\'s allowed list as it is, whatever the file says, with a wrapped file, a bare one and the sheet\'s import (D186 6)', () => {
  const mine = sanitize({ serverUrl: 'http://p:32400', plexToken: 't', libraryKey: '1', allowedPlayers: [TV] });
  const theirs = [TABLET, { id: 'tv-9', name: 'Their TV' }];
  const wrapped = JSON.stringify({ format: 'plex-poster-display/settings', version: 1, settings: { rotateSeconds: 120, allowedPlayers: theirs } });
  const bare = JSON.stringify({ rotateSeconds: 120, allowedPlayers: theirs });
  for (const [name, text] of [['wrapped', wrapped], ['bare', bare]]) {
    const merged = fromImport(text, mine);
    assert.equal(merged.rotateSeconds, 120, `${name}: the file's other settings apply`);
    assert.deepEqual(merged.allowedPlayers, [TV], `${name}: the display's own list is untouched`);
    assert.deepEqual(importWithConnection(text, mine).settings.allowedPlayers, [TV], `${name}: the sheet's import too`);
  }
  assert.deepEqual(fromImport(bare, sanitize({})).allowedPlayers, [], 'a display that allows nothing still allows nothing after an import');
  assert.throws(() => fromImport(JSON.stringify({ allowedPlayers: theirs }), mine), /No recognised settings/, 'a file with only that key has nothing to import');
});

test('a Save keeps the list: it is stored with the settings and read back, and an old settings object has none (D186 5)', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  save(storage, sanitize({ allowedPlayers: [TV] }));
  assert.deepEqual(load(storage).settings.allowedPlayers, [TV]);
  assert.deepEqual(sanitize({ rotateSeconds: 60 }).allowedPlayers, [], 'a 2.4.2 object has no list');
});

test('playerRows: a listed player is shown by name, ticked only when allowed; one plex.tv says is not present is offline and still allowable', () => {
  const rows = playerRows([TV], [listedTv(), { ...TABLET, present: false }, { id: 'tv-kids', name: 'Kids Room TV', present: true }]);
  assert.deepEqual(rows.map((r) => [r.name, r.listed, r.allowed, r.state]), [
    ['Kids Room TV', true, false, ''],
    ['Living Room TV', true, true, ''],
    ['Old Tablet', true, false, 'offline'],
  ]);
  assert.deepEqual(playerRows([], [listedTv()]).map((r) => r.allowed), [false], 'nothing stored: nothing allowed');
});

test('playerRows: a renamed player with the same client identifier stays allowed, and a different player given the old name does not inherit it (D186 2, 7)', () => {
  const renamed = playerRows([TV], [{ id: TV.id, name: 'Lounge TV', present: true }]);
  assert.deepEqual(renamed.map((r) => [r.id, r.name, r.allowed, r.listed]), [[TV.id, 'Lounge TV', true, true]], 'matched by identifier');
  const impostor = playerRows([TV], [{ id: 'tv-other', name: TV.name, present: true }]);
  const other = impostor.find((r) => r.id === 'tv-other');
  assert.equal(other.allowed, false, 'the same name is not the same player');
  assert.deepEqual(impostor.filter((r) => r.id === TV.id).map((r) => [r.listed, r.allowed, r.state]), [[false, true, 'unavailable']], 'the allowed one is not listed any more: kept, unavailable');
  assert.deepEqual(followNames([TV, TABLET], [{ id: TV.id, name: 'Lounge TV', present: true }]), [{ id: TV.id, name: 'Lounge TV' }, TABLET], 'the stored name follows the new one; an unlisted entry keeps its name');
  assert.deepEqual(followNames([TV], [{ id: 'tv-other', name: TV.name, present: true }]), [TV], 'a name match renames nothing');
});

test('playerRows: an allowed player plex.tv no longer lists is kept and shown unavailable, removable, after the listed ones (D186 2)', () => {
  const rows = playerRows([TV, TABLET], [{ id: TABLET.id, name: TABLET.name, present: true }]);
  assert.deepEqual(rows.map((r) => [r.id, r.listed, r.allowed, r.state]), [[TABLET.id, true, true, ''], [TV.id, false, true, 'unavailable']]);
  assert.deepEqual(playerRows([TV], []).map((r) => [r.id, r.listed, r.state]), [[TV.id, false, 'unavailable']], 'no player listed at all (an account with none, or no Plex server): still kept');
  assert.deepEqual(playerRows([{ id: 'x', name: '' }], []).map((r) => r.name), ['x'], 'a name that was never stored shows the identifier');
});

test('playerRows: when plex.tv was not read every stored entry is shown as not checked, and no row can be ticked, so none can be added (D186 2)', () => {
  const rows = playerRows([TV, TABLET], null);
  assert.deepEqual(rows.map((r) => [r.id, r.listed, r.allowed, r.state]), [[TV.id, false, true, 'not checked'], [TABLET.id, false, true, 'not checked']]);
  assert.deepEqual(playerRows([], null), []);
  for (const unread of [null, undefined, 'x', 0]) assert.equal(playerRows([TV], unread).some((r) => r.listed), false, `unread as ${String(unread)}`);
});

test('setAllowed allows and removes one player by identifier and touches no other; allowing twice allows once', () => {
  assert.deepEqual(setAllowed([], TV, true), [TV]);
  assert.deepEqual(setAllowed([TV], TABLET, true), [TV, TABLET], 'more than one may be allowed');
  assert.deepEqual(setAllowed([TV, TABLET], TV, false), [TABLET]);
  assert.deepEqual(setAllowed([TV], { id: TV.id, name: 'Lounge TV' }, true), [{ id: TV.id, name: 'Lounge TV' }], 'the same identifier is one entry, with the newest name');
  assert.deepEqual(setAllowed([TV], { id: 'other', name: TV.name }, false), [TV], 'removing is by identifier, not by name');
  const before = [TV];
  setAllowed(before, TABLET, true);
  assert.deepEqual(before, [TV], 'the list given is not changed');
});

test('every state a row can have says what it means, in words a household reads (D188 3)', () => {
  const states = new Set([...playerRows([TV], null), ...playerRows([TV, TABLET], [{ id: TABLET.id, name: TABLET.name, present: false }])].map((r) => r.state).filter(Boolean));
  assert.deepEqual([...states].sort(), ['not checked', 'offline', 'unavailable']);
  for (const state of states) assert.ok(PLAYER_STATES[state] && !/HTTP|CORS|\d{3}/.test(PLAYER_STATES[state]), state);
  assert.match(PLAYER_STATES.offline, /not connected now/);
  assert.match(PLAYER_STATES.offline, /still be allowed/);
  assert.match(PLAYER_STATES.unavailable, /no longer on your Plex account/);
  assert.match(PLAYER_STATES['not checked'], /plex\.tv could not be read/);
});

test('with no Plex server signed in a stored entry reads not checked, with that reason, removable, and nothing can be added (S6, D189 2)', () => {
  const rows = playerRows([TV, TABLET], null, { noServer: true });
  assert.deepEqual(rows.map((r) => [r.id, r.listed, r.allowed, r.state, r.meaning]), [[TV.id, false, true, 'not checked', 'no Plex server is signed in'], [TABLET.id, false, true, 'not checked', 'no Plex server is signed in']]);
  assert.equal(NO_SERVER_MEANING, 'no Plex server is signed in');
  assert.deepEqual(playerRows([TV], null).map((r) => r.meaning), ['plex.tv could not be read'], 'plex.tv not read is told apart from nobody asked');
  assert.deepEqual(playerRows([TV], []).map((r) => [r.state, r.meaning]), [['unavailable', 'no longer on your Plex account']], 'an account that lists none is still the account saying the player left');
});

test('players are sorted by name with numbers in order: "Player 2" before "Player 10" (S9, D189 UX N4)', () => {
  const names = ['Player 10', 'Player 2', 'player 1', 'TV 9', 'TV 10', 'Player 11', 'Player 20', 'Alpha'];
  const listed = names.map((name, i) => ({ id: `p${i}`, name, present: true }));
  assert.deepEqual(playerRows([], listed).map((r) => r.name), ['Alpha', 'player 1', 'Player 2', 'Player 10', 'Player 11', 'Player 20', 'TV 9', 'TV 10']);
});

// ---- the TMDB key and server type (Run 13, tmdb-source: R-TMDB-1, D210 5) ----

const TMDB_KEY = 'eyJhbGciOiJIUzI1NiJ9.a-tmdb-read-access-token';

test('T4 the TMDB key is a secret: kept out of an export unless the PIN was given, and then written as plain text, like the Plex token', () => {
  assert.ok(SECRET_KEYS.includes('tmdbKey'));
  const s = { ...defaults(), serverType: 'tmdb', tmdbKey: TMDB_KEY, libraryKey: 'movie/popular' };
  for (const opts of [undefined, {}, { includeSecrets: false }]) {
    const file = toExport(s, opts);
    assert.equal('tmdbKey' in file.settings, false);
    assert.ok(!JSON.stringify(file).includes(TMDB_KEY), 'the value is nowhere in the file');
  }
  assert.equal(toExport(s, { includeSecrets: true }).settings.tmdbKey, TMDB_KEY);
  assert.equal('tmdbKey' in withoutSecrets(s), false);
  // The Plex token's own rule is as it was, with both set.
  const both = { ...s, plexToken: 'plex-secret' };
  assert.deepEqual(['plexToken' in toExport(both).settings, 'tmdbKey' in toExport(both).settings], [false, false]);
  assert.deepEqual([toExport(both, { includeSecrets: true }).settings.plexToken, toExport(both, { includeSecrets: true }).settings.tmdbKey], ['plex-secret', TMDB_KEY]);
});

test('an import with no TMDB key keeps the stored one; a file with one replaces it; either way the key survives a change of server type', () => {
  const current = { ...defaults(), serverType: 'tmdb', tmdbKey: TMDB_KEY, libraryKey: 'movie/popular' };
  assert.equal(fromImport({ rotateSeconds: 60 }, current).tmdbKey, TMDB_KEY);
  assert.equal(fromImport(JSON.stringify(toExport(current)), current).tmdbKey, TMDB_KEY, 'an export without secrets is a file without a key');
  assert.equal(fromImport({ tmdbKey: 'theirs' }, current).tmdbKey, 'theirs');
  // To another server type and back (D210 5): the key is its own setting, set aside by nothing.
  const toPlex = importWithConnection({ serverType: 'plex', serverUrl: 'http://friend:32400', plexToken: 'p' }, current).settings;
  assert.equal(toPlex.serverType, 'plex');
  assert.equal(toPlex.tmdbKey, TMDB_KEY);
  assert.equal(importWithConnection({ serverType: 'tmdb' }, toPlex).settings.tmdbKey, TMDB_KEY);
  const away = sanitize({ ...current, serverType: 'jellyfin', serverUrl: 'http://jf:8096', plexToken: 'jf' });
  assert.equal(away.tmdbKey, TMDB_KEY);
  assert.equal(sanitize({ ...away, serverType: 'tmdb' }).tmdbKey, TMDB_KEY);
  assert.equal(sanitize({ tmdbKey: `  ${TMDB_KEY}  ` }).tmdbKey, TMDB_KEY, 'trimmed, as typed otherwise');
  assert.equal(sanitize({ tmdbKey: 5 }).tmdbKey, '');
  assert.equal(defaults().tmdbKey, '');
  // Stored, it is read back.
  const storage = memoryStorage();
  save(storage, current);
  assert.equal(load(storage).settings.tmdbKey, TMDB_KEY);
});

test('a display with a TMDB key and a list is configured; without either, or with the key of another type, it is not', () => {
  const tmdb = { ...defaults(), serverType: 'tmdb' };
  assert.equal(isConfigured(tmdb), false);
  assert.equal(isConfigured({ ...tmdb, tmdbKey: TMDB_KEY }), false, 'a key and no list');
  assert.equal(isConfigured({ ...tmdb, libraryKey: 'movie/popular' }), false, 'a list and no key');
  assert.equal(isConfigured({ ...tmdb, tmdbKey: TMDB_KEY, libraryKey: 'movie/popular' }), true);
  assert.equal(isConfigured({ ...tmdb, tmdbKey: TMDB_KEY, staticRatingKey: 'movie:603' }), true, 'a pin alone is enough, as for a server');
  assert.equal(isConfigured({ ...tmdb, tmdbKey: TMDB_KEY, libraryKey: 'movie/popular', plexToken: 't', serverUrl: 'http://s' }), true, 'the Plex fields are not read');
  assert.equal(isConfigured({ ...defaults(), tmdbKey: TMDB_KEY, libraryKey: '1' }), false, 'a Plex display needs its own token and address; the TMDB key does not stand in');
  assert.equal(isConfigured({ ...defaults(), plexToken: 't', serverUrl: 'http://s', libraryKey: '1' }), true);
});

test('TMDB cannot be one of several servers: an entry of type tmdb in `servers` is dropped, and a TMDB first server keeps no other server (D210 5)', () => {
  const extra = (type, id) => ({ id, type, url: `http://${id}.test:8096`, token: 't', userId: '', name: id });
  assert.equal(cleanServer(extra('tmdb', 'x')), null);
  assert.equal(cleanServer(extra(' tmdb ', 'x')), null, 'a padded type is the same type');
  assert.ok(cleanServer(extra('jellyfin', 'x')));
  const mixed = sanitize({ serverType: 'plex', serverUrl: 'http://p', plexToken: 't', serverId: 'p1', servers: [extra('tmdb', 'a'), extra('jellyfin', 'b')] });
  assert.deepEqual(mixed.servers.map((e) => e.id), ['b']);
  assert.equal(serverList(mixed).length, 2);
  const first = sanitize({ serverType: 'tmdb', tmdbKey: TMDB_KEY, libraryKey: 'movie/popular', serverId: 'old-plex-id', serverCarried: false, servers: [extra('jellyfin', 'b')] });
  assert.deepEqual([first.servers, first.serverId, first.serverCarried], [[], '', true]);
  assert.equal(serverList(first).length, 1);
  assert.equal(serverList(first)[0].type, 'tmdb');
});

test('an import that lists TMDB as an extra server says so, once; a file that asks nothing of the kind says nothing', () => {
  const entry = { id: 'x', type: 'tmdb', url: 'http://x.test', token: 't' };
  const asked = (settings) => tmdbDroppedByImport(JSON.stringify({ format: 'plex-poster-display/settings', version: 1, settings }));
  assert.match(asked({ serverType: 'plex', servers: [entry] }), /TMDB cannot be one of several servers/);
  assert.match(asked({ servers: [{ id: 'j', type: 'jellyfin', url: 'http://j' }, entry] }), /that entry/);
  assert.match(tmdbDroppedByImport({ servers: [entry] }), /that entry/, 'a bare object (a hand-written config.json) too');
  assert.match(asked({ serverType: 'tmdb', servers: [{ id: 'j', type: 'jellyfin', url: 'http://j' }] }), /other servers/);
  for (const quiet of [{}, { serverType: 'tmdb' }, { serverType: 'plex', servers: [] }, { servers: [{ id: 'j', type: 'jellyfin', url: 'http://j' }] }, { servers: 'x' }, { servers: [null, 5] }]) assert.equal(asked(quiet), '', JSON.stringify(quiet));
  for (const junk of ['{', 'null', '[]', '5', '']) assert.equal(tmdbDroppedByImport(junk), '', junk);
  // And the import itself drops it.
  const merged = fromImport({ serverType: 'plex', serverUrl: 'http://p', plexToken: 't', servers: [entry, { id: 'j', type: 'jellyfin', url: 'http://j', token: 'jt' }] }, defaults());
  assert.deepEqual(merged.servers.map((e) => e.type), ['jellyfin']);
});

test('a change between a media server and TMDB is a change of server type in every way a Save reads it', async () => {
  const plex = { ...defaults(), serverType: 'plex', serverUrl: 'http://p:32400', plexToken: 'pt', libraryKey: '1', serverId: 'pid' };
  const tmdb = { ...plex, serverType: 'tmdb', serverUrl: '', plexToken: '', tmdbKey: TMDB_KEY, libraryKey: 'movie/popular' };
  const never = async () => assert.fail('no server is asked who it is');
  const there = await settleServers(plex, sanitize(tmdb), never);
  assert.deepEqual([there.next.serverType, there.next.tmdbKey, there.removed, there.gone, there.promoted], ['tmdb', TMDB_KEY, [], [], false]);
  const back = await settleServers(sanitize(tmdb), sanitize({ ...tmdb, serverType: 'plex', serverUrl: 'http://p:32400', plexToken: 'pt2' }), never);
  assert.deepEqual([back.next.serverType, back.next.tmdbKey, back.removed, back.gone], ['plex', TMDB_KEY, [], []], 'the key is still there after the switch back');
});

test('D211 2: a file that makes TMDB the first server names the display\'s other servers it would leave out, and no secret', () => {
  const extra = (id, type, name = '') => ({ id, type, url: `http://${id}.test:8096`, token: `secret-${id}`, userId: '', name });
  const current = sanitize({ serverType: 'plex', serverUrl: 'http://p:32400', plexToken: 'plex-secret', serverId: 'p1', libraryKey: '1', servers: [extra('jf', 'jellyfin', 'Den Jellyfin'), extra('em', 'emby')] });
  const file = (settings) => JSON.stringify({ format: 'plex-poster-display/settings', version: 1, settings });
  const dropped = serversDroppedByTmdbImport(file({ serverType: 'tmdb', libraryKey: 'movie/popular' }), current);
  assert.deepEqual(dropped, [{ type: 'jellyfin', name: 'Den Jellyfin', url: 'http://jf.test:8096' }, { type: 'emby', name: '', url: 'http://em.test:8096' }], 'each, in order; an unnamed one carries its type for the words');
  assert.ok(!JSON.stringify(dropped).includes('secret'), 'no token, no key');
  assert.deepEqual(serversDroppedByTmdbImport({ serverType: 'tmdb' }, current).length, 2, 'a bare object (config.json) too');
  // A file that asks for no such thing drops none.
  for (const quiet of [{ serverType: 'plex', serverUrl: 'http://other:32400', plexToken: 't' }, { rotateSeconds: 60 }, { serverType: 'jellyfin', serverUrl: 'http://j:8096', plexToken: 't' }]) assert.deepEqual(serversDroppedByTmdbImport(file(quiet), current), [], JSON.stringify(quiet));
  assert.deepEqual(serversDroppedByTmdbImport(file({ serverType: 'tmdb' }), sanitize({ serverType: 'plex', serverUrl: 'http://p', plexToken: 't' })), [], 'a display with one server loses none');
  assert.deepEqual(serversDroppedByTmdbImport(file({ serverType: 'tmdb' }), sanitize({ serverType: 'tmdb', tmdbKey: 'k' })), []);
  for (const junk of ['{', 'null', '[]', '', '5']) assert.deepEqual(serversDroppedByTmdbImport(junk, current), [], junk);
  // The stored display is not touched by asking.
  assert.equal(current.servers.length, 2);
});

test('houses: the default is none, junk is none, a list survives save, load, export and import without a key (H6)', () => {
  assert.deepEqual(defaults().houses, []);
  assert.deepEqual(sanitize({ houses: 'Pixar' }).houses, []);
  assert.deepEqual(sanitize({ houses: [{ title: 'Pixar' }, { title: 'pixar' }, { key: 3 }] }).houses, [{ key: '', title: 'Pixar' }]);
  const chosen = { houses: [{ key: '', title: 'Pixar' }, { key: '41077', title: 'A24' }], tmdbKey: 'SECRET-TMDB-KEY-0123456789abcdef' };
  const storage = memoryStorage();
  save(storage, { ...defaults(), ...chosen });
  assert.deepEqual(load(storage).settings.houses, chosen.houses);
  const file = toExport({ ...defaults(), ...chosen });
  assert.deepEqual(file.settings.houses, chosen.houses, 'exported');
  assert.ok(!JSON.stringify(file).includes('SECRET-TMDB-KEY'), 'a key is never in the export');
  assert.deepEqual(fromImport(JSON.stringify(file), defaults()).houses, chosen.houses, 'imported');
});

test('houses: a hand-written 2.2 file that sets only libraryKey clears the house list with the rest of the selection', () => {
  const merged = fromImport(JSON.stringify({ libraryKey: '3' }), sanitize({ ...defaults(), houses: [{ key: '', title: 'Pixar' }] }));
  assert.deepEqual(merged.houses, []);
});

// ---- Poster art (artwork-sources, R-ART-1, D217) ----

test('posterArt and posterArtLanguage travel in an export and an import, and the key beside them stays a secret', () => {
  const s = { ...defaults(), posterArt: 'language', posterArtLanguage: 'fr', tmdbKey: TMDB_KEY };
  const file = toExport(s);
  assert.deepEqual([file.settings.posterArt, file.settings.posterArtLanguage, 'tmdbKey' in file.settings], ['language', 'fr', false]);
  const back = fromImport(JSON.stringify(file), defaults());
  assert.deepEqual([back.posterArt, back.posterArtLanguage], ['language', 'fr']);
  assert.equal(sanitize({ ...s, posterArt: 'weird' }).posterArt, 'source', 'an unknown choice is "As the source gives it": no TMDB request');
  assert.equal(defaults().posterArt, 'source');
});

// ---- Title as logo (clear-logo-title, R-ART-2, D221) ----

test('titleLogo is off by default, takes only a boolean, and travels in an export and an import', () => {
  assert.equal(defaults().titleLogo, false);
  assert.equal(sanitize({ titleLogo: true }).titleLogo, true);
  for (const bad of [1, 'yes', null, {}]) assert.equal(sanitize({ titleLogo: bad }).titleLogo, false, String(bad));
  const file = toExport({ ...defaults(), titleLogo: true });
  assert.equal(file.settings.titleLogo, true);
  assert.equal(fromImport(JSON.stringify(file), defaults()).titleLogo, true);
  assert.equal(fromImport(JSON.stringify(toExport(defaults())), { ...defaults(), titleLogo: true }).titleLogo, false, 'an export of the default turns it off again');
});

test('gapFill backdrop round-trips: saved, loaded, exported and imported; an old value of another name still falls back to none', () => {
  const storage = memoryStorage();
  save(storage, { ...defaults(), gapFill: 'backdrop' });
  assert.equal(load(storage).settings.gapFill, 'backdrop');
  const exported = toExport({ ...defaults(), gapFill: 'backdrop' });
  assert.equal(fromImport(JSON.stringify(exported)).gapFill, 'backdrop');
  assert.equal(sanitize({ gapFill: 'smart-crop' }).gapFill, 'none');
});

test('gapFill crop (Smart crop) round-trips: saved, loaded, exported and imported', () => {
  const storage = memoryStorage();
  save(storage, { ...defaults(), gapFill: 'crop' });
  assert.equal(load(storage).settings.gapFill, 'crop');
  const exported = toExport({ ...defaults(), gapFill: 'crop' });
  assert.equal(exported.settings.gapFill, 'crop');
  assert.equal(fromImport(JSON.stringify(exported)).gapFill, 'crop');
});

test('the first server address is cleaned on load as the others are', () => {
  const clean = 'http://jf:8096';
  for (const raw of ['http://jf:8096 /', 'http://jf:8096 / /', 'http://jf:8096/ ', ' http://jf:8096', 'http://jf:8096']) {
    const loaded = sanitize({ serverUrl: raw }).serverUrl;
    assert.equal(loaded, clean, `${JSON.stringify(raw)} loads cleaned`);
    assert.equal(loaded, addressOf(raw), 'as addressOf gives');
    assert.equal(loaded, cleanServer({ id: 'jf-1', type: 'jellyfin', url: raw }).url, 'as an extra server is stored');
    assert.equal(sanitize({ serverUrl: loaded }).serverUrl, loaded, 'loading it again changes nothing');
  }
  for (const raw of ['', undefined, null, 8096, {}, ['http://jf:8096']]) assert.equal(sanitize({ serverUrl: raw }).serverUrl, '', `${JSON.stringify(raw)} gives no address`);
});

// ---- the 2.6 settings (R-FRM, R-CAP, R-TRANS, R-DAY, R-QR) ----

const NEW_26 = {
  frameRotation: 'off',
  frameRotationFrames: [],
  captions: false,
  captionPlayer: false,
  comingSoonDays: 14,
  frameNowPlaying: '',
  frameComingSoon: '',
  infoCaption: 'none',
  transition: 'crossfade',
  transitionMix: ['crossfade', 'slide', 'push', 'zoom'],
  transitionEasing: 'ease',
  transitionDirection: 'left',
  onThisDay: 'off',
  showQr: false,
  qrInKiosk: false,
  qrAllowLan: false,
};

test('the 2.6 settings have their defaults and refuse what is out of range', () => {
  const d = defaults();
  for (const [key, value] of Object.entries(NEW_26)) assert.deepEqual(d[key], value, key);
  const one = (key, v) => sanitize({ [key]: v })[key];
  const choices = {
    frameRotation: ['off', 'daily', 'weekly'],
    infoCaption: ['none', 'tagline', 'cast', 'score'],
    transition: ['crossfade', 'cut', 'fadeblack', 'slide', 'push', 'zoom', 'random'],
    transitionEasing: ['ease', 'linear', 'ease-in', 'ease-out', 'ease-in-out'],
    transitionDirection: ['left', 'right', 'up', 'down'],
    onThisDay: ['off', 'all', 'round'],
    frameNowPlaying: ['', 'marquee', 'marquee-narrow', 'marquee-glow'],
    frameComingSoon: ['', 'marquee', 'marquee-narrow', 'marquee-glow'],
  };
  for (const [key, allowed] of Object.entries(choices)) {
    for (const v of allowed) assert.equal(one(key, v), v, `${key} ${v}`);
    for (const bad of ['wipe', 7, null, true]) assert.equal(one(key, bad), NEW_26[key], `${key} ${bad}`);
  }
  for (const key of ['captions', 'captionPlayer', 'showQr', 'qrInKiosk', 'qrAllowLan']) {
    assert.equal(one(key, true), true, key);
    assert.equal(one(key, 'true'), true, key);
    assert.equal(one(key, false), false, key);
    for (const bad of ['yes', 1, null]) assert.equal(one(key, bad), false, `${key} ${bad}`);
  }
  for (const good of [0, 1, 60, '30']) assert.equal(one('comingSoonDays', good), Number(good), `comingSoonDays ${good}`);
  for (const bad of [61, -1, 1.5, '61', '', 'x', true, null, NaN]) assert.equal(one('comingSoonDays', bad), 14, `comingSoonDays ${bad}`);
  for (const [key, ids] of [['frameRotationFrames', ['marquee', 'marquee-glow']], ['transitionMix', ['cut', 'fadeblack', 'zoom']]]) {
    assert.deepEqual(one(key, ids), ids, key);
    assert.deepEqual(one(key, []), [], key);
    for (const bad of ['marquee', 7, {}, null]) assert.deepEqual(one(key, bad), NEW_26[key], `${key} ${JSON.stringify(bad)}`);
  }
});

test('the 2.6 list settings lose unknown and repeated entries', () => {
  assert.deepEqual(sanitize({ transitionMix: ['slide', 'slide', 'random', 'x'] }).transitionMix, ['slide']);
  assert.deepEqual(sanitize({ frameRotationFrames: ['marquee', 'x'] }).frameRotationFrames, ['marquee']);
  assert.deepEqual(sanitize({ frameRotationFrames: ['x'] }).frameRotationFrames, []);
  assert.deepEqual(sanitize({ frameRotationFrames: ['marquee-glow', 'marquee', 'marquee-glow', 'none', 'custom', 7] }).frameRotationFrames, ['marquee-glow', 'marquee']);
  const list = sanitize({}).transitionMix;
  list.push('cut');
  assert.deepEqual(defaults().transitionMix, NEW_26.transitionMix, 'a caller cannot change the default list');
});

test('an unknown frame id for what is playing or coming becomes no change', () => {
  for (const key of ['frameNowPlaying', 'frameComingSoon']) {
    for (const bad of ['x', 'none', 'custom', 'Marquee']) assert.equal(sanitize({ [key]: bad })[key], '', `${key} ${bad}`);
  }
});

test('settings saved by 2.5 load with nothing changed but the new keys', () => {
  const was = defaults();
  for (const key of Object.keys(NEW_26)) delete was[key];
  Object.assign(was, { plexToken: 't', serverUrl: 'http://s', libraryKey: '1', libraryKeys: ['1'], libraryNames: ['Movies'], libraryName: 'Movies', rotateSeconds: 120, crossfadeMs: 2500, frameId: 'marquee-narrow' });
  was.profiles = sanitize({ profiles: [{ id: 'p1', name: 'Kids', maxContentRating: 'PG', frameId: 'marquee-glow', libraryKeys: ['1'], libraryNames: ['Movies'] }] }).profiles;
  assert.equal(was.profiles.length, 1);
  const storage = memoryStorage({ [STORAGE_KEY]: JSON.stringify(was) });
  const { settings } = load(storage);
  const { ...rest } = settings;
  for (const key of Object.keys(NEW_26)) {
    assert.deepEqual(rest[key], NEW_26[key], key);
    delete rest[key];
  }
  assert.deepEqual(rest, was);
  assert.equal(settings.profiles[0].frameId, 'marquee-glow');
});

// ---- seasons (R-SEAS-1) ----

const coll = (key) => ({ kind: 'collection', key, title: 'Spooky' });
const seasonOf = (id, extra) => ({ id, name: id, from: '10-01', to: '10-31', frameId: '', ...extra });

test('a season follows its server when that is moved or removed', async () => {
  const seasons = [seasonOf('mine', { source: coll('101') }), seasonOf('jf', { source: coll('@jf-id-1/7') }), seasonOf('jfframe', { source: coll('@jf-id-1/8'), frameId: 'gallery' }), seasonOf('jfprofile', { source: coll('@jf-id-1/9'), profile: 'p1' })];
  const prev = sanitize({ ...v240(), serverId: 'plex-id', libraryKeys: ['1'], libraryKey: '1', servers: [JF()], seasons });
  // Removed: its collection goes; a season left with nothing goes.
  const gone = withoutServers(prev, [serverList(prev)[1]]);
  assert.deepEqual(gone.seasons.map((s) => [s.id, s.source?.key, s.profile, s.frameId]), [['mine', '101', undefined, ''], ['jfframe', undefined, undefined, 'gallery'], ['jfprofile', undefined, 'p1', '']]);
  // The first server removed, with two servers: its bare collection goes, the promoted server's stays.
  const r = await settleServers(prev, afterRemovingFirst(prev, { libraryKeys: [], libraryKey: '' }), noRead);
  assert.deepEqual(withoutServers(r.next, r.removed).seasons.map((s) => s.id), ['jf', 'jfframe', 'jfprofile']);
  // More than one server before the Save: the first server is retyped to another, never signed in. Its collection goes, as a profile's keys do.
  const retype = await settleServers(prev, sanitize({ ...prev, serverUrl: 'http://elsewhere:32400' }), reader({ 'http://elsewhere:32400': 'other-id', [prev.serverUrl]: 'plex-id', [JF().url]: 'jf-id-1' }).read);
  assert.deepEqual(retype.next.seasons.map((s) => s.id), ['jf', 'jfframe', 'jfprofile']);
  const signed = await settleServers(prev, sanitize({ ...prev, serverUrl: 'http://elsewhere:32400', plexToken: 'new-token' }), reader({ 'http://elsewhere:32400': 'other-id', [prev.serverUrl]: 'plex-id', [JF().url]: 'jf-id-1' }).read);
  assert.deepEqual(signed.next.seasons.map((s) => s.id), ['jf', 'jfframe', 'jfprofile']);
  // One server whose collection moves along as its libraries do: the first server's address changes to another server while a second one is added.
  const single = sanitize({ ...v240(), libraryKeys: ['1'], libraryKey: '1', seasons: [seasonOf('mine', { source: coll('101') })] });
  const moved = await settleServers(single, sanitize({ ...single, serverUrl: 'http://moved:32400', plexToken: 'new-token', servers: [JF()] }), reader({ 'http://moved:32400': 'new-id', [single.serverUrl]: 'plex-id', [JF().url]: 'jf-id-1' }).read);
  assert.deepEqual([moved.next.libraryKeys, moved.next.seasons.map((x) => x.source.key)], [['@new-id/1'], ['@new-id/101']]);
  // While the reads of a Save run, a season keeps the collection it had (as a profile does); its profile and frame apply at once.
  const next = sanitize({ ...prev, serverUrl: 'http://elsewhere:32400', seasons: [seasonOf('mine', { source: coll('555'), profile: 'p9' }), seasonOf('new', { source: coll('556') }), seasonOf('newframe', { source: coll('557'), frameId: 'deco' })] });
  const early = sanitize(earlySettings(prev, next));
  assert.deepEqual(early.seasons.map((s) => [s.id, s.source?.key, s.profile, s.frameId]), [['mine', '101', 'p9', ''], ['newframe', undefined, undefined, 'deco']]);
});

test('an exported season is read back', () => {
  const seasons = [seasonOf('a', { source: coll('101') }), seasonOf('b', { profile: 'p1', frameId: 'gallery' }), seasonOf('c', { profile: 7 }), ...Array.from({ length: 7 }, (_, i) => seasonOf(`s${i}`, { frameId: 'neon' }))];
  const stored = sanitize({ seasons });
  assert.equal(stored.seasons.length, 10);
  assert.deepEqual(fromImport(JSON.stringify(toExport(stored)), defaults()).seasons, stored.seasons);
  const storage = memoryStorage();
  save(storage, stored);
  assert.deepEqual(load(storage).settings.seasons, stored.seasons);
  assert.equal(stored.seasons[2].profile, false);
  // A file without the key leaves the display's seasons as they are.
  assert.deepEqual(fromImport(JSON.stringify({ rotateSeconds: 60 }), stored).seasons, stored.seasons);
});
