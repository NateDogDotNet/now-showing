// The line under a poster (2.6, phase `info-captions`): rows I1 to I9 and P1 to P7. Cases 1 to 8.
//
// No assertion depends on real elapsed time: a state is waited for (bounded, so only a failing case ends), a transition is paused part-way
// through its own animations, and crossfades are off (crossfadeMs 0) everywhere else. Every case has its own mock servers (serveArgs: []).

import assert from 'node:assert/strict';
import { API_KEY } from '../../scripts/mock-tmdb.mjs';
import { FRAMES } from '../../js/frames.js';
import { withApp } from './lib.mjs';

const cases = [];
const mCase = (name, opts, fn) => cases.push({ name, opts: { serveArgs: [], viewport: { width: 1080, height: 1920 }, ...opts }, fn });
const check = (name) => console.log(`  ok  ${name}`);

const seed = (extra = {}) => (app) => ({
  plexToken: 'demo-token',
  serverUrl: `http://127.0.0.1:${app.mockPort}`,
  libraryKey: '1',
  rotateSeconds: 3600,
  showNowPlaying: false,
  pixelShift: false,
  crossfadeMs: 0,
  infoCaption: 'tagline',
  ...extra,
});
const PINNED = (key) => ({ staticRatingKey: key, staticTitle: 'pinned' });
const CARD = { showTitle: true, showMeta: true };
const WAIT = 60_000;
const LONG = 'A night at the old picture house where nobody leaves before the final bow and every seat holds a secret. '.repeat(3).slice(0, 200);

const posterShown = (page) => page.waitForFunction(() => [...document.querySelectorAll('.poster-layer.active')].some((i) => i.naturalWidth > 0), null, { timeout: WAIT });
/** What the line says: '' when it is hidden. A hidden element must be empty. */
const lineOf = async (page) => {
  const got = await page.evaluate(() => { const el = document.getElementById('info-caption'); return { hidden: el.hidden, nodes: el.childNodes.length, text: el.textContent }; });
  if (got.hidden) assert.equal(got.nodes, 0, 'hidden and empty');
  return got.hidden ? '' : got.text;
};
const lineIs = async (page, words) => {
  await page.waitForFunction((w) => { const el = document.getElementById('info-caption'); return (el.hidden ? '' : el.textContent) === w; }, words, { timeout: WAIT });
  assert.equal(await lineOf(page), words);
};
const lineShown = (page) => page.waitForSelector('#info-caption:not([hidden])', { timeout: WAIT });
const rectsOf = (page, selector) => page.evaluate((s) => [...document.querySelectorAll(s)].map((n) => { const r = n.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }), selector);
const rectOf = async (page, selector) => (await rectsOf(page, selector))[0];
const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (small, big, label, by = 1) =>
  assert.ok(small.x >= big.x - by && small.y >= big.y - by && small.x + small.w <= big.x + big.w + by && small.y + small.h <= big.y + big.h + by, `${label}: ${JSON.stringify(small)} inside ${JSON.stringify(big)}`);

/** Gives every Plex title the answer `change(item)` makes of it (the mock's own JSON, edited on its way to the page). */
const editPlex = (page, app, change) =>
  page.route((url) => url.port === String(app.mockPort) && url.pathname.startsWith('/library/'), async (route) => {
    const answer = await route.fetch();
    if (!(answer.headers()['content-type'] || '').includes('json')) return route.fulfill({ response: answer });
    const body = await answer.json();
    for (const item of body.MediaContainer?.Metadata ?? []) change(item);
    return route.fulfill({ response: answer, json: body });
  });
