// The source-adapter interface (D134): the engine, the display, Settings and the first-run card talk to a media server
// only through the object `createSource(settings)` returns, and never import an adapter module themselves. Plex is the
// first adapter, Jellyfin the second and Emby the third; `serverType` in the settings picks it ('plex', 'jellyfin', 'emby' or 'tmdb', and Plex when the setting is absent).
// TMDB (js/sources/tmdb.js, R-TMDB-1) is the fourth: a source for a household with no media server. It is built from `settings.tmdbKey` alone (no address and
// no sign-in code), its "libraries" are the TMDB lists and Discover choices, its poster `ratingKey` is `movie:<id>` or `tv:<id>`, and nothing is ever playing
// (`sessions()` is `[]`, `nowPlaying()` is null). It is never one of several servers: `createSources` builds no member for it (D210 5).
//
// What an adapter object holds (every member below, and nothing else). Items keep their server's own ids: a poster's
// `ratingKey` is the server's id, stored as it is (the offline cache, the pinned poster and the no-repeat history key on it).
//   label                                 the server's name, or its type when it has none ("Plex"); the screens read the same word from
//                                         signInFlow(settings).label, because an unconfigured display has no adapter yet
//   identity()                            { name, version, machineIdentifier }; succeeds only when the URL and sign-in are good
//   publicIdentity()                      the same, read WITHOUT the token (D157 3, D160 1): Plex's `GET /identity`, Jellyfin's and Emby's
//                                         public `System/Info/Public`. `machineIdentifier` is the server's own id. It proves nothing about
//                                         the token (and Plex's reply holds no name, so `name` is ''): it says only who answers at an address.
//   libraries()                           [{ key, title, type }]; Settings offers only the libraries whose `type` is 'movie' (and keeps a
//                                         ticked 'show' one). The Plex adapter passes Plex's own types through; the Jellyfin adapter maps
//                                         its CollectionType `movies` to 'movie' and `tvshows` to 'show'
//   libraryCount(key)                     how many items a library holds, or null; never throws
//   sessions()                            what is playing now, in the adapter's own shape; only nowPlaying() reads it
//   pool({ libraryKey, unwatchedOnly, size, maxContentRating, genres, houses, ratings })   posters for the random pool; `houses` are studio names (a server) or company ids (TMDB), OR
//   sourceItems({ kind, key }, opts)      the posters of one collection or playlist; the list has `.listed`, every id the reply held
//   genres(libraryKey)                    [{ key, title }]: the genres only
//   houses(libraryKey, { query })         [{ key, title }]: production houses (Run 13). A server: the studios of the library (`key` ''; `query` unused). TMDB: the
//                                         companies whose name matches `query` (`key` the company id, `country` the origin country when TMDB names one)
//   collections(libraryKey)               [{ key, title, smart }]
//   playlists()                           [{ key, title }]
//   item(id)                              one poster, or an error of kind 'http' when it is gone
//   items(ids)                            several posters in one request; ids the server does not return are absent
//   imageUrl(thumb, { width, height, backdrop })   the address of a resized poster image; with `backdrop: true`, `thumb` is a poster's `backdrop` and the image is its background art
//   titleLink(poster, { allowLan })       a promise of the address of the title's page, or null (R-QR-1); never throws, and never holds a token or a key.
//                                         Only with `allowLan` may it hold the server's own address, and on Jellyfin and Emby never for a cached poster. An episode links its series and never itself.
//                                         `titleLink.gave(poster, { allowLan })` (not on TMDB): may this client be asked for this poster (D252)
//                                         `titleLink.wantsIdent(poster)` (Plex): the link needs the server's identifier, read from the server, so a null one may come later
//   nowPlaying(sessions, settings)        the poster of the playing session that counts (settings.username, .includeEpisodes), or null;
//                                         it also carries viewOffset, playerTitle, playerState and paused (ms, text, text, boolean)
//
// The poster object an adapter returns (the fields the engine, the display and the offline cache read):
//   ratingKey      the server's id for the title, as a string; an episode carries its series' id
//   title, year    text; year is '' when unknown; an episode carries its series' title and year
//   thumb          what imageUrl() takes
//   backdrop       what imageUrl() takes with `backdrop: true`: the title's background art (an episode's series'); left off when the server names none (R-FILL-3, D232)
//   source         'random', 'static' or 'now-playing' (js/poster-cache.js sets 'cache' on a poster drawn from the offline cache)
//   user           who is playing it, '' when not a session
//   contentRating  the item's own rating as text, '' when unrated; the household limit reads it (D5, D75)
//   seriesRating   an episode's series rating, kept apart for the offline cache only (D73); episodeRating: true says
//                  contentRating is the episode's own and the cache must not store it under the series' key
//   duration       ms, 0 when unknown
//   summary        text trimmed to the shared length limit (SUMMARY_MAX in js/fill.js), '' when none
//   genres         the item's own genre titles (a genre selection is checked against them); left off when none
//   studios        a server's studio names for the title, usually one (a production-house selection is checked against them); left off when none
//   companyIds     TMDB production company ids (text): every TMDB title's details read names its companies (D215 1), so a pool title or a pinned title carries them; left off when TMDB lists none
//   viewCount, audienceRating, rating    what weighting reads (R-SEL-2); left off when the server sent nothing usable
//   tmdbId, tmdbType  the title's TMDB id (digits, as text) and 'movie' or 'tv', only when the server's metadata names exactly one; an episode has none
//   itemType       'movie', 'show' or 'episode'; left off for any other type (not `kind`, which Play now reads)
//   releaseDate, addedAt, tagline, cast, criticScore   the title's own, in the forms titleFields() (js/poster-cache.js) keeps: `YYYY-MM-DD`, ms, text of at most
//                  200 characters, 1 to 3 names, 1 to 100. Each is left off when the server sends nothing usable, and an episode carries none of them
//   seriesKey      an episode's series by the server's own id, never scoped and never the episode's own id
//   seriesTmdbId, seriesCriticScore, seriesAudienceRating   an episode's series (Jellyfin and Emby, from the series item `sessions()` reads; never Plex)
// js/main.js adds `serverIdent` (the Plex server's own identifier) to a Plex poster while `showQr` is on (C12).
// The engine adds `libraryKey` and `members` to the pool posters it draws; the adapter does not.
// A server-side rating filter in pool() or sourceItems() is an optimisation only: the engine checks every poster against
// the household limit itself (D5), whatever an adapter returns.
//
// Signing in is per server type, and needs no connection: signInFlow(settings) returns the flow of the settings' server type. The
// Plex flow is { label, createPin, checkPin, discoverServers, firstReachable, words }: a code the user approves at plex.tv/link,
// the servers on the account with their connections, the first connection that answers, and the exact sentences the sign-in
// screens show (words.asking, ranOut, unreachable, couldNotGet(message), httpsBlocked). The Jellyfin flow has the same members,
// bound to the address in `settings.serverUrl` (`needsAddress: true`, and `serverUrl` itself): the code is a Quick Connect code, checkPin gives the access
// token once the code is approved (and throws an error with `expired: true` when the server no longer knows the code), and it adds
// quickConnectEnabled(clientId) and signInWithPassword(clientId, user, password) -> { token, userId }. The Jellyfin flow's screens
// say "Quick Connect is off" when it is; a flow with no code at all adds words.passwordOnly in its place. The Emby flow (Emby has no Quick Connect) is
// { label, needsAddress, serverUrl, quickConnectEnabled (always false), signInWithPassword, discoverServers, firstReachable, words }:
// it has no createPin or checkPin. It is built with `settings.serverUserId` (the id the sign-in returned), which firstReachable's libraries request needs (Emby lists libraries at Users/{UserId}/Views).
//
// Errors an adapter throws are SourceErrors (js/sources/errors.js) whose `kind` is one of KINDS; createSource itself adds 'config'.
// What a kind leads to on screen (js/main.js): 'auth' is an answer, not an outage: with no poster on screen the empty card says what
// is wrong and offers "Sign in again"; with one on screen the card stays away, and only a refresh somebody asked for shows a toast with the button. Every other kind counts as the server not
// answering: the status pill reads "Can't reach <the server's name, or its type when it has none>" (or "Offline" when the browser is offline) and cached posters rotate; 'network' and 'timeout' also offer Diagnostics and "Test connection"; 'http', 'parse' and 'config' offer no button.
// The kind 'empty' is not a SourceError kind: the engine raises it itself when nothing can be drawn.
// Play now (R-PLAY-1, D191, D192 4) is the Plex adapter's alone (PLEX_ONLY_MEMBERS below, ordinary members of it); Jellyfin and Emby have none of them, and the
// source over several servers routes them by the poster's id and throws an error of kind 'config' for a poster of one of them:
//   savedPosition({ id, key })            the saved position of one item in ms, 0 when it has none; `key` is the item's own key, `id` the poster's `ratingKey` (which says which server)
//   machineIdentifier({ id, spare })      the poster's own server's identifier, read before the last check of a send, because the play command carries it;
//                                         with `spare` (a poster's own field) an identifier already read answers, without a request
//   play({ id, key, offset, target, machineIdentifier })   asks the poster's own server to play the item on the player whose client identifier is `target`, starting at `offset` ms
// A poster of a Plex server also carries `kind` ('movie', 'episode', ...) and `playKey` (the item's own key; an episode's `ratingKey` is its series'), left off when the server sent no type.
// Players are not an adapter member: `readPlayers(settings, { clientId })` below reads the Plex players of the household from plex.tv and from each Plex server's own client list (D199; Settings, Allowed devices).

