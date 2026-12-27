// Seasons (R-SEAS-1): a collection, a profile or a frame by date, and the limit still rules. Cases 1 to 12. The mock's library 1 holds
// titles 1-8 (G, PG, PG-13, R, TV-MA, gb/12, gb/15, unrated), library 3 titles 9-13 (G, G, PG, G, PG); its collection 101 "Double
// Features" is titles 2, 4 (the R one) and 6.
//
// The clock is the fake clock: its ISO strings are local times. Nothing here waits for a wall-clock time; every wait is on a state (a
// draw, a poster, a frame) with a bound, and the clock is moved only by runFor / setSystemTime. Cross-fade is 0, so a draw is done when
// its layer is. Every case runs against its own mock Plex.

import assert from 'node:assert/strict';
import { createPinAuth } from '../../js/kiosk.js';
import { frameInForce } from '../../js/frame-choice.js';
import { withApp } from './lib.mjs';

const cases = [];
const seasonCase = (name, opts, fn) => cases.push({ name, opts: { serveArgs: [], ...opts }, fn });
const check = (name) => console.log(`  ok  ${name}`);

const TITLES = [
  'The Grand Marquee', 'Midnight Projector', 'Velvet Curtain', 'Popcorn Skies', 'Neon Matinee', 'Last Reel', 'Silver Screen Serenade', 'Encore',
  'Captain Crayon', 'The Little Lantern', 'Pudding Planet', 'Whisker Wizards', 'Mini Monster Mash',
];
const titleNo = (alt) => TITLES.indexOf((alt || '').replace(/^Poster: /, '')) + 1; // 0 = nothing recognisable
const COLLECTION = { kind: 'collection', key: '101', title: 'Double Features' };
const KIDS = { id: 'k', name: 'Kids', maxContentRating: 'G', limitNowPlaying: true, libraryKeys: ['3'], libraryNames: ['Kids Movies'], genres: [], ratings: [], source: null, weighting: 'off', noRepeatDays: 0, frameId: 'marquee' };
const season = (extra = {}) => ({ id: 'h', name: 'Halloween', from: '10-01', to: '10-31', frameId: '', ...extra });

const seed = (extra = {}) => (app) => ({
  plexToken: 'demo-token',
  serverUrl: `http://127.0.0.1:${app.mockPort}`,
  libraryKey: '1',
  rotateSeconds: 3600,
  showNowPlaying: false,
  unwatchedOnly: false,
  crossfadeMs: 0,
  ...extra,
});

const activeAlt = (page) => page.evaluate(() => document.querySelector('.poster-layer.active')?.alt || '');
const onScreen = async (page) => titleNo(await activeAlt(page));
const posterShown = (page) => page.waitForFunction(() => [...document.querySelectorAll('.poster-layer.active')].some((i) => i.naturalWidth > 0), null, { timeout: 15000 });
const frameSrc = (page) => page.evaluate(() => document.getElementById('frame').getAttribute('src') || '');
const frameIs = (page, id) =>
  page.waitForFunction((f) => {
    const img = document.getElementById('frame');
    return (img.getAttribute('src') || '').includes(`/${f}.`) && img.naturalWidth > 0;
  }, id, { timeout: 15000 });
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('plexPoster.settings')));

/** Counts the draws (a layer becoming the active one) and notes every title and every frame, from the first moment of the page. */
const watchScreen = (page) =>
  page.addInitScript(() => {
    window.__draws = 0;
    window.__alts = [];
    window.__frames = [];
    let active = null;
    new MutationObserver(() => {
      const layer = document.querySelector('.poster-layer.active');
      if (layer && layer !== active) window.__draws++;
      active = layer;
      const alt = layer?.alt || '';
      if (alt && window.__alts.at(-1) !== alt) window.__alts.push(alt);
      const src = document.getElementById('frame')?.getAttribute('src') || '';
      if (src && window.__frames.at(-1) !== src) window.__frames.push(src);
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'class', 'alt'] });
  });

async function open(page, app) {
  await watchScreen(page);
  await page.goto(app.url);
  await posterShown(page);
}

