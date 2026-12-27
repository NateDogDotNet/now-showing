// The upgrade notice (R-UPG-8, D247): the words shown once after an upgrade, and where its Open settings goes. In a spec of its own because
// preset.spec.mjs with these cases ran longer than 100 s. Every case names pixelShift: false and dailyReload: false (convention 7).

import assert from 'node:assert/strict';
import { createPinAuth } from '../../js/kiosk.js';
import { TOKEN } from '../../scripts/mock-tmdb.mjs';
import { withApp } from './lib.mjs';

const check = (name) => console.log(`  ok  ${name}`);
const PIN = '2468';
const auth = await createPinAuth(PIN);

const seed = (extra = {}) => (app) => ({
  plexToken: 'demo-token',
  serverUrl: `http://127.0.0.1:${app.mockPort}`,
  libraryKey: '1',
  pixelShift: false,
  dailyReload: false,
  sleepEnabled: false,
  nightDim: false,
  nightDimLevel: 30,
  nightDimTarget: 'frame',
  ...extra,
});

const isOpen = (page, id) => page.evaluate((i) => document.getElementById(i).open, id);
const provisionedBody = (app) => JSON.stringify({ plexToken: 'demo-token', serverUrl: `http://127.0.0.1:${app.mockPort}`, libraryKey: '1', showNowPlaying: false, pixelShift: false, dailyReload: false });
// The library, collection and playlist lists answer late.
const slowLists = (page) =>
  page.route(/\/(library\/sections|playlists)/, async (route) => {
    await new Promise((done) => setTimeout(done, 1500));
    await route.continue();
  });

// ---- the upgrade toast (R-UPG-8, D247): U1 to U5 ----
// Sets the marker once per tab (null removes it), so a reload keeps whatever the app wrote since.
const markerOnce = (page, value) =>
  page.addInitScript((v) => {
    if (sessionStorage.getItem('__markerCleared')) return;
    sessionStorage.setItem('__markerCleared', '1');
    if (v === null) localStorage.removeItem('plexPoster.whatsNew');
    else localStorage.setItem('plexPoster.whatsNew', v);
  }, value);