import { KINDS, SourceError } from './errors.js';
import { createEmbyClient, embySignIn } from './emby.js';
import { createJellyfinClient, jellyfinSignIn } from './jellyfin.js';
import { createPlexClient, discoverPlayers, discoverServerPlayers, plexSignIn } from './plex.js';
import { createTmdbClient, tmdbSignIn } from './tmdb.js';
import { belongsTo, cleanServerId, keyFor, splitKey } from '../selection.js';
import { serverList } from '../settings.js';

export { KINDS, SourceError };
export { DEFAULT_LIBRARY, discoverKey, sourceOf, validYear } from './tmdb.js'; // what the Settings sheet needs to write a TMDB choice as a library key (it imports no adapter itself)

/** The members every adapter object has, in the order the list above gives them. */
export const SOURCE_MEMBERS = [
  'label', 'identity', 'publicIdentity', 'libraries', 'libraryCount', 'sessions', 'pool', 'sourceItems', 'genres', 'houses', 'collections', 'playlists', 'item', 'items', 'imageUrl', 'nowPlaying', 'titleLink',
];

/** The members only the Plex adapter has (Play now); every adapter has SOURCE_MEMBERS, the Plex adapter and the source over several servers have these too. */
export const PLEX_ONLY_MEMBERS = ['savedPosition', 'machineIdentifier', 'play'];