/** Forces a draw: the refresh control is pressed until one more draw has happened (a press while a tick runs is ignored). */
async function showNext(page) {
  const before = await page.evaluate(() => window.__draws);
  await page.waitForFunction(
    (n) => {
      if (window.__draws > n) return true;
      document.querySelector('[data-action="refresh"]').click();
      return false;
    },
    before,
    { polling: 200, timeout: 15000 },
  );
}

async function sample(page, n) {
  const seen = new Set();
  for (let i = 0; i < n; i++) {
    await showNext(page);
    seen.add(await onScreen(page));
  }
  return [...seen].sort((a, b) => a - b);
}

async function refreshUntil(page, want, max = 120) {
  for (let i = 0; i < max; i++) {
    if (want.includes(await onScreen(page))) return;
    await showNext(page);
  }
  assert.fail(`none of titles ${want} came up in ${max} refreshes`);
}

const waitForTitle = (page, want) =>
  page.waitForFunction(([titles, w]) => w.includes(titles.indexOf((document.querySelector('.poster-layer.active')?.alt || '').replace(/^Poster: /, '')) + 1), [TITLES, want], { timeout: 15000 });

/** Moves the fake clock forward `ms`, one simulated second at a time, so every one second check runs in between. */
async function advance(page, ms) {
  for (let t = 0; t < ms; t += 1000) await page.clock.runFor(Math.min(1000, ms - t));
}

/** Sets the clock just before the midnight that ends `day` and runs past it. */
async function pastMidnight(page, day) {
  await page.clock.setSystemTime(new Date(`${day}T23:59:30`));
  await advance(page, 40_000);
}

const openSettings = async (page) => {
  await page.evaluate(() => document.querySelector('[data-action="settings"]').click());
  await page.waitForSelector('#settings[open]');
};
const saveSettings = async (page) => {
  await page.click('#settings-save');
  await page.waitForFunction(() => !document.getElementById('settings').open);
};
const rows = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('#season-list .season-row')].map((li) => ({
      name: li.querySelector('.season-name').value,
      from: li.querySelector('.season-from').value,
      to: li.querySelector('.season-to').value,
      show: li.querySelector('.season-show').selectedOptions[0]?.textContent,
      frame: li.querySelector('.season-frame').value,
    })),
  );
const fillRow = async (page, n, { name, from, to }) => {
  const row = page.locator('#season-list .season-row').nth(n);
  if (name !== undefined) await row.locator('.season-name').fill(name);
  if (from !== undefined) await row.locator('.season-from').fill(from);
  if (to !== undefined) await row.locator('.season-to').fill(to);
  return row;
};

// 1. B1: in October only the collection's titles; in November the household's own again.
seasonCase('1', { settings: seed({ seasons: [season({ source: COLLECTION })] }), clock: { time: '2026-10-01T12:00:00' } }, async ({ page, app }) => {
  await open(page, app);
  const october = await sample(page, 20);
  assert.ok(october.every((t) => [2, 4, 6].includes(t)), `titles on 2026-10-01: ${october}`);
  await pastMidnight(page, '2026-10-31');
  const november = await sample(page, 30);
  assert.ok(november.some((t) => ![2, 4, 6].includes(t)), `titles on 2026-11-01: ${november}`);
  check('1 B1: a season shows only its collection on its days, and the household titles after them');
});