const store = (page, change) => page.evaluate((c) => localStorage.setItem('plexPoster.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('plexPoster.settings')), ...c })), change);
const reloadWith = async (page, change) => {
  await store(page, change);
  await page.reload();
  await posterShown(page);
};
const openSettings = async (page) => {
  await page.evaluate(() => document.querySelector('[data-action="settings"]').click());
  await page.waitForSelector('#settings[open]');
};
const save = async (page) => {
  await page.click('#settings-save');
  await page.waitForFunction(() => !document.getElementById('settings').open);
};

/** Sets a select of the open sheet, whichever of its sections is shown. */
const choose = (page, name, value) =>
  page.evaluate(([n, v]) => {
    const select = document.querySelector(`#settings select[name="${n}"]`);
    select.value = v;
    for (const type of ['input', 'change']) select.dispatchEvent(new Event(type, { bubbles: true }));
  }, [name, value]);

// ---------- 1: I1 to I5 and I7, each mode ----------
mCase('1', { settings: seed(PINNED('3')) }, async ({ page, app }) => {
  let zero = false;
  await editPlex(page, app, (item) => {
    if (item.tagline) item.tagline = '<i>Once</i> only';
    if (zero && 'rating' in item) item.rating = 0;
  });
  await page.goto(app.url);
  await posterShown(page);
  await lineIs(page, '<i>Once</i> only');
  assert.equal(await page.evaluate(() => document.querySelectorAll('#info-caption i').length), 0, 'the tagline is text, never markup');
  await reloadWith(page, { infoCaption: 'cast' });
  await lineIs(page, 'Starring Ada Marlow, Ben Fairley and Cora Vance');
  await reloadWith(page, PINNED('2'));
  await lineIs(page, 'Starring Ada Marlow and Ben Fairley');
  await reloadWith(page, { ...PINNED('3'), infoCaption: 'score' });
  await lineIs(page, 'Critics 82 %');
  zero = true;
  await page.evaluate(() => localStorage.removeItem('plexPoster.posterIndex'));
  await reloadWith(page, { infoCaption: 'score' });
  await lineIs(page, 'Audience 8.1 / 10');
  await reloadWith(page, { infoCaption: 'none' });
  assert.equal(await lineOf(page), '', 'none');
  check('1 tagline (as text), cast, the critics’ score, the audience’s when the critics’ is 0, and none');
});

// ---------- 2: P2, above the title card's lines, text then logo ----------
/** The line stands above the card's own lines, close to them, and meets none of them. */
async function aboveCard(page, label) {
  const line = await rectOf(page, '#info-caption');
  const lines = await rectsOf(page, '#title-card > div');
  const box = await rectOf(page, '#poster-box');
  assert.ok(lines.length >= 1, `${label}: the card has lines`);
  for (const other of lines) assert.ok(!meets(line, other), `${label}: ${JSON.stringify(line)} meets ${JSON.stringify(other)}`);
  const gap = lines[0].y - (line.y + line.h);
  assert.ok(gap > 0 && gap <= box.w * 0.03, `${label}: directly above (${gap})`);
  inside(line, box, label);
}
mCase('2', { tmdb: true, settings: seed({ ...PINNED('1'), ...CARD, posterArt: 'source', tmdbKey: API_KEY, titleLogo: false }) }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  await lineShown(page);
  await aboveCard(page, 'the title as text');
  const textTop = (await rectOf(page, '#info-caption')).y;
  await openSettings(page);
  await page.check('input[name="titleLogo"]');
  await save(page);
  await page.waitForFunction(() => { const i = document.querySelector('#title-card img.title-logo'); return Boolean(i && i.naturalWidth > 0); }, null, { timeout: WAIT });
  await aboveCard(page, 'the title as a logo');
  assert.notEqual((await rectOf(page, '#info-caption')).y, textTop, 'the card changed its height and the line followed');
  // The card grows with no change of its markup: only its size says so.
  const logoTop = (await rectOf(page, '#info-caption')).y;
  await page.addStyleTag({ content: '.title-logo-line { height: 220px !important; }' });
  await page.waitForFunction((y) => document.getElementById('info-caption').getBoundingClientRect().y < y - 50, logoTop, { timeout: WAIT });
  await aboveCard(page, 'a taller logo line');
  check('2 above the card’s own lines, the title as text and then as a logo that comes late, meta line under it; none met');
});

// ---------- 3: P3, no title card: at the foot, above the progress bar ----------
mCase('3', { settings: seed({ showNowPlaying: true, nowPlayingPollSeconds: 1, showProgress: true, showPlayer: true }) }, async ({ page, app, mock }) => {
  await mock.play(2, { player: 'Kitchen' });
  await page.goto(app.url);
  await lineIs(page, 'Midnight Projector: one night only.');
  await page.waitForSelector('#progress:not([hidden])', { timeout: WAIT });
  await page.waitForSelector('#player-label:not([hidden])', { timeout: WAIT });
  assert.equal(await page.isHidden('#title-card'), true);
  const [line, bar, box, label] = await Promise.all(['#info-caption', '#progress', '#poster-box', '#player-label'].map((s) => rectOf(page, s)));
  assert.ok(line.y + line.h < box.y + box.h - 3, `above the bar: ${line.y + line.h} of ${box.y + box.h}`);
  assert.ok(box.y + box.h - (line.y + line.h) <= box.w * 0.06, 'at the foot of the window');
  assert.ok(line.y > box.y + box.h / 2);
  assert.ok(Math.abs(line.x + line.w / 2 - (box.x + box.w / 2)) <= 1, 'centred');
  assert.ok(!meets(line, label), 'the player label');
  assert.ok(bar.h > 0, 'the bar shows');
  // The line stands above the bar whatever its height, not only clear of a thin one.
  await page.addStyleTag({ content: '#progress { height: 120px !important; }' });
  await page.waitForFunction(() => {
    const at = (id) => document.getElementById(id).getBoundingClientRect();
    return at('info-caption').bottom < at('progress').top;
  }, null, { timeout: WAIT });
  check('3 no title card, something playing: at the foot of the window, above the progress bar, centred');
});

// ---------- 4: P4 and P5 ----------
/** Makes the player label and the code's element visible, as a household with both would have them; the code in the top right corner. */
const furnish = (page) =>
  page.evaluate(() => {
    const label = document.getElementById('player-label');
    label.textContent = 'Playing in Kitchen';
    label.hidden = false;
    const qr = document.getElementById('qr');
    Object.assign(qr.style, { position: 'absolute', right: '0px', top: `${label.offsetHeight}px`, width: '20%', aspectRatio: '1', background: '#bdbdbd' });
    qr.hidden = false;
  });
mCase('4', { settings: seed({ ...PINNED('3'), ...CARD }) }, async ({ page, app }) => {
  await editPlex(page, app, (item) => {
    if (item.tagline) item.tagline = LONG;
  });
  await page.goto(app.url);
  await posterShown(page);
  await lineShown(page);
  await furnish(page);
  const apart = async (label) => {
    const line = await rectOf(page, '#info-caption');
    for (const s of ['#player-label', '#qr']) assert.ok(!meets(line, await rectOf(page, s)), `${label}: ${s}`);
  };
  await apart('at the top');
  const at = await page.evaluate(() => document.getElementById('info-caption').offsetTop);
  // The code, then the label, over the line's place: there is no room without touching it.
  await page.evaluate((y) => (document.getElementById('qr').style.top = `${y}px`), at);
  await page.waitForFunction(() => document.getElementById('info-caption').hidden, null, { timeout: WAIT });
  assert.equal(await lineOf(page), '');
  await page.evaluate(() => (document.getElementById('qr').style.top = '0px'));
  await lineShown(page);
  await apart('after the code moved away');
  await page.evaluate((y) => (document.getElementById('player-label').style.height = `${y + 20}px`), at);
  await page.waitForFunction(() => document.getElementById('info-caption').hidden, null, { timeout: WAIT });

  // 640x360: the line would reach above the middle of the window. The card is what it is without the line.
  await page.setViewportSize({ width: 640, height: 360 });
  const cardNow = () => page.evaluate(() => { const c = document.getElementById('title-card'); const r = c.getBoundingClientRect(); return [c.hidden, c.innerHTML, r.x, r.y, r.width, r.height]; });
  await reloadWith(page, { infoCaption: 'none' });
  const without = await cardNow();
  await reloadWith(page, { infoCaption: 'tagline' });
  await furnish(page);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await lineOf(page), '', 'no room above the middle at 640x360');
  assert.deepEqual(await cardNow(), without, 'the title card is unchanged');
  // The same words do show where there is room, so it is the room that hid them.
  await page.setViewportSize({ width: 1080, height: 1920 });
  await lineShown(page);
  check('4 with the player label and the code up: touches neither, gone when there is no room; at 640x360 hidden and the card unchanged');
});

