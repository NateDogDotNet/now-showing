// Touch controls, labels and the shortcuts overlay (R-CTRL-1..3, U11-U13).
//   - the first touch on hidden controls only wakes them; a second tap acts (U12), and the rule never reaches
//     Settings or other dialogs, the empty card's buttons, a mouse, or the sleep veil's wake;
//   - control labels: a text label under each icon on `(hover: none)`, a tooltip on hover/focus on desktop, `always` / `never`;
//   - `?` opens a dialog generated from js/shortcuts.js; Esc closes it; `disableShortcuts` silences it;
//   - K36: in kiosk mode the long-press menu stays suppressed on the PIN keypad and other dialogs, but not in text fields.
// Every case names pixelShift: false (convention 7) and runs against its own mock server. A tap on a hidden control
// uses page.touchscreen.tap(x, y): page.tap(selector) waits for a hit target, and a hidden control has none.

import assert from 'node:assert/strict';
import { createPinAuth } from '../../js/kiosk.js';
import { defaults } from '../../js/settings.js';
import { listShortcuts } from '../../js/shortcuts.js';
import { withApp } from './lib.mjs';

const check = (name) => console.log(`  ok  ${name}`);
const cases = [];
const touchCase = (name, opts, fn) => cases.push({ name, opts: { serveArgs: [], ...opts }, fn });

const PHONE = { width: 390, height: 844 };
const PHONE_LANDSCAPE = { width: 844, height: 390 };
const TOUCH = { hasTouch: true, isMobile: true, viewport: PHONE };
const ACTIONS = ['settings', 'diagnostics', 'refresh', 'pause', 'pin', 'rotate', 'fullscreen'];

const seed =
  (extra = {}) =>
  (app) => ({
    plexToken: 'demo-token',
    serverUrl: `http://127.0.0.1:${app.mockPort}`,
    libraryKey: '1',
    showNowPlaying: false,
    rotateSeconds: 3600,
    pixelShift: false,
    ...extra,
  });

const posterShown = (page) =>
  page.waitForFunction(() => [...document.querySelectorAll('.poster-layer.active')].some((i) => i.naturalWidth > 0), null, { timeout: 15000 });
const animationsDone = (page) => page.waitForFunction(() => document.getAnimations().length === 0, null, { timeout: 15000 });

/** The boot wake has run and the controls have gone idle again (body.idle is only ever added by hideControls). */
const waitIdle = (page) =>
  page.waitForFunction(() => document.body.classList.contains('idle') && !document.getElementById('controls').classList.contains('visible'), null, { timeout: 15000 });
const controlsVisible = (page) => page.evaluate(() => document.getElementById('controls').classList.contains('visible'));
const isOpen = (page, id) => page.evaluate((i) => document.getElementById(i).open, id);
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('plexPoster.settings') || '{}'));
const until = async (fn, what, timeout = 6000) => {
  const t0 = Date.now();
  while (!(await fn())) {
    if (Date.now() - t0 > timeout) assert.fail(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 40));
  }
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** The centre of a control button on screen (works while the controls are hidden: only pointer-events are off). */
const centreOf = (page, selector) =>
  page.$eval(selector, (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
const tapAt = async (page, selector) => {
  const { x, y } = await centreOf(page, selector);
  await page.touchscreen.tap(x, y);
};

/** Loads a configured display and waits until its controls have hidden themselves. */
async function openIdle(page, app) {
  await page.goto(app.url);
  await posterShown(page);
  await waitIdle(page);
}

const angleOf = (page, selector) =>
  page.$eval(selector, (el) => {
    const m = getComputedStyle(el).transform.match(/matrix\(([^)]+)\)/);
    if (!m) return 0;
    const [a, b] = m[1].split(',').map(Number);
    return ((Math.round((Math.atan2(b, a) * 180) / Math.PI) % 360) + 360) % 360;
  });
const boxOf = (page, selector) =>
  page.$eval(selector, (el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  });
const inside = (b, w, h) => b.left >= -1 && b.top >= -1 && b.right <= w + 1 && b.bottom <= h + 1;

// ---------------------------------------------------------------- U12: the first tap only wakes the controls

const effects = {
  settings: { done: (page) => isOpen(page, 'settings'), expect: true },
  pin: { done: async (page) => Boolean((await stored(page)).staticRatingKey), expect: true },
  rotate: { done: async (page) => (await stored(page)).rotation ?? 0, expect: 90 },
};
for (const action of ['settings', 'pin', 'rotate']) {
  touchCase(`U12 a touch tap on the hidden ${action} button only reveals the controls; the second tap acts`, { ...TOUCH, settings: seed() }, async ({ page, app }) => {
    await openIdle(page, app);
    const effect = effects[action];
    const before = await effect.done(page);
    await tapAt(page, `#controls [data-action="${action}"]`);
    await until(() => controlsVisible(page), 'the first tap to reveal the controls');
    await pause(400); // a swallowed click must stay swallowed: give a wrongly delivered one time to land
    assert.equal(await effect.done(page), before, `the first tap did not ${action}`);
    assert.equal(await controlsVisible(page), true, 'the controls are showing');
    await animationsDone(page);
    await page.tap(`#controls [data-action="${action}"]`);
    await until(async () => (await effect.done(page)) === effect.expect, `the second tap to ${action}`);
    check(`U12 ${action}: first tap reveals only, second tap acts`);
  });
}

touchCase('U12 a tap on the bare stage reveals the controls and nothing else happens; the next tap on a visible control acts', { ...TOUCH, settings: seed() }, async ({ page, app }) => {
  await openIdle(page, app);
  await page.touchscreen.tap(PHONE.width / 2, 200);
  await until(() => controlsVisible(page), 'the stage tap to reveal the controls');
  await animationsDone(page);
  assert.equal(await isOpen(page, 'settings'), false);
  await page.tap('#controls [data-action="settings"]');
  await until(() => isOpen(page, 'settings'), 'Settings to open on the tap after the reveal');
  check('U12 stage tap reveals; the next tap acts');
});

// ---------------------------------------------------------------- U12: no swallow outside the rule

touchCase('U12 Settings open for longer than the hide delay: a touch tap on Save works on the first tap', { ...TOUCH, settings: seed() }, async ({ page, app }) => {
  await openIdle(page, app);
  await page.keyboard.press('s'); // opens Settings; its key press wakes the controls, which then hide again behind the sheet
  await until(() => isOpen(page, 'settings'), 'Settings to open');
  await waitIdle(page);
  await page.tap('#settings-save');
  await until(async () => !(await isOpen(page, 'settings')), 'Save to close Settings on the first tap');
  assert.equal((await stored(page)).libraryKey, '1', 'the save went through');
  check('U12 Save works on the first tap with the controls hidden');
});

touchCase('U12 a dialog other than Settings keeps its first tap too (Diagnostics Close)', { ...TOUCH, settings: seed() }, async ({ page, app }) => {
  await openIdle(page, app);
  await page.keyboard.press('d');
  await until(() => isOpen(page, 'diagnostics'), 'Diagnostics to open');
  await waitIdle(page);
  await page.tap('#diag-close');
  await until(async () => !(await isOpen(page, 'diagnostics')), 'Close to work on the first tap');
  check('U12 Diagnostics Close works on the first tap');
});

touchCase("U12 the empty-state card's Open settings works on the first tap", { ...TOUCH, settings: { pixelShift: false } }, async ({ page, app }) => {
  await page.goto(app.url);
  await page.waitForFunction(() => !document.getElementById('empty').hidden, null, { timeout: 15000 });
  await waitIdle(page);
  assert.equal(await controlsVisible(page), false);
  await page.tap('#empty [data-action="settings"]');
  await until(() => isOpen(page, 'settings'), 'Settings to open on the first tap');
  check('U12 Open settings works on the first tap');
});

touchCase('U12 a mouse click on a visible button works on the first click', { settings: seed() }, async ({ page, app }) => {
  await openIdle(page, app);
  await page.mouse.move(600, 300);
  await until(() => controlsVisible(page), 'the mouse to reveal the controls');
  await animationsDone(page);
  await page.click('#controls [data-action="settings"]');
  await until(() => isOpen(page, 'settings'), 'Settings to open on the first click');
  check('U12 a mouse click acts at once');
});

touchCase('U12 a keyboard activation of a control is never swallowed', { settings: seed() }, async ({ page, app }) => {
  await openIdle(page, app);
  await page.keyboard.press('Tab'); // wakes the controls and focuses the first button
  await until(() => controlsVisible(page), 'a key to reveal the controls');
  await page.keyboard.press('Enter');
  await until(() => isOpen(page, 'settings'), 'Enter on the focused Settings button');
  check('U12 keyboard activation unaffected');
});

const SLEEP_START = '2026-01-05T03:00:00'; // inside the default 01:00-07:00 window
touchCase('U12 a tap while the sleep veil is up wakes the display and triggers no control', { ...TOUCH, settings: seed({ sleepEnabled: true }), clock: { time: SLEEP_START } }, async ({ page, app }) => {
  await page.goto(app.url);
  await page.waitForFunction(() => document.body.classList.contains('asleep') && !document.getElementById('sleep-veil').hidden, null, { timeout: 15000 });
  const { x, y } = await centreOf(page, '#controls [data-action="settings"]');
  await page.touchscreen.tap(x, y);
  await page.waitForFunction(() => !document.body.classList.contains('asleep'), null, { timeout: 5000 });
  await pause(600);
  assert.equal(await page.isVisible('#sleep-veil'), false, 'the veil is gone');
  assert.equal(await isOpen(page, 'settings'), false, 'the tap did not open Settings');
  assert.equal(await page.getAttribute('#controls [data-action="pause"]', 'aria-pressed'), 'false');
  check('U12 sleep: the waking tap only wakes');
});

// ---------------------------------------------------------------- U11: labels

const labelsOf = (page) =>
  page.$$eval('#controls button', (buttons) =>
    buttons.map((b) => {
      const label = b.querySelector('.label');
      const svg = b.querySelector('svg').getBoundingClientRect();
      const r = label ? label.getBoundingClientRect() : null;
      return {
        action: b.dataset.action,
        aria: b.getAttribute('aria-label'),
        text: label ? label.textContent.trim() : null,
        display: label ? getComputedStyle(label).display : null,
        top: r?.top,
        left: r?.left,
        right: r?.right,
        bottom: r?.bottom,
        svgBottom: svg.bottom,
        svgCentre: svg.x + svg.width / 2,
        shown: Boolean(label && getComputedStyle(label).display !== 'none' && r.width > 0 && r.height > 0),
      };
    }),
  );
const revealControls = async (page) => {
  await page.mouse.move(600, 300);
  await until(() => controlsVisible(page), 'the controls to show');
  await animationsDone(page);
};

/** Every one of the 7 buttons shows a text label below its icon, centred under it, and the label is part of the accessible name. */
function assertStacked(rows, where) {
  assert.deepEqual(rows.map((r) => r.action), ACTIONS, `${where}: seven buttons`);
  for (const r of rows) {
    assert.equal(r.shown, true, `${where}: ${r.action} shows a label`);
    assert.ok(r.text, `${where}: ${r.action} label has text`);
    assert.ok(r.top >= r.svgBottom - 1, `${where}: ${r.action} label (${r.top}) is under the icon (${r.svgBottom})`);
    assert.ok(Math.abs((r.left + r.right) / 2 - r.svgCentre) <= 2, `${where}: ${r.action} label is centred under the icon`);
    assert.ok(r.aria.toLowerCase().includes(r.text.toLowerCase()), `${where}: label "${r.text}" is part of the accessible name "${r.aria}"`);
  }
}

touchCase('U11 (hover: none): a text label under each of the 7 icons, and the bar fits a phone', { ...TOUCH, settings: seed() }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  assert.equal(await page.evaluate(() => matchMedia('(hover: none)').matches), true, 'the context really is (hover: none)');
  await page.touchscreen.tap(PHONE.width / 2, 200);
  await until(() => controlsVisible(page), 'the controls to show');
  await animationsDone(page);
  assertStacked(await labelsOf(page), 'phone');
  const bar = await boxOf(page, '#controls');
  assert.ok(inside(bar, PHONE.width, PHONE.height), `the bar fits the phone: ${JSON.stringify(bar)}`);
  for (const sel of ['#controls button']) {
    for (const b of await page.$$eval(sel, (els) => els.map((e) => e.getBoundingClientRect().toJSON()))) {
      assert.ok(inside(b, PHONE.width, PHONE.height), `each button fits: ${JSON.stringify(b)}`);
      assert.ok(b.width >= 44 && b.height >= 44, `each button is at least 44 px: ${b.width}x${b.height}`);
    }
  }
  check('U11 touch: labels under all 7 icons; the bar wraps inside the phone');
});