// 2. A collection does not skip the limit.
seasonCase('2', { settings: seed({ maxContentRating: 'PG', seasons: [season({ source: COLLECTION })] }), clock: { time: '2026-10-05T12:00:00' } }, async ({ page, app, mock }) => {
  await open(page, app);
  const seen = await sample(page, 20);
  assert.ok(seen.includes(2) && !seen.includes(4), `titles under PG: ${seen}`);
  assert.ok(!(await page.evaluate(() => window.__alts)).map(titleNo).includes(4), 'the R title was never on screen');
  // D260 1: a season whose profile (R) has the now-playing rule off does not switch the household's rule off.
  await mock.play('4');
  const playing = await page.context().newPage();
  await playing.addInitScript((profile) => {
    const s = JSON.parse(localStorage.getItem('plexPoster.settings'));
    const next = { ...s, showNowPlaying: true, nowPlayingPollSeconds: 5, limitNowPlaying: true, profiles: [profile], seasons: [{ id: 'g', name: 'Grown', from: '10-01', to: '10-31', profile: 'a', frameId: '' }] };
    localStorage.setItem('plexPoster.settings', JSON.stringify(next));
  }, { ...KIDS, id: 'a', name: 'Grown', maxContentRating: 'R', limitNowPlaying: false, libraryKeys: ['1'], libraryNames: ['Movies'] });
  await open(playing, app);
  const whilePlaying = await sample(playing, 10);
  assert.ok(!whilePlaying.includes(4), `an R title that is playing under PG: ${whilePlaying}`);
  check('2 the limit PG and a season whose collection holds an R title: 20 draws, never the R title');
});

// 3. B8: midnight into a G season with a PG-13 poster up.
seasonCase('3', { settings: seed({ maxContentRating: 'PG-13', profiles: [KIDS], seasons: [season({ profile: 'k', frameId: 'gallery' })] }), clock: { time: '2026-09-30T23:40:00' } }, async ({ page, app }) => {
  await open(page, app);
  await refreshUntil(page, [3]); // the PG-13 title
  await page.evaluate(() => (window.__noReload = true));
  assert.match(await frameSrc(page), /marquee\.png$/);
  await pastMidnight(page, '2026-09-30');
  await waitForTitle(page, [9, 10, 12]);
  await frameIs(page, 'gallery');
  assert.equal(await page.evaluate(() => window.__noReload), true, 'no reload');
  const after = await sample(page, 8);
  assert.ok(after.every((t) => [9, 10, 12].includes(t)), `after midnight: ${after}`);
  check('3 B8: at midnight into a G season the PG-13 poster comes off with no reload, and the frame changes');
});

// 4. B4: a Kids slot keeps its own selection in a season.
seasonCase(
  '4',
  { settings: seed({ maxContentRating: 'PG-13', profiles: [KIDS], limitSlots: [{ start: '00:00', profile: 'k' }], seasons: [season({ source: COLLECTION, frameId: 'gallery' })] }), clock: { time: '2026-10-05T12:00:00' } },
  async ({ page, app }) => {
    await open(page, app);
    await frameIs(page, 'gallery');
    const seen = await sample(page, 12);
    assert.ok(seen.every((t) => [9, 10, 12].includes(t)), `titles of the Kids slot: ${seen}`);
    check("4 B4: a slot's profile keeps its selection in a season, and the season's frame shows");
  },
);

// 5. V1 and V4: add, save, reopen; then the server's collections cannot be read.
seasonCase('5', { settings: seed({ maxContentRating: 'PG-13' }), clock: { time: '2026-09-05T12:00:00' } }, async ({ page, context, app }) => {
  await open(page, app);
  await openSettings(page);
  assert.equal(await page.isVisible('#season-empty'), true);
  await page.click('#season-add');
  assert.equal(await page.evaluate(() => document.activeElement.className), 'season-name', 'focus on the new row');
  const row = await fillRow(page, 0, { name: 'Spooky', from: '10-01', to: '10-31' });
  await row.locator('.season-show option', { hasText: 'Double Features' }).waitFor({ state: 'attached' });
  const groups = await row.locator('.season-show').evaluate((s) => [...s.querySelectorAll('optgroup')].map((g) => g.label));
  assert.deepEqual(groups, ['Collections', 'Playlists']);
  await row.locator('.season-show').selectOption('collection:101');
  await row.locator('.season-frame').selectOption('gallery');
  for (const [control, label] of [['.season-name', 'Name'], ['.season-from', 'First day'], ['.season-to', 'Last day'], ['.season-show', 'Show'], ['.season-frame', 'Frame']]) {
    assert.ok((await row.locator(control).evaluate((el) => el.labels[0].textContent)).startsWith(label), label);
  }
  assert.equal(await row.locator('.season-from').getAttribute('type'), 'text', 'a day is typed: no year is asked for');
  await saveSettings(page);
  const saved = (await stored(page)).seasons;
  assert.deepEqual(saved.map(({ name, from, to, source, frameId }) => ({ name, from, to, source, frameId })), [{ name: 'Spooky', from: '10-01', to: '10-31', source: COLLECTION, frameId: 'gallery' }]);
  await openSettings(page);
  const want = { name: 'Spooky', from: '10-01', to: '10-31', show: 'Double Features', frame: 'gallery' };
  assert.deepEqual(await rows(page), [want]);
  await page.locator('#season-list optgroup[label="Playlists"]').waitFor({ state: 'attached' }); // a row drawn before the lists arrived takes them when they do
  assert.deepEqual(await rows(page), [want]);
  await page.click('#settings-cancel');
  await context.route(/\/library\/sections\/\d+\/collections|\/playlists\?/, (route) => route.abort());
  await openSettings(page);
  await page.locator('#test-result', { hasText: '✓' }).waitFor({ state: 'attached' });
  assert.deepEqual(await rows(page), [want], 'the stored choice stays, by its stored title');
  await saveSettings(page);
  assert.deepEqual((await stored(page)).seasons, saved);
  check('5 V1, V4: a season is added, saved and reopened, and keeps its collection when the lists cannot be read');
});

