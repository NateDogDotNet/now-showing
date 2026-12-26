// Decides which poster should be on screen. Has no DOM access so it can be unit-tested;
// main.js calls `decide()` on a timer and renders whatever it returns.

import { anyLimitSet, sanitizeSlots } from './limit-schedule.js';
import { occasionOf } from './on-this-day.js';
import { anyWindow, resolveSettings } from './profiles.js';
import { allows } from './ratings.js';
import { describeSelection, genreRequestValue, houseRequestValue, housesNarrowAList, libraryShares, memberId, narrows, posterAllowed, selectionKey, selectionOf } from './selection.js';
import { chooseTitle, cleanDays, cleanWeighting, createShownStore } from './weighting.js';

const POOL_TTL_MS = 30 * 60 * 1000;
const PARTIAL_POOL_TTL_MS = 60 * 1000; // a pool built without a library that failed is kept for a minute, then the full selection is asked for again (D111 item 3)
const HISTORY = 10;
const TURN_MS = 60 * 60 * 1000; // at most one turn an hour for the titles of today (R-DAY-1)
const RECHECK_BATCH = 100; // cached titles asked about per re-rating request (D37)
const RECHECK_REQUESTS = 3; // the poster cache holds at most 300 titles, so one pool load makes at most 3 requests
/** TMDB has no batch request: each cached title costs a lookup of its own, so a pass re-checks at most this many, the ones checked longest ago first (D211 3). */
export const TMDB_RECHECK_MAX = 20;