touchCase('U11 (hover: none) at rotation 90 on a landscape phone: labels shown, bar inside the screen', { hasTouch: true, isMobile: true, viewport: PHONE_LANDSCAPE, settings: seed({ rotation: 90 }) }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  await page.touchscreen.tap(PHONE_LANDSCAPE.width / 2, 100);
  await until(() => controlsVisible(page), 'the controls to show');
  await animationsDone(page);
  assert.equal(await angleOf(page, '#controls'), 90, 'the bar rotates with the UI');
  const bar = await boxOf(page, '#controls');
  assert.ok(inside(bar, PHONE_LANDSCAPE.width, PHONE_LANDSCAPE.height), `the bar is inside the screen at rotation 90: ${JSON.stringify(bar)}`);
  const rows = await labelsOf(page);
  for (const r of rows) assert.equal(r.shown, true, `${r.action} label shown`);
  check('U11 rotation 90: labels and bar inside the screen');
});

touchCase('U11 desktop: no persistent label; a tooltip on hover and on keyboard focus', { settings: seed() }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  assert.equal(await page.evaluate(() => matchMedia('(hover: none)').matches), false);
  await revealControls(page);
  let rows = await labelsOf(page);
  assert.deepEqual(rows.map((r) => r.action), ACTIONS);
  for (const r of rows) {
    assert.equal(r.shown, false, `${r.action}: no persistent label at rest`);
    assert.ok(r.text, `${r.action} still has its label text for the tooltip`);
  }
  // Hover: that button's tooltip, and only that one.
  await page.hover('#controls [data-action="diagnostics"]');
  rows = await labelsOf(page);
  assert.deepEqual(rows.filter((r) => r.shown).map((r) => r.action), ['diagnostics'], 'hover shows exactly one tooltip');
  const tip = rows.find((r) => r.action === 'diagnostics');
  assert.match(tip.text, /Diagnostics/i);
  const bar = await boxOf(page, '#controls');
  assert.ok(tip.bottom <= bar.top + 1, 'the tooltip sits above the bar, not inside the layout of the buttons');
  assert.ok(tip.right <= 1280 && tip.left >= 0, 'and on screen');
  // Away from the buttons: gone again.
  await page.mouse.move(600, 300);
  await pause(100);
  assert.equal((await labelsOf(page)).filter((r) => r.shown).length, 0, 'the tooltip goes with the pointer');
  // Keyboard focus: Tab to a button.
  let focused = '';
  for (let i = 0; i < 4 && !focused; i++) {
    await page.keyboard.press('Tab');
    focused = await page.evaluate(() => document.activeElement?.closest('#controls') && document.activeElement.dataset.action);
  }
  assert.ok(focused, 'Tab reached a control');
  rows = await labelsOf(page);
  assert.deepEqual(rows.filter((r) => r.shown).map((r) => r.action), [focused], 'focus shows that button\'s tooltip');
  check('U11 desktop: tooltip on hover and focus, no persistent label');
});

touchCase("U11 controlLabels 'always' shows the labels on desktop too", { settings: seed({ controlLabels: 'always' }) }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  await revealControls(page);
  assertStacked(await labelsOf(page), 'desktop always');
  check("U11 'always' shows labels on desktop");
});

touchCase("U11 controlLabels 'never' shows no label on touch and no tooltip on desktop", { ...TOUCH, settings: seed({ controlLabels: 'never' }) }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  await page.touchscreen.tap(PHONE.width / 2, 200);
  await until(() => controlsVisible(page), 'the controls to show');
  await animationsDone(page);
  assert.equal((await labelsOf(page)).filter((r) => r.shown).length, 0, "no label on touch with 'never'");
  const bar = await boxOf(page, '#controls');
  assert.ok(inside(bar, PHONE.width, PHONE.height));
  check("U11 'never' on touch");
});

touchCase("U11 controlLabels 'never' shows no tooltip on desktop", { settings: seed({ controlLabels: 'never' }) }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  await revealControls(page);
  await page.hover('#controls [data-action="settings"]');
  assert.equal((await labelsOf(page)).filter((r) => r.shown).length, 0, "no tooltip with 'never'");
  check("U11 'never' on desktop");
});

// ---------------------------------------------------------------- U13: the shortcuts overlay

const shortcutRows = (page) =>
  page.$$eval('#shortcuts [data-shortcut]', (rows) => rows.map((r) => ({ key: r.dataset.shortcut, text: r.textContent.replace(/\s+/g, ' ').trim() })));

touchCase('U13 ? opens the shortcuts dialog listing the table; Esc closes it', { settings: seed() }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  assert.equal(await isOpen(page, 'shortcuts'), false);
  await page.keyboard.press('?');
  await until(() => isOpen(page, 'shortcuts'), 'the dialog to open');
  const rows = await shortcutRows(page);
  const table = listShortcuts(defaults());
  assert.ok(rows.length >= 8, `${rows.length} entries`);
  assert.deepEqual(rows.map((r) => r.key), table.map((s) => s.key), 'one row per table entry, in table order');
  for (const s of table) {
    const row = rows.find((r) => r.key === s.key);
    assert.ok(row.text.includes(s.label), `row ${s.key} shows "${s.label}": "${row.text}"`);
  }
  assert.equal(await page.evaluate(() => document.querySelector('#shortcuts').matches(':modal')), true, 'a modal dialog (top layer)');
  await page.keyboard.press('Escape');
  await until(async () => !(await isOpen(page, 'shortcuts')), 'Esc to close it');
  // The keys the table lists still work (KEYS is built from it).
  await page.keyboard.press(' ');
  await until(async () => (await page.getAttribute('#controls [data-action="pause"]', 'aria-pressed')) === 'true', 'space to pause');
  await page.keyboard.press('p');
  await until(async () => (await page.getAttribute('#controls [data-action="pause"]', 'aria-pressed')) === 'false', 'p to resume');
  check(`U13 ? lists ${rows.length} shortcuts from the table; Esc closes; space and p still pause`);
});