// ---------- 5: P1 ----------
/** The frame window on screen: `win` percent of the frame image's box, the frame turned `rotation` degrees. */
function windowOnScreen(frame, { x, y, w, h }, rotation) {
  const at = (u, v) => (rotation === 90 ? [1 - v, u] : rotation === 180 ? [1 - u, 1 - v] : rotation === 270 ? [v, 1 - u] : [u, v]);
  const [a, b] = [at(x / 100, y / 100), at((x + w) / 100, (y + h) / 100)];
  return { x: frame.x + Math.min(a[0], b[0]) * frame.w, y: frame.y + Math.min(a[1], b[1]) * frame.h, w: Math.abs(a[0] - b[0]) * frame.w, h: Math.abs(a[1] - b[1]) * frame.h };
}
mCase('5', { settings: seed(PINNED('3')) }, async ({ page, app }) => {
  await editPlex(page, app, (item) => {
    if (item.tagline) item.tagline = LONG;
  });
  await page.goto(app.url);
  const marquee = FRAMES.find((f) => f.id === 'marquee');
  const rows = [0, 90, 180, 270].map((rotation) => ({ rotation })).concat({ rotation: 0, posterScale: 130 }, { rotation: 0, posterScale: 70 });
  for (const row of rows) {
    const label = JSON.stringify(row);
    await reloadWith(page, { posterScale: 100, ...row });
    await lineShown(page);
    await page.waitForFunction(() => document.getElementById('frame').naturalWidth > 0, null, { timeout: WAIT });
    // The stage turns with a CSS transition: it is measured at rest.
    await page.evaluate(() => document.getAnimations().forEach((animation) => animation.finish()));
    const words = await page.evaluate(() => {
      const span = document.querySelector('#info-caption > span');
      const el = document.getElementById('info-caption');
      return { clamp: getComputedStyle(span).webkitLineClamp, lines: span.clientHeight / parseFloat(getComputedStyle(span).lineHeight), cut: span.scrollHeight > span.clientHeight, inner: span.offsetTop + span.offsetHeight <= el.clientHeight };
    });
    assert.equal(words.clamp, '2', `${label}: "…" after the second line`);
    assert.ok(words.lines > 1.5 && words.lines < 2.2, `${label}: ${words.lines} lines`);
    assert.ok(words.cut && words.inner, `${label}: the rest is cut`);
    const [line, frame, box] = await Promise.all(['#info-caption', '#frame', '#poster-box'].map((s) => rectOf(page, s)));
    const win = windowOnScreen(frame, marquee.window, row.rotation);
    inside(line, win, `${label}: in the window`);
    inside(line, box, `${label}: in the poster box`);
    // Centred: across the window as the viewer of the stage sees it.
    const [mid, want] = row.rotation % 180 ? [line.y + line.h / 2, win.y + win.h / 2] : [line.x + line.w / 2, win.x + win.w / 2];
    assert.ok(Math.abs(mid - want) <= 1.5, `${label}: centred (${mid} ${want})`);
  }
  check('5 200 characters: two lines then "…", inside the window and centred, at each rotation and with the poster scaled');
});