/** The server type a settings object names: 'plex' when it names none (a 2.3.1 object). */
export const serverTypeOf = (settings) => settings?.serverType || 'plex';

const unknownType = (type) => new SourceError(`Unknown server type "${type}".`, { kind: 'config' });

/**
 * An adapter's error as the household is told it: the type's word in its own message ("Plex") becomes the server's name, which is text and
 * never a replacement pattern. `ownMessage` keeps the adapter's words, so an error passed through twice says the same.
 */
function callBy(error, label, name) {
  if (error && typeof error === 'object') {
    error.ownMessage ??= String(error.message);
    error.message = error.ownMessage.replace(label, () => name);
  }
  return error;
}

/** The members whose failures reach the empty card and the notice. Settings' Test connection uses others and keeps its own words. */
const TOLD_MEMBERS = ['sessions', 'pool', 'sourceItems', 'item'];

const calledByName = (source, name) => ({
  ...source,
  ...Object.fromEntries(
    TOLD_MEMBERS.map((member) => [
      member,
      async (...args) => {
        try {
          return await source[member](...args);
        } catch (error) {
          throw callBy(error, source.label, name);
        }
      },
    ]),
  ),
});

/**
 * The adapter for the settings' `serverType`, built from the connection settings (`serverUrl`, and `plexToken`, which holds the access
 * token of either server type). `clientId` names this display to the server and `version` is the app's version (the Jellyfin header
 * carries it); `fetchImpl` stands in for fetch in tests. An unknown type throws a SourceError of kind 'config'. A server with a stored
 * name is called by it where a failure is told (D242 5); TMDB has none.
 */