for (const [rotation, viewport] of [
  [90, { width: 1280, height: 720 }],
  [270, { width: 1280, height: 720 }],
  [0, PHONE],
]) {
  touchCase(`U13 the shortcuts dialog at rotation ${rotation} (${viewport.width}x${viewport.height}) is rotated with the UI and inside the screen`, { viewport, settings: seed({ rotation }) }, async ({ page, app }) => {
    await page.goto(app.url);
    await posterShown(page);
    await animationsDone(page);
    await page.keyboard.press('?');
    await until(() => isOpen(page, 'shortcuts'), 'the dialog to open');
    await animationsDone(page);
    assert.equal(await angleOf(page, '#shortcuts'), rotation, 'computed transform angle');
    const box = await boxOf(page, '#shortcuts');
    assert.ok(inside(box, viewport.width, viewport.height), `inside the viewport: ${JSON.stringify(box)}`);
    assert.ok(box.width > 100 && box.height > 100, 'and has a real size');
    check(`U13 rotation ${rotation}: angle and bounds`);
  });
}

touchCase('U13 with disableShortcuts ? does nothing', { settings: seed({ disableShortcuts: true }) }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  await page.keyboard.press('?');
  await pause(400);
  assert.equal(await isOpen(page, 'shortcuts'), false, 'the dialog stays closed');
  assert.equal(await page.evaluate(() => document.querySelector('dialog[open]') === null), true, 'no dialog opened at all');
  check('U13 disableShortcuts: ? does nothing');
});

/** Opens Diagnostics by touch (first tap reveals the controls, second opens), so it works with the shortcuts off. */
async function openDiagnosticsByTouch(page, app) {
  await openIdle(page, app);
  await tapAt(page, '#controls [data-action="diagnostics"]');
  await until(() => controlsVisible(page), 'the controls to appear');
  await tapAt(page, '#controls [data-action="diagnostics"]');
  await until(() => isOpen(page, 'diagnostics'), 'Diagnostics to open');
}

touchCase('R-CTRL-3 the Diagnostics "Keyboard shortcuts" button opens #shortcuts by touch', { ...TOUCH, settings: seed() }, async ({ page, app }) => {
  await openDiagnosticsByTouch(page, app);
  assert.equal(await isOpen(page, 'shortcuts'), false);
  await tapAt(page, '#diag-shortcuts');
  await until(() => isOpen(page, 'shortcuts'), 'the shortcuts dialog to open');
  const rows = await shortcutRows(page);
  assert.ok(rows.length >= 8, `${rows.length} entries`);
  assert.deepEqual(rows.map((r) => r.key), listShortcuts(defaults()).map((s) => s.key), 'the same list as ?');
  await page.keyboard.press('Escape');
  await until(async () => !(await isOpen(page, 'shortcuts')), 'Esc to close it');
  check(`R-CTRL-3 Diagnostics button: touch tap opens #shortcuts with ${rows.length} entries`);
});

touchCase('R-CTRL-3 with disableShortcuts the Diagnostics shortcuts button is hidden', { ...TOUCH, settings: seed({ disableShortcuts: true }) }, async ({ page, app }) => {
  await openDiagnosticsByTouch(page, app);
  const shown = await page.evaluate(() => {
    const b = document.getElementById('diag-shortcuts');
    return !!b && b.getClientRects().length > 0 && getComputedStyle(b).visibility !== 'hidden';
  });
  assert.equal(shown, false, 'the button is absent or hidden');
  check('R-CTRL-3 Diagnostics button hidden with disableShortcuts');
});

touchCase('U13 ? typed into a text field is text, not a shortcut', { settings: seed() }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  await page.keyboard.press('s');
  await until(() => isOpen(page, 'settings'), 'Settings to open');
  await page.evaluate(() => (document.getElementById('manual-connection').open = true));
  await page.fill('#settings-form [name="serverUrl"]', '');
  await page.click('#settings-form [name="serverUrl"]');
  await page.keyboard.press('?');
  assert.equal(await isOpen(page, 'shortcuts'), false);
  assert.equal(await page.inputValue('#settings-form [name="serverUrl"]'), '?');
  check('U13 ? in a field types');
});

// ---------------------------------------------------------------- r3: K58, TLM1-TLM4

touchCase('K58 unconfigured display: a touch tap on the #empty backdrop where the hidden Rotate button sits only reveals the bar; Open settings still works on the first tap', { ...TOUCH, settings: { pixelShift: false } }, async ({ page, app }) => {
  await page.goto(app.url);
  await page.waitForFunction(() => !document.getElementById('empty').hidden, null, { timeout: 15000 });
  await waitIdle(page);
  const { x, y } = await centreOf(page, '#controls [data-action="rotate"]');
  assert.equal(await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.id, [x, y]), 'empty', 'the hidden Rotate button sits under the #empty backdrop');
  await page.touchscreen.tap(x, y);
  await until(() => controlsVisible(page), 'the first tap to reveal the bar');
  await pause(400);
  assert.equal((await stored(page)).rotation ?? 0, 0, 'the first tap did not rotate');
  await animationsDone(page);
  await page.tap('#controls [data-action="rotate"]');
  await until(async () => (await stored(page)).rotation === 90, 'the second tap to rotate');
  check('K58 empty backdrop: first tap reveals only, second tap rotates');
});

touchCase('K58 the empty card itself is not swallowed: Open settings after the bar hid works on the first tap (backdrop rule leaves the card alone)', { ...TOUCH, settings: { pixelShift: false } }, async ({ page, app }) => {
  await page.goto(app.url);
  await page.waitForFunction(() => !document.getElementById('empty').hidden, null, { timeout: 15000 });
  await waitIdle(page);
  await page.tap('#empty [data-action="settings"]');
  await until(() => isOpen(page, 'settings'), 'Settings to open on the first tap');
  check('K58 Open settings first tap');
});

touchCase('TLM2 a touch press that yields no click, then Enter on a focused control button: the button acts', { settings: seed() }, async ({ page, app }) => {
  await openIdle(page, app);
  await page.evaluate(() =>
    document.getElementById('stage').dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true, cancelable: true })),
  ); // a press with no click after it (a long press into a context menu, say)
  await until(() => controlsVisible(page), 'the press to reveal the controls');
  await page.focus('#controls [data-action="settings"]');
  await page.keyboard.press('Enter');
  await until(() => isOpen(page, 'settings'), 'Enter on the focused Settings button');
  check('TLM2 keyboard Enter after an orphaned touch press acts');
});

touchCase('TLM1 Settings has a Control labels select (Auto / Always / Never); choosing Always shows labels on desktop after Save', { settings: seed() }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  await page.keyboard.press('s');
  await until(() => isOpen(page, 'settings'), 'Settings to open');
  const options = await page.$$eval('#settings-form select[name="controlLabels"] option', (os) => os.map((o) => o.value));
  assert.deepEqual(options, ['auto', 'always', 'never']);
  assert.equal(await page.inputValue('#settings-form select[name="controlLabels"]'), 'auto');
  await page.selectOption('#settings-form select[name="controlLabels"]', 'always');
  await page.click('#settings-save');
  await until(async () => !(await isOpen(page, 'settings')), 'Save to close Settings');
  assert.equal((await stored(page)).controlLabels, 'always');
  await revealControls(page);
  assertStacked(await labelsOf(page), 'desktop after Save');
  check('TLM1 Control labels select: Always shows labels on desktop');
});

touchCase('TLM3 the O key cap in the shortcuts dialog cannot be read as a zero', { settings: seed() }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  await page.keyboard.press('?');
  await until(() => isOpen(page, 'shortcuts'), 'the dialog to open');
  const cap = await page.$eval('#shortcuts [data-shortcut="o"] kbd', (k) => ({ text: k.textContent, aria: k.getAttribute('aria-label') }));
  assert.equal(cap.text, 'o', 'a lower-case o, not a capital that looks like 0');
  assert.match(cap.aria || '', /letter o/i, 'with an accessible "letter O" label');
  check('TLM3 O cap shows o with a "letter O" label');
});

touchCase('TLM4 opening Diagnostics does not put first focus on the Keyboard shortcuts button', { viewport: { width: 1920, height: 1080 }, settings: seed() }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  await page.keyboard.press('d');
  await until(() => isOpen(page, 'diagnostics'), 'Diagnostics to open');
  const active = await page.evaluate(() => document.activeElement?.id || document.activeElement?.className || document.activeElement?.tagName);
  assert.notEqual(active, 'diag-shortcuts', 'the shortcuts button does not take the initial focus');
  assert.equal(active, 'diag-copy', 'first focus stays where it was before the button existed (Copy)');
  check(`TLM4 Diagnostics first focus: ${active}`);
});

// ---------------------------------------------------------------- K36: long-press menu in kiosk mode