const marker = (page) => page.evaluate(() => localStorage.getItem('plexPoster.whatsNew'));
const toastState = (page) => page.evaluate(() => ({ hidden: document.getElementById('toast').hidden, text: document.getElementById('toast').textContent, buttons: [...document.querySelectorAll('#toast button')].map((b) => b.textContent) }));
const waitToast = (page) => page.waitForFunction(() => !document.getElementById('toast').hidden && /What's new in 2\.6/.test(document.getElementById('toast').textContent), null, { timeout: 10000 });
const settled = async (page) => {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
};
const posterUp = (page) => page.waitForFunction(() => [...document.querySelectorAll('.poster-layer')].some((i) => i.naturalWidth > 0), null, { timeout: 15000 });
const NOTICE = "What's new in 2.6: five new frames that can change by day or week, captions on the marquee, poster transitions, On this day, a QR code to the title, and seasonal schedules.";
// Every source a household can have. A TMDB-only household has a key and no server.
const HOUSEHOLDS = [
  ['plex', { settings: seed() }],
  ['jellyfin', { settings: seed({ serverType: 'jellyfin' }) }],
  ['emby', { settings: seed({ serverType: 'emby' }) }],
  ['tmdb', { serveArgs: [], tmdb: true, settings: { serverType: 'tmdb', tmdbKey: TOKEN, libraryKey: 'movie/popular', libraryKeys: ['movie/popular'], libraryNames: ['Popular'], showNowPlaying: false, pixelShift: false, dailyReload: false } }],
];
const TWO_SERVERS = { serverName: 'Mock Plex', servers: [{ id: '90000000000000000000000000000001', type: 'jellyfin', url: 'http://127.0.0.1:1', token: 'jf-demo-token', userId: '', name: 'Mock Jellyfin' }] };

// Each case runs even when an earlier one failed, and prints one "ok  U<n>" line; the file fails at the end if any did not.
const failed = [];
async function u(id, what, body) {
  try {
    await body();
    check(`${id} ${what}`);
  } catch (err) {
    failed.push(id);
    console.log(`  FAIL ${id} ${err.message.split('\n')[0]}`);
  }
}

// One load from the marker `old`: the words once with their one action, the marker moves on, and nothing after a reload.
// `draws` is false for the Jellyfin and Emby households, which point at the Plex mock and so never put a poster up.
async function toldOnce(page, app, old, label, draws = true) {
  await markerOnce(page, old);
  await page.goto(app.url);
  await waitToast(page);
  const t = await toastState(page);
  assert.equal(t.text.replace('Open settings', '').trim(), NOTICE, `${label}: the words: ${t.text}`);
  assert.deepEqual(t.buttons, ['Open settings'], `${label}: one action`);
  assert.equal(await marker(page), '2.6.0', `${label}: the marker is written`);
  await page.reload();
  if (draws) await posterUp(page);
  await settled(page);
  assert.ok(!(await toastState(page)).text.includes("What's new"), `${label}: not shown again after a reload`);
}

await u('U1', 'a configured display with marker 2.5.0 is told once', async () => {
  await withApp({ settings: seed() }, async ({ page, app }) => toldOnce(page, app, '2.5.0', 'marker 2.5.0'));
  // The harness default (the marker of this release present) shows nothing.
  await withApp({ settings: seed() }, async ({ page, app }) => {
    await page.goto(app.url);
    await posterUp(page);
    await settled(page);
    assert.ok(!(await toastState(page)).text.includes("What's new"), 'marker present: no toast');
  });
  // K60: an upgraded stored install with a config.json beside it is still told.
  await withApp({ settings: seed() }, async ({ page, context, app }) => {
    await context.route('**/config.json', (route) => route.fulfill({ contentType: 'application/json', body: provisionedBody(app) }));
    await toldOnce(page, app, '2.5.0', 'stored install beside config.json');
  });
});

await u('U2', 'the same for no marker, 2.4 and 2.4.3', async () => {
  for (const old of [null, '2.4', '2.4.3']) await withApp({ settings: seed() }, async ({ page, app }) => toldOnce(page, app, old, `marker ${old}`));
});

await u('U3', 'a Plex, a Jellyfin, an Emby and a TMDB-only household are each told once', async () => {
  for (const [type, opts] of HOUSEHOLDS) await withApp(opts, async ({ page, app }) => toldOnce(page, app, '2.5.0', `a ${type} household`, type === 'plex' || type === 'tmdb'));
});

// ---- U4: Open settings ----
const FRAME = '#frame-select';
const landed = async (page) => {
  await settled(page);
  await page
    .waitForFunction(
      (sel) => {
        const el = document.querySelector(sel);
        const b = el.getBoundingClientRect();
        const body = document.querySelector('#settings .sheet-body').getBoundingClientRect();
        return document.getElementById('settings').open && document.activeElement === el && b.top >= body.top - 1 && b.bottom <= body.bottom + 1 && b.left >= body.left - 1 && b.right <= body.right + 1;
      },
      FRAME,
      { timeout: 8000 },
    )
    .catch(() => {}); // the assertions report where it is if it never gets there
};
// Focus on the Frame select, inside the sheet body's visible box and not covered; at rotation 0 the Frame & layout section is at the top of the view.
const assertOnFrame = async (page, label, rotation = 0) => {
  await landed(page);
  const w = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    const b = el.getBoundingClientRect();
    const body = document.querySelector('#settings .sheet-body').getBoundingClientRect();
    return {
      focused: document.activeElement === el,
      focus: document.activeElement?.id || document.activeElement?.name || document.activeElement?.tagName,
      inView: b.top >= body.top - 1 && b.bottom <= body.bottom + 1 && b.left >= body.left - 1 && b.right <= body.right + 1,
      covered: document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2) !== el,
      sectionTop: document.getElementById('layout-fieldset').getBoundingClientRect().top - body.top,
    };
  }, FRAME);
  assert.equal(w.focused, true, `focus is on the Frame select ${label}: ${JSON.stringify(w)}`);
  assert.ok(w.inView && !w.covered, `the Frame select is in view ${label}: ${JSON.stringify(w)}`);
  if (rotation === 0) assert.ok(Math.abs(w.sectionTop) <= 2, `Frame & layout is at the top of the view ${label}: ${JSON.stringify(w)}`);
};
const press = async (page) => {
  await page.click('#toast button:has-text("Open settings")');
  await page.waitForFunction(() => document.getElementById('settings').open, null, { timeout: 5000 });
};
const start = async (page, app) => {
  await markerOnce(page, '2.5.0');
  await page.goto(app.url);
  await waitToast(page);
};
const PINNED = seed({ settingsPinHash: auth.hash, settingsPinSalt: auth.salt });
const typePin = async (page, digits) => {
  for (const d of digits) await page.click(`#pin-dialog [data-key="${d}"]`);
  await page.click('#pin-dialog [data-key="ok"]');
};