export function createSource(settings, options = {}) {
  const source = adapterFor(settings, options);
  const name = serverTypeOf(settings) === 'tmdb' ? '' : settings?.serverName;
  return name ? calledByName(source, name) : source;
}

function adapterFor(settings, { clientId, fetchImpl, version }) {
  const type = serverTypeOf(settings);
  if (type === 'plex') return createPlexClient({ serverUrl: settings?.serverUrl, token: settings?.plexToken, clientId, fetchImpl });
  if (type === 'jellyfin') return createJellyfinClient({ serverUrl: settings?.serverUrl, token: settings?.plexToken, clientId, version, fetchImpl });
  if (type === 'emby') return createEmbyClient({ serverUrl: settings?.serverUrl, token: settings?.plexToken, clientId, version, userId: settings?.serverUserId, fetchImpl });
  if (type === 'tmdb') return createTmdbClient({ key: settings?.tmdbKey, fetchImpl });
  throw unknownType(type);
}

/**
 * How a person signs in to the settings' server type. The Plex flow is `{ label, createPin, checkPin, discoverServers, firstReachable, words }`;
 * the Jellyfin flow adds `needsAddress`, `serverUrl`, `quickConnectEnabled` and `signInWithPassword`; the Emby flow is `{ label, needsAddress,
 * serverUrl, quickConnectEnabled, signInWithPassword, discoverServers, firstReachable, words }` (no `createPin` or `checkPin`). It needs no connection, so the empty card and the Settings sheet use it before anything is configured.
 */
export function signInFlow(settings, { fetchImpl, version } = {}) {
  const type = serverTypeOf(settings);
  if (type === 'plex') return plexSignIn;
  if (type === 'jellyfin') return jellyfinSignIn({ serverUrl: settings?.serverUrl || '', fetchImpl, version });
  if (type === 'emby') return embySignIn({ serverUrl: settings?.serverUrl || '', fetchImpl, version, userId: settings?.serverUserId || '' });
  if (type === 'tmdb') return tmdbSignIn;
  throw unknownType(type);
}

/**
 * The Plex players of the household (R-PLAY-1, D181 4, D186 3, D187 2): one plex.tv read per different Plex token among the household's servers
 * (`serverList(settings)`), each player once by client identifier (present when any account says so), as `{ accounts, players }`; `accounts`
 * is how many tokens were read, and none means no Plex server is signed in. Jellyfin and Emby servers hold no players and cost no request.
 * The reads go to plex.tv only, with this display's `clientId`. It rejects (a SourceError) when any account's read fails, so a household
 * is never shown a list that is missing an account; the error's `failed` says which: `[{ kind, slots }]`, one entry per account that could not be
 * read, `kind` the SourceError kind (an HTTP 5xx answer is 'server') and `slots` the places in `serverList(settings)` of the servers that account signs in.
 *
 * Each Plex server of the household is also asked for the players it lists itself (D199: `GET /clients`, one request per different address and
 * token, to the server's own address with its own sign-in). A player a server lists is present, whatever plex.tv says of it, and one plex.tv does
 * not list is added. These reads only add: a server that does not answer, refuses or answers with something else adds nothing and fails nothing,
 * so the list is then plex.tv's alone, and a failed plex.tv read still rejects whatever the servers said.
 */