const PIN = '2468';
const pinAuth = await createPinAuth(PIN);
touchCase(
  'K36 kiosk: the context menu is prevented on the stage, the PIN keypad and Diagnostics, and not in Settings text fields',
  { settings: seed({ kioskMode: true, settingsPinHash: pinAuth.hash, settingsPinSalt: pinAuth.salt }) },
  async ({ page, app }) => {
    await page.goto(app.url);
    await posterShown(page);
    /** Fires a cancelable contextmenu on `sel`; true when something called preventDefault. */
    const prevented = (sel) =>
      page.evaluate((q) => {
        const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
        document.querySelector(q).dispatchEvent(e);
        return e.defaultPrevented;
      }, sel);
    const enterPin = async () => {
      await page.waitForFunction(() => document.getElementById('pin-dialog').open, null, { timeout: 5000 });
      for (const d of PIN) await page.click(`#pin-dialog [data-key="${d}"]`);
      await page.click('#pin-dialog [data-key="ok"]');
    };
    assert.equal(await prevented('#stage'), true, 'on the stage');

    await page.keyboard.press('s'); // PIN first
    await page.waitForFunction(() => document.getElementById('pin-dialog').open, null, { timeout: 5000 });
    assert.equal(await prevented('#pin-dialog [data-key="5"]'), true, 'on a PIN keypad key');
    assert.equal(await prevented('#pin-dialog [data-key="ok"]'), true, 'on the OK key');
    assert.equal(await prevented('#pin-dots'), true, 'on the PIN entry');
    assert.equal(await prevented('#pin-dialog'), true, 'on the PIN dialog itself');
    assert.equal(await prevented('#stage'), true, 'the stage behind the PIN dialog');
    await enterPin();
    await until(() => isOpen(page, 'settings'), 'Settings to open after the PIN');
    await page.evaluate(() => (document.getElementById('manual-connection').open = true));
    assert.equal(await prevented('#settings-form [name="serverUrl"]'), false, 'in the Settings server field');
    assert.equal(await prevented('#settings-form [name="plexToken"]'), false, 'in the Settings token field');
    assert.equal(await prevented('#settings-form [name="username"]'), false, 'in another Settings text field');
    assert.equal(await prevented('#stage'), true, 'the stage behind Settings');
    await page.click('#settings-cancel');
    await until(async () => !(await isOpen(page, 'settings')), 'Settings to close');

    await page.keyboard.press('d');
    await enterPin();
    await until(() => isOpen(page, 'diagnostics'), 'Diagnostics to open after the PIN');
    assert.equal(await prevented('#diag-close'), true, 'in Diagnostics');
    assert.equal(await prevented('#diagnostics'), true, 'on the Diagnostics sheet itself');
    check('K36 contextmenu: stage, PIN keypad and Diagnostics prevented; Settings fields not');
  },
);

// ---------------------------------------------------------------- D96: the controls hide again after a dialog closes
// A closing dialog gives focus back to the control that opened it. The idle timer used to treat any focus inside #controls
// as "keep showing", so after Settings (or any dialog) the controls stayed up for good. Only a keyboard user's focus holds them.

/** With no input, the controls hide and body.idle returns (the timer is 3.5 s; `until` waits on the state, not on the clock). */
const hidesOnItsOwn = (page, what) =>
  until(
    () => page.evaluate(() => document.body.classList.contains('idle') && !document.getElementById('controls').classList.contains('visible')),
    `the controls to hide ${what}`,
  );
/** The pointer rests on the stage, off the controls (a pointer over them rightly holds them), and the controls hide. */
const hidesOnceParked = async (page, what) => {
  await page.mouse.move(600, 300);
  await hidesOnItsOwn(page, what);
};
/** A pointer move shows them, and with no further input they hide again. */
const showsAndHidesAgain = async (page, what) => {
  await page.mouse.move(700, 200);
  await page.mouse.move(720, 220);
  await until(() => controlsVisible(page), `a pointer move to show the controls ${what}`);
  await hidesOnItsOwn(page, `again ${what}`);
};
/** A mouse at rest on the stage reveals the controls, then a click on `selector`. */
async function mouseOpen(page, app, selector) {
  await openIdle(page, app);
  await page.mouse.move(600, 300);
  await until(() => controlsVisible(page), 'the mouse to reveal the controls');
  await animationsDone(page);
  await page.click(selector);
}

for (const how of ['cancel', 'escape', 'save']) {
  touchCase(`D96 a mouse opens Settings and closes it by ${how}: the controls hide on their own`, { settings: seed() }, async ({ page, app }) => {
    await mouseOpen(page, app, '#controls [data-action="settings"]');
    await until(() => isOpen(page, 'settings'), 'Settings to open');
    if (how === 'cancel') await page.click('#settings-cancel');
    else if (how === 'escape') await page.keyboard.press('Escape');
    else await page.click('#settings-save');
    await until(async () => !(await isOpen(page, 'settings')), 'Settings to close');
    await hidesOnceParked(page, `after Settings ${how}`);
    await showsAndHidesAgain(page, `after Settings ${how}`);
    check(`D96 Settings closed by ${how}: hides, shows on a move, hides again`);
  });
}

touchCase('D96 Diagnostics and the shortcuts overlay: the controls hide after each closes', { settings: seed() }, async ({ page, app }) => {
  await mouseOpen(page, app, '#controls [data-action="diagnostics"]');
  await until(() => isOpen(page, 'diagnostics'), 'Diagnostics to open');
  await page.click('#diag-close');
  await until(async () => !(await isOpen(page, 'diagnostics')), 'Diagnostics to close');
  await hidesOnceParked(page, 'after Diagnostics');
  await showsAndHidesAgain(page, 'after Diagnostics');
  // The overlay, by its Diagnostics button and by `?`.
  await page.mouse.move(600, 300);
  await until(() => controlsVisible(page), 'the mouse to reveal the controls again');
  await animationsDone(page);
  await page.click('#controls [data-action="diagnostics"]');
  await until(() => isOpen(page, 'diagnostics'), 'Diagnostics to open again');
  await page.click('#diag-shortcuts');
  await until(() => isOpen(page, 'shortcuts'), 'the shortcuts overlay to open');
  await page.click('#shortcuts-close');
  await until(async () => !(await isOpen(page, 'shortcuts')), 'the overlay to close');
  await page.click('#diag-close');
  await until(async () => !(await isOpen(page, 'diagnostics')), 'Diagnostics to close again');
  await hidesOnceParked(page, 'after the shortcuts overlay');
  await page.keyboard.press('?');
  await until(() => isOpen(page, 'shortcuts'), '? to open the overlay');
  await page.keyboard.press('Escape');
  await until(async () => !(await isOpen(page, 'shortcuts')), 'Esc to close the overlay');
  await hidesOnceParked(page, 'after ? and Esc');
  check('D96 Diagnostics and the shortcuts overlay: hide on their own');
});

touchCase('D96 a touch opens Settings and closes it: the controls hide on their own', { ...TOUCH, settings: seed() }, async ({ page, app }) => {
  await openIdle(page, app);
  await tapAt(page, '#controls [data-action="settings"]'); // reveals only (R-CTRL-2)
  await until(() => controlsVisible(page), 'the first tap to reveal the controls');
  await animationsDone(page);
  await tapAt(page, '#controls [data-action="settings"]');
  await until(() => isOpen(page, 'settings'), 'Settings to open on the second tap');
  await tapAt(page, '#settings-cancel');
  await until(async () => !(await isOpen(page, 'settings')), 'Settings to close');
  await hidesOnItsOwn(page, 'after a touch closes Settings');
  check('D96 touch: Settings closed, the controls hide');
});

touchCase('D96 a mouse click on Pause or Pin poster leaves the controls hiding on their own', { settings: seed() }, async ({ page, app }) => {
  await openIdle(page, app);
  for (const action of ['pause', 'pin']) {
    await page.mouse.move(600, 300);
    await until(() => controlsVisible(page), 'the mouse to reveal the controls');
    await animationsDone(page);
    await page.click(`#controls [data-action="${action}"]`);
    await hidesOnceParked(page, `after a mouse click on ${action}`);
  }
  check('D96 Pause and Pin poster by mouse: the controls still hide');
});

touchCase('D96 rotation 90: Settings closed by mouse, the controls hide', { settings: seed({ rotation: 90 }) }, async ({ page, app }) => {
  await mouseOpen(page, app, '#controls [data-action="settings"]');
  await until(() => isOpen(page, 'settings'), 'Settings to open');
  await page.click('#settings-cancel');
  await until(async () => !(await isOpen(page, 'settings')), 'Settings to close');
  await hidesOnceParked(page, 'after Settings with the UI rotated');
  check('D96 rotation 90: hides after Settings');
});

touchCase(
  'D96 a PIN set: Settings opened through the keypad, closed, the controls hide',
  { settings: seed({ settingsPinHash: pinAuth.hash, settingsPinSalt: pinAuth.salt }) },
  async ({ page, app }) => {
    await mouseOpen(page, app, '#controls [data-action="settings"]');
    await until(() => isOpen(page, 'pin-dialog'), 'the PIN keypad');
    for (const d of PIN) await page.click(`#pin-dialog [data-key="${d}"]`);
    await page.click('#pin-dialog [data-key="ok"]');
    await until(() => isOpen(page, 'settings'), 'Settings to open after the PIN');
    await page.click('#settings-cancel');
    await until(async () => !(await isOpen(page, 'settings')), 'Settings to close');
    await hidesOnceParked(page, 'after the PIN path');
    check('D96 PIN path: the controls hide after Settings');
  },
);

// r2 gaps. A Tab inside a dialog is a walk through its fields, not through the controls.
touchCase('D96 a mouse opens Settings, Tabs between the fields, closes by Esc: the controls hide', { settings: seed() }, async ({ page, app }) => {
  await mouseOpen(page, app, '#controls [data-action="settings"]');
  await until(() => isOpen(page, 'settings'), 'Settings to open');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Escape');
  await until(async () => !(await isOpen(page, 'settings')), 'Settings to close');
  await hidesOnceParked(page, 'after Tab, Tab, Esc in Settings');
  await showsAndHidesAgain(page, 'after Tab, Tab, Esc in Settings');
  check('D96 Tab inside Settings then Esc: the controls hide');
});