await u('U4', 'Open settings puts the Frame select in focus and in view, with a PIN set and without', async () => {
  for (const [width, height] of [[1280, 720], [390, 844]]) {
    await withApp({ settings: seed(), viewport: { width, height } }, async ({ page, app }) => {
      await start(page, app);
      await press(page);
      await assertOnFrame(page, `at ${width}x${height}`);
    });
  }
  await withApp(HOUSEHOLDS.find(([type]) => type === 'tmdb')[1], async ({ page, app }) => {
    await start(page, app);
    await press(page);
    await assertOnFrame(page, 'from a TMDB-only household');
  });
  await withApp({ settings: seed(TWO_SERVERS) }, async ({ page, app }) => {
    await start(page, app);
    await press(page);
    await assertOnFrame(page, 'from two servers');
  });
  // The lists above the section arrive late and make the sheet longer.
  await withApp({ settings: seed() }, async ({ page, app }) => {
    await slowLists(page);
    await start(page, app);
    await press(page);
    await assertOnFrame(page, 'once the late lists arrived');
  });
  // With a PIN: Settings waits for it, then lands on the Frame select.
  await withApp({ settings: PINNED }, async ({ page, app }) => {
    await start(page, app);
    await page.click('#toast button:has-text("Open settings")');
    await page.waitForFunction(() => document.getElementById('pin-dialog').open, null, { timeout: 5000 });
    assert.equal(await isOpen(page, 'settings'), false, 'Settings waits for the PIN');
    await typePin(page, PIN);
    await page.waitForFunction(() => document.getElementById('settings').open, null, { timeout: 5000 });
    await assertOnFrame(page, 'after the PIN');
  });
  // A wrong and a cancelled PIN open nothing, scroll nothing and move no focus.
  await withApp({ settings: PINNED }, async ({ page, app }) => {
    await page.addInitScript(() => {
      window.__layoutScrolls = 0;
      const scroll = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = function (...args) {
        if (this.id === 'layout-fieldset') window.__layoutScrolls++;
        return scroll.apply(this, args);
      };
    });
    await start(page, app);
    await page.click('#toast button:has-text("Open settings")');
    await page.waitForFunction(() => document.getElementById('pin-dialog').open, null, { timeout: 5000 });
    await typePin(page, '1357');
    await page.waitForFunction(() => document.getElementById('pin-dialog').open && document.getElementById('pin-error').textContent.trim() !== '', null, { timeout: 5000 });
    assert.equal(await isOpen(page, 'settings'), false, 'a wrong PIN opens nothing');
    await page.click('#pin-cancel');
    await page.waitForFunction(() => !document.getElementById('pin-dialog').open, null, { timeout: 5000 });
    assert.equal(await isOpen(page, 'settings'), false, 'a cancelled PIN opens nothing');
    assert.equal(await page.evaluate(() => document.activeElement?.id === 'frame-select'), false, 'no focus moved to the Frame select');
    assert.equal(await page.evaluate(() => window.__layoutScrolls), 0, 'Frame & layout was not scrolled while Settings stayed closed');
  });
  // D169 2: a sheet opened with the gear, scrolled away and cancelled keeps its place, so Open settings must scroll back.
  await withApp({ settings: seed() }, async ({ page, app }) => {
    await start(page, app);
    await page.keyboard.press('s');
    await page.waitForFunction(() => document.getElementById('settings').open, null, { timeout: 5000 });
    await settled(page);
    const away = await page.evaluate(() => {
      const b = document.querySelector('#settings .sheet-body');
      b.scrollTop = b.scrollHeight;
      return b.getBoundingClientRect().top - document.getElementById('layout-fieldset').getBoundingClientRect().bottom;
    });
    assert.ok(away > 0, `the sheet is scrolled past Frame & layout: ${away}`);
    await page.click('#settings-cancel');
    await page.waitForFunction(() => !document.getElementById('settings').open, null, { timeout: 5000 });
    assert.equal((await toastState(page)).hidden, false, 'the toast is still up after the gear open and Cancel');
    await press(page);
    await assertOnFrame(page, 'after a scrolled gear open and Cancel');
  });
  // D196 3, D197 1: at each rotation and at small screens the Frame select is in the sheet body's visible box with nothing over it.
  const SIZES = [[390, 844], [844, 390], [320, 568], [360, 300], [568, 320]];
  for (const [width, height] of SIZES) {
    for (const rotation of [0, 90, 180, 270]) {
      await withApp({ settings: seed({ rotation, ...TWO_SERVERS }), viewport: { width, height } }, async ({ page, app }) => {
        await start(page, app);
        await press(page);
        await assertOnFrame(page, `at ${width}x${height} rotation ${rotation}`, rotation);
      });
    }
  }
});

await u('U5', 'an unconfigured display gets the marker and no notice', async () => {
  for (const old of [null, '2.5.0']) {
    await withApp({ settings: { pixelShift: false, dailyReload: false } }, async ({ page, app }) => {
      await markerOnce(page, old);
      await page.goto(app.url);
      await page.waitForFunction(() => localStorage.getItem('plexPoster.whatsNew') === '2.6.0', null, { timeout: 10000 }); // written in the task that would show the toast
      assert.ok(!(await toastState(page)).text.includes("What's new"), `unconfigured, marker ${old}: no toast`);
    });
  }
  // K60 (D73): a first boot provisioned by config.json is a fresh install, not an upgrade. No stored settings and no marker.
  await withApp({ settings: {} }, async ({ page, context, app }) => {
    await context.addInitScript(() => {
      localStorage.removeItem('plexPoster.settings');
      localStorage.removeItem('plexPoster.whatsNew');
    });
    await context.route('**/config.json', (route) => route.fulfill({ contentType: 'application/json', body: provisionedBody(app) }));
    await page.goto(app.url);
    await posterUp(page);
    await settled(page);
    assert.ok(!(await toastState(page)).text.includes("What's new"), 'a fresh config.json install shows no upgrade toast');
    assert.equal(await marker(page), '2.6.0', 'the marker is written');
  });
});

assert.deepEqual(failed, [], `cases that failed: ${failed.join(', ')}`);