/** What happened to one account's read, in the three-and-one ways a household is told (D188 2, D189 3): a server error (HTTP 5xx) is its own kind, 'server'. */
const kindOf = (error) => (error?.kind === 'http' && error.status >= 500 ? 'server' : error?.kind || 'network');

export async function readPlayers(settings, { clientId, fetchImpl } = {}) {
  const servers = serverList(settings);
  const tokens = [...new Set(servers.filter((e) => e.type === 'plex' && e.token).map((e) => e.token))];
  const opts = fetchImpl ? { fetchImpl } : {};
  const own = [...new Map(servers.filter((e) => e.type === 'plex' && e.token && e.url).map((e) => [`${e.url}\n${e.token}`, e])).values()];
  const [settled, fromServers] = await Promise.all([
    Promise.allSettled(tokens.map((token) => discoverPlayers(clientId, token, opts))),
    Promise.allSettled(own.map((e) => discoverServerPlayers(e.url, e.token, clientId, opts))),
  ]);
  const failed = settled
    .map((r, i) => (r.status === 'rejected' ? { kind: kindOf(r.reason), error: r.reason, slots: servers.flatMap((e, slot) => (e.type === 'plex' && e.token === tokens[i] ? [slot] : [])) } : null))
    .filter(Boolean);
  if (failed.length) {
    const first = failed[0].error;
    throw Object.assign(new SourceError(first?.message || 'plex.tv could not be read.', { kind: failed[0].kind, ...(first?.status ? { status: first.status } : {}) }), { failed: failed.map(({ kind, slots }) => ({ kind, slots })) });
  }
  const byId = new Map();
  for (const p of settled.flatMap((r) => r.value)) {
    const known = byId.get(p.id);
    if (!known) byId.set(p.id, { ...p });
    else if (p.present) known.present = true;
  }
  for (const p of fromServers.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))) {
    const known = byId.get(p.id);
    if (!known) byId.set(p.id, { ...p });
    else known.present = true;
  }
  return { accounts: tokens.length, players: [...byId.values()] };
}

// ---- several servers (R-SRC-4, D156, D157) ----

const noServer = () => new SourceError('That server is not in the list any more.', { kind: 'config' });
const noPlayer = (m) => new SourceError(`${m.source.label} cannot start a title on a player.`, { kind: 'config' });

/**
 * Does the settings object need `createSources`? It does when it names more than one server, or a first server that is not the one
 * carried over from 2.4.0 (its ids are then scoped). Otherwise `createSource` builds the one adapter and nothing differs from 2.4.0.
 */
export const needsSources = (settings) => {
  const list = serverList(settings);
  // Any scoped id in the settings means the multi-server source, whatever the count (D162 1).
  const keysOf = (o) => [...(Array.isArray(o?.libraryKeys) ? o.libraryKeys : []), o?.libraryKey, o?.source?.key];
  const scopedId = [...keysOf(settings), settings?.staticRatingKey, ...(Array.isArray(settings?.profiles) ? settings.profiles.flatMap(keysOf) : []), ...(Array.isArray(settings?.seasons) ? settings.seasons.flatMap(keysOf) : [])].some((k) => splitKey(k).serverId);
  return list.length > 1 || !list[0].carried || scopedId;
};

/** Who answers at an address, read WITHOUT a token (D157 3): the server's own id, or null when nothing answers or the reply holds no usable id. The one copy of this read. */
export async function readServerId(type, url, opts = {}) {
  try {
    return cleanServerId((await createSource({ serverType: type, serverUrl: url, plexToken: '' }, opts).publicIdentity()).machineIdentifier) || null;
  } catch {
    return null;
  }
}