touchCase('D96 a mouse opens Diagnostics, Tabs, closes by Esc: the controls hide', { settings: seed() }, async ({ page, app }) => {
  await mouseOpen(page, app, '#controls [data-action="diagnostics"]');
  await until(() => isOpen(page, 'diagnostics'), 'Diagnostics to open');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Escape');
  await until(async () => !(await isOpen(page, 'diagnostics')), 'Diagnostics to close');
  await hidesOnceParked(page, 'after Tab, Esc in Diagnostics');
  check('D96 Tab inside Diagnostics then Esc: the controls hide');
});

// The path only the dialog-Tab guard protects: nothing moves the mouse after the dialog closes, so no pointer event can
// clear the flag. The mouse clicks into the dialog (off the controls), Tab walks its fields, Esc closes it.
touchCase('D96 mouse clicks into a Settings field, Tab, Tab, Esc, mouse still: the controls hide', { settings: seed() }, async ({ page, app }) => {
  await mouseOpen(page, app, '#controls [data-action="settings"]');
  await until(() => isOpen(page, 'settings'), 'Settings to open');
  await page.click('#settings-form input[name="serverUrl"]');
  assert.equal(await page.evaluate(() => document.getElementById('controls').matches(':hover')), false, 'the pointer is off the controls');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Escape');
  await until(async () => !(await isOpen(page, 'settings')), 'Settings to close');
  await hidesOnItsOwn(page, 'after a click in a field, Tab, Tab, Esc with the mouse still');
  check('D96 click in a Settings field, Tab, Tab, Esc: the controls hide with the mouse still');
});

touchCase('D96 mouse clicks into Diagnostics, Tab, Esc, mouse still: the controls hide', { settings: seed() }, async ({ page, app }) => {
  await mouseOpen(page, app, '#controls [data-action="diagnostics"]');
  await until(() => isOpen(page, 'diagnostics'), 'Diagnostics to open');
  await page.click('#diag-title');
  assert.equal(await page.evaluate(() => document.getElementById('controls').matches(':hover')), false, 'the pointer is off the controls');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Escape');
  await until(async () => !(await isOpen(page, 'diagnostics')), 'Diagnostics to close');
  await hidesOnItsOwn(page, 'after a click in Diagnostics, Tab, Esc with the mouse still');
  check('D96 click in Diagnostics, Tab, Esc: the controls hide with the mouse still');
});

// A finger leaves Chromium's sticky :hover on the tapped button; it must not hold the controls.
touchCase('D96 a touch tap on Pause leaves the controls hiding on their own', { ...TOUCH, settings: seed() }, async ({ page, app }) => {
  await openIdle(page, app);
  await tapAt(page, '#controls [data-action="pause"]'); // reveals only (R-CTRL-2)
  await until(() => controlsVisible(page), 'the first tap to reveal the controls');
  await animationsDone(page);
  await tapAt(page, '#controls [data-action="pause"]');
  await until(async () => (await page.getAttribute('#controls [data-action="pause"]', 'aria-pressed')) === 'true', 'Pause to act');
  await hidesOnItsOwn(page, 'after a touch tap on Pause');
  check('D96 touch: Pause tapped, the controls hide');
});

// A press ends keyboard use: Tab into the controls, then a touch tap on a control (no mouse movement can clear the flag here).
touchCase('D96 a Tab, then a touch tap on a control: the press ends keyboard use and the controls hide', { ...TOUCH, settings: seed() }, async ({ page, app }) => {
  await openIdle(page, app);
  await tapAt(page, '#controls [data-action="pause"]');
  await until(() => controlsVisible(page), 'the first tap to reveal the controls');
  await animationsDone(page);
  await page.keyboard.press('Tab'); // keyboard use on a touch device
  await tapAt(page, '#controls [data-action="refresh"]');
  await hidesOnItsOwn(page, 'after Tab then a tap');
  check('D96 Tab then a tap: the press clears keyboard use');
});

touchCase('D96 Tab into the controls, then a mouse click on Settings and Cancel: the controls hide', { settings: seed() }, async ({ page, app }) => {
  await openIdle(page, app);
  await page.keyboard.press('Tab');
  await until(() => controlsVisible(page), 'a key to reveal the controls');
  await animationsDone(page);
  await page.click('#controls [data-action="settings"]');
  await until(() => isOpen(page, 'settings'), 'Settings to open');
  await page.click('#settings-cancel');
  await until(async () => !(await isOpen(page, 'settings')), 'Settings to close');
  await hidesOnceParked(page, 'after Tab, then the mouse took over');
  check('D96 Tab, then the mouse opens and closes Settings: the controls hide');
});

touchCase('D96 Settings opened by the s shortcut after a click left focus on a control, closed by Esc: the controls hide', { settings: seed() }, async ({ page, app }) => {
  await openIdle(page, app);
  await page.mouse.move(600, 300);
  await until(() => controlsVisible(page), 'the mouse to reveal the controls');
  await animationsDone(page);
  await page.click('#controls [data-action="pause"]'); // focus stays on Pause
  await page.keyboard.press('s');
  await until(() => isOpen(page, 'settings'), 'Settings to open by s');
  await page.keyboard.press('Escape');
  await until(async () => !(await isOpen(page, 'settings')), 'Settings to close');
  await hidesOnceParked(page, 'after s and Esc');
  check('D96 s opens Settings, Esc closes: the controls hide');
});

// A mouse wheel and a real mouse movement end keyboard use; a "move" to where the mouse already is does not.
touchCase('D96 a keyboard user who then moves the mouse away: the controls hide; a wheel also ends keyboard use', { settings: seed(), clock: { time: '2026-01-05T12:00:00' } }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  await page.clock.runFor(10_000);
  await waitIdle(page);
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => Boolean(document.activeElement?.closest('#controls'))), true, 'Tab reached a control');
  await page.mouse.move(700, 200); // the mouse arrives on the stage
  await page.mouse.move(700, 200); // and a move to the same spot is not a movement
  await page.mouse.wheel(0, 100); // a wheel is a mouse: it ends keyboard use
  await page.clock.runFor(10_000);
  assert.equal(await controlsVisible(page), false, 'a wheel ends keyboard use: the controls hide about 3.5 s after it');
  assert.equal(await page.evaluate(() => Boolean(document.activeElement?.closest('#controls'))), true, 'focus was not moved');
  await page.keyboard.press('Shift');
  await page.clock.runFor(10_000);
  assert.equal(await controlsVisible(page), false, 'a key alone no longer holds them');
  await page.mouse.move(740, 240); // a real movement
  await page.clock.runFor(10_000);
  assert.equal(await controlsVisible(page), false, 'a real mouse movement ends keyboard use');
  check('D96 keyboard then mouse: a wheel and a real move release the controls');
});

// The keyboard rule stays: a user who Tabbed into the controls keeps them shown while the focus ring is there. A fake
// clock runs 20 s past the 3.5 s timer without waiting, so the "still shown" half does not depend on elapsed time.
touchCase('D96 a keyboard user who Tabs into the controls keeps them shown', { settings: seed(), clock: { time: '2026-01-05T12:00:00' } }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  await page.clock.runFor(10_000);
  await waitIdle(page);
  let focused = '';
  for (let i = 0; i < 4 && !focused; i++) {
    await page.keyboard.press('Tab');
    focused = await page.evaluate(() => document.activeElement?.closest('#controls') && document.activeElement.dataset.action);
  }
  assert.ok(focused, 'Tab reached a control');
  await page.clock.runFor(20_000);
  assert.equal(await controlsVisible(page), true, 'still shown 20 s after the Tab, focus inside');
  assert.equal(await page.evaluate(() => document.body.classList.contains('idle')), false);
  await page.evaluate(() => document.activeElement.blur()); // focus leaves: they hide
  await page.clock.runFor(10_000);
  assert.equal(await controlsVisible(page), false, 'hidden once the focus is gone');
  check('D96 keyboard: shown while the focus is in the controls, hidden after it leaves');
});

// The keyboard hold ends 30 s after the last key press (any key); focus stays put and the next key shows the controls again.
// Shift is harmless: it is in no KEYS entry. Both cases drive the fake clock only.
async function tabIntoControls(page) {
  let focused = '';
  for (let i = 0; i < 4 && !focused; i++) {
    await page.keyboard.press('Tab');
    focused = await page.evaluate(() => document.activeElement?.closest('#controls') && document.activeElement.dataset.action);
  }
  assert.ok(focused, 'Tab reached a control');
}
const focusInControls = (page) => page.evaluate(() => Boolean(document.activeElement?.closest('#controls')));

touchCase('D96 keyboard focus on the controls times out 30 s after the last key; the next key shows them again', { settings: seed(), clock: { time: '2026-01-05T12:00:00' } }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  await page.clock.runFor(10_000);
  await waitIdle(page);
  await tabIntoControls(page);
  await page.clock.runFor(25_000);
  assert.equal(await controlsVisible(page), true, 'still shown 25 s after the Tab');
  await page.clock.runFor(10_000);
  assert.equal(await controlsVisible(page), false, 'hidden 35 s after the last key');
  assert.equal(await focusInControls(page), true, 'focus was not moved');
  await page.keyboard.press('Shift');
  assert.equal(await controlsVisible(page), true, 'a key press shows them again');
  check('D96 keyboard hold ends 30 s after the last key, focus stays, a key wakes them');
});