// ---------- 6: P6 and I6, the poster changes and the limit drops ----------
/** Notes in `window.__seen` the poster, the line and the card's first line after every task that changes the page. */
const watchPage = (page) =>
  page.addInitScript(() => {
    window.__seen = [];
    new MutationObserver(() => {
      const el = document.getElementById('info-caption');
      if (!el) return;
      window.__seen.push({
        alt: document.querySelector('.poster-layer.active')?.alt || '',
        line: el.hidden ? '' : el.textContent,
        card: document.querySelector('#title-card:not([hidden]) > div')?.textContent || '',
        nodes: el.childNodes.length,
        blocked: document.body.classList.contains('poster-blocked'),
        limit: JSON.parse(localStorage.getItem('plexPoster.settings') || '{}').maxContentRating || '',
      });
    }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
  });
const TAG = (title) => `${title}: one night only.`;
/**
 * Waits until a poster other than `was` is on. Refresh is pressed until then: a press while the last one is still being worked on does
 * nothing, and the new poster is on screen before that work ends.
 */
const nextPoster = (page, was) =>
  page.waitForFunction((w) => {
    const a = document.querySelector('.poster-layer.active')?.alt || '';
    if (a !== '' && a !== w) return true;
    document.querySelector('[data-action="refresh"]').click();
    return false;
  }, was, { timeout: WAIT });
mCase('6', { settings: seed(CARD) }, async ({ page, app }) => {
  await watchPage(page);
  await page.goto(app.url);
  await posterShown(page);
  const activeAlt = () => page.evaluate(() => document.querySelector('.poster-layer.active')?.alt || '');
  const titles = new Set();
  for (let i = 0; i < 60 && !(titles.size >= 2 && (await activeAlt()) === 'Poster: Popcorn Skies'); i++) {
    await nextPoster(page, await activeAlt());
    titles.add(await activeAlt());
  }
  assert.equal(await activeAlt(), 'Poster: Popcorn Skies', 'the R title came up');
  await lineIs(page, TAG('Popcorn Skies'));
  for (const s of await page.evaluate(() => window.__seen)) {
    if (!s.line || !s.alt) continue;
    assert.equal(s.line, TAG(s.alt.replace('Poster: ', '')), `the line of the poster on screen: ${JSON.stringify(s)}`);
    assert.equal(s.card.replace(/ \(\d+\)$/, ''), s.alt.replace('Poster: ', ''), `the card changes with it: ${JSON.stringify(s)}`);
  }
  await page.evaluate(() => (window.__seen.length = 0));

  // The limit is lowered under the R poster: the line goes with it, in the task of the Save.
  await openSettings(page);
  await page.evaluate(() => document.getElementById('household-toggle').click()); // the limit is a household's
  await choose(page, 'maxContentRating', 'PG');
  await page.evaluate(() => document.getElementById('settings-save').click());
  await page.waitForFunction(() => window.__seen.some((s) => s.blocked), null, { timeout: WAIT });
  // What each task left while the screen was blocked with no poster on it, the task of the block first. (js/main.js lifts the block just after the
  // next, allowed poster is on, so a later record may be blocked in name with that poster and its line already there.)
  const blocked = (await page.evaluate(() => window.__seen)).filter((s) => s.blocked && !s.alt);
  assert.ok(blocked.length > 0, 'the task of the block was seen');
  assert.ok(blocked.every((s) => s.line === '' && s.nodes === 0), `gone in the task of the block: ${JSON.stringify(blocked[0])}`);
  await page.waitForFunction(() => document.querySelector('.poster-layer.active')?.alt && !document.body.classList.contains('poster-blocked'), null, { timeout: WAIT });
  const more = 4;
  for (let i = 0; i < more; i++) await nextPoster(page, await activeAlt());
  const later = (await page.evaluate(() => window.__seen)).filter((s) => s.limit === 'PG');
  // The first allowed poster after the block and `more` after it, each another than the one before.
  const drawn = later.map((s) => s.alt).filter((a) => a && a !== 'Poster: Popcorn Skies').filter((a, i, all) => a !== all[i - 1]);
  assert.ok(drawn.length >= 1 + more, `posters seen under PG: ${drawn.join(', ')}`);
  assert.ok(later.every((s) => !s.line.includes('Popcorn')), 'the line of an R title never appears under PG');
  // I6: `none` saved takes the line off in the task of the Save.
  await lineShown(page);
  await openSettings(page);
  await choose(page, 'infoCaption', 'none');
  await page.evaluate(() => {
    document.getElementById('settings-save').click();
    window.__after = { hidden: document.getElementById('info-caption').hidden, nodes: document.getElementById('info-caption').childNodes.length };
  });
  assert.deepEqual(await page.evaluate(() => window.__after), { hidden: true, nodes: 0 });
  check('6 the line changes with the title card; under a lowered limit it goes in that task and the R title’s never returns; none goes at once');
});

// ---------- 7: TMDB has no cast ----------
mCase('7', { tmdb: true, settings: () => ({ serverType: 'tmdb', tmdbKey: API_KEY, libraryKey: 'movie/popular', libraryKeys: ['movie/popular'], rotateSeconds: 3600, showNowPlaying: false, pixelShift: false, plexToken: '', serverUrl: '', crossfadeMs: 0, infoCaption: 'none' }) }, async ({ page, app }) => {
  const paths = [];
  page.on('request', (req) => {
    const url = new URL(req.url());
    if (url.hostname === 'api.themoviedb.org') paths.push(`${url.pathname}?${url.searchParams.get('append_to_response') ?? ''}`);
  });
  const run = async (infoCaption, go) => {
    paths.length = 0;
    if (infoCaption) await reloadWith(page, { infoCaption });
    else await go();
    await posterShown(page);
    await page.waitForLoadState('networkidle');
    return [...new Set(paths)].sort();
  };
  const none = await run(null, () => page.goto(app.url));
  const cast = await run('cast');
  assert.equal(await lineOf(page), '', 'TMDB gives no cast: nothing');
  assert.deepEqual(cast, none, 'the same requests as with no line');
  assert.ok(cast.length > 0 && cast.every((p) => !p.includes('credits')), cast.join(' '));
  // The same household has a tagline and an audience score.
  await reloadWith(page, { infoCaption: 'tagline' });
  await lineShown(page);
  assert.ok((await lineOf(page)).endsWith(': one night only.'));
  await reloadWith(page, { infoCaption: 'score' });
  await page.waitForFunction(() => /^Audience \d+\.\d \/ 10$/.test(document.getElementById('info-caption').textContent), null, { timeout: WAIT });
  check('7 TMDB with cast: nothing, and no request the other choices do not send; its tagline and audience score show');
});

// ---------- 8: P7, and no transition covers or moves it ----------
mCase('8', { settings: seed(CARD) }, async ({ page, app }) => {
  // Every title has a tagline here (the mock's title 8 has none), so whichever comes next has a line.
  await editPlex(page, app, (item) => {
    if (item.title) item.tagline = `${item.title}: one night only.`;
  });
  await page.goto(app.url);
  await posterShown(page);
  await lineShown(page);
  const style = await page.evaluate(() => {
    const s = getComputedStyle(document.getElementById('info-caption'));
    const card = getComputedStyle(document.getElementById('title-card'));
    return { position: s.position, color: s.color, plate: s.backgroundColor, image: s.backgroundImage, card: card.backgroundImage, border: s.borderTopWidth, shadow: s.boxShadow, opacity: s.opacity };
  });
  const alphas = (gradient) => [...gradient.matchAll(/rgba?\(([^)]*)\)/g)].map((m) => m[1].split(',').map(Number)).map((c) => ({ dark: c.slice(0, 3).every((v) => v === 0), a: c.length > 3 ? c[3] : 1 }));
  const lum = (css) => css.match(/\d+/g).slice(0, 3).map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  assert.equal(style.position, 'absolute');
  assert.ok(lum(style.color) <= 0.75, `ink ${style.color}`);
  assert.equal(style.plate, 'rgba(0, 0, 0, 0)');
  assert.ok(style.image.startsWith('linear-gradient('), style.image);
  const strongest = Math.max(...alphas(style.card).map((c) => c.a));
  assert.ok(alphas(style.image).every((c) => (c.dark || c.a === 0) && c.a <= strongest), style.image);
  assert.deepEqual([style.border, style.shadow, style.opacity], ['0px', 'none', '1'], 'no box');

  for (const transition of ['crossfade', 'fadeblack', 'slide', 'push', 'zoom']) {
    await reloadWith(page, { transition, crossfadeMs: 0 });
    await lineShown(page);
    await reloadWith(page, { transition, crossfadeMs: 60000 });
    await lineShown(page);
    const settled = () => page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
    await settled();
    const first = await page.evaluate(() => document.querySelector('.poster-layer.active').alt);
    await page.evaluate(() => document.querySelector('[data-action="refresh"]').click());
    await page.waitForFunction((w) => { const a = document.querySelector('.poster-layer.active')?.alt; return a && a !== w && document.getAnimations().some((x) => x.effect.target.classList.contains('poster-layer')); }, first, { timeout: WAIT });
    const held = await page.evaluate(() => {
      for (const a of document.getAnimations()) {
        a.pause();
        a.currentTime = a.effect.getComputedTiming().endTime / 2;
      }
      const el = document.getElementById('info-caption');
      const probe = document.head.appendChild(Object.assign(document.createElement('style'), { textContent: '#info-caption, #info-caption * { pointer-events: auto !important; } .poster-layer { pointer-events: auto; }' }));
      const r = el.getBoundingClientRect();
      const top = [0.5, 0.2, 0.8].map((u) => el.contains(document.elementFromPoint(r.x + r.width * u, r.y + r.height / 2)));
      probe.remove();
      const card = document.querySelector('#title-card > div').textContent.replace(/ \(\d+\)$/, '');
      return { top, line: el.textContent, card, at: [el.offsetLeft, el.offsetWidth], transform: getComputedStyle(el).transform };
    });
    assert.deepEqual(held.top, [true, true, true], `${transition}: on top of both posters`);
    assert.ok(held.line.startsWith(held.card), `${transition}: the new poster's line beside its card`);
    assert.equal(held.transform, 'none', `${transition}: not moved`);
    const moving = await rectOf(page, '#info-caption');
    await settled();
    assert.deepEqual(await rectOf(page, '#info-caption'), moving, `${transition}: stands where it rests`);
  }
  check('8 dark gradient no stronger than the card’s, ink under 0.75, positioned; no transition covers or moves it');
});

// Every case has a browser and a mock of its own, so a few run at once.
const queue = [...cases];
async function worker() {
  for (let c = queue.shift(); c; c = queue.shift()) {
    try {
      await withApp(c.opts, c.fn);
    } catch (err) {
      queue.length = 0;
      console.error(`FAIL case ${c.name}`);
      throw err;
    }
  }
}
await Promise.all([worker(), worker(), worker()]);
