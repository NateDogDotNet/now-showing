// The caption on the marquee and the frame per poster source (2.6, phase `marquee-captions`): rows M1 to M19, L1 to L7, F1 and F2. Cases 1 to 14.
//
// No assertion depends on real elapsed time: the page's clock starts on 2026-06-01 and, once paused, moves only when the case runs it; after each
// step the case waits until the mock has answered what the page asked, and every other wait is for a state. The real-time bounds are only there so
// that a failing case ends. A file is held until the case lets it go. Crossfades are off (crossfadeMs 0) so no fade of real time runs. Every case has its own mock Plex (serveArgs: []).

import assert from 'node:assert/strict';
import { withApp } from './lib.mjs';

const cases = [];
const mCase = (name, opts, fn) => cases.push({ name, opts: { serveArgs: [], viewport: { width: 1080, height: 1920 }, clock: { time: new Date('2026-06-01T12:00:00') }, ...opts }, fn });
const check = (name) => console.log(`  ok  ${name}`);

const seed = (extra = {}) => (app) => ({
  plexToken: 'demo-token',
  serverUrl: `http://127.0.0.1:${app.mockPort}`,
  libraryKey: '1',
  rotateSeconds: 3600,
  showNowPlaying: false,
  pixelShift: false,
  crossfadeMs: 0,
  captions: true,
  ...extra,
});
/** Now playing is polled every 5 seconds of the page's clock. */
const watching = (extra = {}) => seed({ showNowPlaying: true, nowPlayingPollSeconds: 5, ...extra });
const PINNED = (key) => ({ staticRatingKey: key, staticTitle: 'pinned' });

/** A generous bound in real time on a wait for a state: it only ends a case that fails. */
const WAIT = 60_000;
const TITLES = { 1: 'The Grand Marquee', 2: 'Midnight Projector', 4: 'Popcorn Skies' };
const activeAlt = (page) => page.evaluate(() => document.querySelector('.poster-layer.active')?.alt || '');
const posterIs = (page, title) => page.waitForFunction((t) => document.querySelector('.poster-layer.active')?.alt === `Poster: ${t}`, title, { timeout: WAIT });
const posterShown = (page) => page.waitForFunction(() => [...document.querySelectorAll('.poster-layer.active')].some((i) => i.naturalWidth > 0), null, { timeout: WAIT });
const frameFile = (page) => page.evaluate(() => (document.getElementById('frame').getAttribute('src') || '').split('/').pop());
const frameShown = (page, file) =>
  page.waitForFunction((f) => (document.getElementById('frame').getAttribute('src') || '').endsWith(`/${f}`) && document.getElementById('frame').naturalWidth > 0, file, { timeout: WAIT });
/** What the caption says now: '' when it is hidden. */
const caption = (page) => page.evaluate(() => (document.getElementById('caption').hidden ? '' : document.getElementById('caption').textContent));
const captionIs = (page, words) => page.waitForFunction((w) => (document.getElementById('caption').hidden ? '' : document.getElementById('caption').textContent) === w, words, { timeout: WAIT });
const nextTask = (page) =>
  page.evaluate(() => new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => resolve();
    channel.port2.postMessage(0);
  }));
const breathe = () => new Promise((resolve) => setTimeout(resolve, 15));
/** Waits for a state the case itself can read. */
async function until(read, what) {
  const end = Date.now() + WAIT;
  while (!(await read())) {
    assert.ok(Date.now() < end, `never: ${what}`);
    await breathe();
  }
}