touchCase('D96 a key press restarts the 30 s keyboard hold', { settings: seed(), clock: { time: '2026-01-05T12:00:00' } }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  await page.clock.runFor(10_000);
  await waitIdle(page);
  await tabIntoControls(page);
  await page.clock.runFor(20_000);
  await page.keyboard.press('Shift'); // the second key, 20 s after the first
  await page.clock.runFor(25_000); // 45 s after the Tab, 25 s after the second key
  assert.equal(await controlsVisible(page), true, 'still shown 25 s after the second key');
  await page.clock.runFor(14_000); // 39 s after the second key, past the 30 s and one 3.5 s re-check
  assert.equal(await controlsVisible(page), false, 'hidden once 30 s have passed since the second key');
  assert.equal(await focusInControls(page), true, 'focus was not moved');
  check('D96 a key press restarts the keyboard hold');
});

touchCase('D96 a mouse wheel on the bare stage shows hidden controls, and they hide again after 3.5 s', { settings: seed(), clock: { time: '2026-01-05T12:00:00' } }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  await page.clock.runFor(10_000);
  await waitIdle(page);
  await page.mouse.move(600, 300);
  await page.clock.runFor(10_000);
  assert.equal(await controlsVisible(page), false, 'idle before the wheel');
  await page.mouse.wheel(0, 100);
  await until(() => controlsVisible(page), 'the wheel to show the controls');
  await page.clock.runFor(10_000);
  assert.equal(await controlsVisible(page), false, 'they hide again after the timer');
  check('D96 a mouse wheel shows hidden controls');
});

// A real mouse movement alone (no wheel, no press) ends keyboard use. The first move only records where the mouse is.
touchCase('D96 a keyboard user who then really moves the mouse to the bare stage: the controls hide', { settings: seed(), clock: { time: '2026-01-05T12:00:00' } }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  await page.clock.runFor(10_000);
  await waitIdle(page);
  await page.mouse.move(700, 200); // the starting position
  await tabIntoControls(page);
  await page.mouse.move(760, 260, { steps: 6 }); // a real movement, away from the controls
  await page.clock.runFor(5_000);
  assert.equal(await controlsVisible(page), false, 'a real mouse move ends keyboard use: hidden well inside the 30 s window');
  assert.equal(await focusInControls(page), true, 'focus was not moved');
  check('D96 a real mouse move alone releases the keyboard hold');
});

// ---------------------------------------------------------------- R-CTRL-5: D-pad navigation of the controls (D100)
// Select these with E2E_TOUCH_ONLY='^D100'. Fake clock throughout; the keys are real key presses.

const CLK = { time: '2026-01-05T12:00:00' };
const activeAction = (page) => page.evaluate(() => document.activeElement?.closest('#controls') && document.activeElement.dataset.action);
/** The visible control buttons with their on-screen centres, in DOM order. */
const controlBoxes = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('#controls button:not([disabled])')]
      .map((b) => ({ action: b.dataset.action, r: b.getBoundingClientRect() }))
      .filter((b) => b.r.width > 0)
      .map((b) => ({ action: b.action, x: b.r.x + b.r.width / 2, y: b.r.y + b.r.height / 2 })),
  );
async function idleDisplay(page, app) {
  await page.goto(app.url);
  await posterShown(page);
  await page.clock.runFor(10_000);
  await waitIdle(page);
}

touchCase('D100 hidden controls: the first ArrowRight only shows them and focuses a control, nothing is activated', { settings: seed(), clock: CLK }, async ({ page, app }) => {
  await idleDisplay(page, app);
  await page.keyboard.press('ArrowRight');
  assert.equal(await controlsVisible(page), true, 'shown');
  assert.equal(await activeAction(page), 'settings', 'focus is on the first control');
  assert.equal(await isOpen(page, 'settings'), false, 'no Settings dialog');
  assert.equal(await isOpen(page, 'diagnostics'), false, 'no Diagnostics dialog');
  assert.equal(await page.evaluate(() => document.querySelector('[data-action="pause"]').getAttribute('aria-pressed')), 'false', 'Pause untouched');
  check('D100 the first arrow only reveals and focuses');
});

touchCase('D100 the arrows move focus to the next and previous button on screen, no wrap; Enter on Settings opens it', { settings: seed(), clock: CLK }, async ({ page, app }) => {
  await idleDisplay(page, app);
  await page.keyboard.press('ArrowRight'); // reveal + focus
  const boxes = await controlBoxes(page);
  const order = [...boxes].sort((a, b) => a.x - b.x).map((b) => b.action);
  assert.ok(order.length >= 3, 'several buttons');
  assert.equal(await activeAction(page), order[0], 'starts on the leftmost');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await activeAction(page), order[0], 'no wrap to the left');
  await page.keyboard.press('ArrowRight');
  assert.equal(await activeAction(page), order[1], 'ArrowRight: next');
  await page.keyboard.press('ArrowRight');
  assert.equal(await activeAction(page), order[2], 'ArrowRight: next again');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await activeAction(page), order[1], 'ArrowLeft: previous');
  await page.keyboard.press('ArrowDown');
  assert.equal(await activeAction(page), order[1], 'ArrowDown on a one-row bar stays put');
  for (let i = 0; i < order.length; i++) await page.keyboard.press('ArrowRight');
  assert.equal(await activeAction(page), order[order.length - 1], 'no wrap to the right');
  for (let i = 0; i < order.length; i++) await page.keyboard.press('ArrowLeft');
  assert.equal(await activeAction(page), 'settings', 'back on Settings (leftmost)');
  await page.keyboard.press('Enter');
  await until(() => isOpen(page, 'settings'), 'Enter on Settings to open it');
  check('D100 arrows move between buttons, no wrap, Enter activates');
});

touchCase('D100 inside Settings an arrow keeps its native behaviour on a select and a slider; focus stays', { settings: seed(), clock: CLK }, async ({ page, app }) => {
  await idleDisplay(page, app);
  await page.keyboard.press('s');
  await until(() => isOpen(page, 'settings'), 'Settings to open');
  await page.evaluate(() => document.querySelectorAll('#settings-form details').forEach((d) => (d.open = true)));
  await page.focus('#settings-form [name="posterOffsetX"]');
  const before = Number(await page.$eval('#settings-form [name="posterOffsetX"]', (el) => el.value));
  await page.keyboard.press('ArrowRight');
  const after = Number(await page.$eval('#settings-form [name="posterOffsetX"]', (el) => el.value));
  assert.ok(after > before, `the slider moved natively (${before} -> ${after})`);
  assert.equal(await page.evaluate(() => document.activeElement.name), 'posterOffsetX', 'focus stays on the slider');
  await page.focus('#settings-form [name="posterFit"]');
  const fit = await page.$eval('#settings-form [name="posterFit"]', (el) => el.value);
  await page.keyboard.press('ArrowDown');
  assert.notEqual(await page.$eval('#settings-form [name="posterFit"]', (el) => el.value), fit, 'the select changed natively');
  assert.equal(await page.evaluate(() => document.activeElement.name), 'posterFit', 'focus stays on the select');
  check('D100 arrows in Settings keep their native behaviour');
});

touchCase('D100 an arrow in an open dialog is not consumed and is not keyboard use', { settings: seed(), clock: CLK }, async ({ page, app }) => {
  await idleDisplay(page, app);
  await page.keyboard.press('d');
  await until(() => isOpen(page, 'diagnostics'), 'Diagnostics to open');
  await page.evaluate(() => {
    window.__arrowPrevented = [];
    document.addEventListener('keydown', (e) => e.key.startsWith('Arrow') && window.__arrowPrevented.push(e.defaultPrevented));
  });
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  assert.deepEqual(await page.evaluate(() => window.__arrowPrevented), [false, false], 'the arrows were left alone');
  await page.keyboard.press('Escape');
  await until(async () => !(await isOpen(page, 'diagnostics')), 'Diagnostics to close');
  await page.clock.runFor(6_000);
  assert.equal(await controlsVisible(page), false, 'no keyboard use: the controls hide once the dialog is closed');
  check('D100 an arrow in a dialog is left alone and is not keyboard use');
});

touchCase('D100 after the hold times out with focus still on a button, the first arrow only reveals; the next moves', { settings: seed(), clock: CLK }, async ({ page, app }) => {
  await idleDisplay(page, app);
  await page.keyboard.press('ArrowRight'); // reveal + focus the first button
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  const rested = await activeAction(page);
  assert.notEqual(rested, 'settings', 'focus is on a button that is not the first');
  await page.clock.runFor(35_000);
  assert.equal(await controlsVisible(page), false, 'hidden after the keyboard hold');
  assert.equal(await activeAction(page), rested, 'focus is still on that button');
  await page.keyboard.press('ArrowRight');
  assert.equal(await controlsVisible(page), true, 'the arrow shows the controls');
  assert.equal(await activeAction(page), rested, 'focus stayed on the same button');
  assert.equal(await isOpen(page, 'settings'), false, 'nothing was activated');
  assert.equal(await isOpen(page, 'diagnostics'), false, 'nothing was activated');
  await page.keyboard.press('ArrowRight');
  assert.notEqual(await activeAction(page), rested, 'the next arrow moves');
  check('D100 after the timeout the first arrow reveals without moving');
});