/**
 * One source over every server in the list (up to three, any mix of Plex, Jellyfin and Emby, D156 7), with the members of the adapter
 * interface, so the engine, the display and Settings use it as they use one server's adapter. It does three things.
 *  - It tells the servers apart. Every id a server gives (a poster's `ratingKey` and `thumb`, a library, a collection, a playlist) leaves
 *    here scoped by that server's own id, `@<server id>/<id>`, except the ids of the entry carried over from 2.4.0, which stay as 2.4.0
 *    stored them (D157 1). An id coming in is routed by its scope; a bare id goes to the carried entry and to no other.
 *  - It keeps each token with its server: each adapter is built from its own entry's address and token and nothing else (D157 4).
 *  - It lets one server fail without the others (D157 5). A server that does not answer contributes nothing, and a call fails only when
 *    every server fails, with the first error. The household limit is not decided here: the engine checks every poster (D5).
 * `sessions()` returns `[{ server, sessions }]`, one group per server that answered, in list order; only `nowPlaying()` reads it.
 */
export function createSources(settings, opts = {}) {
  const members = serverList(settings).map((entry) => {
    try {
      if (entry.type === 'tmdb') return { entry, source: null }; // TMDB is never one of several servers (D210 5): an entry that says so contributes nothing
      const source = createSource({ serverType: entry.type, serverUrl: entry.url, plexToken: entry.token, serverUserId: entry.userId }, opts);
      // A server that does not know its own id cannot have its ids scoped (unless it is the carried one): it contributes nothing.
      return { entry, source: entry.carried || entry.id ? source : null };
    } catch {
      return { entry, source: null };
    }
  });
  const usable = members.filter((m) => m.source);
  const keyOf = (m, key) => keyFor(m.entry, key);
  const nameOf = (m) => m.entry.name || m.source.label;
  /** An error's message with the server named once: the adapter's own words ("Could not reach Plex") say the server's label, which becomes the server's name. */
  const named = (m, error) => {
    const message = String(error?.ownMessage ?? error?.message ?? error);
    return message.includes(m.source.label) ? message.replace(m.source.label, () => nameOf(m)) : `${nameOf(m)}: ${message}`;
  };
  /** A failed call on one server as the engine passes it on: its own message names the server; `serverMessage` is for when several fail, `serverSlot` for their order. */
  const told = async (m, call) => {
    try {
      return await call();
    } catch (error) {
      if (error && typeof error === 'object') {
        error.serverMessage = named(m, error);
        error.serverSlot = members.indexOf(m);
      }
      throw callBy(error, m.source.label, nameOf(m));
    }
  };
  const owner = (id) => usable.find((m) => belongsTo(id, m.entry)) || null;
  const scoped = (m, p) => (m.entry.carried ? p : { ...p, ratingKey: keyFor(m.entry, p.ratingKey), thumb: keyFor(m.entry, p.thumb), ...(p.backdrop ? { backdrop: keyFor(m.entry, p.backdrop) } : {}) });
  /** The server an id belongs to and the id as that server knows it. */
  const route = (id) => {
    const m = owner(id);
    if (!m) throw noServer();
    return [m, splitKey(id).key];
  };
  /** A call on every server: what answered, in list order, and what failed. It throws the first failure only when nothing answered. */
  const everywhere = async (call, { toHousehold = false } = {}) => {
    if (!usable.length) throw noServer();
    const settled = await Promise.allSettled(usable.map((m) => call(m)));
    const ok = settled.map((r, i) => (r.status === 'fulfilled' ? [usable[i], r.value] : null)).filter(Boolean);
    const failed = settled.map((r, i) => (r.status === 'rejected' ? { server: nameOf(usable[i]), slot: members.indexOf(usable[i]), error: r.reason } : null)).filter(Boolean);
    if (!ok.length && failed.length) {
      // Every server failed: one server says its own error; several are all named, so no server is left out of the message.
      if (failed.length === 1) throw toHousehold ? callBy(failed[0].error, members[failed[0].slot].source.label, failed[0].server) : failed[0].error;
      const first = failed[0].error;
      const sentences = failed.map((f) => named(members[f.slot], f.error));
      // Servers that share a name would say one sentence twice: the household reads it once.
      throw new SourceError((toHousehold ? [...new Set(sentences)] : sentences).join(' '), { kind: first.kind, ...(first.status ? { status: first.status } : {}) });
    }
    return { ok, failed };
  };
  const genreLists = new Map(); // a server's own genre list for a library, asked for once

  /** The server's own genre filter values for these titles: a genre key of one server means nothing to another (a Plex key is not a Jellyfin id). */
  async function ownGenres(m, library, titles) {
    const id = `${m.entry.id}|${m.entry.url}|${library}`;
    if (!genreLists.has(id)) genreLists.set(id, m.source.genres(library).catch((err) => (genreLists.delete(id), Promise.reject(err))));
    const wanted = new Set(titles.map((t) => String(t).toLowerCase()));
    return (await genreLists.get(id)).filter((g) => wanted.has(g.title.toLowerCase())).map((g) => g.key || g.title);
  }

  // The poster's own server, and the poster as that server knows it.
  const bare = (poster) => ({ ...poster, ratingKey: splitKey(poster.ratingKey).key, thumb: splitKey(poster.thumb).key });
  const titleLink = async (poster, options) => {
    try {
      const m = owner(poster?.ratingKey);
      return m ? await m.source.titleLink(bare(poster), options) : null;
    } catch {
      return null;
    }
  };
  titleLink.gave = (poster, options) => {
    const m = owner(poster?.ratingKey);
    return m ? m.source.titleLink.gave?.(bare(poster), options) : undefined;
  };
  titleLink.wantsIdent = (poster) => owner(poster?.ratingKey)?.source.titleLink.wantsIdent?.(bare(poster));

  return {
    multi: true,
    titleLink,
    label: usable[0]?.source.label || 'Plex',

    /** The identity of the first server that answers, in list order, with its place in the list as `slot`; it throws the first error only when none answers. */
    async identity() {
      const settled = await Promise.allSettled(usable.map((m) => m.source.identity()));
      const at = settled.findIndex((r) => r.status === 'fulfilled');
      if (at < 0) {
        if (settled.length < 2) throw settled[0]?.reason ?? noServer();
        const first = settled[0].reason;
        throw new SourceError(settled.map((r, i) => named(usable[i], r.reason)).join(' '), { kind: first?.kind, ...(first?.status ? { status: first.status } : {}) }); // every server is named, once
      }
      return { ...settled[at].value, slot: members.indexOf(usable[at]) };
    },
    publicIdentity: () => (usable[0] ? usable[0].source.publicIdentity() : Promise.reject(noServer())),

    async libraries() {
      const { ok, failed } = await everywhere(async (m) => (await m.source.libraries()).map((l) => ({ ...l, key: keyOf(m, l.key), server: nameOf(m), serverType: m.entry.type })));
      return Object.assign(ok.flatMap(([, libs]) => libs), { failed });
    },

    async libraryCount(key) {
      const m = owner(key);
      return m ? m.source.libraryCount(splitKey(key).key) : null;
    },

    async sessions() {
      const { ok } = await everywhere((m) => m.source.sessions(), { toHousehold: true });
      return ok.map(([m, sessions]) => ({ server: usable.indexOf(m), sessions }));
    },

    async pool(request) {
      const [m, library] = route(request.libraryKey);
      const { genreTitles = [], genres = [], ...rest } = request;
      // The engine joins the failures of every server when all fail; each is worded with the server's own name (D165 4), the genre lookup's too (D179 1).
      return told(m, async () => {
        let own = genres;
        if (genreTitles.length) {
          own = await ownGenres(m, library, genreTitles);
          if (!own.length) return []; // this server lists none of the genres: no title of its can match
        }
        return (await m.source.pool({ ...rest, libraryKey: library, genres: own })).map((p) => scoped(m, p));
      });
    },

    async sourceItems({ kind, key }, options) {
      const [m, bare] = route(key);
      const posters = await told(m, () => m.source.sourceItems({ kind, key: bare }, options));
      const out = posters.map((p) => scoped(m, p));
      if (posters.listed) out.listed = posters.listed.map((id) => keyOf(m, id));
      return out;
    },

    async genres(libraryKey) {
      const [m, bare] = route(libraryKey);
      return m.source.genres(bare);
    },

    async houses(libraryKey, options) {
      const [m, bare] = route(libraryKey);
      return m.source.houses(bare, options);
    },

    async collections(libraryKey) {
      const [m, bare] = route(libraryKey);
      return (await m.source.collections(bare)).map((c) => ({ ...c, key: keyOf(m, c.key) }));
    },

    async playlists() {
      const { ok } = await everywhere(async (m) => (await m.source.playlists()).map((p) => ({ ...p, key: keyOf(m, p.key), server: nameOf(m) })));
      return ok.flatMap(([, lists]) => lists);
    },

    async item(id) {
      if (!owner(id)) throw new SourceError('That library item no longer exists.', { kind: 'http', status: 404 }); // its server is gone: the same answer as an id the server no longer holds
      const [m, bare] = route(id);
      return { ...scoped(m, await told(m, () => m.source.item(bare))), ratingKey: id }; // the id as it was asked for, so a pin keeps comparing equal to the poster it names
    },

    async items(ids) {
      const asked = new Map(); // server -> bare id -> the ids asked for that map to it
      for (const id of ids) {
        const m = owner(id);
        if (!m) continue; // a server that is gone returns nothing: the engine stores those ids as unrated
        const bare = splitKey(id).key;
        if (!asked.has(m)) asked.set(m, new Map());
        asked.get(m).set(bare, [...(asked.get(m).get(bare) || []), id]);
      }
      if (!asked.size) return [];
      const { ok } = await everywhere(async (m) => (asked.has(m) ? m.source.items([...asked.get(m).keys()]) : []));
      return ok.flatMap(([m, posters]) => posters.flatMap((p) => (asked.get(m)?.get(String(p.ratingKey)) || []).map((id) => ({ ...scoped(m, p), ratingKey: id }))));
    },

    nowPlaying(groups, settings) {
      const rank = (p) => (p.playerState === 'playing' ? 0 : p.playerState === 'buffering' ? 1 : 2);
      const picks = [];
      for (const g of groups || []) {
        const m = usable[g.server];
        const p = m?.source.nowPlaying(g.sessions, settings);
        if (p) picks.push(scoped(m, p));
      }
      return picks.sort((a, b) => rank(a) - rank(b))[0] || null; // each server applied the user filter; then the first one playing, in list order (D157 8)
    },

    imageUrl(thumb, size) {
      const [m, bare] = route(thumb);
      return m.source.imageUrl(bare, size);
    },

    /** Play now, on the server the poster belongs to: its scoped id picks the server, so a command never goes to another one. */
    async savedPosition({ id, key }) {
      const [m] = route(id);
      if (typeof m.source.savedPosition !== 'function') throw noPlayer(m);
      return m.source.savedPosition({ id, key });
    },

    async machineIdentifier({ id, spare }) {
      const [m] = route(id);
      if (typeof m.source.machineIdentifier !== 'function') throw noPlayer(m);
      return m.source.machineIdentifier({ id, spare });
    },

    // An async function runs up to its first `await` in the turn it is called, so the request below is started in that turn (nothing waits between a caller's last check and it).
    async play({ id, key, offset, target, machineIdentifier }) {
      const [m] = route(id);
      if (typeof m.source.play !== 'function') throw noPlayer(m);
      return m.source.play({ id, key, offset, target, machineIdentifier });
    },
  };
}