/** Requests a case holds: not waited for. */
const parked = new WeakSet();
/** Per page: the requests to the mock not yet answered, and how many polls of what is playing were made. */
const traffic = new WeakMap();
function track(page, app) {
  const t = { open: new Set(), polls: 0 };
  traffic.set(page, t);
  page.on('request', (req) => {
    const url = new URL(req.url());
    if (url.port !== String(app.mockPort)) return;
    t.open.add(req);
    if (url.pathname === '/status/sessions' && req.method() === 'GET') t.polls++;
  });
  for (const event of ['requestfinished', 'requestfailed']) page.on(event, (req) => t.open.delete(req));
  page.on('framenavigated', (frame) => frame === page.mainFrame() && t.open.clear()); // a request of the document before may never be reported
}
const polls = (page) => traffic.get(page).polls;
/** Waits until what the page asked the mock has been answered (held requests apart) and the page has had the tasks that follow. */
async function settle(page) {
  const busy = () => [...traffic.get(page).open].some((req) => !parked.has(req));
  do {
    await until(() => !busy(), 'the requests are answered');
    await nextTask(page);
    await nextTask(page);
  } while (busy());
}
/** Stops the page's clock where it is (a second on); from here it moves only when the case runs it. */
async function pause(page) {
  const end = Date.now() + WAIT;
  for (;;) {
    try {
      return await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    } catch (err) {
      if (Date.now() > end) throw err; // the clock ran past the second while the call was on its way: ask again
    }
  }
}
/** Runs the stopped clock a poll (5 seconds) at a time, so each poll's requests are answered before the next is due. */
async function seconds(page, n) {
  for (let left = n; left > 0; left -= 5) {
    await page.clock.runFor(5000);
    await settle(page);
  }
}
/** As `seconds`, until `read()` holds. */
async function secondsUntil(page, read, what) {
  const end = Date.now() + WAIT;
  while (!(await read())) {
    assert.ok(Date.now() < end, `never: ${what}`);
    await seconds(page, 5);
    await breathe();
  }
}
/** Runs the clock until `n` more polls have been made and answered. */
async function morePolls(page, n) {
  const want = polls(page) + n;
  await secondsUntil(page, () => polls(page) >= want, `${n} more polls`);
}
const refresh = (page) => page.evaluate(() => document.querySelector('[data-action="refresh"]').click());
async function nextPoster(page) {
  const was = await activeAlt(page);
  for (const end = Date.now() + WAIT; Date.now() < end; ) {
    await refresh(page);
    const changed = await page
      .waitForFunction((w) => { const a = document.querySelector('.poster-layer.active')?.alt || ''; return a !== '' && a !== w; }, was, { timeout: 5000 })
      .then(() => true, () => false);
    if (changed) return activeAlt(page);
  }
  assert.fail(`the poster never changed from ${was}`);
}
const store = (page, change) => page.evaluate((c) => localStorage.setItem('plexPoster.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('plexPoster.settings')), ...c })), change);
const openSettings = async (page) => {
  await page.evaluate(() => document.querySelector('[data-action="settings"]').click());
  await page.waitForSelector('#settings[open]');
};
const save = async (page) => {
  await page.click('#settings-save');
  await page.waitForFunction(() => !document.getElementById('settings').open);
};

/** Holds the requests that match, while armed, until `release()`. */
async function holder(page, pattern, { armed = false } = {}) {
  const state = { armed, parked: [], requests: [] };
  await page.route(pattern, (route) => {
    if (!state.armed) return route.fallback();
    parked.add(route.request());
    state.requests.push(route.request());
    return new Promise((resolve) => state.parked.push(() => {
      parked.delete(route.request());
      return route.fallback().then(resolve, resolve);
    }));
  });
  state.release = () => {
    state.armed = false;
    for (const go of state.parked.splice(0)) go();
  };
  return state;
}

/**
 * Notes, in `window.__seen`, the caption and the frame file at every change of the page (a mutation observer: after each task that changes it),
 * and in `window.__text` whether any of `window.__never` was ever anywhere in the document.
 */
const watchPage = (page, never = []) =>
  page.addInitScript((words) => {
    window.__seen = [];
    window.__found = [];
    new MutationObserver(() => {
      const el = document.getElementById('caption');
      const frame = document.getElementById('frame');
      if (!el || !frame) return;
      const now = { words: el.hidden ? '' : el.textContent, frame: (frame.getAttribute('src') || '').split('/').pop(), poster: document.querySelector('.poster-layer.active')?.alt || '' };
      const last = window.__seen.at(-1);
      if (!last || last.words !== now.words || last.frame !== now.frame || last.poster !== now.poster) window.__seen.push(now);
      const html = document.body.innerHTML.toLowerCase();
      for (const word of words) if (html.includes(word.toLowerCase())) window.__found.push(word);
    }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
  }, never);
const seen = (page) => page.evaluate(() => window.__seen);
const clearSeen = (page) => page.evaluate(() => (window.__seen.length = 0));
const found = (page) => page.evaluate(() => window.__found);

/** Every console line of the page, from now on. */
function consoleOf(page) {
  const lines = [];
  page.on('console', (message) => lines.push(message.text()));
  page.on('pageerror', (err) => lines.push(err.message));
  return lines;
}
/** No line of the console or of the Diagnostics log has one of `names` in it. */
async function notLogged(page, lines, names) {
  await page.evaluate(() => document.querySelector('[data-action="diagnostics"]').click());
  await page.waitForSelector('#diagnostics[open]');
  const logged = await page.evaluate(() => [...document.querySelectorAll('#diag-log li')].map((li) => li.textContent));
  assert.ok(logged.length > 0, 'the log has lines to look in');
  const text = [...lines, ...logged].join('\n').toLowerCase();
  for (const name of names) assert.ok(!text.includes(name.toLowerCase()), `${name} is in a log line`);
}

/** The boxes of the frame, the caption and its line on screen, and what the styles say. */
const geometry = (page) =>
  page.evaluate(() => {
    const rect = (node) => { const r = node.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
    const el = document.getElementById('caption');
    const line = el.querySelector('span');
    const style = getComputedStyle(el);
    return {
      frame: rect(document.getElementById('frame')), el: rect(el), line: rect(line), lineHeight: line.offsetHeight, size: parseFloat(line.style.fontSize), elHeight: el.offsetHeight,
      ink: style.color, plate: style.backgroundColor, opacity: style.opacity, visibility: style.visibility, font: style.fontFamily,
    };
  });
const rgb = (hex) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
/** The caption box of `[x, y, w, h]` percent of the frame image, on screen, with the frame `f` turned `rotation` degrees. */
function turned(f, [x, y, w, h], rotation) {
  const at = (u, v) => (rotation === 90 ? [1 - v, u] : rotation === 180 ? [1 - u, 1 - v] : rotation === 270 ? [v, 1 - u] : [u, v]);
  const [a, b] = [at(x / 100, y / 100), at((x + w) / 100, (y + h) / 100)];
  return { x: f.x + Math.min(a[0], b[0]) * f.w, y: f.y + Math.min(a[1], b[1]) * f.h, w: Math.abs(a[0] - b[0]) * f.w, h: Math.abs(a[1] - b[1]) * f.h };
}
const near = (got, want, label, by = 1) => {
  for (const k of ['x', 'y', 'w', 'h']) assert.ok(Math.abs(got[k] - want[k]) <= by, `${label}: ${k} ${got[k]} is ${want[k]}`);
};
const inside = (small, big, label, by = 1) =>
  assert.ok(small.x >= big.x - by && small.y >= big.y - by && small.x + small.w <= big.x + big.w + by && small.y + small.h <= big.y + big.h + by, `${label}: ${JSON.stringify(small)} inside ${JSON.stringify(big)}`);

// ---------- 1: L1, and the three marquees ----------
// Every style with a place, with the words drawn into the three marquees as measured on their pixels (x0, y0, x1, y1 percent).
const DRAWN = { marquee: [8.7, 2.5, 91.5, 8.3], 'marquee-narrow': [8.8, 2.5, 91.4, 8.5], 'marquee-glow': [8.7, 2.7, 91.3, 9.1] };
mCase('1', { settings: seed() }, async ({ page, app }) => {
  await page.goto(app.url);
  const { FRAMES } = await import('../../js/frames.js');
  const styled = FRAMES.filter((f) => f.caption);
  assert.equal(styled.length, 7);
  for (const f of styled) {
    await store(page, { frameId: f.id });
    await page.reload();
    await posterShown(page);
    await frameShown(page, f.src.split('/').pop());
    await captionIs(page, 'NOW SHOWING');
    const g = await geometry(page);
    const box = turned(g.frame, [f.caption.x, f.caption.y, f.caption.w, f.caption.h], 0);
    near(g.el, box, `${f.id}: the element is the box`);
    inside(g.line, box, `${f.id}: the line`);
    assert.ok(Math.abs(g.line.x + g.line.w / 2 - (box.x + box.w / 2)) <= 1, `${f.id}: centred across`);
    assert.ok(Math.abs(g.line.y + g.line.h / 2 - (box.y + box.h / 2)) <= 1.5, `${f.id}: centred down`);
    assert.ok(g.lineHeight < g.size * 1.5, `${f.id}: one line (${g.lineHeight} at ${g.size})`);
    assert.ok(g.size <= (g.elHeight * f.caption.size) / 100 + 0.6 && g.size >= (g.elHeight * f.caption.size * 0.6) / 100 - 0.6, `${f.id}: size ${g.size}`);
    assert.equal(g.ink, rgb(f.caption.ink), `${f.id}: ink`);
    assert.equal(g.plate, rgb(f.caption.plate), `${f.id}: plate`);
    assert.equal(g.opacity, '1');
    assert.equal(g.visibility, 'visible');
    assert.ok(g.font.startsWith(f.caption.font.split(',')[0].replace(/'/g, '"')) || g.font.startsWith(f.caption.font.split(',')[0]), `${f.id}: font ${g.font}`);
    if (!DRAWN[f.id]) continue;
    // Where the words are drawn into the image, the screen is the plate and nothing else once the caption's own letters are taken away.
    const [x0, y0, x1, y1] = DRAWN[f.id];
    const words = turned(g.frame, [x0, y0, x1 - x0, y1 - y0], 0);
    inside(words, g.el, `${f.id}: the drawn words under the plate`, 0.5);
    const style = await page.addStyleTag({ content: '#caption > span { visibility: hidden; }' });
    const png = await page.screenshot({ clip: { x: words.x, y: words.y, width: words.w, height: words.h } });
    await style.evaluate((node) => node.remove());
    const off = await page.evaluate(async ({ data, plate }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
      const g2 = c.getContext('2d', { willReadFrequently: true });
      g2.drawImage(img, 0, 0);
      const d = g2.getImageData(0, 0, c.width, c.height).data;
      const want = [1, 3, 5].map((i) => parseInt(plate.slice(i, i + 2), 16));
      let count = 0;
      for (let i = 0; i < d.length; i += 4) if (want.some((v, k) => Math.abs(d[i + k] - v) > 2)) count++;
      return count;
    }, { data: png.toString('base64'), plate: f.caption.plate });
    assert.equal(off, 0, `${f.id}: ${off} pixels of the drawn words show`);
  }
  check('1 the 7 styles with a place: NOW SHOWING in its box, in its ink on its plate; no drawn word shows on the three marquees');
});

// ---------- 2: M1 with the player ----------
mCase('2', { settings: watching({ captionPlayer: true }) }, async ({ page, app, mock }) => {
  const lines = consoleOf(page);
  await page.goto(app.url);
  await posterShown(page);
  await captionIs(page, 'NOW SHOWING');
  await pause(page);
  await mock.play(2, { player: '<b>x</b>' });
  await secondsUntil(page, async () => (await caption(page)) === 'NOW PLAYING IN <b>x</b>', 'the playing caption');
  assert.equal(await page.evaluate(() => document.querySelectorAll('#caption b').length), 0, 'the name is text, never markup');
  assert.equal(await page.evaluate(() => document.querySelector('#caption > span').innerText), 'NOW PLAYING IN <B>X</B>', 'drawn in capitals');
  assert.equal(await activeAlt(page), `Poster: ${TITLES[2]}`);
  await mock.stop();
  await secondsUntil(page, async () => (await caption(page)) === 'NOW SHOWING', 'NOW SHOWING after the stop');
  // A name too long for the box is cut with an ellipsis, and the words before it stay (L3).
  await mock.play(1, { player: 'The very long name of the television in the room at the far end of the upstairs corridor' });
  await secondsUntil(page, async () => (await caption(page)).endsWith('…'), 'a shortened name');
  assert.ok((await caption(page)).startsWith('NOW PLAYING IN The very'), await caption(page));
  const g = await geometry(page);
  inside(g.line, g.el, 'the shortened line');
  // L7: in a box too narrow even for a shortened name there is no caption and no plate. No built-in style is that narrow, so an overlay of the
  // case's own is given such a box.
  const narrow = await page.evaluate(async () => {
    const { createCaption } = await import('./js/captions.js');
    const el = document.body.appendChild(document.createElement('div'));
    const overlay = createCaption({ el });
    const ctx = (w) => ({
      poster: { ratingKey: '1', source: 'now-playing' },
      session: { ratingKey: '1', playerTitle: 'Kitchen' },
      settings: { captions: true, captionPlayer: true },
      date: new Date(),
      box: { stage: { w: 1000, h: 1500 } },
      frame: { caption: { x: 0, y: 0, w, h: 7, size: 75, ink: '#ffffff', font: 'serif', plate: '#000000' } },
    });
    const look = () => [el.hidden, el.textContent];
    overlay.update(ctx(90));
    const wide = look();
    overlay.update(ctx(10));
    const small = look();
    el.remove();
    return { wide, small };
  });
  assert.deepEqual(narrow, { wide: [false, 'NOW PLAYING IN Kitchen'], small: [true, ''] });
  await notLogged(page, lines, ['<b>x</b>', 'The very long name', 'Kitchen']);
  check('2 NOW PLAYING IN the player, set as text; stop: NOW SHOWING; a long name is shortened and NOW PLAYING IN stays whole; too narrow: none');
});

// ---------- 3: M6 and M7 ----------
mCase('3', { settings: watching(PINNED('2')) }, async ({ page, app, mock }) => {
  await page.goto(app.url);
  await posterIs(page, TITLES[2]);
  await captionIs(page, 'NOW SHOWING');
  await pause(page);
  await mock.play(1);
  await secondsUntil(page, async () => (await caption(page)) === 'NOW PLAYING' && (await activeAlt(page)) === `Poster: ${TITLES[1]}`, 'the playing title over the pinned one');
  await page.clock.resume();
  await store(page, { showNowPlaying: false });
  await page.reload();
  await posterIs(page, TITLES[2]);
  await captionIs(page, 'NOW SHOWING');
  await pause(page);
  await seconds(page, 12);
  assert.equal(await caption(page), 'NOW SHOWING');
  assert.equal(await activeAlt(page), `Poster: ${TITLES[2]}`);
  check('3 something plays over a pinned poster: NOW PLAYING; with "Show what is playing" off: NOW SHOWING for the pinned title');
});

// ---------- 4: M8 ----------
mCase('4', { settings: watching({ frameNowPlaying: 'neon' }) }, async ({ page, app, mock }) => {
  await watchPage(page);
  const household = await holder(page, '**/assets/frames/marquee.png', { armed: true });
  await mock.play(1);
  await page.goto(app.url);
  await pause(page);
  await page.clock.runFor(21_000); // the first apply gives up on the held household frame, and the playing title comes with its own
  await settle(page);
  await secondsUntil(page, async () => (await caption(page)) === 'NOW PLAYING' && (await frameFile(page)) === 'neon.svg', 'playing, with its frame');
  await page.clock.runFor(61_000); // the household frame may be tried again
  await settle(page);
  await clearSeen(page);
  await mock.down();
  await secondsUntil(page, async () => (await caption(page)) === 'NOW SHOWING', 'the words go back at the failed poll');
  assert.equal(await frameFile(page), 'neon.svg', 'the frame waits for the household one');
  household.release();
  await frameShown(page, 'marquee.png');
  await captionIs(page, 'NOW SHOWING');
  assert.ok((await seen(page)).every((s) => !(s.words.includes('PLAYING') && s.frame === 'marquee.png')), `never the frame before the words: ${JSON.stringify(await seen(page))}`);
  // The same when the title stops while its poster is pinned: the poster stays up, and neither the words nor the frame stay.
  await mock.up();
  await page.clock.resume();
  await mock.play(2);
  await store(page, PINNED('2'));
  await page.reload();
  await posterIs(page, TITLES[2]);
  await frameShown(page, 'neon.svg');
  await captionIs(page, 'NOW PLAYING');
  await pause(page);
  await clearSeen(page);
  await mock.stop();
  await secondsUntil(page, async () => (await caption(page)) === 'NOW SHOWING' && (await frameFile(page)) === 'marquee.png', 'NOW SHOWING on the household frame');
  assert.equal(await activeAlt(page), `Poster: ${TITLES[2]}`);
  assert.ok((await seen(page)).every((s) => !(s.words.includes('PLAYING') && s.frame === 'marquee.png')), 'never the frame before the words');
  check('4 the server goes down, or a pinned title stops: the words go back in that poll, the frame once decoded, never before the words');
});

// ---------- 5: a title the limit hides (M11) ----------
mCase('5', { settings: watching({ captionPlayer: true, frameNowPlaying: 'neon', maxContentRating: 'PG', ...PINNED('2') }) }, async ({ page, app, mock }) => {
  await watchPage(page, ['Kitchen']);
  await mock.play(4, { player: 'Kitchen' }); // R
  await page.goto(app.url);
  await posterIs(page, TITLES[2]);
  await captionIs(page, 'NOW SHOWING');
  await pause(page);
  await morePolls(page, 3);
  assert.equal(await caption(page), 'NOW SHOWING');
  assert.deepEqual(await found(page), [], 'the player was never on the page');
  assert.ok((await seen(page)).every((s) => !s.words.includes('PLAYING')), 'nor NOW PLAYING on the sign');
  assert.ok((await seen(page)).every((s) => s.frame !== 'neon.svg'), 'the playing frame never came');
  assert.equal(await frameFile(page), 'marquee.png');
  check('5 an R title plays under a PG limit: no player, no NOW PLAYING, no playing frame');
});

// ---------- 6: M14 ----------
mCase('6', { settings: seed({ randomPoolSize: 4 }) }, async ({ page, app }) => {
  await page.addInitScript(() => {
    const real = HTMLImageElement.prototype.decode;
    window.__hold = false; // while true no poster layer's decode ends, so nothing takes the blocked poster's place
    HTMLImageElement.prototype.decode = function () {
      if (!window.__hold || !this.classList.contains('poster-layer')) return real.call(this);
      return new Promise(() => {});
    };
    new MutationObserver(() => {
      if (document.body?.classList.contains('poster-blocked') && window.__atBlock === undefined) {
        const el = document.getElementById('caption');
        window.__atBlock = { hidden: el.hidden, words: el.textContent, shown: el.getClientRects().length };
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] });
  });
  await page.goto(app.url);
  await posterShown(page);
  for (let i = 0; i < 20 && (await activeAlt(page)) !== `Poster: ${TITLES[4]}`; i++) await nextPoster(page);
  assert.equal(await activeAlt(page), `Poster: ${TITLES[4]}`, 'the R title is up');
  await captionIs(page, 'NOW SHOWING');
  await openSettings(page);
  await page.check('#household-toggle');
  await page.evaluate(() => (window.__hold = true));
  await save(page);
  await page.waitForFunction(() => window.__atBlock !== undefined);
  assert.deepEqual(await page.evaluate(() => window.__atBlock), { hidden: true, words: '', shown: 0 }, 'gone in the task of the poster');
  await nextTask(page);
  assert.equal(await caption(page), '', 'and stays gone');
  check('6 the limit takes the poster off: the caption and its plate go in the same task');
});

// ---------- 7: M15, M16, M17, and a household with no frame ----------
mCase('7', { settings: watching({ captions: false, frameNowPlaying: 'neon', frameComingSoon: 'drive-in', ...PINNED('2') }) }, async ({ page, app, mock }) => {
  await watchPage(page);
  await page.goto(app.url);
  await posterIs(page, TITLES[2]);
  await pause(page);
  await mock.play(1);
  await secondsUntil(page, async () => (await frameFile(page)) === 'neon.svg' && (await activeAlt(page)) === `Poster: ${TITLES[1]}`, 'neon for the playing title');
  assert.equal(await caption(page), '', 'captions off: no words');
  assert.equal(await page.evaluate(() => document.getElementById('caption').getClientRects().length), 0, 'and no plate');
  await mock.stop();
  await secondsUntil(page, async () => (await frameFile(page)) === 'marquee.png', 'the household frame again');
  await mock.post('release', { ratingKey: '2', date: '2027-01-01' });
  await page.clock.resume();
  await page.reload();
  await posterIs(page, TITLES[2]);
  await frameShown(page, 'drive-in.svg');
  assert.equal(await caption(page), '', 'the coming frame with no caption');
  assert.ok((await seen(page)).every((s) => s.words === ''), 'no words at any time with captions off');
  // M15: captions on, then off again from the Save on.
  await store(page, { captions: true });
  await page.reload();
  await captionIs(page, 'COMING SOON');
  await openSettings(page);
  await page.uncheck('input[name="captions"]');
  await save(page);
  assert.equal(await caption(page), '');
  assert.equal(await frameFile(page), 'drive-in.svg', 'the frame stays');
  // M16: a style with no place, a custom image, no frame.
  for (const [change, file] of [[{ frameId: 'gallery' }, 'gallery.svg'], [{ frameId: 'custom', customFrameUrl: 'assets/frames/marquee-glow.png?own' }, 'marquee-glow.png?own'], [{ frameId: 'none' }, '']]) {
    await store(page, { captions: true, frameNowPlaying: '', frameComingSoon: '', ...change });
    await page.reload();
    await posterIs(page, TITLES[2]);
    if (file) await frameShown(page, file);
    else await page.waitForFunction(() => document.getElementById('frame').hidden);
    assert.equal(await caption(page), '', `${change.frameId}: no caption`);
  }
  // A household with no frame and a frame for what is playing: the frame comes with the title and goes with it.
  await store(page, { frameNowPlaying: 'neon' });
  await page.reload();
  await posterIs(page, TITLES[2]);
  assert.equal(await page.evaluate(() => document.getElementById('frame').hidden), true, 'no frame to start');
  await pause(page);
  await mock.play(1);
  await secondsUntil(page, async () => (await frameFile(page)) === 'neon.svg' && (await caption(page)) === 'NOW PLAYING', 'neon over no frame');
  await clearSeen(page);
  await mock.stop();
  await secondsUntil(page, () => page.evaluate(() => document.getElementById('frame').hidden), 'no frame again');
  assert.equal(await caption(page), '');
  assert.ok((await seen(page)).every((s) => !(s.words.includes('PLAYING') && s.frame === '')), 'never no frame under the playing words');
  check('7 captions off: the frames still follow, no words; no place, custom image or no frame: no caption; no frame + playing: neon comes and goes');
});

// ---------- 8: L4 ----------
mCase('8', { viewport: { width: 1280, height: 720 }, settings: seed({ frameId: 'marquee', pixelShiftMinutes: 1 }) }, async ({ page, app }) => {
  await page.goto(app.url);
  const { FRAMES } = await import('../../js/frames.js');
  const { x, y, w, h } = FRAMES[0].caption;
  for (const rotation of [0, 90, 180, 270]) {
    await store(page, { rotation, pixelShift: rotation === 90 });
    await page.reload();
    await posterShown(page);
    await frameShown(page, 'marquee.png');
    await captionIs(page, 'NOW SHOWING');
    const look = async (label) => {
      await page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
      const g = await geometry(page);
      if (rotation % 180) assert.ok(g.frame.w > g.frame.h, `${label}: the frame is turned`);
      const box = turned(g.frame, [x, y, w, h], rotation);
      near(g.el, box, label);
      inside(g.line, box, `${label}: the line`);
      return g.frame;
    };
    const before = await look(`rotation ${rotation}`);
    if (rotation !== 90) continue;
    await pause(page);
    await page.clock.runFor(61_000);
    const after = await look('rotation 90, after a pixel-shift step');
    assert.notDeepEqual(after, before, 'the stage moved');
    await page.clock.resume();
  }
  check('8 at 0, 90, 180 and 270 degrees, and after a pixel-shift step, the caption lies in its box turned with the frame');
});

// ---------- 9: M3 and M9 ----------
mCase('9', { settings: watching({ frameComingSoon: 'neon', ...PINNED('2') }) }, async ({ page, app, mock }) => {
  await watchPage(page);
  // Title 1 is released later from the start; title 2, the pinned one, only once it is up.
  await mock.post('release', { ratingKey: '1', date: '2027-01-01' });
  await page.goto(app.url);
  await posterIs(page, TITLES[2]);
  await captionIs(page, 'NOW SHOWING');
  await pause(page);
  await mock.play(1);
  await secondsUntil(page, async () => (await activeAlt(page)) === `Poster: ${TITLES[1]}`, 'title 1 plays');
  // The pinned title is read again when the other stops: it brings its words and its frame with its poster.
  await mock.post('release', { ratingKey: '2', date: '2027-01-01' });
  await clearSeen(page);
  await mock.stop();
  await secondsUntil(page, async () => (await activeAlt(page)) === `Poster: ${TITLES[2]}` && (await frameFile(page)) === 'neon.svg', 'the pinned title is back');
  await captionIs(page, 'COMING SOON');
  const back = (await seen(page)).filter((s) => s.poster === `Poster: ${TITLES[2]}`);
  assert.deepEqual(back[0], { words: 'COMING SOON', frame: 'neon.svg', poster: `Poster: ${TITLES[2]}` }, 'words and frame changed with the poster');
  // M9: the server is down and the page starts again: a cached poster says the same, in one task.
  await page.clock.resume();
  await mock.down();
  await page.reload();
  await posterShown(page);
  await frameShown(page, 'neon.svg');
  await captionIs(page, 'COMING SOON');
  const shown = (await seen(page)).filter((s) => s.poster);
  assert.equal(shown[0].words, 'COMING SOON', JSON.stringify(shown));
  assert.equal(shown[0].frame, 'neon.svg', JSON.stringify(shown));
  check('9 a release date still to come: COMING SOON on the coming frame, with the poster; the same from the cache with the server down');
});

// ---------- 10: M18 ----------
mCase('10', { settings: watching({ captionPlayer: true, maxContentRating: 'PG', ...PINNED('2') }) }, async ({ page, app, mock }) => {
  await watchPage(page, ['Bedroom']);
  const lines = consoleOf(page);
  await mock.play(2, { player: 'Kitchen' });
  await page.goto(app.url);
  await posterIs(page, TITLES[2]);
  await captionIs(page, 'NOW PLAYING IN Kitchen');
  await pause(page);
  await mock.play(4, { player: 'Bedroom' }); // R: hidden
  await secondsUntil(page, async () => (await caption(page)) === 'NOW SHOWING', 'A is not playing any more');
  await morePolls(page, 2);
  assert.equal(await caption(page), 'NOW SHOWING');
  assert.deepEqual(await found(page), [], 'the other player is nowhere');
  // The same without the pin, while the next poster's image is held.
  await page.clock.resume();
  await mock.play(2, { player: 'Kitchen' });
  await store(page, { staticRatingKey: '', staticTitle: '' });
  await page.reload();
  await posterIs(page, TITLES[2]);
  await captionIs(page, 'NOW PLAYING IN Kitchen');
  await page.evaluate(() => caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))));
  const posters = await holder(page, '**/photo/:/transcode*', { armed: true });
  await pause(page);
  await mock.play(4, { player: 'Bedroom' });
  await secondsUntil(page, async () => posters.parked.length > 0, 'the next poster is asked for');
  assert.equal(await activeAlt(page), `Poster: ${TITLES[2]}`);
  assert.equal(await caption(page), 'NOW SHOWING', 'A says nothing of the other title while the next one loads');
  assert.deepEqual(await found(page), []);
  posters.release();
  await page.waitForFunction((t) => document.querySelector('.poster-layer.active')?.alt !== `Poster: ${t}`, TITLES[2], { timeout: WAIT });
  assert.deepEqual(await found(page), []);
  await notLogged(page, lines, ['Kitchen', 'Bedroom']);
  check('10 another title plays in "Bedroom": "Bedroom" is nowhere on the page, and A says NOW SHOWING, pinned or while the next poster loads');
});

// ---------- 11: M19 ----------
mCase('11', { clock: { time: new Date('2026-06-01T11:50:00') }, settings: seed({ frameComingSoon: 'neon', ...PINNED('2') }) }, async ({ page, app, mock }) => {
  const added = new Date('2026-05-18T12:00:00').getTime() / 1000; // 14 days before noon
  await mock.post('added', { ratingKey: '2', at: String(added) });
  await watchPage(page);
  await page.goto(app.url);
  await posterIs(page, TITLES[2]);
  await frameShown(page, 'neon.svg');
  await captionIs(page, 'COMING SOON');
  await page.clock.pauseAt(new Date('2026-06-01T11:59:00'));
  await seconds(page, 2);
  await page.clock.runFor(118_000);
  assert.equal(await page.evaluate(() => new Date().getMinutes()), 1, 'past noon');
  assert.equal(await caption(page), 'COMING SOON');
  assert.equal(await frameFile(page), 'neon.svg');
  await page.clock.pauseAt(new Date('2026-06-01T23:59:50'));
  assert.equal(await caption(page), 'COMING SOON', 'still the same day');
  await clearSeen(page);
  await page.clock.runFor(15_000);
  await frameShown(page, 'marquee.png');
  await captionIs(page, 'NOW SHOWING');
  // The words change in the midnight task with neon still up; the frame comes later, once decoded.
  const states = (await seen(page)).map((s) => `${s.words} on ${s.frame}`);
  assert.deepEqual(states.filter((s) => s !== 'COMING SOON on neon.svg'), ['NOW SHOWING on neon.svg', 'NOW SHOWING on marquee.png'], 'the frame follows the words');
  check('11 the 14 days end at noon: nothing changes until midnight, then the words and, once decoded, the frame');
});

// ---------- 12: M8 and M18 with a slow frame ----------
for (const [variant, pin] of [['pinned', PINNED('2')], ['not pinned', {}]]) {
  mCase(`12 ${variant}`, { settings: watching({ captionPlayer: true, frameNowPlaying: 'neon', frameId: 'deco', maxContentRating: 'PG', ...pin }) }, async ({ page, app, mock }) => {
    await watchPage(page);
    const deco = await holder(page, '**/assets/frames/deco.svg', { armed: true });
    const posters = await holder(page, '**/photo/:/transcode*');
    await mock.play(2, { player: 'Kitchen' });
    await page.goto(app.url);
    await pause(page);
    await page.clock.runFor(21_000); // the first apply gives up on the held frame
    await settle(page);
    await secondsUntil(page, async () => (await caption(page)) === 'NOW PLAYING IN Kitchen' && (await frameFile(page)) === 'neon.svg', 'A plays, on neon');
    await page.clock.runFor(61_000); // the household frame may be tried again
    await settle(page);
    await page.evaluate(() => caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))));
    await clearSeen(page);
    posters.armed = !pin.staticRatingKey;
    await mock.play(4, { player: 'Bedroom' }); // R: hidden, so only that A is over
    await morePolls(page, 1);
    await captionIs(page, 'NOW SHOWING'); // the clock has not moved since that poll: no later one can be what did it
    assert.equal(await frameFile(page), 'neon.svg', 'neon stays while deco is held');
    if (!pin.staticRatingKey) {
      await until(() => posters.parked.length > 0, 'the next poster is asked for');
      assert.equal(await activeAlt(page), `Poster: ${TITLES[2]}`);
      assert.equal(await caption(page), 'NOW SHOWING', 'gone before either arrives');
    }
    deco.release();
    await frameShown(page, 'deco.svg');
    await captionIs(page, 'NOW SHOWING');
    assert.ok((await seen(page)).every((s) => !(s.words.includes('Kitchen') && s.frame === 'deco.svg')), 'deco never under NOW PLAYING IN Kitchen');
    posters.release();
    if (variant === 'not pinned') check('12 a slow frame: NOW SHOWING in the poll that ends the session, neon stays, deco follows; with and without the pin');
  });
}

// ---------- 13 and 14: the limit starts to hide the title that plays (D254 1) ----------
const onScreen = (page) => page.evaluate(() => ({
  words: document.getElementById('caption').hidden ? '' : document.getElementById('caption').textContent,
  label: document.getElementById('player-label').hidden ? '' : document.getElementById('player-label').textContent,
}));
const HIDDEN = { words: 'NOW SHOWING', label: '' };
/** Title 4 (R) is pinned and plays in "Kitchen" under an R limit; the poll is far off. */
const playingPinned = (extra) => watching({ captionPlayer: true, showPlayer: true, nowPlayingPollSeconds: 600, maxContentRating: 'R', ...PINNED('4'), ...extra });
const playsInKitchen = async (page) => {
  await posterIs(page, TITLES[4]);
  await captionIs(page, 'NOW PLAYING IN Kitchen');
  assert.equal((await onScreen(page)).label, 'Playing in Kitchen');
};

mCase('13', { clock: { time: new Date('2026-06-01T14:57:00') }, settings: playingPinned({ frameNowPlaying: 'neon', limitSlots: [{ start: '00:00', limit: 'R' }, { start: '15:00', limit: 'PG' }] }) }, async ({ page, app, mock }) => {
  await watchPage(page);
  await mock.play(4, { player: 'Kitchen' });
  await page.goto(app.url);
  await playsInKitchen(page);
  await frameShown(page, 'neon.svg');
  await page.clock.pauseAt(new Date('2026-06-01T14:59:40'));
  await settle(page);
  assert.deepEqual(await onScreen(page), { words: 'NOW PLAYING IN Kitchen', label: 'Playing in Kitchen' }, 'before the boundary');
  const before = polls(page);
  await clearSeen(page);
  await page.clock.runFor(25_000);
  assert.deepEqual(await onScreen(page), HIDDEN, 'from the task of the boundary');
  await frameShown(page, 'marquee.png');
  assert.equal(polls(page), before, 'no poll did it');
  assert.ok((await seen(page)).every((s) => !(s.words.includes('PLAYING') && s.frame === 'marquee.png')), 'never the frame before the words');
  assert.equal(await activeAlt(page), `Poster: ${TITLES[4]}`, 'the pinned poster stays');
  await morePolls(page, 1);
  assert.deepEqual(await onScreen(page), HIDDEN, 'and after the next poll');
  check('13 a slot lowers the limit under a playing pinned title: no player, no NOW PLAYING, the frame back, before any poll');
});

/** The held poll has not been answered and has not timed out: the adapter gives up on it after 8 seconds of the page's clock. */
const onItsWay = async (page, sessions) => {
  await nextTask(page);
  assert.equal(sessions.parked.length, 1, 'one poll is held');
  assert.ok(traffic.get(page).open.has(sessions.requests.at(-1)), 'and it is still on its way');
};
/** The name, NOW PLAYING, the label and the playing frame are gone while the held poll is still on its way. */
const goneWhileAsked = async (page, sessions) => {
  assert.deepEqual(await onScreen(page), HIDDEN, 'from the task of the boundary');
  await frameShown(page, 'marquee.png');
  await onItsWay(page, sessions);
  assert.ok((await seen(page)).every((s) => !(s.words.includes('PLAYING') && s.frame === 'marquee.png')), 'never the frame before the words');
  assert.equal(await activeAlt(page), `Poster: ${TITLES[4]}`, 'the pinned poster stays');
};
const NAMED = { words: 'NOW PLAYING IN Kitchen', label: 'Playing in Kitchen' };
const R_THEN_PG = [{ start: '00:00', limit: 'R' }, { start: '15:00', limit: 'PG' }];
const slotted = () => playingPinned({ frameNowPlaying: 'neon', limitSlots: R_THEN_PG });

mCase('13 a poll on its way', { clock: { time: new Date('2026-06-01T14:57:00') }, settings: slotted() }, async ({ page, app, mock }) => {
  await watchPage(page);
  const sessions = await holder(page, '**/status/sessions*');
  await mock.play(4, { player: 'Kitchen' });
  await page.goto(app.url);
  await playsInKitchen(page);
  await frameShown(page, 'neon.svg');
  await page.clock.pauseAt(new Date('2026-06-01T14:59:57'));
  await settle(page);
  sessions.armed = true;
  await page.evaluate(() => window.dispatchEvent(new Event('online'))); // a poll that nothing forces
  await until(() => sessions.parked.length > 0, 'a poll is on its way');
  assert.deepEqual(await onScreen(page), NAMED, 'before the boundary');
  await clearSeen(page);
  await page.clock.runFor(4000);
  await goneWhileAsked(page, sessions);
  sessions.release();
  await settle(page);
  assert.deepEqual(await onScreen(page), HIDDEN, 'the answer asked for under the old limit names no one');
  check('13 a poll on its way at the boundary: the player goes before the answer, and the answer does not bring it back');
});

mCase('13 a Save that rebuilds the client', { clock: { time: new Date('2026-06-01T14:57:00') }, settings: slotted() }, async ({ page, app, mock }) => {
  await watchPage(page);
  const sessions = await holder(page, '**/status/sessions*');
  await mock.play(4, { player: 'Kitchen' });
  await page.goto(app.url);
  await playsInKitchen(page);
  // The same server at another address (its id is the recorded one), so the pin stays and the client is built again.
  const { MediaContainer } = await (await fetch(`http://127.0.0.1:${app.mockPort}/identity`)).json();
  await store(page, { serverId: MediaContainer.machineIdentifier });
  await page.reload();
  await playsInKitchen(page);
  await frameShown(page, 'neon.svg');
  await openSettings(page);
  await page.fill('#settings input[name="serverUrl"]', `http://localhost:${app.mockPort}`);
  await page.clock.pauseAt(new Date('2026-06-01T14:59:57'));
  await settle(page);
  sessions.armed = true;
  await page.evaluate(() => document.getElementById('settings-save').click());
  await until(() => sessions.parked.length > 0, "the new client's first poll is on its way");
  assert.equal(new URL(sessions.requests.at(-1).url()).hostname, 'localhost', 'asked by the new client');
  assert.deepEqual(await onScreen(page), NAMED, 'the Save itself hides nothing');
  await clearSeen(page);
  await page.clock.runFor(4000);
  await goneWhileAsked(page, sessions);
  sessions.release();
  await settle(page);
  assert.deepEqual(await onScreen(page), HIDDEN);
  check('13 a Save has rebuilt the client and its first poll is on its way at the boundary: the player goes');
});

mCase('13 a forced poll answered as the limit drops', { clock: { time: new Date('2026-06-01T14:57:00') }, settings: slotted() }, async ({ page, app, mock }) => {
  const sessions = await holder(page, '**/status/sessions*');
  const posters = await holder(page, '**/photo/:/transcode*');
  await mock.play(4, { player: 'Kitchen' });
  await page.goto(app.url);
  await playsInKitchen(page);
  await frameShown(page, 'neon.svg');
  await page.clock.pauseAt(new Date('2026-06-01T14:59:50'));
  await settle(page);
  await page.evaluate(() => caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))));
  sessions.armed = true;
  posters.armed = true;
  await refresh(page);
  await until(() => sessions.parked.length > 0, 'the forced poll is on its way');
  // The wall clock passes the boundary with no timer run: the once-a-second check has not seen it, only the answer can.
  await page.clock.setSystemTime(new Date('2026-06-01T15:00:01'));
  assert.deepEqual(await onScreen(page), NAMED, 'nothing has looked at the clock yet');
  sessions.release();
  await until(() => posters.parked.length > 0, 'its poster is asked for');
  assert.deepEqual(await onScreen(page), HIDDEN, 'while the poster it chose is still on its way');
  posters.release();
  await settle(page);
  assert.deepEqual(await onScreen(page), HIDDEN);
  check('13 a forced poll answered as the limit drops: the player goes before its poster has come');
});