touchCase('D100 at rotation 90 with rotateUi the arrows follow the screen', { settings: seed({ rotation: 90, rotateUi: true }), clock: CLK }, async ({ page, app }) => {
  await idleDisplay(page, app);
  await animationsDone(page); // the controls rotate into place over 250 ms; arrows pressed meanwhile can skip a button
  await page.keyboard.press('ArrowRight'); // reveal + focus
  await animationsDone(page);
  const boxes = await controlBoxes(page);
  const xs = boxes.map((b) => b.x);
  const ys = boxes.map((b) => b.y);
  const vertical = Math.max(...ys) - Math.min(...ys) > Math.max(...xs) - Math.min(...xs);
  assert.equal(vertical, true, 'rotated UI: the bar runs down the screen');
  const order = [...boxes].sort((a, b) => a.y - b.y).map((b) => b.action);
  const first = await activeAction(page);
  assert.ok(first === order[0] || first === order[order.length - 1], 'focus started on an end of the bar');
  const step = first === order[0] ? 'ArrowDown' : 'ArrowUp';
  const seq = first === order[0] ? order : [...order].reverse();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await activeAction(page), first, 'sideways arrows go nowhere on a vertical bar');
  await page.keyboard.press(step);
  assert.equal(await activeAction(page), seq[1], `${step} moves along the screen to the next button`);
  await page.keyboard.press(step === 'ArrowDown' ? 'ArrowUp' : 'ArrowDown');
  assert.equal(await activeAction(page), seq[0], 'the opposite arrow comes back');
  check('D100 rotation 90: arrows follow the screen');
});

touchCase('D100 an arrow is keyboard use: the controls stay up and hide about 33.5 s after the last arrow, focus stays', { settings: seed(), clock: CLK }, async ({ page, app }) => {
  await idleDisplay(page, app);
  await page.keyboard.press('ArrowRight');
  await page.clock.runFor(25_000);
  assert.equal(await controlsVisible(page), true, 'still shown 25 s after the arrow');
  await page.keyboard.press('ArrowRight');
  await page.clock.runFor(25_000);
  assert.equal(await controlsVisible(page), true, 'a second arrow restarted the 30 s');
  await page.clock.runFor(12_000);
  assert.equal(await controlsVisible(page), false, 'hidden after the 30 s window');
  assert.equal(await page.evaluate(() => Boolean(document.activeElement?.closest('#controls'))), true, 'focus not moved');
  check('D100 an arrow holds the controls for 30 s');
});

touchCase('D100 disableShortcuts does not switch the arrows off', { settings: seed({ disableShortcuts: true }), clock: CLK }, async ({ page, app }) => {
  await idleDisplay(page, app);
  await page.keyboard.press('ArrowRight');
  assert.equal(await controlsVisible(page), true);
  assert.equal(await activeAction(page), 'settings');
  await page.keyboard.press('ArrowRight');
  assert.notEqual(await activeAction(page), 'settings', 'and they move');
  check('D100 disableShortcuts leaves the arrows working');
});

touchCase('D100 kiosk: an arrow does not reveal the controls; during the reveal the arrows navigate them', { settings: seed({ kioskMode: true }), clock: CLK }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  await page.clock.runFor(10_000);
  await page.keyboard.press('ArrowRight');
  await page.clock.runFor(1_000);
  assert.equal(await controlsVisible(page), false, 'an arrow does not reveal in kiosk mode');
  assert.equal(await page.evaluate(() => Boolean(document.activeElement?.closest('#controls'))), false, 'and focuses nothing in the controls');
  await page.keyboard.down('Enter');
  await page.clock.runFor(3_200);
  await page.keyboard.up('Enter');
  await until(() => controlsVisible(page), 'the Enter hold to reveal the controls');
  await page.keyboard.press('ArrowRight');
  assert.equal(await activeAction(page), 'settings', 'during the reveal an arrow focuses a control');
  await page.keyboard.press('ArrowRight');
  assert.notEqual(await activeAction(page), 'settings', 'and the next moves');
  check('D100 kiosk: no reveal by arrow, navigation during the reveal');
});

touchCase('D100 position mode keeps its arrows: the poster moves and the controls take nothing', { settings: seed(), clock: CLK }, async ({ page, app }) => {
  await idleDisplay(page, app);
  await page.keyboard.press('s');
  await until(() => isOpen(page, 'settings'), 'Settings to open');
  await page.evaluate(() => document.querySelectorAll('#settings-form details').forEach((d) => (d.open = true)));
  await page.click('#position-btn');
  await page.waitForSelector('#position-bar:not([hidden])');
  const x0 = Number(await page.$eval('#settings-form [name="posterOffsetX"]', (el) => el.value));
  await page.keyboard.press('ArrowRight');
  const x1 = Number(await page.$eval('#settings-form [name="posterOffsetX"]', (el) => el.value));
  assert.ok(x1 > x0, `ArrowRight moved the poster (${x0} -> ${x1})`);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'position-done', 'focus stayed on Done');
  check('D100 position mode keeps its arrows');
});

// A hybrid laptop: a touch, then a mouse. The mouse's pointermove must set the last pointer type back to 'mouse', or a
// mouse resting on the controls would no longer hold them. {hasTouch} with the default desktop viewport (not isMobile) keeps
// the mouse hover real. A fake clock runs 20 s past the 3.5 s timer without waiting.
touchCase('D96 a touch, then a mouse resting on the controls holds them; parked on the stage they hide', { hasTouch: true, settings: seed(), clock: { time: '2026-01-05T12:00:00' } }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  await page.clock.runFor(10_000);
  await waitIdle(page);
  await page.touchscreen.tap(600, 300); // a real touch on the bare stage: reveals the controls, the last pointer is a touch
  await until(() => controlsVisible(page), 'the touch to reveal the controls');
  await animationsDone(page);
  const { x, y } = await centreOf(page, '#controls [data-action="pause"]');
  await page.mouse.move(x - 60, y - 60);
  await page.mouse.move(x, y, { steps: 8 }); // the mouse arrives on a control button and stays
  assert.equal(await page.evaluate(() => document.getElementById('controls').matches(':hover')), true, 'the mouse is over the controls');
  await page.clock.runFor(20_000);
  assert.equal(await controlsVisible(page), true, 'a mouse resting on the controls holds them 20 s after a touch');
  assert.equal(await page.evaluate(() => document.getElementById('controls').matches(':hover')), true, 'still hovering');
  await page.mouse.move(600, 300, { steps: 8 }); // parked on the bare stage
  await page.clock.runFor(10_000);
  assert.equal(await controlsVisible(page), false, 'parked on the stage the controls hide');
  check('D96 touch then mouse: a mouse on the controls holds them, on the stage they hide');
});

// ---------------------------------------------------------------- D236: the idle pointer
// With hideCursor on, the pointer hides 3.5 s after the last mouse or pen MOVE, whatever holds the controls, and a move
// brings it back at once. The fake clock drives the 3.5 s; every state is read, none is slept for.
const CLK_CUR = { time: '2026-01-05T12:00:00' };
const cursorOf = (page, selector) => page.$eval(selector, (el) => getComputedStyle(el).cursor);
const BUTTON = '#controls [data-action="pause"]';
const POSTER = '.poster-layer.active';
/** The page is up and its controls have hidden; a mouse move then rests on the pause button with the controls shown. */
async function restOnButton(page, app) {
  await page.goto(app.url);
  await posterShown(page);
  await page.clock.runFor(10_000);
  await waitIdle(page);
  await page.mouse.move(600, 300);
  await until(() => controlsVisible(page), 'a mouse move to show the controls');
  await animationsDone(page);
  const { x, y } = await centreOf(page, BUTTON);
  // page.clock.install lets time run on its own: freeze it before the last move so the reads after it are exact.
  await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 1000));
  await page.mouse.move(x, y, { steps: 4 });
  assert.equal(await page.evaluate(() => document.getElementById('controls').matches(':hover')), true, 'the mouse is on the controls');
  return { x, y };
}

touchCase('D236 a mouse resting on a control: the controls stay, the pointer hides after 3.5 s, and a move brings it back', { settings: seed({ hideCursor: true }), clock: CLK_CUR }, async ({ page, app }) => {
  const { x, y } = await restOnButton(page, app);
  assert.equal(await cursorOf(page, BUTTON), 'pointer', 'a moving mouse shows the hand on a button');
  // The hold re-shows the controls in the same tick that anything hides them, so watch every class change, not just the end state.
  await page.evaluate(() => {
    window.__hidden = false;
    new MutationObserver(() => {
      if (!document.getElementById('controls').classList.contains('visible')) window.__hidden = true;
    }).observe(document.getElementById('controls'), { attributes: true, attributeFilter: ['class', 'inert'] });
  });
  await page.clock.runFor(3_400);
  assert.notEqual(await cursorOf(page, BUTTON), 'none', 'not hidden at 3.4 s');
  await page.clock.runFor(200);
  assert.equal(await cursorOf(page, BUTTON), 'none', 'hidden on the button at 3.6 s');
  assert.equal(await cursorOf(page, POSTER), 'none', 'hidden on the poster at 3.6 s');
  assert.equal(await controlsVisible(page), true, 'the controls are still held by the resting mouse');
  await page.clock.runFor(20_000);
  assert.equal(await cursorOf(page, BUTTON), 'none', 'still hidden 20 s on');
  assert.equal(await controlsVisible(page), true, 'and the controls are still held');
  assert.equal(await page.evaluate(() => window.__hidden), false, 'the controls were never hidden, not even for a moment');
  await page.mouse.move(x + 1, y + 1);
  assert.equal(await cursorOf(page, BUTTON), 'pointer', 'the next move brings the hand back at once');
  assert.equal(await page.evaluate(() => document.body.classList.contains('still')), false, 'still is cleared');
  await page.clock.runFor(3_600);
  assert.equal(await cursorOf(page, BUTTON), 'none', 'and it hides again 3.6 s after that move');
  check('D236 hides 3.5 s after the last move over a control, returns at the next move, controls held');
});