// 6. V2 and V3.
seasonCase('6', { settings: seed(), clock: { time: '2026-09-05T12:00:00' } }, async ({ page, app }) => {
  await open(page, app);
  await openSettings(page);
  await page.click('#season-add');
  const refused = async (control, words) => {
    await page.click('#settings-save');
    assert.equal(await page.evaluate(() => document.getElementById('settings').open), true, `refused: ${words}`);
    const row = page.locator('#season-list .season-row').first();
    assert.match(await row.locator('.season-error').textContent(), words);
    assert.equal(await row.locator('.season-error').isVisible(), true);
    assert.equal(await row.locator(control).evaluate((el) => el === document.activeElement && el.getAttribute('aria-invalid') === 'true'), true, `${control} has the focus`);
    assert.match(await page.textContent('#form-error'), /season/);
  };
  await refused('.season-name', /name/);
  await fillRow(page, 0, { name: 'Bad' });
  assert.equal(await page.textContent('#form-error'), '', 'the footer message goes with the fix');
  await refused('.season-from', /first day/);
  await fillRow(page, 0, { from: '13-01' });
  await refused('.season-from', /first day/);
  await fillRow(page, 0, { from: '10-01', to: '04-31' });
  await refused('.season-to', /last day/);
  // D260 2: a row with an unreadable day also refuses Export and Import, so it cannot vanish.
  await page.evaluate(() => {
    window.__downloads = 0;
    HTMLAnchorElement.prototype.click = function () {
      window.__downloads++;
    };
  });
  const downloads = () => page.evaluate(() => window.__downloads);
  const file = { name: 's.json', mimeType: 'application/json', buffer: Buffer.from('{"posterScale":90}') };
  for (const [what, act] of [['export', () => page.evaluate(() => document.getElementById('export-btn').click())], ['import', () => page.setInputFiles('#import-file', file)]]) {
    await fillRow(page, 0, { to: '02-30' }); // typing clears the last refusal
    await page.focus('#season-add');
    assert.equal(await page.textContent('#form-error'), '');
    await act();
    const row = page.locator('#season-list .season-row').first();
    assert.match(await page.textContent('#form-error'), /season/, `${what} is refused`);
    assert.match(await row.locator('.season-error').textContent(), /last day/, what);
    assert.equal(await row.locator('.season-error').isVisible(), true, what);
    assert.equal(await row.locator('.season-to').evaluate((el) => el === document.activeElement && el.getAttribute('aria-invalid') === 'true'), true, `${what}: the focus`);
  }
  assert.equal(await downloads(), 0, 'nothing was exported');
  assert.equal((await rows(page))[0].to, '02-30', 'nothing was imported over the row');
  await fillRow(page, 0, { to: '10-31' });
  await page.evaluate(() => document.getElementById('export-btn').click());
  assert.equal(await downloads(), 1, 'a readable row that changes nothing does not stop an export');
  await refused('.season-show', /changes nothing/);
  await page.locator('#season-list .season-frame').selectOption('neon');
  for (let i = 1; i < 8; i++) {
    assert.equal(await page.isDisabled('#season-add'), false, `${i} rows`);
    await page.click('#season-add');
    const row = await fillRow(page, i, { name: `S${i}`, from: '01-01', to: '01-02' });
    await row.locator('.season-frame').selectOption('deco');
  }
  assert.equal(await page.isDisabled('#season-add'), true, 'Add is off at 8');
  assert.equal(await page.isVisible('#season-full'), true);
  assert.match(await page.textContent('#season-full'), /8 seasons is the most/);
  await page.locator('#season-list .season-remove').last().click();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'season-add');
  assert.equal(await page.isDisabled('#season-add'), false);
  await saveSettings(page);
  assert.equal((await stored(page)).seasons.length, 7);
  const ten = Array.from({ length: 10 }, (_, i) => ({ id: `i${i}`, name: `Imported ${i}`, from: '03-01', to: '03-02', frameId: 'deco' }));
  await openSettings(page);
  await page.setInputFiles('#import-file', { name: 's.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ seasons: ten })) });
  await page.waitForFunction(() => document.querySelectorAll('#season-list .season-row').length === 10);
  assert.equal(await page.isDisabled('#season-add'), true);
  await saveSettings(page);
  assert.deepEqual((await stored(page)).seasons.map((s) => s.name), ten.map((s) => s.name));
  check('6 V2, V3: a faulty row is refused and gets the focus, Add stops at 8, and ten imported seasons are all kept');
});

// 7. V5 and the text of V7.
const LOST = { id: 'x', name: 'Lost', from: '12-01', to: '12-02', profile: false, source: COLLECTION, frameId: '' };
seasonCase('7', { settings: seed({ maxContentRating: 'PG-13', profiles: [KIDS], seasons: [season({ profile: 'k' }), LOST] }), clock: { time: '2026-10-05T12:00:00' } }, async ({ page, app }) => {
  await open(page, app);
  await openSettings(page);
  assert.equal(await page.textContent('#slot-status'), 'Saved: in force now: G (Halloween season) until 1 Nov 00:00.');
  assert.deepEqual(await page.locator('#season-list .season-now').evaluateAll((all) => all.map((el) => el.hidden)), [false, true], 'only the season of the day is marked');
  assert.equal((await rows(page))[1].show, 'Profile: missing');
  await page.click('#profile-list .profile-remove');
  assert.equal(await page.textContent('#profile-error'), '“Kids” is used by the Halloween season. Change or remove that season first.');
  assert.equal(await page.locator('#profile-list .profile-row').count(), 1);
  await page.locator('#season-list .season-show').first().selectOption('collection:101');
  await page.click('#profile-list .profile-remove');
  assert.equal(await page.locator('#profile-list .profile-row').count(), 0, 'no season uses it any more');
  assert.equal(await page.locator('#season-list .season-show option', { hasText: 'Kids' }).count(), 0, 'the deleted profile is no longer offered');
  await saveSettings(page);
  assert.deepEqual((await stored(page)).seasons[1], LOST, 'an unchanged choice is stored as it was (V1)');
  // D260 3: every season of the day with an effect is marked, not only the winner; with the limit off a profile has none.
  for (const [limit, want] of [['PG-13', [false, true, false]], ['', [true, true, false]]]) {
    const marked = await page.context().newPage();
    await marked.addInitScript(
      ({ limit, seasons }) => {
        const s = JSON.parse(localStorage.getItem('plexPoster.settings'));
        localStorage.setItem('plexPoster.settings', JSON.stringify({ ...s, maxContentRating: limit, profiles: [], seasons }));
      },
      { limit, seasons: [season({ profile: 'gone' }), LOST, season({ id: 'w', name: 'Week', from: '10-04', to: '10-06', frameId: 'gallery' })] },
    );
    await open(marked, app);
    await openSettings(marked);
    const hidden = await marked.locator('#season-list .season-now').evaluateAll((all) => all.map((el) => el.hidden));
    assert.deepEqual(hidden, want, `marked with the limit '${limit}'`);
  }
  check('7 V5, V7: a profile a season uses is not deleted, and the status line names the season and its end');
});

// 8. V8: behind the PIN, and nothing in kiosk mode.
const PIN = '2468';
const auth = await createPinAuth(PIN);
seasonCase('8', { settings: seed({ settingsPinHash: auth.hash, settingsPinSalt: auth.salt, kioskMode: true, seasons: [season({ frameId: 'gallery' })] }), clock: { time: '2026-10-05T12:00:00' } }, async ({ page, app }) => {
  await open(page, app);
  const closed = () => page.evaluate(() => !document.getElementById('settings').open);
  const pin = (want) => page.waitForFunction((w) => document.getElementById('pin-dialog').open === w, want, { timeout: 5000 });
  for (const route of [() => page.keyboard.press('s'), () => page.evaluate(() => document.querySelector('[data-action="settings"]').click())]) {
    await route();
    await pin(true);
    assert.equal(await closed(), true, 'the PIN is asked first');
    assert.equal(await page.isVisible('#season-editor'), false);
    await page.click('#pin-cancel');
    await pin(false);
    assert.equal(await closed(), true);
    assert.equal(await page.isVisible('#season-editor'), false);
  }
  const shows = () => page.evaluate(() => [document.body.innerText, ...[...document.querySelectorAll('input, textarea')].map((el) => el.value)].some((text) => text.includes('Halloween')));
  assert.equal(await shows(), false, 'nothing on the display shows the season');
  await page.keyboard.press('s');
  await pin(true);
  for (const d of PIN) await page.click(`#pin-dialog [data-key="${d}"]`);
  await page.click('#pin-dialog [data-key="ok"]');
  await page.waitForSelector('#settings[open]');
  assert.equal(await page.isVisible('#season-editor'), true);
  assert.equal(await shows(), true, 'the reading sees the name once Settings is open');
  check('8 V8: the editor is only in Settings, behind the PIN; kiosk mode shows no season');
});

// 9. B6 and B7.
seasonCase('9', { settings: seed({ maxContentRating: 'R', seasons: [season({ profile: 'gone' })] }), clock: { time: '2026-10-05T12:00:00' } }, async ({ page, app }) => {
  await open(page, app);
  const seen = await sample(page, 10);
  assert.deepEqual(seen, [1], `a missing profile gives G: ${seen}`);
  const pinned = await page.context().newPage();
  await pinned.addInitScript(() => {
    const s = JSON.parse(localStorage.getItem('plexPoster.settings'));
    localStorage.setItem('plexPoster.settings', JSON.stringify({ ...s, staticRatingKey: '4', staticTitle: 'Popcorn Skies' }));
  });
  await pinned.clock.install({ time: '2026-09-30T23:59:00' });
  await open(pinned, app);
  await waitForTitle(pinned, [4]);
  await advance(pinned, 90_000);
  assert.equal(await onScreen(pinned), 4, 'the pinned R poster stays up in the G season');
  assert.equal(await pinned.evaluate(() => document.body.classList.contains('poster-blocked')), false);
  check('9 B6, B7: a season with a missing profile gives G, and a pinned poster stays up');
});

// 10. B8 with only a frame, the household limit on and off.
for (const limit of ['PG-13', '']) {
  seasonCase(`10 ${limit}`, { settings: seed({ maxContentRating: limit, seasons: [season({ frameId: 'gallery' })] }), clock: { time: '2026-09-30T23:40:00' } }, async ({ page, app }) => {
    await open(page, app);
    await frameIs(page, 'marquee');
    await page.evaluate(() => (window.__noReload = true));
    const alt = await activeAlt(page);
    await pastMidnight(page, '2026-09-30');
    await frameIs(page, 'gallery');
    assert.equal(await activeAlt(page), alt, 'the poster stays');
    await pastMidnight(page, '2026-10-31');
    await frameIs(page, 'marquee');
    assert.equal(await activeAlt(page), alt);
    assert.equal(await page.evaluate(() => window.__noReload), true, 'no reload');
    check(`10 B8: a season with only a frame begins and ends at midnight, household limit ${limit || 'off'}`);
  });
}

// 11. B8 with only a collection, on and off.
for (const limit of ['PG-13', '']) {
  seasonCase(`11 ${limit}`, { settings: seed({ maxContentRating: limit, seasons: [season({ source: COLLECTION })] }), clock: { time: '2026-09-30T23:40:00' } }, async ({ page, app }) => {
    await open(page, app);
    await refreshUntil(page, [3]); // not in the collection, allowed under PG-13
    await page.evaluate(() => (window.__alts = []));
    await pastMidnight(page, '2026-09-30');
    const inSeason = limit ? [2, 6] : [2, 4, 6];
    await waitForTitle(page, inSeason);
    const after = (await page.evaluate(() => window.__alts)).map(titleNo);
    assert.ok(after.every((t) => inSeason.includes(t) || t === 3), `from midnight on: ${after}`);
    assert.ok(!limit || !after.includes(4), 'never one above the limit');
    check(`11 B8: a poster outside the season's collection comes off at midnight, household limit ${limit || 'off'}`);
  });
}

// 12. B11: with frame rotation on, the season's frame is the only change.
const ROTATING = { frameRotation: 'daily', frameRotationFrames: ['deco', 'neon'], seasons: [season({ to: '10-05', frameId: 'gallery' })] };
const rotationOf = (md) => frameInForce({ ...ROTATING, frameId: 'marquee' }, { date: new Date(`2026-${md}T12:00:00`) });
const frames = async (page) => (await page.evaluate(() => window.__frames)).map((src) => src.replace(/^.*\//, '').replace(/\..*$/, ''));

seasonCase('12', { settings: seed(ROTATING), clock: { time: '2026-09-30T23:40:00' } }, async ({ page, app }) => {
  await open(page, app);
  await frameIs(page, rotationOf('09-30'));
  await pastMidnight(page, '2026-09-30');
  await frameIs(page, 'gallery');
  assert.deepEqual(await frames(page), [rotationOf('09-30'), 'gallery'], 'the one change at midnight');
  await page.reload();
  await posterShown(page);
  await frameIs(page, 'gallery');
  assert.deepEqual(await frames(page), ['gallery'], 'a reload on a season day');
  await page.evaluate(() => (window.__frames = [window.__frames.at(-1)]));
  await pastMidnight(page, '2026-10-05');
  await frameIs(page, rotationOf('10-06'));
  assert.deepEqual(await frames(page), ['gallery', rotationOf('10-06')], "the one change at the season's end");
  const late = await page.context().newPage();
  await late.clock.install({ time: '2020-01-01T12:00:00' });
  await open(late, app);
  await frameIs(late, 'marquee');
  await late.clock.setSystemTime(new Date('2026-10-01T12:00:00'));
  await advance(late, 3000);
  await frameIs(late, 'gallery');
  assert.deepEqual(await frames(late), ['marquee', 'gallery'], 'a clock that is set late brings no rotation frame first');
  check("12 B11: a season's frame replaces the rotation in one change, at midnight, on a reload, with a late clock and at its end");
});

// ---------- run ----------

const WORKERS = Number(process.env.E2E_SEASONS_WORKERS || 2);
if (process.env.E2E_SEASONS_ONLY) {
  const only = new RegExp(process.env.E2E_SEASONS_ONLY);
  cases.splice(0, cases.length, ...cases.filter((c) => only.test(c.name)));
}
const failures = [];
let nextCase = 0;
await Promise.all(
  Array.from({ length: WORKERS }, async () => {
    while (nextCase < cases.length) {
      const { name, opts, fn } = cases[nextCase++];
      try {
        await withApp(opts, fn);
      } catch (err) {
        failures.push({ name, err });
      }
    }
  }),
);
for (const { name, err } of failures) console.error(`case ${name} failed:\n${err?.stack || err}`);
if (failures.length) process.exit(1);