mCase('14 a poster on its way', { settings: watching({ captionPlayer: true, showPlayer: true, maxContentRating: 'R', ...PINNED('4') }) }, async ({ page, app, mock }) => {
  await watchPage(page);
  const posters = await holder(page, '**/photo/:/transcode*');
  await page.goto(app.url);
  await posterIs(page, TITLES[4]);
  await captionIs(page, 'NOW SHOWING');
  await openSettings(page);
  await page.selectOption('#settings select[name="maxContentRating"]', 'PG');
  await pause(page);
  await settle(page);
  await page.evaluate(() => caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))));
  posters.armed = true;
  await mock.play(4, { player: 'Kitchen' });
  await secondsUntil(page, () => posters.parked.length > 0, 'the playing poster is asked for');
  await page.evaluate(() => document.getElementById('settings-save').click());
  await nextTask(page);
  await clearSeen(page);
  posters.release();
  await settle(page);
  await morePolls(page, 1);
  assert.deepEqual(await onScreen(page), HIDDEN);
  assert.ok((await seen(page)).every((s) => !s.words.includes('PLAYING')), `the poster that was on its way says no NOW PLAYING: ${JSON.stringify(await seen(page))}`);
  check('14 a poster on its way at the Save comes up without the player');
});

mCase('14 a poster waiting for its frame', { settings: watching({ captionPlayer: true, showPlayer: true, frameNowPlaying: 'neon', maxContentRating: 'R', ...PINNED('4') }) }, async ({ page, app, mock }) => {
  await watchPage(page);
  const neon = await holder(page, '**/assets/frames/neon.svg', { armed: true });
  await page.goto(app.url);
  await posterIs(page, TITLES[4]);
  await captionIs(page, 'NOW SHOWING');
  await openSettings(page);
  await page.selectOption('#settings select[name="maxContentRating"]', 'PG');
  await pause(page);
  await settle(page);
  await mock.play(4, { player: 'Kitchen' });
  await secondsUntil(page, () => neon.parked.length > 0, 'the playing poster waits for its frame');
  await page.evaluate(() => document.getElementById('settings-save').click());
  await nextTask(page);
  await clearSeen(page);
  neon.release();
  await settle(page);
  await morePolls(page, 1);
  assert.deepEqual(await onScreen(page), HIDDEN);
  assert.ok((await seen(page)).every((s) => !s.words.includes('PLAYING') && s.frame !== 'neon.svg'), `the poster that was waiting comes without the session: ${JSON.stringify(await seen(page))}`);
  check('14 a poster waiting for its frame at the Save comes up without the session');
});