touchCase('D236 hideCursor off: the pointer is never none; switching it on or off mid-stillness takes effect at once', { settings: seed({ hideCursor: false }), clock: CLK_CUR }, async ({ page, app }) => {
  await restOnButton(page, app);
  await page.clock.runFor(10_000);
  assert.equal(await page.evaluate(() => document.body.classList.contains('still')), true, 'the page still tracks stillness');
  assert.equal(await cursorOf(page, BUTTON), 'pointer', 'hideCursor off: the hand stays on the button');
  assert.notEqual(await cursorOf(page, POSTER), 'none', 'and the poster never goes none');
  // The line applySettings runs: body.hide-cursor follows the setting. On, then off, in the middle of stillness.
  await page.evaluate(() => document.body.classList.add('hide-cursor'));
  assert.equal(await cursorOf(page, BUTTON), 'none', 'on mid-stillness: hidden at once');
  await page.evaluate(() => document.body.classList.remove('hide-cursor'));
  assert.equal(await cursorOf(page, BUTTON), 'pointer', 'off mid-stillness: shown at once');
  check('D236 hideCursor off never hides; the switch takes effect at once');
});

touchCase('D236 a key press is not a pointer move, and keyboard focus in the controls does not hide a moving pointer', { settings: seed({ hideCursor: true }), clock: CLK_CUR }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  await page.clock.runFor(10_000);
  await waitIdle(page);
  await page.keyboard.press('Tab'); // keyboard use: focus lands in the controls
  assert.equal(await page.evaluate(() => document.getElementById('controls').matches(':focus-within')), true, 'focus is in the controls');
  // A moving pointer: 8 s in 2 s steps, each preceded by a move. It never hides, whatever focus holds the controls.
  for (let i = 0; i < 4; i++) {
    await page.mouse.move(500 + i * 20, 300);
    await page.clock.runFor(2_000);
    assert.notEqual(await cursorOf(page, POSTER), 'none', `step ${i}: a moving pointer is shown`);
  }
  // A key press does not delay the hiding ...
  await page.mouse.move(700, 300);
  await page.clock.runFor(2_000);
  await page.keyboard.press('Shift');
  await page.clock.runFor(1_600);
  assert.equal(await cursorOf(page, POSTER), 'none', '3.6 s after the move: hidden although a key came in between');
  // ... and does not bring the pointer back.
  await page.keyboard.press('Shift');
  await page.keyboard.press('Shift');
  assert.equal(await cursorOf(page, POSTER), 'none', 'a key press leaves a hidden pointer hidden');
  check('D236 keys neither delay nor undo the hiding; keyboard focus does not hide a moving pointer');
});

// Stillness only hides the pointer: it must not set `idle` (that would hide the status pill while the controls show).
// The key press 2 s in puts wake()'s idle timer out of step with the stillness timer, so a stillness that set `idle` shows.
touchCase('D236 stillness leaves idle alone: the controls and the status pill stay while the pointer hides', { settings: seed({ hideCursor: true }), clock: CLK_CUR }, async ({ page, app }) => {
  await restOnButton(page, app);
  await page.clock.runFor(2_000);
  await page.keyboard.press('Shift');
  await page.clock.runFor(1_600);
  const s = await page.evaluate(() => ({
    still: document.body.classList.contains('still'),
    idle: document.body.classList.contains('idle'),
    pill: getComputedStyle(document.getElementById('status')).visibility,
  }));
  assert.equal(s.still, true, 'stillness is set 3.6 s after the move');
  assert.equal(s.idle, false, 'stillness does not set idle while the controls show');
  assert.equal(await controlsVisible(page), true, 'the controls are shown');
  assert.equal(s.pill, 'visible', 'the status pill is visible');
  check('D236 stillness leaves idle alone; controls and status pill stay');
});

touchCase('D236 a touch sets no stillness and a later mouse move still works', { hasTouch: true, settings: seed({ hideCursor: true }), clock: CLK_CUR }, async ({ page, app }) => {
  await page.goto(app.url);
  await posterShown(page);
  await page.clock.runFor(10_000);
  await waitIdle(page);
  await page.touchscreen.tap(600, 300);
  // A finger drag fires pointermove with pointerType 'touch'; Playwright cannot drag, so send the event itself.
  await page.evaluate(() => document.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'touch', bubbles: true, clientX: 50, clientY: 50 })));
  await page.clock.runFor(10_000);
  assert.equal(await page.evaluate(() => document.body.classList.contains('still')), false, 'a touch leaves no stillness');
  await page.mouse.move(500, 300);
  await page.mouse.move(520, 300);
  assert.equal(await page.evaluate(() => document.body.classList.contains('idle')), false, 'the mouse woke the page');
  assert.notEqual(await cursorOf(page, POSTER), 'none', 'the mouse is shown');
  await page.clock.runFor(3_600);
  assert.equal(await cursorOf(page, POSTER), 'none', 'and it hides 3.6 s after its own last move');
  check('D236 touch leaves no stillness; the mouse after it hides and shows as usual');
});

for (const dragging of [false, true]) {
  touchCase(`D236 position mode keeps ${dragging ? 'grabbing' : 'grab'} when the pointer is still`, { settings: seed({ hideCursor: true }), clock: CLK_CUR }, async ({ page, app }) => {
    await restOnButton(page, app);
    await page.clock.runFor(3_600);
    assert.equal(await page.evaluate(() => document.body.classList.contains('still')), true, 'the pointer is still');
    // Take `idle` away so only the stillness rule is in play, then enter position mode's classes (as position.spec 1d does).
    await page.evaluate((d) => {
      document.body.classList.remove('idle');
      document.body.classList.add('positioning');
      if (d) document.body.classList.add('dragging');
    }, dragging);
    const want = dragging ? 'grabbing' : 'grab';
    for (const sel of ['#app', POSTER]) assert.equal(await cursorOf(page, sel), want, `${sel} keeps ${want}`);
    check(`D236 position mode: ${want} while still`);
  });
}

// D237: a press or a wheel turn is mouse activity too; a pen move counts like a mouse move; a touch does not.
for (const kind of ['click', 'wheel']) {
  touchCase(`D236 a ${kind} without a move brings the hidden pointer back and it hides again 3.5 s later`, { settings: seed({ hideCursor: true }), clock: CLK_CUR }, async ({ page, app }) => {
    await restOnButton(page, app);
    await page.clock.runFor(3_600);
    assert.equal(await cursorOf(page, BUTTON), 'none', 'hidden by stillness');
    if (kind === 'click') {
      await page.mouse.down();
      await page.mouse.up();
    } else {
      await page.mouse.wheel(0, 40);
    }
    // A wheel event is delivered after mouse.wheel returns: wait on the state, not on time.
    await until(async () => !(await page.evaluate(() => document.body.classList.contains('still'))), `${kind} to clear stillness`);
    assert.notEqual(await cursorOf(page, BUTTON), 'none', `${kind}: the pointer is back at once`);
    await page.clock.runFor(3_400);
    assert.notEqual(await cursorOf(page, BUTTON), 'none', `${kind}: not hidden 3.4 s after it`);
    await page.clock.runFor(200);
    assert.equal(await cursorOf(page, BUTTON), 'none', `${kind}: hidden again 3.6 s after it`);
    check(`D237 a ${kind} shows the pointer and restarts the 3.5 s`);
  });
}

touchCase('D236 a pen move clears and re-arms stillness like a mouse move', { settings: seed({ hideCursor: true }), clock: CLK_CUR }, async ({ page, app }) => {
  await restOnButton(page, app);
  await page.clock.runFor(3_600);
  assert.equal(await cursorOf(page, BUTTON), 'none', 'hidden by stillness');
  await page.evaluate(() => document.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'pen', bubbles: true, clientX: 60, clientY: 60 })));
  assert.equal(await page.evaluate(() => document.body.classList.contains('still')), false, 'a pen move clears stillness');
  await page.clock.runFor(3_400);
  assert.equal(await page.evaluate(() => document.body.classList.contains('still')), false, 'and it is not still 3.4 s after');
  await page.clock.runFor(200);
  assert.equal(await page.evaluate(() => document.body.classList.contains('still')), true, 'but is 3.6 s after: the pen move re-armed the timer');
  check('D237 a pen move counts like a mouse move');
});

// ---------------------------------------------------------------- run

const WORKERS = Number(process.env.E2E_TOUCH_WORKERS || 6);
const only = process.env.E2E_TOUCH_ONLY ? new RegExp(process.env.E2E_TOUCH_ONLY) : null;
const selected = only ? cases.filter((c) => only.test(c.name)) : cases;
const failures = [];
let next = 0;
await Promise.all(
  Array.from({ length: WORKERS }, async () => {
    while (next < selected.length) {
      const { name, opts, fn } = selected[next++];
      try {
        await withApp(opts, fn);
      } catch (err) {
        failures.push({ name, err });
      }
    }
  }),
);
for (const { name, err } of failures) console.error(`case ${name} failed:\n${err?.stack || err}`);
if (failures.length) {
  console.error(`${failures.length} of ${selected.length} touch-controls cases failed`);
  process.exit(1);
}
console.log(`all ${selected.length} touch-controls cases passed`);