/** The display's own localStorage, or null where there is none (a unit test, a blocked browser). */
function defaultStorage() {
  try {
    return globalThis.window?.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * `cachedKeys()` lists the rating keys in the offline poster cache and `onRatings(posters)` receives their current
 * ratings (D37). For TMDB (D211 3) `cachedChecks()` is a Map of rating key to the time (ms) its rating was last read, a key with no time counting as
 * checked longest ago; a pass then asks for at most TMDB_RECHECK_MAX titles, the longest unchecked first, never on the one-minute retry of a partial pool (a retry within half an hour of the last re-rating: after that an ordinary pass re-rates, whatever the pool), and
 * `onRatings(posters, { checked })` says which keys were really asked about (a title left out keeps the rating it was stored with). Both are optional: without them nothing is re-checked. `onMembers(id, keys)` hears the rating keys a collection or
 * playlist listed when it is loaded online (R-SEL-1), for the offline cache. `storage` keeps when each title was last shown, for the
 * no-repeat window (R-SEL-2): without one the display's localStorage is used, and failing that the record lives in memory.
 */
/** The advice to tick fewer of what narrows the selection (D109 3, D110 4): genres, production houses and ratings in one phrase, or nothing when none is set. */
function tickFewer(sel) {
  const kinds = [sel.genres.length && 'genres', sel.houses.length && 'production houses', sel.ratings.length && 'ratings'].filter(Boolean);
  return kinds.length ? `tick fewer ${kinds.length > 1 ? `${kinds.slice(0, -1).join(', ')} or ${kinds[kinds.length - 1]}` : kinds[0]}` : '';
}

export function createEngine({ client, getSettings, now = () => Date.now(), random = Math.random, cachedKeys = () => [], cachedChecks = () => new Map(), onRatings = () => {}, onMembers = () => {}, storage = defaultStorage() }) {
  let current = null;
  let session = null; // the latest now-playing snapshot (what the last decide() saw), null when none
  let lastRotateAt = 0;
  let pool = [];
  let poolKey = '';
  let poolAt = 0;
  let poolPartial = false; // the pool is missing a library whose request failed
  let lastRecheckAt = -Infinity; // when a TMDB re-rating pass last had its ratings applied (D211 3, D212, D213): stamped in loadPool, not when the pass starts
  let partialNow = false; // set by fetchSelection while it builds the pool
  const recent = [];
  const shownStore = createShownStore({ storage });
  const turns = new Map(); // ratingKey -> { at, releaseDate }: a title of today's last turn (G1, G2)
  let ordinaryDraw = null; // the poster the last ordinary draw handed out, or null when that draw was made for today

  // The settings as decide() reads them: the resolver's (R-FILT-2, R-PROF-1). `maxContentRating` is the limit in force at this moment
  // and, while a slot names a profile, that profile's selection, weighting, window, now-playing rule and frame are laid over the
  // sheet's, so the pool key, the Plex request, the re-check, the permit test and the empty-card advice below all follow the
  // time-of-day slot, and none of them can read the base limit by mistake. `limitSet` says whether the base limit or any slot (or its
  // profile) sets a limit (the D37 re-check runs then, even in a slot that sets no limit, so the cache's ratings are fresh when a
  // stricter slot starts).
  const inForce = () => {
    const s = getSettings();
    return { ...resolveSettings(s, new Date(now())), limitSet: anyLimitSet(s) };
  };

  /**
   * The posters of the selection (R-SEL-1, D107). A collection or playlist replaces the libraries and takes no genre filter. Otherwise
   * every chosen library is asked for, the pool size split by title count (one library is asked for the whole size and no count). A rating
   * subset is asked for only as far as the limit in force allows, and none left means no request. Posters say where they came from, for
   * the offline cache.
   */
  async function fetchSelection(sel, s) {
    partialNow = false;
    const limit = s.maxContentRating;
    const base = { unwatchedOnly: s.unwatchedOnly, size: s.randomPoolSize };
    const ratings = sel.ratings.filter((r) => allows(limit, r));
    if (sel.ratings.length && !ratings.length) return []; // a subset the limit leaves empty asks for nothing, from a collection or playlist as from a library
    if (sel.source) {
      // The limit and the rating subset go with the request: the client drops what they reject before it cuts the list.
      const opts = { ...base };
      if (limit) opts.maxContentRating = limit;
      if (sel.ratings.length) opts.ratings = ratings;
      const posters = await client.sourceItems({ kind: sel.source.kind, key: sel.source.key }, opts);
      if (posters.listed) onMembers(memberId(sel.source), posters.listed); // the whole listing, for the cache to drop what left it
      return posters.map((p) => ({ ...p, members: [memberId(sel.source)] }));
    }
    const keys = sel.libraries.map((l) => l.key);
    const sizes = keys.length === 1 ? [base.size] : libraryShares(base.size, await Promise.all(keys.map((k) => client.libraryCount(k))));
    const settled = await Promise.allSettled(
      keys.map(async (libraryKey, i) => {
        if (sizes[i] < 1) return [];
        const request = { libraryKey, unwatchedOnly: base.unwatchedOnly, size: sizes[i], maxContentRating: limit };
        if (sel.genres.length) {
          request.genres = sel.genres.map(genreRequestValue);
          request.genreTitles = sel.genres.map((g) => g.title); // several servers: each looks the titles up in its own genre list (a key means nothing to another server)
        }
        if (sel.houses.length) request.houses = sel.houses.map(houseRequestValue); // a server's studio names, or TMDB company ids: the client asks for them, the check below is on each poster's own
        if (sel.ratings.length) request.ratings = ratings;
        const loaded = await client.pool(request);
        if (loaded.partial) partialNow = true; // an adapter that built the pool without some of what it asked for (TMDB: a certification lookup failed) says so, and the pool is asked for again soon (D210 2)
        return loaded.map((p) => ({ ...p, libraryKey }));
      }),
    );
    // One library failing leaves the pool to the others (D110 item 3). When the ones that answered gave nothing, that is a connection
    // problem too, not an empty selection to loosen (D112 item 1): the first rejection is reported, as when every library fails.
    const failed = settled.find((r) => r.status === 'rejected');
    const posters = settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
    if (failed && !posters.length) {
      // With several servers every one that failed is named, not only the first library's: the messages of each (they name their server) are joined.
      // Servers are told in the order of the server list (serverSlot), not the order their libraries were chosen in.
      const reasons = settled.filter((r) => r.status === 'rejected').map((r) => r.reason).sort((a, b) => (a?.serverSlot ?? 0) - (b?.serverSlot ?? 0));
      const messages = [...new Set(reasons.map((e) => e?.serverMessage ?? e?.message).filter(Boolean))]; // a several-server source gives the message with its server named (serverMessage), as the Settings line says it
      const severalServers = new Set(reasons.map((e) => e?.serverSlot)).size > 1; // then a sentence shared by two keeps its name in front
      if (client.multi && (messages.length > 1 || severalServers)) throw Object.assign(new Error(messages.join(' ')), { kind: failed.reason?.kind, ...(failed.reason?.status ? { status: failed.reason.status } : {}) });
      throw failed.reason;
    }
    partialNow = partialNow || Boolean(failed);
    return posters;
  }

  /** Does the server have a movie library the selection does not tick? A failed or missing answer says no: the advice is only given when it could help. */
  async function hasUntickedLibrary(sel) {
    try {
      const libs = await client.libraries?.();
      return Array.isArray(libs) && libs.some((l) => l.type === 'movie' && !sel.libraries.some((c) => c.key === l.key));
    } catch {
      return false;
    }
  }

  async function loadPool(s, sel) {
    const key = `${selectionKey(sel)}|${s.unwatchedOnly}|${s.randomPoolSize}|${s.maxContentRating}`;
    // The pool is asked for again because it was built partial a minute ago, not because it grew old, and TMDB re-rated cached titles within the last
    // POOL_TTL_MS: that retry does not re-rate them again (D211 3). The time of the last re-rating counts, not the pool's age, so a run of partial pools
    // (every build partial, a minute apart) cannot keep the re-rating from ever running: half an hour after the last one an ordinary pass re-rates.
    const retry = poolPartial && key === poolKey && now() - lastRecheckAt < POOL_TTL_MS;
    if (pool.length && key === poolKey && now() - poolAt < (poolPartial ? PARTIAL_POOL_TTL_MS : POOL_TTL_MS)) return pool;
    // The re-check (D37) is fetched alongside the pool request, not after it (D80). Plex is asked only for allowed
    // ratings (`client.pool` passes the limit); the local gate is `permitted()` at pick time, and nothing filters the
    // returned list here before `pool = loaded`. A pool failure rejects the load and applies nothing: with the server
    // unreachable every batch would fail too, and reporting them all unrated would empty the offline cache the caller
    // falls back to.
    // Once the pool request has failed, this load's re-check sends no further batch (D135 3): its results would be discarded.
    const load = { poolFailed: false };
    const [loaded, ratings] = await Promise.all([
      fetchSelection(sel, s).catch((err) => {
        load.poolFailed = true;
        throw err;
      }),
      s.limitSet ? fetchCachedRatings(load, { tmdb: s.serverType === 'tmdb', retry }) : null,
    ]);
    if (ratings) {
      // D212, D213: the TMDB re-rating time is stamped here, where the ratings are applied. A pass whose pool request failed applied nothing (the load threw above)
      // and must not start the half hour, or the next load, a retry of the partial pool, would not re-rate (D211 3).
      if (ratings.checked) lastRecheckAt = now();
      if (ratings.checked) onRatings(ratings, { checked: ratings.checked });
      else onRatings(ratings);
    }
    pool = loaded;
    poolKey = key;
    poolAt = now();
    poolPartial = partialNow;
    return pool;
  }

  /**
   * While a household limit is set, every online pool load re-fetches ALL the cached titles' ratings (D37): a title
   * re-rated upward since it was cached must not come back from the offline cache. The keys go in batches of
   * RECHECK_BATCH (`GET /library/metadata/<k1>,<k2>,...`), at most RECHECK_REQUESTS requests. A title the response
   * does not return, a batch that fails, and any key not asked about at all are stored as unrated, which the offline
   * fallback skips under a limit (fails closed). A title merely absent from the random pool says nothing about its rating.
   * `load.poolFailed` is set when this load's pool request fails: the loop then stops sending batches.
   * Returns the list for onRatings, or null when there is nothing cached.
   */
  async function fetchCachedRatings(load, { tmdb = false, retry = false } = {}) {
    let keys = cachedKeys();
    if (!keys.length) return null;
    if (tmdb) {
      // D211 3: not on the one-minute retry of a partial pool, and otherwise the titles checked longest ago, at most TMDB_RECHECK_MAX. A title left out is not
      // reported, so the cache keeps the rating it was stored with. The sort is stable: titles with equal (or no) times keep the cache's order.
      if (retry) return null;
      const checks = cachedChecks();
      const at = (k) => (Number.isFinite(checks.get(k)) ? checks.get(k) : -Infinity);
      keys = [...keys].sort((a, b) => (at(a) < at(b) ? -1 : at(a) > at(b) ? 1 : 0)).slice(0, TMDB_RECHECK_MAX);
    }
    const byKey = new Map();
    for (let n = 0; n < RECHECK_REQUESTS && n * RECHECK_BATCH < keys.length; n++) {
      if (load.poolFailed) break;
      try {
        for (const p of await client.items(keys.slice(n * RECHECK_BATCH, (n + 1) * RECHECK_BATCH))) byKey.set(p.ratingKey, p);
      } catch {
        // nothing in this batch is confirmed: its keys are stored as unrated below
      }
    }
    const list = keys.map((k) => byKey.get(k) ?? { ratingKey: k, contentRating: '' });
    return tmdb ? Object.assign(list, { checked: new Set(byKey.keys()) }) : list; // only a title whose rating was read counts as checked
  }

  /** The sessions to look at: those already in hand, else a fetch. A refused call (401/403) means nothing is playing (K18). */
  async function sessionList(sessions, sessionsError) {
    if (sessions !== undefined) return sessions;
    try {
      if (sessionsError) throw sessionsError; // the caller's poll already failed this tick: no second request (C8M1)
      return await client.sessions();
    } catch (err) {
      if (err?.kind === 'auth') return [];
      throw err;
    }
  }

  // The one place the limit is enforced for server-supplied posters: random picks and now-playing both
  // go through it, whatever Plex returned. (A pinned poster is exempt and never does.)
  const permitted = (s, poster) => allows(s.maxContentRating, poster.contentRating);
  // A random pick also has to be in the selection's rating subset and genre set, read from the poster's own fields (D107 ruling 6).
  const pickable = (s, sel, poster) => posterAllowed(sel, s.maxContentRating, poster);

  /**
   * One poster from the permitted pool. With weighting off and no window it is the draw the engine always made, with the last 10 shown
   * avoided. Otherwise (R-SEL-2, D113) the last-10 rule gives way: the draw is weighted over the pool minus the poster on screen and
   * minus the titles inside the no-repeat window.
   */
  function pickRandom(items, s) {
    const mode = cleanWeighting(s.weighting);
    const days = cleanDays(s.noRepeatDays);
    if (days === 0 && !anyWindow(getSettings())) shownStore.clear(); // no window anywhere keeps no record (D115 4); one profile's 0 clears nothing (D120 5)
    if (mode === 'off' && days === 0) return pickAvoidingRecent(items);
    const others = items.filter((p) => p.ratingKey !== current?.ratingKey);
    return chooseTitle(others.length ? others : items, { mode, days, shownAt: days > 0 ? shownStore.windowed(days, now()) : new Map(), now: now(), random });
  }

  function pickAvoidingRecent(items) {
    const fresh = items.filter((p) => !recent.includes(p.ratingKey) && p.ratingKey !== current?.ratingKey);
    const from = fresh.length ? fresh : items.filter((p) => p.ratingKey !== current?.ratingKey);
    const list = from.length ? from : items;
    return list[Math.floor(random() * list.length)] || null;
  }

  /**
   * The title of today whose turn it is (G1), or null when the ordinary draw is due: a title of today had a turn in the last hour, or none
   * is off the screen (G4). `items` is the filtered pool (G5); the no-repeat window and the last 10 are not asked (G3). The one whose turn
   * was longest ago, never being longest; among equals a round one first, then by chance.
   */
  function drawToday(items, mode, date) {
    if ([...turns.values()].some((turn) => now() - turn.at < TURN_MS && occasionOf(turn, date, mode))) return null;
    const todays = items
      .filter((p) => p.ratingKey !== current?.ratingKey)
      .map((p) => ({ p, occasion: occasionOf(p, date, mode), at: turns.get(p.ratingKey)?.at ?? -Infinity }))
      .filter((t) => t.occasion);
    if (!todays.length) return null;
    const longest = Math.min(...todays.map((t) => t.at));
    const equals = todays.filter((t) => t.at === longest);
    const rounds = equals.filter((t) => t.occasion.round);
    const from = rounds.length ? rounds : equals;
    return from[Math.floor(random() * from.length)].p;
  }

  /** Notes a turn when the title has an occasion on `date`. */
  function noteTurn(title, date, mode) {
    if (occasionOf(title, date, mode)) turns.set(title.ratingKey, { at: now(), releaseDate: title.releaseDate });
  }

  return {
    get current() {
      return current;
    },

    /**
     * The now-playing session seen by the latest decide(), as a poster descriptor with `viewOffset`, `duration`,
     * `playerTitle` and `paused`; null when nothing is playing, `showNowPlaying` is off, or the limit hides it.
     * Updated even when decide() returns null because the poster is unchanged.
     */
    get session() {
      return session;
    },

    /** Records what is actually displayed (including cached fallbacks). */
    shown(poster) {
      current = { ...poster, shownAt: now() };
      // A title of today that the ordinary draw picked has had its turn only now that it is shown (D259 1). Only that very object counts: a draw
      // made for today keeps the time it was handed out, and a pin, something playing or a cached poster is no turn (G6).
      if (poster === ordinaryDraw) noteTurn(poster, new Date(now()), inForce().onThisDay);
      if (poster.source === 'random' || poster.source === 'cache') {
        lastRotateAt = now();
        recent.unshift(poster.ratingKey);
        recent.length = Math.min(recent.length, HISTORY);
        const days = cleanDays(inForce().noRepeatDays);
        if (days > 0) shownStore.record(poster.ratingKey, now(), days); // a poster from the offline cache counts too
        else if (!anyWindow(getSettings())) shownStore.clear();
      }
    },

    invalidate() {
      pool = [];
      poolKey = '';
    },

    /** Forgets every title shown. A Save with the no-repeat window at 0 calls it, so raising the window later starts empty (D116 2). */
    clearShown() {
      shownStore.clear();
    },

    /**
     * The session that counts as playback (honours `username` and `includeEpisodes`, even when
     * `showNowPlaying` is off), or null. Fetches no art and records nothing as shown; sleep mode
     * uses it to watch for playback while the screen is black. Throws SourceError like `decide()`.
     * Pass the `/status/sessions` result already in hand to avoid a second request.
     */
    async playing(sessions) {
      return client.nowPlaying(sessions ?? (await client.sessions()), getSettings());
    },

    /**
     * Returns `{ poster, reason }` when the display should change, or null to keep the
     * current poster. Throws SourceError on connection problems. `sessions` is a `/status/sessions`
     * result the caller already fetched this tick (one request per tick); omitted, it is fetched here.
     * `sessionsError` is the error of the caller's own failed sessions request this tick: it is not asked for again.
     */
    async decide({ force = false, sessions, sessionsError } = {}) {
      const s = inForce();

      // Now playing wins over everything; a pinned poster replaces random rotation.
      session = null;
      if (s.showNowPlaying) {
        let np = client.nowPlaying(await sessionList(sessions, sessionsError), s);
        if (np && s.limitNowPlaying !== false && !permitted(s, np)) np = null; // above the limit or unrated: nothing is playing
        session = np;
        if (np) {
          if (!force && current?.source === 'now-playing' && current.ratingKey === np.ratingKey) return null;
          return { poster: np, reason: np.user ? `now playing for ${np.user}` : 'now playing' };
        }
      }

      if (s.staticRatingKey) {
        if (!force && current?.ratingKey === s.staticRatingKey && current.source !== 'cache') return null;
        try {
          return { poster: await client.item(s.staticRatingKey), reason: 'static poster' };
        } catch (err) {
          // With several servers a pin names one of them. A server that is gone, or an id it no longer holds, ends the pin: the error says
          // so and the display unpins; the id is never looked up on another server (D122 1, D156 2).
          if (client.multi && err?.kind === 'http' && err.status === 404) err.pinGone = true;
          throw err;
        }
      }

      const sel = selectionOf(s);
      if (!sel.libraries.length && !sel.source) {
        // A profile in force that chooses nothing is said, not left blank (D120 3); the household's own empty selection is as it was.
        if (s.profileName) throw Object.assign(new Error(`The profile \u201c${s.profileName}\u201d has no library or collection chosen. Edit it in Settings.`), { kind: 'empty' });
        return null;
      }
      const playbackEnded = current?.source === 'now-playing';
      const due = now() - lastRotateAt >= s.rotateSeconds * 1000;
      if (!force && !playbackEnded && !due && current) return null;

      const items = (await loadPool(s, sel)).filter((p) => pickable(s, sel, p));
      const date = new Date(now());
      const today = drawToday(items, s.onThisDay, date);
      const next = today ?? pickRandom(items, s);
      // A draw made for today is a turn as the title is handed out: one that fails or is refused was its turn all the same (G9).
      if (today) noteTurn(today, date, s.onThisDay);
      ordinaryDraw = today ? null : next;
      if (!next) {
        // Each piece of advice is given only when it could help: "unwatched only" must be on, a limit must be set (K54).
        // While the selection narrows, the advice also says how to widen it, in the same one sentence (D109 item 3, D110 item 4): "add a
        // library" only when the server has a movie library that is not ticked.
        // A TMDB household has no libraries and no watched state: it is told neither "add a library" nor "unwatched only", and the list is a list (R-TMDB-1).
        const tmdb = s.serverType === 'tmdb';
        const widen = !narrows(sel)
          ? []
          : sel.source
            ? [`use the libraries instead of the ${sel.source.kind}`, sel.ratings.length && 'tick fewer ratings']
            : [!tmdb && (await hasUntickedLibrary(sel)) && 'add a library', tickFewer(sel), housesNarrowAList(sel, s.serverType) && `choose Discover to find every title from ${sel.houses.length === 1 ? 'that house' : 'those houses'}`]; // D216: a list is only narrowed by the houses
        const advice = [s.unwatchedOnly && !tmdb && 'try turning off "unwatched only"', s.maxContentRating && (sanitizeSlots(s.limitSlots).length ? 'raise the limit or change the time slots' : 'raise the limit'), ...widen].filter(Boolean).join(' or ');
        const where = `${s.maxContentRating ? ` at or below ${s.maxContentRating}` : ''}${advice ? ` (${advice})` : ''}`;
        throw Object.assign(new Error(`No posters found in ${narrows(sel) ? describeSelection(sel) : tmdb ? 'that list' : 'that library'}${where}.`), { kind: 'empty' });
      }
      return { poster: next, reason: playbackEnded ? 'playback ended' : force ? 'manual refresh' : 'rotation' };
    },
  };
}