mCase('14 the limit is not for what is playing', { settings: playingPinned({ limitNowPlaying: false }) }, async ({ page, app, mock }) => {
  const sessions = await holder(page, '**/status/sessions*');
  await mock.play(4, { player: 'Kitchen' });
  await page.goto(app.url);
  await playsInKitchen(page);
  await openSettings(page);
  await page.selectOption('#settings select[name="maxContentRating"]', 'PG');
  await pause(page);
  await settle(page);
  sessions.armed = true; // the poll after the Save cannot name the player again before the case has looked
  await page.evaluate(() => document.getElementById('settings-save').click());
  await until(() => sessions.parked.length > 0, 'the poll after the Save is on its way');
  assert.deepEqual(await onScreen(page), NAMED);
  sessions.release();
  await settle(page);
  assert.deepEqual(await onScreen(page), NAMED);
  check('14 with the limit not applied to what is playing, the player stays named');
});

mCase('14', { settings: playingPinned({}) }, async ({ page, app, mock }) => {
  const deco = await holder(page, '**/assets/frames/deco.svg', { armed: true });
  await mock.play(4, { player: 'Kitchen' });
  await page.goto(app.url);
  await playsInKitchen(page);
  await frameShown(page, 'marquee.png');
  await openSettings(page);
  await page.selectOption('#settings select[name="maxContentRating"]', 'PG');
  await page.selectOption('#frame-select', 'deco');
  await pause(page);
  await settle(page);
  const before = polls(page);
  await page.evaluate(() => document.getElementById('settings-save').click());
  await nextTask(page);
  assert.deepEqual(await onScreen(page), HIDDEN, 'in the task of the Save');
  assert.equal(await frameFile(page), 'marquee.png', 'the new frame has not come yet');
  assert.equal(polls(page), before, 'no poll did it');
  deco.release();
  await frameShown(page, 'deco.svg');
  assert.deepEqual(await onScreen(page), HIDDEN);
  check('14 a Save lowers the limit under it and names a slow frame: the name goes in the task of the Save');
});

// Every case has a browser and a mock of its own, so a few run at once: the spec stays well inside its time limit on a loaded machine.
const queue = [...cases];
async function worker() {
  for (let c = queue.shift(); c; c = queue.shift()) {
    try {
      await withApp(c.opts, (args) => {
        track(args.page, args.app);
        return c.fn(args);
      });
    } catch (err) {
      queue.length = 0;
      console.error(`FAIL case ${c.name}`);
      throw err;
    }
  }
}
await Promise.all([worker(), worker(), worker()]);
