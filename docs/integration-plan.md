# Integration Plan — Plex Poster Display 2.1

Companion to `docs/spec.md` (requirements, settings model, open questions, traceability matrix). Driven by the `integration-orchestrator` skill; phases are named, numbered only inside this file, and ordered by `Blocked by`, not by number. The owner's rulings D1-D16 in `docs/decisions.md` bind this plan; each phase cites the ones it applies.

Revision r3: lean scope (D1), 27 phases (26 on the release path plus one optional), the four gate phases removed, the r1 review findings closed, and the r2 confirmation findings (N1-N10) closed. Q19-Q23 are settled (conductor rulings, listed below).

## Preamble

- **Every command runs from the repository root** (`/home/user/plex-poster-app` in the cloud session; `/home/nathan/plex-poster-app` locally, `/home/nathan/now-showing` after the purge, D76).
- **Starting commit:** `46257c3` ("docs(decisions): record stop-1 rulings D1-D16 for the integration plan"), branch `claude/intelligent-rubin-4vsi63`, `VERSION` 2.0.0. Every `<start>..HEAD` range in this plan means `46257c3..HEAD`.
- **Run the mock:** `npm run demo` serves the app on `http://localhost:8080` and a fake Plex server on `http://localhost:32401` (token `demo-token`, library key `1`; control endpoints under `/__mock/`).
- **Unit tests:** `npm test` (`node --test tests/*.test.js`; 29 tests pass at the starting commit).
- **Browser tests** (after `e2e-harness`): `npm run test:e2e` runs every `tests/e2e/*.spec.mjs` against `scripts/serve.mjs --mock` on ports 18080 / 18401 (`E2E_PORT`, `E2E_MOCK_PORT`); `npm run test:e2e -- <name> [<name> ...]` runs exactly `tests/e2e/<name>.spec.mjs`. Chromium is preinstalled (`PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers`).
- **Precache check** (after `e2e-harness`): `node scripts/check-precache.mjs` fails when a `SHELL` entry in `sw.js` is missing on disk or a file under `js/` (recursively, including `js/vendor/`) is not precached.

### Conventions every phase follows

1. **Output is a whitelist.** A phase may create or modify only its `Output` paths. The plan file and `.orchestrator/` are never Output. A parenthetical after a path is a condition, not part of the path.
2. **Acceptance criteria are shell commands run from the repo root; exit 0 is a pass.** An item starting `narrated:` is not a command: it names what a human or reviewer checks, and scores as narrated.
3. **Concurrent phases run in separate git worktrees with their own ports (D12).** Each worktree sets its own `E2E_PORT` and `E2E_MOCK_PORT`, so e2e runs do not collide and a worktree's `git status` shows only that phase's edits. Every server a test spawns (unit, integration or e2e) listens on a free port probed at run time, never a fixed one, apart from the shared e2e server's `E2E_PORT`/`E2E_MOCK_PORT`, because every worktree runs `npm test`. Scope probes are therefore valid per worktree. A scope probe is `test -z "$(git status --porcelain -- <paths>)"`: unlike `git diff HEAD` it also sees untracked new files. The conductor's reconcile step is the cross-check.
4. **Negative checks and unit-test lists are guarded.** `! grep … F` passes when `F` is missing, and `node --test a b` silently skips a missing path when another path exists, so every negative grep is written `test -f F && ! grep … F` and every `node --test` criterion is prefixed with `test -f` for each test file it names.
5. **New files under `js/` go into `SHELL` in `sw.js` in the phase that creates them**, which therefore lists `sw.js` in Output. `VERSION` is bumped **once**, in `release-bump` (spec R-REL-1; D16): the rationale is clean releases, not that per-phase bumps would reload clients (any `sw.js` edit already triggers a service-worker update).
6. **Output overlap is a scheduling constraint, not a dependency.** Many UI phases edit `index.html`, `css/app.css`, `js/main.js`, `js/display.js`, `js/settings-ui.js` and `scripts/mock-plex.mjs`. Two phases whose Output lists share a path must not run concurrently even when neither blocks the other. The *Concurrency* section lists only Output-disjoint sets.
7. **Pixel shift is on by default, so geometry specs run without it.** `tests/e2e/lib.mjs` (built in `e2e-harness`) seeds `pixelShift:false`, `dailyReload:false` and the `plexPoster.whatsNew` marker by default; a spec that tests those features sets them explicitly. Every spec that measures stage geometry also names `pixelShift: false` in its own settings.
8. **The e2e `mock` helper is generic** (`mock.get(action)`, `mock.post(action, params)` call `/__mock/<action>`), so later phases add mock endpoints without editing `tests/e2e/lib.mjs`.
9. **(verify)** marks a Plex parameter, Chromium flag or hardware command that could not be exercised in the authoring environment; each is carried into `docs/validation/`.
10. **Settings keys are added once** (`settings-and-schedule-core`); feature phases add controls (bound by `name`) and consume keys, and do not edit `js/settings.js`.
11. **Plan edits commit separately** from phase output. `Findings: —` means the phase delivers no source finding directly (an enabler, or documentation of shipped work).
12. **No gate phases.** The r1 milestone gates are gone. The phase that closes each milestone (named in the *Milestones* table) carries the full-suite criteria (`npm test`, `npm run test:e2e`, `node scripts/check-precache.mjs`), and the conductor runs `/phase-gate` on it at Step 7. `release-bump` carries the release checks (D11).
13. **The run ends with a push to the working branch only (D13).** A pull request or merge happens only when the owner asks, so no phase is tagged `publish`.

### Tag assignment (for approval)

| Tag | Phases |
|---|---|
| `risk:high` | `serve-config-guard` (secret-serving boundary), `sleep-mode` (can leave a display black), `content-rating-filter` (the child-safety guarantee, D5), `kiosk-and-pin` (access control), `device-helper-server` (runs commands) |
| `irreversible` | `purge-git-history` |
| `ui` | `rotation-layout-and-shell`, `status-indicator`, `pixel-shift`, `frame-brightness`, `sleep-mode`, `content-rating-filter`, `kiosk-and-pin`, `device-helper-integration`, `pi-stability`, `recommended-protection-preset`, `settings-sheet`, `touch-and-labels`, `metadata-and-now-playing`, `position-drag-nudge`, `fill-blur-and-info` |
| `architecture` | `e2e-harness` (routes `/tool-fit review` of the Playwright devDependency; `/neuroarxiv` is not needed, it is test tooling) |
| `docs` | `validation-checklists`, `docs` |
| `publish` | none (D13: the run pushes to the branch only) |
| `planning` | none in this plan (the planning phase already ran) |
| `ideation` | none; open design questions are settled by the D-rulings |
| `data` | none (`data` routes to the database agent; there is no database) |
| `bar-quality` | none; no external quality reference was named |
| `hitl` mode | `rotate-plex-token`, `real-server-validation`, `real-server-validation-extended`, `purge-git-history` |

Tag decisions: `rotate-plex-token` is hitl with no code to review cold, so it is not `risk:high` (its precondition checklist is in the phase); the merged rotation phase is CSS and e2e-covered with visible failures, so it is not `risk:high` either. `ui` is applied to every phase that changes visible markup or CSS, including `content-rating-filter` (a select and a toggle) and `pi-stability` (a checkbox and CSS).

### Milestones

| Milestone | Priority | Phases | Closing phase (Step 7 `/phase-gate`) |
|---|---|---|---|
| M1 | P0 fix-first | `e2e-harness`, `settings-and-schedule-core`, `rotate-plex-token`, `serve-config-guard`, `rotation-layout-and-shell`, `cache-first-fetch`, `status-indicator`, `validation-checklists`, `real-server-validation` | `real-server-validation` |
| M2 | P1 protection | `pixel-shift`, `frame-brightness`, `sleep-mode`, `content-rating-filter`, `kiosk-and-pin`, `device-helper-server`, `device-helper-integration`, `pi-stability`, `recommended-protection-preset` | `recommended-protection-preset` |
| M3 | P2 polish | `settings-sheet`, `touch-and-labels`, `metadata-and-now-playing` (`position-drag-nudge` deferred, D41) | `touch-and-labels` |
| M4 | P3 release | `real-server-validation-extended`, `docs`, `rename-now-showing`, `release-bump` (`fill-blur-and-info` deferred, D41) | `release-bump` |

Optional, outside the release path and outside every milestone: `purge-git-history`. Milestone order is the default scheduling order; a later milestone's phase may start earlier only when its `Blocked by` is satisfied and its Output is disjoint from every running phase.

**Conductor rulings Q19-Q23** (settled at the r2 confirmation; everything else is ruled in `docs/decisions.md`): Q19 country-prefix table as written in the spec, real values verified in `real-server-validation-extended` (`content-rating-filter`); Q20 the preset dims the whole stage, `nightDimTarget:'stage'`, shown as an untickable row (`recommended-protection-preset`); Q21 `resetPin` is honoured while present, Diagnostics warns, the README says to remove it (`kiosk-and-pin`); Q22 the "Playing in" label is kept, default off (`metadata-and-now-playing`); Q23 plausible clock is year >= 2026 plus re-evaluation on a clock jump, and the README notes `fake-hwclock` staleness (`settings-and-schedule-core`, `docs`).

---

## Milestone 1 — P0 fix-first

Fix verified bugs and risks, add the browser-test harness everything else relies on, and run the first real-server validation. Exit: `real-server-validation` (`Overall: PASS`).

### 1. `e2e-harness` — Browser test harness against the mock server

- **Goal:** Add a committed Playwright harness (`npm run test:e2e`) that drives `scripts/serve.mjs --mock`, plus a recursive precache consistency script.
- **Findings:** — (enabler for F1, F2, F3, F5 and every later browser criterion) · **Requirements:** R-REL-1 · **Rulings:** D12, D15
- **Mode:** afk · **Tags:** architecture · **Blocked by:** none
- **Output:** `package.json`, `package-lock.json`, `tests/e2e/run.mjs`, `tests/e2e/lib.mjs`, `tests/e2e/smoke.spec.mjs`, `scripts/check-precache.mjs`, `.github/workflows/ci.yml`
- **Acceptance criteria:**
  1. `npm test`
  2. `for f in tests/e2e/*.mjs scripts/check-precache.mjs; do node --check "$f" || exit 1; done`
  3. `node scripts/check-precache.mjs`
  4. `d=$(mktemp -d) && mkdir -p "$d/js/vendor" && touch "$d/index.html" "$d/js/vendor/x.js" && printf "const SHELL = [\n  'index.html',\n];\n" > "$d/sw.js" && ! node scripts/check-precache.mjs --root "$d" && printf "const SHELL = [\n  'index.html',\n  'js/vendor/x.js',\n];\n" > "$d/sw.js" && node scripts/check-precache.mjs --root "$d"`  (the check is recursive: a nested `js/vendor/x.js` that is not in `SHELL` fails, and passes once listed)
  5. `npm run test:e2e -- smoke`  (spec `smoke.spec.mjs`: seeds settings `{plexToken:'demo-token', serverUrl:'http://127.0.0.1:<mock port>', libraryKey:'1'}`, loads `/`, waits for a poster layer with `naturalWidth > 0`, asserts no console errors; plus one assertion per option later phases rely on, because those phases cannot edit the harness: **`serveArgs: []`** starts a dedicated `serve.mjs --mock` child on its own free ports (different from `E2E_PORT`/`E2E_MOCK_PORT`), `app.url` serves the app, and after `app.stop()` a request to `app.url` fails; **`serveArgs: ['--helper','--helper-fake']`** is passed through to that child (`app.argv` contains `--helper` and `--helper-fake` after `--mock`, and the child was spawned with exactly that list); **`serviceWorkers`**: by default `navigator.serviceWorker.getRegistrations()` is empty, with `serviceWorkers: 'allow'` a registration exists and `navigator.serviceWorker.controller` is set after one reload; **`clock`**: with `clock: { time: '2026-01-05T03:59:30' }` `new Date().getFullYear()` is 2026 and `page.clock.runFor(60000)` advances `Date` by a minute; **`hasTouch`**: `true` gives `navigator.maxTouchPoints > 0` and the default does not; **`localStorage`**: `{ 'plexPoster.lastReload': '123' }` is readable as `'123'` by the first script on the page, and the settings seed shows `pixelShift === false` in `plexPoster.settings`)
  6. `node -e "const p=require('./package.json'); if (p.dependencies || !p.devDependencies || p.devDependencies.playwright!=='1.56.1' || !p.scripts['test:e2e']) process.exit(1)"`  (runtime stays dependency-free, Playwright pinned, D15)
  7. `node -e "const l=require('./package-lock.json'); if (!l.packages || !l.packages['node_modules/playwright'] || (l.packages[''].dependencies && Object.keys(l.packages[''].dependencies).length)) process.exit(1)" && git ls-files --error-unmatch package-lock.json`  (the lockfile is committed or staged, so CI `npm ci` works)
  8. `grep -Eq 'pixelShift: *false' tests/e2e/lib.mjs && grep -Eq 'dailyReload: *false' tests/e2e/lib.mjs && grep -q 'plexPoster.whatsNew' tests/e2e/lib.mjs`  (convention 7)
  9. `grep -q 'npm ci' .github/workflows/ci.yml && grep -q 'playwright install' .github/workflows/ci.yml && grep -q 'test:e2e' .github/workflows/ci.yml && grep -q 'check-precache' .github/workflows/ci.yml && test -f .github/workflows/ci.yml && ! grep -q 'readdirSync' .github/workflows/ci.yml`  (CI installs from the lockfile, installs Chromium, runs the e2e suite and the recursive check instead of the old inline one)
  10. `test -z "$(git status --porcelain -- js css index.html sw.js scripts/serve.mjs scripts/mock-plex.mjs)"`  (no app or server code changed)
  11. narrated: `/tool-fit review` of the Playwright devDependency (version pin, size, licence) and `dependency-audit` on the lockfile (the `architecture` tag routes this).
- **Notes/hazards:**
  - D15: Playwright is a devDependency and `package-lock.json` is mandatory Output (r1's "only if npm install runs" made CI `npm ci` fail). `tests/e2e/lib.mjs` still falls back to the global install when the local one is absent (`createRequire(`${execSync('npm root -g')}/`)('playwright')`, found at `/opt/node22/lib/node_modules/playwright` in this environment); a bare ESM `import 'playwright'` does not find the global copy.
  - `PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers` is set; Chromium build `chromium-1194`. Launch with `--no-sandbox` when running as root.
  - `run.mjs [spec-name ...]` runs `tests/e2e/<name>.spec.mjs` exactly (no substring matching), starts one shared `serve.mjs --mock` child on `E2E_PORT` (default 18080) / `E2E_MOCK_PORT` (default 18401), kills it on exit, exits non-zero on any failure, prints one PASS/FAIL line per spec. Concurrent worktrees pick different ports through those variables (D12). A spec that passes `serveArgs` (even `[]`) gets an additional dedicated child `serve.mjs --mock --port <free> --mock-port <free> ...serveArgs`, on ports the harness probes for (listen on port 0, read the port, close, then spawn; retry on `EADDRINUSE`), killed when the callback returns; `app.stop()` kills it early, and the `mock` helper of that spec talks to its mock port.
  - `lib.mjs` contract used by all later specs: `withApp({ settings, viewport, hasTouch, isMobile, clock, serviceWorkers, serveArgs, localStorage }, async ({ page, context, app, mock }) => {})`, where `app = { url, port, mockPort, argv, stop() }`. Defaults: service workers blocked (`serviceWorkers: 'allow'` opts in for offline/SW specs), settings seeded through `addInitScript` into `localStorage['plexPoster.settings']` on top of `{pixelShift:false, dailyReload:false}`, `plexPoster.whatsNew` pre-set so the upgrade toast never interferes, `navigator.wakeLock` replaced by a counting stub (`window.__wakeLock = {held, requests, releases}`), generic mock helpers `mock.get(action)`, `mock.post(action, params)` plus `mock.play(ratingKey, params)`, `mock.stop()`, `mock.down()`, `mock.up()`, `mock.stats()`; `E2E_SHOTS=<dir>` makes `shot(page, name)` write PNGs.
  - `check-precache.mjs [--root <dir>]` parses `SHELL` from `<root>/sw.js`, walks `<root>/js` recursively, and fails on a missing entry or an unlisted file. `./` is allowed in `SHELL` without a file.
  - Fake time: use Playwright `page.clock.install({ time })` / `runFor` (available in 1.45+).
  - Hazard: the app registers a service worker and calls `requestFullscreen`/`wakeLock`; none work meaningfully in headless Chromium, hence the stub and the default `serviceWorkers: 'block'`.

### 2. `settings-and-schedule-core` — Settings schema additions and schedule helpers

- **Goal:** Add every new settings key (with sanitisers and defaults) and the pure local-time helpers later phases share, so later phases never edit the schema.
- **Findings:** — (supports E1, E4, E10, E12, E14, F3, F5, U7, U9, U10, U11) · **Requirements:** R-CACHE-2, R-PROT-6 and every key in *Settings model changes* · **Rulings:** D4, D5, D6
- **Mode:** afk · **Tags:** — · **Blocked by:** `e2e-harness`
- **Output:** `js/settings.js`, `js/schedule.js`, `tests/settings.test.js`, `tests/schedule.test.js`, `sw.js`
- **Acceptance criteria:**
  1. `test -f tests/settings.test.js && test -f tests/schedule.test.js && node --test tests/settings.test.js tests/schedule.test.js`
  2. `npm test`
  3. `test -f tests/schedule.test.js && TZ=America/New_York node --test tests/schedule.test.js && TZ=Europe/London node --test tests/schedule.test.js`  (DST cases run under two zones: 400-day fire/re-arm simulation for `04:00` and `02:30` fires once per local date and never returns a negative or NaN delay; `inWindow('01:00','07:00')` is true at 01:30 on both occurrences of a fall-back night)
  4. `node scripts/check-precache.mjs`  (`js/schedule.js` added to `SHELL`; `VERSION` is NOT bumped here)
  5. `node -e "import('./js/settings.js').then(m=>{const d=m.defaults();const need=['rotateUi','statusIndicator','posterCacheLimit','maxContentRating','limitNowPlaying','sleepEnabled','sleepStart','sleepEnd','idleSleepHours','wakeOnPlayback','pixelShift','pixelShiftMinutes','frameBrightness','nightDim','nightDimStart','nightDimEnd','nightDimLevel','nightDimTarget','dailyReload','dailyReloadTime','kioskMode','disableShortcuts','settingsPinHash','settingsPinSalt','deviceHelper','controlLabels','showMeta','showProgress','showPlayer','fillMode'];const gone=['bulbAnimation','frameRotation','frameRotationIds','frameIdRandom','fillCount'];const miss=need.filter(k=>!(k in d));const extra=gone.filter(k=>k in d);if(miss.length||extra.length){console.error(miss,extra);process.exit(1)}})"`  (every ruled key exists; the deferred ones do not)
  6. `node -e "import('./js/settings.js').then(m=>{const d=m.defaults();const ok=d.pixelShift===true&&d.dailyReload===true&&d.posterCacheLimit===100&&d.statusIndicator==='dot'&&d.rotateUi===true&&d.sleepEnabled===false&&d.idleSleepHours===0&&d.wakeOnPlayback===true&&d.nightDim===false&&d.nightDimTarget==='frame'&&d.maxContentRating===''&&d.limitNowPlaying===true&&d.kioskMode===false&&d.deviceHelper===false&&d.fillMode==='none'&&d.showProgress===true&&d.showPlayer===false;if(!ok)process.exit(1)})"`  (default table, D4/D5/D6)
  7. `node -e "import('./js/settings.js').then(m=>{const o=m.toExport({...m.defaults(),plexToken:'t',settingsPinHash:'a'.repeat(64),settingsPinSalt:'b'},{includeSecrets:true});if('settingsPinHash' in o.settings||'settingsPinSalt' in o.settings||o.settings.plexToken!=='t')process.exit(1)})"`  (PIN material never exported, token only when ticked)
  8. `node -e "import('./js/settings.js').then(m=>{const s=m.fromImport(JSON.stringify({format:'plex-poster-display/settings',version:1,settings:{settingsPinHash:'a'.repeat(64),settingsPinSalt:'b',rotateSeconds:60}}));if(s.settingsPinHash!==''||s.settingsPinSalt!==''||s.rotateSeconds!==60||s.pixelShift!==true)process.exit(1)})"`  (an import file cannot plant a PIN; a 2.0.0 export still imports; `EXPORT_VERSION` stays 1)
  9. `node -e "import('./js/schedule.js').then(m=>{for(const f of ['parseHHMM','inWindow','msUntilNext','isPlausibleClock'])if(typeof m[f]!=='function')process.exit(1); if(!m.inWindow(new Date(2026,0,5,2,0),'01:00','07:00')||!m.inWindow(new Date(2026,0,5,23,30),'22:00','07:00')||m.inWindow(new Date(2026,0,5,12,0),'22:00','07:00')||m.inWindow(new Date(2026,0,5,3,0),'03:00','03:00'))process.exit(1); if(m.isPlausibleClock(new Date(1970,0,1))||!m.isPlausibleClock(new Date(2026,9,8)))process.exit(1)})"`
  10. `test -z "$(git status --porcelain -- index.html css js/main.js js/display.js js/engine.js js/plex.js js/poster-cache.js js/layout.js scripts tests/e2e)"`  (no UI or behaviour here)
- **Notes/hazards:**
  - Sanitiser `hhmm` returns the default for anything that is not `HH:MM` with valid ranges. `inWindow(date, start, end)` uses local wall-clock time, supports windows that cross midnight, and treats `start === end` as an empty window (never asleep), not 24 h.
  - `msUntilNext(date, 'HH:MM')` returns the delay to the next local occurrence strictly after `date`; on a spring-forward night a time that does not exist fires at the first valid instant after it, on a fall-back night it fires once. Keep helpers pure: callers pass `now`. `isPlausibleClock(date)` is `date.getFullYear() >= MIN_PLAUSIBLE_YEAR` with the constant (2026) at the top of the file (Q23; bump it when it ages).
  - Add `NEVER_EXPORT_KEYS = ['settingsPinHash', 'settingsPinSalt']`; `toExport` drops them and `fromImport` ignores them (a file could plant a PIN hash). The `resetPin` flag is not a setting and is handled in `kiosk-and-pin`.
  - No UI, no behaviour: the keys are unused until later phases. Do not add controls here.

### 3. `rotate-plex-token` — Owner rotates the exposed Plex token

- **Goal:** The token committed in `5c4a716:config.js` is revoked and a receipt is recorded.
- **Findings:** S1 · **Requirements:** R-SEC-2 · **Rulings:** D14
- **Mode:** hitl · **Tags:** — · **Blocked by:** none
- **Output:** `docs/security/token-rotation.md`
- **Acceptance criteria:**
  1. `test -f docs/security/token-rotation.md && grep -qx 'Rotated: yes' docs/security/token-rotation.md`
  2. `grep -Eq '^Date: 20[0-9]{2}-[0-9]{2}-[0-9]{2}$' docs/security/token-rotation.md`
  3. `grep -qx 'Old token rejected (HTTP 401): yes' docs/security/token-rotation.md`
  4. `test -f docs/security/token-rotation.md && ! grep -Eq 'X-Plex-Token|(^|[^A-Za-z0-9])[A-Za-z0-9]{20,}([^A-Za-z0-9]|$)' docs/security/token-rotation.md`  (the receipt contains no token-like string: no header name and no alphanumeric run of 20 or more characters; ordinary hyphenated words are fine)
  5. narrated: the owner runs the check below with the old token exported in their own shell only and pastes `exit status: 0` into the receipt. The conductor cannot run it (it must never see the token). `test "$(curl -s -o /dev/null -w '%{http_code}' -H 'Accept: application/json' -H @<(printf 'X-Plex-Token: %s\n' "${OLD_PLEX_TOKEN:?set OLD_PLEX_TOKEN in your shell}") https://plex.tv/api/v2/user)" = 401`  (the token travels in a header read from a file descriptor, never in a URL or the process list)
- **Notes/hazards:**
  - Hand-off checklist for the owner (the conductor presents this; no agent runs it): (1) find which token leaked: `git show 5c4a716:config.js` in a private terminal, do not paste it anywhere; (2) rotate by either route and note which: **(a)** plex.tv > Account > Authorized Devices: remove the device or sign out everywhere; **(b)** change the account password and tick "Sign out of connected devices" **(verify which route revokes the leaked token; if the exposed value was a server-specific or Home-user token, remove and re-add that device or user)**; (3) sign every display back in with the Sign in with Plex button (once `settings-sheet` has landed the code also appears automatically; that automatic flow is checked in the extended validation, not the core one); (4) export the old token as `OLD_PLEX_TOKEN` in a shell and run the 401 check; (5) create `docs/security/token-rotation.md` from the template below.
  - Receipt template: `# Token rotation receipt` / `Rotated: yes` / `Date: YYYY-MM-DD` / `Method: authorized-devices | password-change | other` / `Old token rejected (HTTP 401): yes` / `History purge chosen: no | yes (see purge-git-history)`.
  - Not `risk:high`: there is no code to review cold; the precondition is the checklist above.
  - Hazard: every already-signed-in display stops working until it signs in again, including `config.json` provisioned devices. Required for the release (D11, D14).

### 4. `serve-config-guard` — Dev server serves only the app, and config.json only to loopback

- **Goal:** `scripts/serve.mjs --host 0.0.0.0` hands the LAN only the app files and never `config.json` (the Plex token) or repo internals.
- **Findings:** F4 · **Requirements:** R-SEC-1 · **Rulings:** D9
- **Mode:** afk · **Tags:** risk:high · **Blocked by:** none
- **Output:** `scripts/serve.mjs`, `scripts/net.mjs`, `tests/serve.test.js`
- **Acceptance criteria:**
  1. `test -f tests/serve.test.js && node --test tests/serve.test.js`  (the server is spawned on a free port: the test listens on port 0, reads the port, closes and passes it as `--port`, retrying on `EADDRINUSE`, so concurrent worktrees do not collide (D12); unit: `isLoopback` for `127.0.0.1`, `127.1.2.3`, `::1`, `::ffff:127.0.0.1`, `::ffff:192.168.1.5`, `192.168.1.5`, empty, undefined; `isLoopbackHost` for `localhost`, `localhost:8080`, `127.0.0.1:3000`, `[::1]:8080`, `evil.example`, `localhost.evil.com`, empty. Integration: spawns `serve.mjs --host 0.0.0.0 --port <free port> --root <tmp dir containing index.html, sw.js, manifest.webmanifest, css/a.css, js/a.js, assets/a.png, config.json, .orchestrator/x.md, docs/spec.md, package.json, README.md>`: loopback `GET /config.json` with `Host: localhost:<port>` is 200; the same from the machine's non-loopback IPv4 address is 403; with `X-Forwarded-For: 127.0.0.1` still 403; a loopback peer with `Host: evil.example` is refused; from the LAN address `/`, `/index.html`, `/sw.js`, `/manifest.webmanifest`, `/css/a.css`, `/js/a.js`, `/assets/a.png` are 200 and `/.orchestrator/x.md`, `/docs/spec.md`, `/package.json`, `/README.md` are 404; `//config.json`, `/./config.json`, `/%63onfig.json`, `/config.json/`, `/CONFIG.JSON` are never 200)
  2. `npm test`
  3. `grep -q 'isLoopback' scripts/serve.mjs && grep -q 'export function isLoopback' scripts/net.mjs && grep -q 'export function isLoopbackHost' scripts/net.mjs`
  4. `test -f scripts/serve.mjs && test -f scripts/net.mjs && ! grep -qiE 'x-forwarded|forwarded' scripts/serve.mjs scripts/net.mjs`  (proxy headers are never consulted)
  5. `test -z "$(git status --porcelain -- js css index.html sw.js scripts/mock-plex.mjs)"`
  6. narrated: run `node --test tests/serve.test.js 2>&1 | grep -E '^# (pass|fail|skipped)'` on a host with a non-loopback IPv4 and confirm the LAN-address tests were not skipped (they skip only when `os.networkInterfaces()` has none). The conductor's host has one (`192.0.2.2` at review time).
- **Notes/hazards:**
  - D9: replace the `BLOCKED` denylist with an allowlist: `/`, `index.html`, `manifest.webmanifest`, `sw.js`, and paths under `css/`, `js/`, `assets/`. `config.json` is served only to a loopback peer whose `Host` hostname is `localhost`, `127.0.0.1` or `[::1]`. Everything else is 404.
  - The Host check compares the **hostname only** and ignores the port (browsers send `localhost:8080`): `new URL('http://' + host).hostname`. Proxy headers are never consulted; say so in a comment worded exactly "proxy headers are never consulted" (the words `forwarded` and `x-forwarded` must not appear anywhere in `scripts/serve.mjs` or `scripts/net.mjs`, comments included, or criterion 4 fails).
  - `isLoopback` and `isLoopbackHost` live in `scripts/net.mjs` so they can be imported without starting a server (`serve.mjs` listens at import time). `device-helper-server` reuses both.
  - Add an optional `--root <dir>` flag (default: repo root) so tests serve a temp directory containing a fake `config.json`; never write a `config.json` into the repo root from a test.
  - Normalise first, check second: decode, resolve `.`/`..`, strip trailing slash, lower-case compare against `/config.json`, then decide.
  - Hazard: a reverse proxy on the same machine makes every client look like loopback. State this in the file header comment (README gets it in `docs`).
  - Hazard: `--mock` binds the mock Plex server to the same `HOST`; it serves no secrets, leave as is.
  - `risk:high`: this is the boundary that keeps the token off the LAN; the independent reviewer tries every bypass in criterion 1 plus an IPv6 literal Host.

### 5. `rotation-layout-and-shell` — Rotated stage centred and on screen; the whole UI rotates with it

- **Goal:** At rotation 90/270 on a landscape viewport the stage is centred and fully visible, and controls, toast, empty card, Settings and Diagnostics read upright on a physically rotated screen (setting `rotateUi`, default on).
- **Findings:** F1, F2 · **Requirements:** R-ROT-1, R-ROT-2 · **Rulings:** D2
- **Mode:** afk · **Tags:** ui · **Blocked by:** `e2e-harness`, `settings-and-schedule-core`
- **Output:** `css/app.css`, `index.html`, `js/display.js`, `tests/e2e/rotation.spec.mjs`, `tests/e2e/ui-rotation.spec.mjs`
- **Acceptance criteria:**
  1. `npm run test:e2e -- rotation`  (viewports 1920x1080, 1080x1920, 1280x800 x rotations 0/90/180/270 with `pixelShift:false`: `#stage` and `#frame` bounding boxes inside the viewport (1 px tolerance), centre within 1 px of viewport centre, limiting dimension within 2 px of the viewport, `.app` `scrollHeight == clientHeight`)
  2. `npm run test:e2e -- ui-rotation`  (for rotation 90/180/270 and viewports 1920x1080 and 1080x1920: open settings (`s`) and diagnostics (`d`), trigger a toast and the empty state; each of `#controls`, `#toast`, `.empty-card`, `#settings`, `#diagnostics` has a computed transform angle equal to the rotation and a bounding box inside the viewport; the controls bar sits at the viewer's bottom-right; with `rotateUi:false` none is rotated; rotation 0 bounding boxes equal those recorded with `rotateUi:false`)
  3. `grep -Eq 'pixelShift: *false' tests/e2e/rotation.spec.mjs tests/e2e/ui-rotation.spec.mjs`  (these specs name the seed, convention 7)
  4. `npm test`
  5. `node scripts/check-precache.mjs`
  6. `grep -q -- '--ui-rotation' css/app.css && grep -q -- '--ui-rotation' js/display.js`
  7. `test -z "$(git status --porcelain -- js/settings.js js/engine.js js/plex.js js/main.js sw.js scripts)"`
  8. narrated: the reviewer shows the `rotation` spec failing against the CSS at `3a7b688` (a throwaway `git worktree` of that commit with `tests/e2e/` copied in) at 1920x1080 / rotation 90, proving the test detects the bug; then runs `E2E_SHOTS=$(mktemp -d) npm run test:e2e -- ui-rotation` and looks at the rotation-90 settings and controls screenshots (Step 7 `/ux-simulate`): text reads upright when the screenshot is turned 90 degrees, nothing clipped.
- **Notes/hazards:**
  - Root cause of F1: `.app { display:grid; place-items:center }` sizes the grid row to the sideways stage's layout box (e.g. 1080x1687 inside 1920x1080), so the row grows and the rotated result lands low. Fix: `.stage { position:absolute; left:50%; top:50%; transform: translate(-50%,-50%) rotate(var(--rotation,0deg)) }` and drop reliance on grid centring. Keep `transition: transform .5s` so rotation still animates; check the reduced-motion rule still removes it.
  - `pixel-shift` later uses the individual `translate` property, which composes before `transform`; do not use `translate` here.
  - F2 (D2): a top-layer `<dialog>` (`showModal`) ignores ancestor transforms. Give each dialog its own rule: swap `width`/`height` using `--vw`/`--vh` custom properties set by `display.layout()` and rotate with a `transform-origin` chosen per angle so the sheet docks to the viewer's right edge. The backdrop stays full-screen. Expose `--ui-rotation` for `kiosk-and-pin` and `status-indicator`.
  - `rotateUi:false` is the supported path for Pi users who rotate the OS (`wlr-randr`/`xrandr`) and keep app rotation at 0. `display.apply(settings)` already receives the settings, so `js/main.js` is not touched.
  - Not `risk:high`: CSS only, fully e2e-covered, failures are visible.

### 6. `cache-first-fetch` — Cache-first poster fetch

- **Goal:** `fetchImage()` serves posters from `poster-cache.js` when it already holds them and only downloads/writes on a miss.
- **Findings:** F3, E8 · **Requirements:** R-CACHE-1, R-CACHE-2 · **Rulings:** D6
- **Mode:** afk · **Tags:** — · **Blocked by:** `e2e-harness`, `settings-and-schedule-core`
- **Output:** `js/main.js`, `js/poster-cache.js`, `scripts/mock-plex.mjs`, `tests/poster-cache.test.js`, `tests/e2e/cache-first.spec.mjs`
- **Acceptance criteria:**
  1. `test -f tests/poster-cache.test.js && node --test tests/poster-cache.test.js`  (fake `caches` and `storage`: hit, miss, thumb changed -> miss, stored size smaller than requested -> miss, stored size larger -> hit, `get` throwing -> miss, limit as a function re-read on each `put`, eviction deletes the evicted entries)
  2. `npm test`
  3. `npm run test:e2e -- cache-first`  (mock `GET /__mock/stats` returns `{transcode:n}`; show the 8 mock posters 3 times each using the refresh control: `transcode <= 8` and a `Cache.prototype.put` counter installed by `addInitScript` `<= 8`; after a page reload and `POST /__mock/reset-stats`, showing the same 8 again produces `transcode == 0`)
  4. `test -z "$(git status --porcelain -- index.html css sw.js)"`
- **Notes/hazards:**
  - Validity rule: cached `thumb === poster.thumb` AND cached width >= requested width (`requestSize()` rounds up to 100 px steps). `put()` records `width`/`height` in the index entry. A hit does not call `cache.put`, so no SD write; do not re-order the index on hit (that would write `localStorage` every rotation).
  - Lazy limit: `createPosterCache({ limit })` accepts a number or a function; `main.js` passes `() => state.settings.posterCacheLimit`. Default 100 with the default pool of 100 means steady state is all hits. `cache.random()` (offline fallback) is unchanged here; `content-rating-filter` extends it.
  - Mock additions: `GET /__mock/stats` -> `{transcode, other}` counting `/photo/:/transcode` hits; `POST /__mock/reset-stats`. The mock keeps exactly 8 titles; later phases add fields, not titles.
  - `directImages` (CORS-blocked) mode is untouched and still bypasses the cache; Diagnostics already reports it. V1 checks real CORS behaviour.
  - Hazard: `fetchImage` is called before `display.show`; keep the `AbortSignal.timeout(20000)` on the network path.

### 7. `status-indicator` — Quiet status indicator

- **Goal:** Replace the always-on top-left status pill with a controls-bound pill and a tiny drifting dot, and stop the once-a-second re-render when hidden.
- **Findings:** F5 · **Requirements:** R-STAT-1 · **Rulings:** D6
- **Mode:** afk · **Tags:** ui · **Blocked by:** `rotation-layout-and-shell`, `settings-and-schedule-core`
- **Output:** `index.html`, `css/app.css`, `js/main.js`, `tests/e2e/status.spec.mjs`
- **Acceptance criteria:**
  1. `npm run test:e2e -- status`  (mock down after first poster, controls idle-hidden after 4 s: `#status` hidden, `#status-dot` visible and `<= 8x8` px, opacity `<= 0.4`; wake controls: `#status` shows retry countdown; healthy + idle: neither visible; a `MutationObserver` on `#status` records 0 mutations over 3 s while controls are hidden; fake clock +5 min moves the dot to a different corner, always inside the viewport; `statusIndicator:'off'` hides the dot; at rotation 90 with `rotateUi` true the dot's computed transform angle is 90)
  2. `grep -Eq 'pixelShift: *false' tests/e2e/status.spec.mjs`
  3. `npm test`
  4. `grep -q 'id="status-dot"' index.html`
  5. `node scripts/check-precache.mjs`
- **Notes/hazards:**
  - Tie visibility to the existing `.controls.visible` / `body.idle` state set by `wake()`; do not add a second idle timer.
  - The dot has its own slow position cycle (corners of the safe area), independent of pixel shift, and follows `--ui-rotation` from the shell phase.
  - Burn-in hazard: even the dot must never sit still for hours; the cycle is the requirement, not an optimisation.

### 8. `validation-checklists` — Real-server validation checklists

- **Goal:** Create the two result templates a human fills in against a real Plex server, listing every (verify) item.
- **Findings:** V1 · **Requirements:** R-VAL-1, R-VAL-2 · **Rulings:** D11
- **Mode:** afk · **Tags:** docs · **Blocked by:** none
- **Output:** `docs/validation/real-server-core.md`, `docs/validation/real-server-extended.md`
- **Acceptance criteria:**
  1. `test "$(grep -c 'PENDING' docs/validation/real-server-core.md)" -ge 10 && test "$(grep -c 'PENDING' docs/validation/real-server-extended.md)" -ge 14`
  2. `grep -qx 'Overall: PENDING' docs/validation/real-server-core.md && grep -qx 'Overall: PENDING' docs/validation/real-server-extended.md`
  3. `for k in 'plex.tv/link' 'Sign in with Plex' firstReachable CORS '/photo/:/transcode' '/status/sessions' 'plex.direct' 'Image mode'; do grep -qF -- "$k" docs/validation/real-server-core.md || { echo "core missing: $k"; exit 1; }; done`
  4. `for k in 'first-run code' contentRating 'gb/' totalSize viewOffset Player.title overscroll-history-navigation disable-pinch DeveloperToolsAvailability chromium-browser 'cec-ctl' 'cec-client' wlr-randr WAYLAND_DISPLAY 'power cycle' thermal_zone0 'disk-cache-dir' 'Authorized Devices' 'Sign out of connected devices' 'Wake Lock'; do grep -qF -- "$k" docs/validation/real-server-extended.md || { echo "extended missing: $k"; exit 1; }; done`
  5. `test -f docs/validation/real-server-core.md && test -f docs/validation/real-server-extended.md && ! grep -Eq 'X-Plex-Token[=:] *[A-Za-z0-9_-]{15,}' docs/validation/real-server-core.md docs/validation/real-server-extended.md`
  6. `for f in docs/validation/real-server-core.md docs/validation/real-server-extended.md; do grep -qxF 'Result values: PASS | FAIL (<phase to reopen>) | SKIPPED (<reason>, extended Pi rows only)' "$f" || exit 1; done`
  7. narrated: `/doc-review` of both files: each item has an ID, exact steps, expected result, `Result: PENDING`, `Notes:`.
- **Notes/hazards:**
  - Item format: `- [ ] V1-C03 — <step> — expected: <result> — Result: PENDING — Notes:` ; end of file `Overall: PENDING`. The human replaces each PENDING with PASS/FAIL and the last line with `Overall: PASS`. **Only `Overall: PASS` closes a validation phase (D11);** a FAIL names the phase to reopen.
  - Core: PIN sign-in at plex.tv/link through the Sign in with Plex button (not the automatic first-run code, which `settings-sheet` builds later and the extended file checks), multi-server discovery and the connection `firstReachable` picks (LAN http vs `*.plex.direct` https), token/URL test, library list, `/status/sessions` while playing and paused, blob download of `/photo/:/transcode` without CORS error (Diagnostics shows `Image mode: downloaded + cached`, not `direct`), 24 h soak note.
  - Extended: a `first-run code` row (an unconfigured display shows the code without a click and approving it at plex.tv/link signs in; R-FIRST-1, built by `settings-sheet`, which blocks the extended phase) and every (verify) in the spec's list, including real country-prefixed `contentRating` values and a "window still full-screen and playback wakes after a power cycle" row; Pi-hardware rows marked `skip if no Pi` may end `SKIPPED`.
  - Secrets rule printed at the top of both files: never paste a token or a full `X-Plex-Token` URL.

### 9. `real-server-validation` — Validate core flows against a real Plex server

- **Goal:** A human proves sign-in, discovery, CORS blob download and session reads work on a real server, or names the phase to reopen. Closes M1.
- **Findings:** V1 · **Requirements:** R-VAL-1 · **Rulings:** D11
- **Mode:** hitl · **Tags:** — · **Blocked by:** `validation-checklists`, `cache-first-fetch`, `serve-config-guard`, `rotation-layout-and-shell`, `status-indicator`, `rotate-plex-token`
- **Output:** `docs/validation/real-server-core.md`
- **Acceptance criteria:**
  1. `test -f docs/validation/real-server-core.md && ! grep -q 'PENDING' docs/validation/real-server-core.md`
  2. `grep -qx 'Overall: PASS' docs/validation/real-server-core.md`
  3. `test -f docs/validation/real-server-core.md && ! grep -Eq 'X-Plex-Token[=:] *[A-Za-z0-9_-]{15,}' docs/validation/real-server-core.md`
  4. `npm test && npm run test:e2e && node scripts/check-precache.mjs`  (closing the milestone: the whole tree is green at the commit validated)
  5. narrated: only PASS closes this phase. If any row is FAIL the conductor opens the phase that row names through reconcile, and this phase stays open until a later run records `Overall: PASS`. `/phase-gate` runs on this phase at Step 7 (M1 closes here).
- **Notes/hazards:**
  - Hand-off: run `npm start` on the display device (or any machine on the LAN), open `http://localhost:8080`, walk the checklist, copy the Diagnostics panel's text into the notes for any FAIL.
  - This is the earliest point CORS on the real transcoder is observable; the "poster cache never fills" failure mode (`directImages`) would invalidate R-CACHE-1's benefit on that server.
  - It is blocked by `rotate-plex-token` so the validation uses the rotated token and the Sign in with Plex flow, and by the M1 build phases so it validates the state that M1 delivers.

---

## Milestone 2 — P1 equipment protection

Protect the screen, the Pi and the SD card, and keep children out of the settings. Each feature phase adds its own controls to a new **Display protection** fieldset in `index.html`. Exit: `recommended-protection-preset`.

### 10. `pixel-shift` — Pixel shift with a glide

- **Goal:** Move the stage a few pixels every few minutes inside a 1.5% margin, gliding over 1.5 s, so no pixel stays lit for hours.
- **Findings:** E2 · **Requirements:** R-PROT-2 · **Rulings:** D6
- **Mode:** afk · **Tags:** ui · **Blocked by:** `rotation-layout-and-shell`, `settings-and-schedule-core`
- **Output:** `js/layout.js`, `js/display.js`, `css/app.css`, `index.html`, `tests/layout.test.js`, `tests/e2e/pixel-shift.spec.mjs`
- **Acceptance criteria:**
  1. `test -f tests/layout.test.js && node --test tests/layout.test.js`  (existing cases unchanged; new: `stageSize` with `margin: 0.015` is 97% of the margin-less size on the limiting axis; `shiftOffset(step, marginPx)` is bounded by `marginPx`, never returns the same point twice in a row, visits 9 distinct points in 9 steps, is deterministic)
  2. `npm test`
  3. `npm run test:e2e -- pixel-shift`  (fake clock, `pixelShift:true`, `pixelShiftMinutes: 3`, 20 steps at rotations 0 and 90 on 1920x1080 and 1080x1920: >= 9 distinct `translate` values and stage and frame bounding boxes inside the viewport at every step, measured after the glide settles; `.stage` computed `transition-property` includes `translate` and its duration is between 1 s and 2 s; with emulated `prefers-reduced-motion: reduce` the translate transition is `none`/0 s; `pixelShift:false` -> no `translate` and stage size equal to `stageSize()` without margin)
  4. `npm run test:e2e`  (the whole existing suite still passes: the rotation, ui-rotation, status and cache specs run with the harness default `pixelShift:false`)
  5. `node -e "import('./js/layout.js').then(m=>{const a=m.stageSize({viewportW:1920,viewportH:1080,aspect:0.64});const b=m.stageSize({viewportW:1920,viewportH:1080,aspect:0.64,margin:0.015});if(!(b.height<a.height&&b.height>a.height*0.95))process.exit(1)})"`
  6. `grep -q 'pixelShift' js/display.js && grep -q 'name="pixelShift"' index.html`
  7. `node scripts/check-precache.mjs`
- **Notes/hazards:**
  - Use the individual CSS `translate` property on `.stage`: it composes before `rotate`, so the offset is in screen space at every rotation. Support needs Chromium >= 104 **(verify the Pi's Chromium)**; if absent, fall back to wrapping the stage in a `#shifter` element.
  - D6 glide: `transition: translate 1.5s ease-in-out` alongside the existing rotation transition; steps are never instant jumps and never continuous drift (a continuous drift costs a composited animation for nothing).
  - Margin applies only while `pixelShift` is on, so a user who turns it off gets today's full-bleed layout. The ~3% smaller stage on upgrade is announced by the upgrade toast (`recommended-protection-preset`).
  - Creates the **Display protection** fieldset (checkbox + minutes input, bound by `name` so `settings-ui.js` needs no change).
  - Geometry specs written in later phases (`position`, `fill`) seed `pixelShift:false` as well (convention 7).

### 11. `frame-brightness` — Frame brightness and night dim

- **Goal:** Dim the frame (or, optionally, the whole stage) manually and automatically at night, in stepped minute updates.
- **Findings:** E4 · **Requirements:** R-FRM-4, R-PROT-4 · **Rulings:** D6
- **Mode:** afk · **Tags:** ui · **Blocked by:** `settings-and-schedule-core`
- **Output:** `js/brightness.js`, `tests/brightness.test.js`, `js/display.js`, `js/main.js`, `css/app.css`, `index.html`, `sw.js`, `tests/e2e/brightness.spec.mjs`
- **Acceptance criteria:**
  1. `test -f tests/brightness.test.js && node --test tests/brightness.test.js`  (pure `effectiveBrightness(now, settings)`: manual level, night window incl. midnight crossing, the 10-minute ramp in after `nightDimStart` and out before `nightDimEnd` in whole-minute steps, windows shorter than 20 minutes peak below the level, `min` of manual and night level, `nightDim:false`, an implausible clock gives no night dim, a DST night under `TZ=America/New_York`)
  2. `npm test`
  3. `npm run test:e2e -- brightness`  (fake clock 12:00 with `nightDim` on: `#frame` computed `filter` is `none` or `brightness(1)`; 23:00 (after the ramp): `brightness(0.6)` +-0.02; `frameBrightness:50` -> `brightness(0.5)`; target `frame`: the poster `<img>` layers, `#poster-box` and `#stage` have `filter: none`; target `stage`: `#stage` has `brightness(0.6)` and `#frame` none; minute-by-minute across the ramp the value changes in steps and never between minute ticks)
  4. `node scripts/check-precache.mjs`
  5. `test -f css/app.css && ! grep -nE 'will-change: *filter|transition[^;]*filter' css/app.css`  (no animated or transitioned `filter`)
- **Notes/hazards:**
  - Filter on `#frame` (target `frame`) or `#stage` (target `stage`) only. **No CSS transition and no animation on `filter`** (Pi GPU; this resolves the r1 conflict between R-PROT-4 and R-FRM-4): a once-a-minute timer sets the value in whole steps, using `schedule.inWindow` and `isPlausibleClock` from the core phase.
  - Re-evaluate on `visibilitychange` and after a clock jump. The README note on `fake-hwclock` staleness (Q23) is delivered by `docs`.
  - Hardware brightness is dropped (D8); there is no helper interaction here.
  - The `Display protection` fieldset exists after `pixel-shift`; this phase adds its controls beside them (Output overlap serialises the two).

### 12. `sleep-mode` — Sleep schedule and idle sleep

- **Goal:** Show pure black during sleep hours or after N idle hours while keeping the wake lock held, and wake on playback.
- **Findings:** E1 · **Requirements:** R-PROT-1 · **Rulings:** D4
- **Mode:** afk · **Tags:** ui, risk:high · **Blocked by:** `settings-and-schedule-core`
- **Output:** `js/sleep.js`, `tests/sleep.test.js`, `js/engine.js`, `tests/engine.test.js`, `js/main.js`, `index.html`, `css/app.css`, `sw.js`, `tests/e2e/sleep.spec.mjs`
- **Acceptance criteria:**
  1. `test -f tests/sleep.test.js && test -f tests/engine.test.js && node --test tests/sleep.test.js tests/engine.test.js`  (`decideSleep`: window crossing midnight, idle expiry at N hours, playback wakes during a window when `wakeOnPlayback`, stays asleep when not, manual wake for 60 s then back to sleep, `sleepEnabled:false` with `idleSleepHours:0` never sleeps, `clockOk:false` ignores the schedule but not idle sleep; engine `playing()` returns the session without fetching art)
  2. `npm test`
  3. `npm run test:e2e -- sleep`  (fake clock inside 01:00-07:00 with `sleepEnabled:true`: `#sleep-veil` visible and opaque black, controls hidden, `window.__wakeLock.held === true` and `releases` unchanged by sleeping, no `/photo/:/transcode` request made while asleep (counted with `page.on('request')`, not the mock stats endpoint); `mock.play()` -> veil hidden within one `nowPlayingPollSeconds`, poster shown; idle sleep: `idleSleepHours:1`, no playback for 61 simulated minutes -> asleep; a key press wakes for 60 s then sleeps again; `wakeOnPlayback:false` keeps the veil during the window; a fake clock at 1970 inside the clock window does not sleep; Diagnostics shows `Sleep: asleep (schedule)`)
  4. `node scripts/check-precache.mjs`
  5. `grep -q 'id="sleep-veil"' index.html && grep -q 'name="sleepEnabled"' index.html`
  6. narrated: independent reviewer (risk:high) tries to produce a state where the veil stays up after playback starts or the wake lock is lost (offline start, clock change, settings saved while asleep).
- **Notes/hazards:**
  - D4: asleep is a black veil with the wake lock **held**; releasing the lock is not a sleep mechanism, and re-acquiring one does not wake a screen the OS already blanked. The README (in `docs`) says to turn OS screen blanking off. Whether Chromium's Linux wake lock inhibits labwc/swayidle is **(verify)** on hardware.
  - While asleep `tick()` must still poll `/status/sessions` (to wake on playback and to refresh `lastPlaybackAt`) but must not fetch images or call `display.show`. Add `engine.playing()` for that; it honours `username` and `includeEpisodes` and works even when `showNowPlaying` is off.
  - Body class `asleep` is the contract other features key off (status dot, kiosk reveal, helper power).
  - Manual wake: any `pointerdown`/`keydown` while asleep lifts the veil for 60 s; it must not trigger the control under the finger (`touch-and-labels` generalises the first-tap rule and treats the veil as "controls hidden").
  - Local time only: browser timezone; schedules wait for a plausible clock (`isPlausibleClock`). Diagnostics shows the local time and `Clock not set` when implausible.

### 13. `content-rating-filter` — Household content limit

- **Goal:** With the "Household with children" toggle on, random posters, cached offline posters and now-playing never exceed the chosen rating; unrated and unmapped values are excluded.
- **Findings:** E14 · **Requirements:** R-FILT-1 · **Rulings:** D5
- **Mode:** afk · **Tags:** ui, risk:high · **Blocked by:** `settings-and-schedule-core`, `cache-first-fetch`
- **Output:** `js/ratings.js`, `tests/ratings.test.js`, `js/plex.js`, `tests/plex.test.js`, `js/engine.js`, `tests/engine.test.js`, `js/poster-cache.js`, `tests/poster-cache.test.js`, `js/main.js`, `js/settings-ui.js`, `scripts/mock-plex.mjs`, `index.html`, `css/app.css`, `sw.js`, `tests/e2e/content-rating.spec.mjs`
- **Acceptance criteria:**
  1. `test -f tests/ratings.test.js && test -f tests/plex.test.js && test -f tests/engine.test.js && test -f tests/poster-cache.test.js && node --test tests/ratings.test.js tests/plex.test.js tests/engine.test.js tests/poster-cache.test.js`  (ladder rank for each rung incl. `TV-Y`, `TV-Y7`, `TV-G`, `TV-PG`, `TV-14`, `TV-MA`; every row of the country-prefix table (`gb/`, `de/`, `au/`, `ca/`, `fr/`, `nl/`); `gb/XX`, empty and missing excluded when a limit is set and kept when `''`; `pool()` requests `X-Plex-Container-Size` = 3x pool size capped 500 when a limit is set; the request value list for `PG-13` contains every allowed ladder value and every mapped prefixed value at or below it (`gb/12`, `gb/12A`, `de/12`, `fr/12`, `au/M`, `ca/14A`, `nl/12`) and nothing above (no `R`, `gb/15`); the pool cache key changes with the limit; empty result throws the `empty` error with a 'raise the limit' hint; `cache.random()` skips entries above the limit and entries without a stored rating while a limit is set; the poster-cache index entry stores `contentRating`; now-playing above the limit or unrated is treated as nothing playing, unless `limitNowPlaying:false`; an owner-pinned poster is exempt)
  2. `npm test`
  3. `npm run test:e2e -- content-rating`  (the mock's 8 titles carry G, PG, PG-13, R, TV-MA, `gb/12`, `gb/15` and no rating; with `maxContentRating:'PG-13'` the library request (`page.on('request')`) lists `gb/12` among its `contentRating` values and 50 refreshes show only titles 1, 2, 3 and 6 (read from the active poster layer's `alt`); with `'R'` titles 4 and 5 also appear; with `''` all 8 appear; cached-poster case: show title 4 with no limit, then set `PG-13` and `mock.down()`: 20 offline rotations never show title 4; now-playing case: `mock.play(4)` under `PG-13` does not display title 4, and with `limitNowPlaying:false` it does; the "Household with children" toggle in Settings sets and clears `maxContentRating`, defaulting to `PG-13`)
  4. `node scripts/check-precache.mjs`
  5. `grep -q 'contentRating' js/plex.js && grep -q 'contentRating' js/poster-cache.js && grep -q 'name="limitNowPlaying"' index.html && grep -q 'id="household-toggle"' index.html`
  6. narrated: independent reviewer (risk:high, the child-safety guarantee) tries to show an above-limit title by every route: random, offline cache, now-playing, a cached pre-2.1 entry, a pinned poster (must be allowed), Plex ignoring the filter parameter.
- **Notes/hazards:**
  - D5. The client-side ladder is the guarantee and is always applied, so a wrong server parameter cannot leak an R title. The Plex request parameter and multi-value syntax are **(verify)**. The country table is ruled (Q19); real stored strings are checked in `real-server-validation-extended`.
  - The limit is its own "Household with children" toggle (UI-only; on reveals the select defaulting to `PG-13`; off stores `maxContentRating: ''`) and is **not** part of the protection preset. `limitNowPlaying` (default true) is shown only while a limit is set.
  - `toPoster` gains `contentRating` here; `metadata-and-now-playing` reads it. The poster-cache index entry gains `contentRating` (this phase owns `js/poster-cache.js`, after `cache-first-fetch`). Entries cached before 2.1 have none and are skipped while a limit is set.
  - Mock: add `contentRating` to the existing 8 `MOVIES` (G, PG, PG-13, R, TV-MA, `gb/12`, `gb/15`, none); honour a `contentRating=` comma-separated value list on `/library/sections/1/all` strictly (a title whose rating is not in the list is dropped, so a request list missing `gb/12` fails the PG-13 e2e), the way Plex is believed to **(verify)**; still ignore unknown params. The mock keeps exactly 8 titles.
  - Ladder: `G=TV-Y=TV-G < PG=TV-Y7=TV-PG < PG-13=TV-14 < R=TV-MA < NC-17`; a rating on the same rung as the limit is allowed (`R` allows `TV-MA`).

### 14. `kiosk-and-pin` — Kiosk mode, settings PIN, recovery

- **Goal:** Hide the controls entirely, reveal them by a 3 s corner hold or a 3 s Enter hold, gate settings and token reveal behind an optional PIN, and allow a loopback-only PIN reset.
- **Findings:** E12, E16 · **Requirements:** R-KIOSK-1, R-KIOSK-2 · **Rulings:** D10, D16
- **Mode:** afk · **Tags:** ui, risk:high · **Blocked by:** `rotation-layout-and-shell`, `settings-and-schedule-core`
- **Output:** `js/kiosk.js`, `tests/kiosk.test.js`, `js/main.js`, `js/settings-ui.js`, `index.html`, `css/app.css`, `sw.js`, `tests/e2e/kiosk.spec.mjs`, `tests/e2e/smoke.spec.mjs` (K32: the every-load config.json fetch logs an expected 404/403)
- **Acceptance criteria:**
  1. `test -f tests/kiosk.test.js && node --test tests/kiosk.test.js`  (hash/verify round trip with salt; wrong PIN fails; lockout: 5 failures lock 60 s, doubling to 15 min, clears on success; fallback hasher used when `crypto.subtle` is missing; `cornerZone(rotation, viewport)` returns the viewer's bottom-right 96x96 region for 0/90/180/270; hold timer cancels on movement > 12 px or early release; `shouldResetPin(config)` is true only for `{resetPin: true}`)
  2. `npm test`
  3. `npm run test:e2e -- kiosk`  (`kioskMode:true`: pointer move, tap and key press never add `.visible` to `#controls`, and the controls are `inert`; a 3 s press in the corner does, for 15 s, at rotation 0 and 90; holding Enter for 3 s does, including with `disableShortcuts:true`; with a PIN set, `s` and the Settings button show the PIN dialog (at rotation 90 `#pin-dialog`'s computed transform angle is 90 and its bounding box lies inside the viewport); a wrong PIN keeps Settings closed; the correct PIN opens it; `#token-toggle` asks for the PIN and the field re-hides when the sheet closes; `disableShortcuts:true` ignores `s`, `d`, `r`, `p`, `o`, `f`, space; the PIN dialog has an on-screen keypad usable by touch; export with 'include token' contains no PIN material and an import file carrying PIN material is ignored; with `config.json` intercepted by `context.route` to `{"resetPin": true}` Settings opens without a PIN and `localStorage` holds no PIN hash or salt, and without the flag the PIN stays; Diagnostics shows `PIN reset flag present` while the flag is served)
  4. `node scripts/check-precache.mjs`
  5. `grep -q 'name="kioskMode"' index.html && grep -q 'id="pin-dialog"' index.html`
  6. `grep -q 'deterrent' index.html js/kiosk.js`  (the UI states the PIN is deterrence, D16)
  7. narrated: independent reviewer (risk:high) tries to reach settings, Diagnostics, import, reset or the token without the PIN (keyboard, URL, Tab focus into hidden controls, `data-action` click via dispatch, long-press without release), and tries to trigger `resetPin` from a non-loopback origin (the server refuses `config.json`; verified in `serve-config-guard`).
- **Notes/hazards:**
  - D10 and Q21 (ruled): the PIN reset works through a loopback-only `config.json` flag `{"resetPin": true}`, fetched on **every** load (not only first run) and honoured while present; Diagnostics warns while the flag is present and the README says to remove it afterwards. Do not add a network reset path.
  - The PIN is deterrence only (D16); the UI and README say so. Hash with salted SHA-256 via Web Crypto (requires a secure context; `localhost` and https qualify), fall back to a small pure-JS SHA-256 on plain-http LAN origins.
  - Hidden controls must also be unfocusable (`inert` or `display:none`) in kiosk mode, otherwise Tab reaches them.
  - Hold detection uses pointer events (`pointerdown`/`pointerup`/`pointercancel`) so it works for mouse, touch and pen, plus `keydown` Enter timing for remotes (cancel on `keyup`). Place the zone with the `--ui-rotation` variable the shell uses.
  - `s` key and the Settings button both route through one `requestSettings()` that applies the PIN gate; same for Diagnostics, import and reset.
  - Lockout state is kept in memory plus `localStorage` (`plexPoster.pinLock`) so a reload does not reset it; this is not a security boundary.

### 15. `device-helper-server` — Loopback device helper for screen power and temperature

- **Goal:** Add an opt-in `--helper` mode that lets the page switch display power and read CPU temperature on a Pi.
- **Findings:** E6 · **Requirements:** R-HELP-1 · **Rulings:** D8, D9
- **Mode:** afk · **Tags:** risk:high · **Blocked by:** `serve-config-guard`
- **Output:** `scripts/device-helper.mjs`, `scripts/serve.mjs`, `tests/device-helper.test.js`
- **Acceptance criteria:**
  1. `test -f tests/device-helper.test.js && node --test tests/device-helper.test.js`  (with an injected fake `execFile`: `POST /__helper/display {on:false}` runs exactly the chosen strategy's argv (`cec-ctl -d /dev/cec0 --to 0 --standby`, `cec-client` with `standby 0` on stdin, or `wlr-randr --output <name> --off`) and `{on:true}` the matching on argv; the `wlr-randr` call receives an `env` containing `WAYLAND_DISPLAY` and `XDG_RUNTIME_DIR` from the flags or the helper's environment and nothing else secret; a non-boolean `on` (`'yes'`, `1`, missing) -> 400 and no command; non-loopback peer, missing `X-Poster-Helper: 1`, hostile `Host` (`evil.example`, `localhost.evil.com`) -> 403 and no command, while `Host: localhost:8080` is accepted; `X-Forwarded-For: 127.0.0.1` from a non-loopback peer is still 403; `GET /__helper/status` lists the detected power strategy or `null` and `tempC` parsed from `thermal_zone0`; `POST /__helper/brightness` -> 404; `--helper-fake` records calls and returns canned data, and exposes the recorded calls as `GET /__helper/calls` (a JSON array of `{ action, on, at }`, oldest first) **in fake mode only**: without `--helper-fake` that route is 404, and with it the same loopback, Host and `X-Poster-Helper: 1` guards apply; integration: `serve.mjs --helper --helper-fake` spawned on a free port answers `status` 200 with the header and 403 without, `calls` lists a `display` call after a `POST /__helper/display` and is 404 when started with `--helper` alone)
  2. `npm test`
  3. `test -f scripts/device-helper.mjs && ! grep -nE "\bexec\(|execSync|shell: *true" scripts/device-helper.mjs`  (`execFile` with fixed argument arrays only, never a shell)
  4. `test -f scripts/device-helper.mjs && test -f scripts/serve.mjs && ! grep -n 'Access-Control-Allow' scripts/device-helper.mjs scripts/serve.mjs`  (no CORS grant)
  5. `test -f scripts/device-helper.mjs && ! grep -niE 'brightness|ddcutil|backlight|vcgencmd display_power' scripts/device-helper.mjs`  (brightness is dropped, D8)
  6. `test -z "$(git status --porcelain -- js css index.html sw.js scripts/net.mjs scripts/mock-plex.mjs)"`
  7. narrated: independent reviewer (risk:high; this phase runs commands on the device) tries to run a command with a hostile body, a spoofed header and a rebinding Host.
- **Notes/hazards:**
  - D8: scope is screen power (HDMI-CEC via `cec-ctl`/`cec-client`; output off/on via `wlr-randr` with the compositor environment passed through) and CPU temperature. Brightness control is dropped. Loopback-only and opt-in.
  - Reuses `isLoopback` and `isLoopbackHost` (hostname-only Host check) from `scripts/net.mjs`; never reads proxy headers.
  - Without `--helper` the routes do not exist (404), so nothing changes for existing users. Flags: `--helper-power cec-ctl|cec-client|wlr-randr|none`, `--helper-output <name>`, `--helper-wayland-display <name>`, `--helper-xdg-runtime-dir <dir>`; default is auto-detect by probing for the binaries, reported by `status`.
  - All command syntax is **(verify)** and cannot be exercised here: `cec-ctl` needs `/dev/cec0` and the `video` group; `cec-client -s -d 1` with `on 0` / `standby 0`; `wlr-randr --output HDMI-A-1 --off|--on`. `real-server-validation-extended` has optional rows for each, plus "window still full-screen after power off/on".
  - Every command gets a 5 s timeout and runs one at a time (a lock), so a hung `cec-client` cannot stack processes; kill on timeout.
  - CSRF: the custom header forces a CORS preflight that is never granted; that is why `Access-Control-Allow-*` must not appear.

### 16. `device-helper-integration` — Use the helper from the app and show CPU temperature

- **Goal:** Optional page-side client for the helper: power off in sleep, power on at wake, CPU temperature in Diagnostics.
- **Findings:** E6, E9 · **Requirements:** R-HELP-2 · **Rulings:** D8
- **Mode:** afk · **Tags:** ui · **Blocked by:** `device-helper-server`, `sleep-mode`
- **Output:** `js/helper.js`, `tests/helper.test.js`, `js/main.js`, `index.html`, `css/app.css`, `sw.js`, `tests/e2e/helper.spec.mjs`
- **Acceptance criteria:**
  1. `test -f tests/helper.test.js && node --test tests/helper.test.js`  (fake `fetch`: 404 or network error -> `available:false` and no throw; every request carries `X-Poster-Helper: 1`; `power(false)` posts `{on:false}`; failures are logged once, not every tick)
  2. `npm test`
  3. `npm run test:e2e -- helper`  (harness `serveArgs: ['--helper','--helper-fake']`: with `deviceHelper:true` Diagnostics shows `CPU temperature` with the fake value; entering sleep makes `GET /__helper/calls` (read with the `X-Poster-Helper: 1` header through `context.request`) show power off after the veil is up, then power on at wake before the poster fetch; with `deviceHelper:false` or without `--helper` the page makes no `/__helper/` request after the initial probe and logs no console error)
  4. `node scripts/check-precache.mjs`
  5. `grep -q 'name="deviceHelper"' index.html && test -f js/helper.js && ! grep -niE 'brightness' js/helper.js`
- **Notes/hazards:**
  - E9 here is the CPU-temperature half (the `backdrop-filter` half is in `pi-stability`). Probe once at boot and when Settings opens; never poll in a loop except the Diagnostics temperature, which refreshes only while that dialog is open.
  - `deviceHelper` default false: a page that silently runs commands on the device must be an explicit opt-in even on loopback.
  - Power off must happen after the veil is up, and power on before the poster fetch on wake, with a short delay for the TV to wake (a named constant, **(verify)** on hardware). A power cycle can renegotiate the display and hide the page, delaying wake-on-playback through timer throttling: a V1-extended row checks it.

### 17. `pi-stability` — Remove backdrop blur, guarded daily self-reload, overscroll backstop

- **Goal:** Cut GPU load on the settings sheet, shed Chromium memory growth with a daily reload that cannot strand a display, and add the in-page swipe-back backstop.
- **Findings:** E9, E10 · **Requirements:** R-PROT-3, R-PROT-4, R-TOPO-1 · **Rulings:** D6
- **Mode:** afk · **Tags:** ui · **Blocked by:** `sleep-mode`, `settings-and-schedule-core`
- **Output:** `css/app.css`, `js/main.js`, `index.html`, `sw.js`, `tests/e2e/pi-stability.spec.mjs`, `tests/e2e/helper.spec.mjs` (K38: the two helper wake cases routed here from device-helper-integration DHM2)
- **Acceptance criteria:**
  1. `test -f css/app.css && ! grep -n 'backdrop-filter' css/app.css`
  2. `npm run test:e2e -- pi-stability`  (service workers allowed, fake clock 03:59:30 with `dailyReload:true`, `dailyReloadTime:'04:00'`, page controlled by the service worker and the mock up: a reload happens at 04:00 (navigation counter kept in `sessionStorage`); with the **app server** unreachable at 04:00 (the spec runs with `serveArgs: []`, which gives it a dedicated server, and calls `app.stop()` before 04:00; never `mock.down()`, which stops only the Plex mock and does not touch the probe) no reload and a logged skip reason; with the server stopped, `fetch('index.html',{cache:'no-store'})` from the controlled page rejects, and with it running the same call resolves `ok`, while an ordinary `fetch('index.html')` and a reload still succeed from the cached shell; with service workers blocked (no controller) no reload and a logged skip; no reload while Settings or Diagnostics is open (it retries after close); `dailyReload:false` -> none; a fake clock at 1970 -> none; on wake from sleep with `plexPoster.lastReload` older than 12 h -> one reload, with it newer -> none; a second reload within 10 minutes is refused; after a reload settings persist and `paused` is cleared; `html` and `body` compute `overscroll-behavior: none`; Diagnostics shows `Daily reload: active` or `skipped (...)`, `Secure context: yes|no` and `Service worker: controlling|none`)
  3. `npm test`
  4. `grep -q 'name="dailyReload"' index.html`
  5. `grep -q 'no-store' sw.js && node scripts/check-precache.mjs`  (the service worker special-cases `no-store`; the precache list is still consistent)
- **Notes/hazards:**
  - `sw.js` is Output here: its fetch handler must send requests with `request.cache === 'no-store'` to the network (bypassing `caches.match`), otherwise the shell cache answers the probe and it can never fail. The `no-store` request is the only exception; navigations and ordinary same-origin GETs stay cache-backed. Precache is unchanged (no new `js/` file), so `VERSION` is not bumped.
  - D6 guard: reload only when `navigator.serviceWorker.controller` is set **and** a `fetch('index.html',{cache:'no-store'})` probe succeeds just before reloading; otherwise skip and log. On an http LAN origin there is no service worker, so the default-on setting is effectively off there; a reload with the host down would otherwise leave a dead browser error page that nothing reloads.
  - Tablet note (for `docs`): in a browser tab a reload drops Fullscreen API state (needs a user gesture); installed PWAs and `--kiosk` Chromium are unaffected.
  - Merged because both are Pi-stability fixes sharing one pre-flight and evidence run. Replace the blur with a slightly more opaque `--panel` (about .98); `::backdrop` darkening stays (cheap).
  - Guard against reload loops: write `plexPoster.lastReload` (a plain key, not a setting) before reloading and refuse a second reload within 10 minutes. Never reload mid-fade; wait for `state.busy` to clear.
  - `overscroll-behavior: none` on `html, body` is the backstop for the Chromium flag, which is reported not to stop swipe-back on every touch build (R-DOC-4).

### 18. `recommended-protection-preset` — One-tap recommended protection and the upgrade notice

- **Goal:** A single Settings button that applies the recommended protection values after showing what it will change, and a one-time "What's new in 2.1" toast. Closes M2.
- **Findings:** — (applies the E1, E4 and E2 settings in one tap) · **Requirements:** R-PROT-5, R-UPG-1 · **Rulings:** D4, D5, D6
- **Mode:** afk · **Tags:** ui · **Blocked by:** `sleep-mode`, `frame-brightness`, `pixel-shift`, `pi-stability`, `content-rating-filter`, `kiosk-and-pin`, `device-helper-integration`
- **Output:** `index.html`, `css/app.css`, `js/settings-ui.js`, `js/main.js`, `tests/e2e/preset.spec.mjs`, `tests/e2e/smoke.spec.mjs` (K59: test-only fix for the running fake-clock race)
- **Acceptance criteria:**
  1. `npm run test:e2e -- preset`  (click **Recommended protection**: a list of the keys it will change appears; Cancel changes nothing; Apply then Save persists `sleepEnabled:true`, `sleepStart:'01:00'`, `sleepEnd:'07:00'`, `nightDim:true`, `nightDimLevel:60`, `nightDimTarget:'stage'`, `pixelShift:true`, `dailyReload:true`; `idleSleepHours` stays 0, `maxContentRating` and `limitNowPlaying` keep their seeded values (test with `maxContentRating:'R'` and with `''`), and `plexToken`, `serverUrl`, `libraryKey` are unchanged)
  2. `npm run test:e2e -- preset`  (upgrade toast: with the harness default `plexPoster.whatsNew` removed and the app configured, a toast containing `What's new in 2.1` with an **Open settings** action appears once and not after a reload; unconfigured it never appears)
  3. `test -z "$(git status --porcelain -- js/settings.js sw.js)"`
  4. `npm test && npm run test:e2e && node scripts/check-precache.mjs`  (milestone close: the full suites pass on the merged M2 tree; this is also the seam check for the shared `index.html`/`main.js`/`display.js` edits)
  5. `npm run test:e2e -- sleep pixel-shift kiosk brightness helper content-rating pi-stability`  (the protection features still pass together)
  6. narrated: `/phase-gate` over M2 (story status, test health, doc currency); one combined scenario at rotation 90: sleep window + kiosk + pixel shift, then wake by playback.
- **Notes/hazards:**
  - D4/D5/D6: the preset does **not** enable idle sleep and does **not** set a content limit (that is the separate "Household with children" toggle). The night-dim target `stage` is ruled (Q20); the preset shows it as an untickable row.
  - The preset constants live in `js/settings-ui.js`; the schema phase deliberately did not hard-code them so the preset can evolve without a schema change. Each row in the confirm list has a checkbox so a household can untick any row.
  - Upgrade toast (R-UPG-1): marker `plexPoster.whatsNew` (a plain key); shown once for a configured install; its action opens Settings at the Display protection fieldset. Lives here because that fieldset is what it points to.

---

## Milestone 3 — P2 polish

Settings and input ergonomics for a keyboardless, remote-or-touch-only device. Exit: `touch-and-labels` (`position-drag-nudge` deferred, D41).

### 19. `settings-sheet` — Connection card, libraries, minute presets, Advanced fold, actionable errors and the keyboardless first run

- **Goal:** Open Settings on a "Connected to ... Change" card with library counts, offer rotation time in minutes with the rare settings under Advanced, make errors carry their fix, and start the plex.tv code flow automatically on an unconfigured display.
- **Findings:** U1, U2, U3, U4, U14 · **Requirements:** R-SET-1, R-SET-2, R-SET-3, R-SET-4, R-SET-6, R-FIRST-1 · **Rulings:** D3
- **Mode:** afk · **Tags:** ui · **Blocked by:** `rotation-layout-and-shell`, `settings-and-schedule-core`
- **Output:** `index.html`, `css/app.css`, `js/settings-ui.js`, `js/main.js`, `js/plex.js`, `tests/plex.test.js`, `js/duration.js`, `tests/duration.test.js`, `js/util.js`, `scripts/mock-plex.mjs`, `sw.js`, `tests/e2e/settings-sheet.spec.mjs`, `tests/e2e/first-run.spec.mjs`, `tests/e2e/lib.mjs` (K48: the harness stubs plex.tv by default so no spec reaches the real service once the first-run code flow starts on its own), `tests/e2e/brightness.spec.mjs`, `tests/e2e/helper.spec.mjs` (K49: test-only fixes for a Playwright fake-clock race found here)
- **Acceptance criteria:**
  1. `test -f tests/plex.test.js && test -f tests/duration.test.js && node --test tests/plex.test.js tests/duration.test.js`  (new `client.libraryCount(key)` reads `totalSize` from a JSON and from an XML container, returns `null` on error or missing attribute, and requests `X-Plex-Container-Start=0` and `X-Plex-Container-Size=0`; `presetFor(seconds)` -> 60/300/900/3600 or `'custom'`; `secondsFromMinutes('2.5')` = 150; below the schema minimum of 10 s clamps; non-numeric returns the previous value)
  2. `npm test`
  3. `npm run test:e2e -- settings-sheet`  (configured settings: `#connected-card` visible with text containing `Connected to Mock Plex`, `Movies` and a **Change** button, `#signin-btn` hidden until Change is pressed; library options read `Movies · 8 titles`; with the mock's count request returning 500 the option reads `Movies` and the connection test still succeeds; Music is not listed; preset buttons set `rotateSeconds` to 60/300/900/3600 on save; Custom with `2.5` saves 150; a stored 420 s opens as Custom showing `7`; `details#advanced` is closed by default and contains `nowPlayingPollSeconds`, `randomPoolSize`, `crossfadeMs`, and a change inside it persists; the rotation field label no longer contains `seconds`; errors: token `bad` -> the empty-state card shows **Sign in again** and pressing it starts a pin request on the intercepted plex.tv route; `mock.down()` -> **Diagnostics** and **Test connection** appear and work; `mock.post('empty')` -> **Turn off "unwatched only"** appears and pressing it saves `unwatchedOnly:false` and refreshes; the connection-test result carries the same buttons)
  4. `npm run test:e2e -- first-run`  (unconfigured, plex.tv intercepted by Playwright `context.route`: without any click `#signin-code-large` shows the code in a computed font size >= 64 px, exactly one `POST /api/v2/pins` was made and Settings is not open; when the intercepted pin expires a new code replaces it and exactly one new pin is created; at rotation 90 the code block's transform angle equals 90; a configured app and a `config.json`-provisioned app (`config.json` intercepted by `context.route`) make no pin request; a plex.tv network failure retries at most once per 30 s with no console error spam; the empty card's **Open settings** still works)
  5. `grep -Eq 'pixelShift: *false' tests/e2e/settings-sheet.spec.mjs tests/e2e/first-run.spec.mjs`
  6. `node scripts/check-precache.mjs`
  7. `grep -q 'totalSize' js/plex.js && grep -q 'id="connected-card"' index.html && grep -q 'id="signin-code-large"' index.html && grep -q 'Sign in again' js/main.js index.html && grep -q 'id="advanced"' index.html`
  8. `test -z "$(git status --porcelain -- js/settings.js js/engine.js js/display.js js/layout.js)"`
- **Notes/hazards:**
  - Merged because these edit the same Settings sheet and empty-state card and share one e2e run. If the dispatch proves too large the conductor may split at the seam "U1-U4 + U2/U3" versus "U14 + first run" (the second depends on the first only through `index.html`).
  - D3: when `isConfigured()` is false and no `config.json` provisioned settings, start the plex.tv PIN flow automatically (reuse `createPin`/`checkPin` in `js/plex.js`; refactor `signIn()` in `js/settings-ui.js` so Settings and the empty card share it), show the code large and upright on the empty-state card, refresh on expiry, and do not force Settings open (today's `boot()` opens it on first run). Network failures back off, no loop. After approval the existing post-sign-in flow runs unchanged. Local-network discovery stays on the Roadmap only.
  - `PlexError.kind` (`auth`, `network`, `timeout`, `http`, `parse`) and `err.kind === 'empty'` already exist; map kind -> actions in one table in `main.js`, reuse it for the empty card, the toast and the test result. `toast()` supports one action; extend `js/util.js` to accept a list of actions.
  - `totalSize` with `X-Plex-Container-Size=0` is **(verify)** against a real server (extended validation). Counts load lazily after the list renders; never block `testConnection()` on them.
  - Storage stays seconds: no migration. The preset group is a radio group with `name` outside the schema (UI-only), mapped in `read()`/`write()`.
  - Mock: `GET /library/sections/{key}/all` with `X-Plex-Container-Size=0` returns `{ MediaContainer: { size: 0, totalSize: 8 } }`; `POST /__mock/counts-fail`, `POST /__mock/empty`, `POST /__mock/nonempty` toggles. The mock keeps its 8 titles.

### 20. `touch-and-labels` — Control labels, first-tap-only wake and shortcut overlay

- **Goal:** Label the icon-only controls, make the first touch only wake them (without eating taps inside dialogs), and list shortcuts under `?`.
- **Findings:** U11, U12, U13 · **Requirements:** R-CTRL-1, R-CTRL-2, R-CTRL-3
- **Mode:** afk · **Tags:** ui · **Blocked by:** `kiosk-and-pin`, `sleep-mode`
- **Output:** `js/shortcuts.js`, `tests/shortcuts.test.js`, `js/main.js`, `index.html`, `css/app.css`, `sw.js`, `tests/e2e/touch-controls.spec.mjs`, `js/engine.js`, `tests/engine.test.js`, `tests/e2e/first-run.spec.mjs` (K54: the routed engine.js empty-library hint and the settings-sheet first-run test fixes)
- **Acceptance criteria:**
  1. `test -f tests/shortcuts.test.js && node --test tests/shortcuts.test.js`  (the table has `r p space o f s d ?` with a label each; no duplicate keys; `listShortcuts({disableShortcuts:true})` is empty)
  2. `npm test`
  3. `npm run test:e2e -- touch-controls`  (touch context, controls idle-hidden: a tap on the Settings button's position reveals the controls and does NOT open Settings; a second tap opens it; the same with Pin and Rotate (rotation unchanged after the first tap); **no swallow outside the rule:** with Settings open for longer than the controls' hide delay a touch tap on Save works on the first tap; a touch tap on the empty-state card's **Open settings** works on the first tap; a mouse click on a visible button works on the first click; a tap while `#sleep-veil` is up wakes and does not trigger a control; `(hover: none)` emulation shows a text label under each of the 7 icons, desktop shows a tooltip on hover/focus and no persistent label; `controlLabels:'always'`/`'never'` override; `?` opens the shortcuts dialog listing at least 8 entries generated from `shortcuts.js` (at rotation 90 `#shortcuts`' computed transform angle is 90 and its bounding box lies inside the viewport), Esc closes it; with `disableShortcuts:true` `?` does nothing)
  4. `node scripts/check-precache.mjs`
  5. `grep -q 'id="shortcuts"' index.html`
- **Notes/hazards:**
  - Root cause of U12: `.controls` has `pointer-events:none` until `.visible`; `pointerdown` adds `.visible` and the browser then dispatches the `click` to the button that just became hit-testable. Record `wasVisible` at `pointerdown` (capture phase) and swallow the following `click` **only when** `wasVisible` was false, the target is inside `#controls` or is the bare stage, no dialog is open, and `pointerType !== 'mouse'` (sceptic I10: `wake()` runs on every `pointerdown` document-wide and hides the controls after 3.5 s even with a dialog open, so an unconditional rule would eat the first tap inside Settings).
  - `KEYS` in `main.js` is rebuilt from `js/shortcuts.js` so the overlay and the handler cannot drift.
  - Touch labels must fit seven buttons on a phone-width bar: stack icon over text, allow the bar to wrap; check at rotation 90.
  - Kiosk mode hides the controls entirely; this phase's first-tap rule applies only when they can be revealed.

### 21. `metadata-and-now-playing` — Metadata overlay and playback progress

- **Goal:** An optional overlay of content rating, runtime and year, plus a thin progress bar (and an optional player label) while something plays.
- **Findings:** U9, U10 · **Requirements:** R-NP-1, R-NP-2 · **Rulings:** D1 (U9's player label is kept, default off, Q22)
- **Mode:** afk · **Tags:** ui · **Blocked by:** `content-rating-filter`, `settings-and-schedule-core`
- **Output:** `js/plex.js`, `tests/plex.test.js`, `js/engine.js`, `tests/engine.test.js`, `js/display.js`, `js/poster-cache.js`, `js/main.js`, `index.html`, `css/app.css`, `scripts/mock-plex.mjs`, `tests/e2e/metadata.spec.mjs`, `tests/e2e/now-playing.spec.mjs`
- **Acceptance criteria:**
  1. `test -f tests/plex.test.js && test -f tests/engine.test.js && node --test tests/plex.test.js tests/engine.test.js`  (`toPoster` carries `contentRating`, `duration`, `year` for movies and the series values for episodes; `formatRuntime(8040000)` = `2 h 14 m`, `formatRuntime(2880000)` = `48 m`, missing -> empty; `pickNowPlaying` carries `viewOffset`, `duration`, `playerTitle` (`Player.title`) and paused state from JSON and XML sessions; the engine exposes the latest session snapshot even when it returns `null` because the poster is unchanged)
  2. `npm test`
  3. `npm run test:e2e -- metadata`  (`showMeta:true`: `#title-card` text matches `^PG-13 · 2 h 14 m · 1972$` for mock item 3; missing fields are omitted without stray separators; `showMeta:false` and `showTitle:false` -> hidden; `showTitle:true` alone behaves as in 2.0.0; the poster-cache index entry carries `duration` and `contentRating`, so the overlay also works on an offline cached poster)
  4. `npm run test:e2e -- now-playing`  (`mock.play(3, {offset: 600000, duration: 6000000, player: 'Living Room'})`: `#progress` width is 10% (+-1%) of the poster window; after the next poll with `offset: 1200000` it is 20%; `state=paused` freezes it; `mock.stop()` removes it; `showProgress:false` hides it; `showPlayer:true` shows text `Playing in Living Room`, default hides it; the bar is inside `#stage` and 3 px high)
  5. `grep -Eq 'pixelShift: *false' tests/e2e/now-playing.spec.mjs && grep -q 'name="showMeta"' index.html && grep -q 'id="progress"' index.html`
  6. `node scripts/check-precache.mjs`
- **Notes/hazards:**
  - Merged (r2): both phases edit `toPoster`, `tests/plex.test.js`, the mock and the overlay slot. Export `formatRuntime(ms)` from `js/plex.js`.
  - `viewOffset`, `duration` and `Player.title` in `/status/sessions` are **(verify)** (extended validation). The bar advances between 20 s polls with one linear CSS transition set to the remaining time, never a JS timer per frame; Plex updates `viewOffset` only about every 10 s, so expect a jump on a poll.
  - Mock: add `duration` (ms) and `contentRating` (from `content-rating-filter`) so item 3 is `PG-13`, 8,040,000 ms, 1972; `POST /__mock/play?ratingKey=&offset=&duration=&player=&state=` stores them on the session and returns them in `/status/sessions` (with `Player: { title, state }`).
  - Q22: the "Playing in" label is kept (default off) because D1 does not defer it (ruled, Q22). The bar sits along the bottom edge of the poster window, not on the frame art (frames differ), and moves with pixel shift because it is inside `#stage`.
  - Keep poster-cache index entries small (localStorage): `duration` and `year` only; `summary` is not stored.

### 22. `position-drag-nudge` — Drag and nudge poster positioning

- **Status:** landed in run 3 on branch `2.2` (a1b3152, D83, D86); the position bar keeps off the poster and the frame wherever a clear spot exists (a see-through strip at the bottom on near-square screens), the offset sliders span ±100, size keys step 1 (D86).
- **Goal:** Place the poster by dragging it or with arrow keys while Settings is open, instead of tiny sliders.
- **Findings:** U5 · **Requirements:** R-SET-5
- **Mode:** afk · **Tags:** ui · **Blocked by:** `rotation-layout-and-shell`, `settings-and-schedule-core`, `settings-sheet`, `touch-and-labels`, `metadata-and-now-playing`
- **Output:** `js/position.js`, `tests/position.test.js`, `index.html`, `css/app.css`, `js/settings-ui.js`, `js/main.js`, `sw.js`, `tests/e2e/position.spec.mjs`
- **Acceptance criteria:**
  1. `test -f tests/position.test.js && node --test tests/position.test.js`  (`dragToOffset({dx,dy,stageW,stageH,rotation})`: 100 px on a 1000 px stage = 10% at rotation 0, and the same on-screen drag maps to the rotated axes at 90/180/270; `nudge(value, step)` clamps to [-100,100]; Shift multiplies by 10)
  2. `npm run test:e2e -- position`  (`pixelShift:false`; press **Position poster**: the sheet collapses to a bar and the poster accepts pointer drag; drag by 100 px changes `posterOffsetX` by 10 (+-0.2) at rotation 0, and by the mapped amount at 90; ArrowRight nudges +0.1, Shift+ArrowRight +1.0, `+`/`-` change size; arrow keys do not trigger global shortcuts in position mode; **Done** reopens the sheet with the new values; **Cancel** on the sheet afterwards restores the originals; the live preview matches the sliders)
  3. `grep -Eq 'pixelShift: *false' tests/e2e/position.spec.mjs`
  4. `npm test && npm run test:e2e && node scripts/check-precache.mjs`  (milestone close: all P2 phases edit `index.html`, `css/app.css` and `js/settings-ui.js`, so the full e2e suite is the seam check)
  5. narrated: `/phase-gate` over M3; `/ux-simulate` walk of first run (code on the card), reconnect after a token error, and a touch-only session at rotation 90.
- **Notes/hazards:**
  - A modal `<dialog>` makes the page inert and its backdrop swallows pointer events: position mode must close the modal and show a non-modal bar (`dialog.show()` or a plain element), keeping `original` so Cancel still reverts.
  - Arrow keys and `+`/`-` must not collide with the global shortcut table (only active in position mode).
  - On a TV remote the D-pad arrives as arrow keys, which is why nudging matters more than drag.
  - Blocked by every other M3 phase so it is the last of them; the shared files make them serial anyway.

---

## Milestone 4 — P3 bigger features and release

One remaining fill feature, the extended real-server validation, the single docs pass and the version bump. Exit: `release-bump`, which also carries the release gate (D11).

### 23. `fill-blur-and-info` — Landscape fill: blurred backdrop and info panel

- **Status:** landed in run 3 on branch `2.2` (72e9244, D83, D85); the info panel hides below 8 title-size em (D85).
- **Goal:** Use the empty sides of a landscape screen for a dimmed poster backdrop or a synopsis panel.
- **Findings:** U7 · **Requirements:** R-FILL-1 · **Rulings:** D1
- **Mode:** afk · **Tags:** ui · **Blocked by:** `metadata-and-now-playing`, `rotation-layout-and-shell`, `pi-stability`
- **Output:** `js/fill.js`, `tests/fill.test.js`, `js/plex.js`, `tests/plex.test.js`, `js/display.js`, `index.html`, `css/app.css`, `scripts/mock-plex.mjs`, `sw.js`, `tests/e2e/fill.spec.mjs`
- **Acceptance criteria:**
  1. `test -f tests/fill.test.js && test -f tests/plex.test.js && node --test tests/fill.test.js tests/plex.test.js`  (`isLandscape({w,h,rotation})` accounts for 90/270; `trimSummary(text, 300)` cuts on a word boundary with an ellipsis; `toPoster` carries `summary`)
  2. `npm test`
  3. `npm run test:e2e -- fill`  (`pixelShift:false`; 1920x1080, rotation 0, `fillMode:'blur'`: `#fill-backdrop` exists, its canvas intrinsic width is <= 64 px, effective brightness <= 0.25, and NO element has a non-`none` computed blur `filter` or `backdrop-filter`; `fillMode:'info'`: `#info-panel` shows title, runtime, rating, year and a summary of at most 301 characters beside the poster; a portrait viewport, or rotation making the effective aspect portrait: neither is shown; `fillMode:'none'` unchanged from today; cross-fade keeps backdrop and poster in step)
  4. `grep -Eq 'pixelShift: *false' tests/e2e/fill.spec.mjs`
  5. `node scripts/check-precache.mjs`
  6. `test -f css/app.css && ! grep -nE 'backdrop-filter|filter: *blur' css/app.css`
- **Notes/hazards:**
  - I4 (anchored): criterion 6 passes only after `pi-stability` removed the `.sheet` blur, so this phase is blocked by `pi-stability`; this phase must not remove that rule itself.
  - Blur technique: draw the poster into a tiny canvas (48 px wide) once per poster and scale it up with CSS; smooth upscaling is the blur. `filter: blur()`/`backdrop-filter` on a full-screen layer is exactly the Pi GPU cost `pi-stability` removed.
  - OLED: backdrop opacity capped at 25%; default `none`; mention in the setting's help text that large lit areas shorten OLED life.
  - `summary` can be long: trim before it enters any stored descriptor (localStorage budget).
  - Mock: add `summary` to every `MOVIES` row (eight). Multi-poster layout is deferred (D1); this phase delivers U7 for single-poster landscape screens.

### 24. `real-server-validation-extended` — Validate the (verify) items on real hardware and a real server

- **Goal:** A human confirms or corrects every parameter, flag and command the spec marked (verify), and checks the automatic first-run code.
- **Findings:** V1 · **Requirements:** R-VAL-2 · **Rulings:** D11
- **Mode:** hitl · **Tags:** — · **Blocked by:** `validation-checklists`, `real-server-validation`, `content-rating-filter`, `settings-sheet`, `metadata-and-now-playing`, `device-helper-integration`, `pi-stability`
- **Output:** `docs/validation/real-server-extended.md`
- **Acceptance criteria:**
  1. `test -f docs/validation/real-server-extended.md && ! grep -q 'PENDING' docs/validation/real-server-extended.md`
  2. `grep -qx 'Overall: PASS' docs/validation/real-server-extended.md`
  3. `test -f docs/validation/real-server-extended.md && ! grep -Eq 'X-Plex-Token[=:] *[A-Za-z0-9_-]{15,}' docs/validation/real-server-extended.md`
  4. narrated: only PASS closes this phase (D11). Every FAIL row names the phase to reopen (for example `content-rating-filter` if Plex's `contentRating` parameter or real country-prefixed values differ from the table); the conductor routes those through reconcile and this phase stays open. Rows marked `skip if no Pi` may be `SKIPPED` with a reason and still allow `Overall: PASS`.
- **Notes/hazards:**
  - Do this before `docs` so verified facts, not guesses, reach the README.
  - Blocked by the core validation so sign-in/CORS/discovery problems surface first.

### 25. `docs` — README and Roadmap: hardening, setups and shipped features

- **Goal:** Document everything a page cannot do (smart plug, SD wear, overlay FS, battery, Chromium flags and policy, OS blanking, VLAN, managed user, helper, config.json, supported setups), bring the feature docs to 2.1 reality, and record each D1 deferral on the Roadmap.
- **Findings:** E7, E8, E11, E13, E15, E17, F4 · **Requirements:** R-DOC-1, R-DOC-2, R-DOC-3, R-DOC-4, R-DOC-5, R-DOC-6, R-DOC-7, R-DOC-8, R-DOC-9, R-TOPO-1 · **Rulings:** D1, D7, D9, D16
- **Mode:** afk · **Tags:** docs · **Blocked by:** `recommended-protection-preset`, `touch-and-labels` (K61: no longer waits on `real-server-validation-extended`; every unproven command or flag is tagged (verify) and `release-bump` updates the tags from the validation results; position-drag-nudge and fill-blur-and-info deferred, D41)
- **Output:** `README.md`, `Roadmap.md`
- **Acceptance criteria:**
  1. `for k in 'smart plug' 'Overlay File System' 'disk-cache-dir' 'lost on reboot' 'swelling' 'overscroll-history-navigation' 'disable-pinch' 'overscroll-behavior' 'managed user' 'Plex Home' '32400' 'VLAN' '--helper' 'cec-ctl' 'wlr-randr' 'config.json' 'resetPin' 'reverse proxy' 'Recommended protection' 'Household with children' 'DeveloperToolsAvailability' 'chromium-browser' 'labwc' 'screen blanking' 'Supported setups' 'deterrent' 'Fullscreen' 'rotateUi' 'hdmi_force_hotplug' 'video group' 'fake-hwclock'; do grep -qiF -- "$k" README.md || { echo "missing: $k"; exit 1; }; done`
  2. `grep -Eqi 'not (yet )?verified|unverified' README.md`  (unverified flags and commands are labelled as such)
  3. `node -e "const fs=require('fs');const t=fs.readFileSync('README.md','utf8');const bad=[...t.matchAll(/\]\((?!https?:|#|mailto:)([^)\s]+)\)/g)].map(m=>m[1].split('#')[0]).filter(p=>p&&!fs.existsSync(p));if(bad.length){console.error(bad);process.exit(1)}"`  (relative links resolve)
  4. `for f in js/*.js scripts/*.mjs; do grep -q "$(basename "$f")" README.md || { echo "undocumented: $f"; exit 1; }; done`  (project layout lists every module and script)
  5. `for k in 'Sleep' 'Pixel shift' 'Kiosk' 'PIN' 'Content rating' 'Progress' 'Recommended protection' 'npm run test:e2e'; do grep -qiF -- "$k" README.md || { echo "missing: $k"; exit 1; }; done && grep -qi 'shortcuts overlay' README.md`
  6. `for k in 'Multi-poster landscape layout' 'Frame per poster source' 'Animated frame bulbs' 'Frame rotation' 'Remote control'; do grep -qF -- "$k" Roadmap.md || { echo "roadmap missing: $k"; exit 1; }; done && grep -q 'PIN-locked' Roadmap.md && ! sed -n '/Ideas/,$p' Roadmap.md | grep -qE 'Scheduled dimming|Playback progress'`  (every D1 deferral has an entry, the existing Remote control idea carries D7's constraint, and shipped ideas left the list)
  7. `test -z "$(git status --porcelain -- . ':!README.md' ':!Roadmap.md')"`  (only the two documents changed; `.orchestrator/` is git-ignored)
  8. narrated: `/doc-review` band; `keep-docs-current` over `git diff --name-only 46257c3..HEAD`; every command and flag is tagged (verify)/unverified unless proven in `real-server-validation-extended`; `Roadmap.md` deferral entries each state their reason (spec Non-goals table).
- **Notes/hazards:**
  - Merged (r2) from the two r1 README passes. Sections: *Supported setups* (the three topologies of R-TOPO-1 and what the http LAN page loses), *Hardening for 24/7 displays* (sleep and the recommended preset, OS screen blanking off, smart plug schedule with a clean-shutdown caution, read-only overlay FS via `raspi-config` with "configure, then enable the overlay", Chromium disk cache in RAM), *Tablets* (charge limit / smart plug, battery swelling, the reload-drops-fullscreen note), *Kiosk* (flags `--kiosk --noerrdialogs --disable-session-crashed-bubble --app=` plus `--overscroll-history-navigation=0` and `--disable-pinch`, `DeveloperToolsAvailability` policy, package `chromium-browser` on Bookworm and `chromium` on Trixie, labwc/XDG autostart, the PIN-is-deterrence statement and the `resetPin` recovery), *Network* (IoT/guest VLAN reaching only Plex 32400 and plex.tv 443), *Accounts* (Plex Home managed user limited to one library; "Household with children" toggle), *The helper* (`--helper`, `cec-ctl`/`cec-client`/`wlr-randr`, compositor environment, loopback only, `hdmi_force_hotplug=1` in the boot config and membership of the `video` group for `/dev/cec0`, both (verify)), *Rotation* (turning the OS or compositor instead: `rotateUi` off with app rotation 0 is supported, D2), *Clock* (Pi OS `fake-hwclock` restores a stale time after a long power-off until NTP syncs, Q23), *config.json* (loopback-only, delete after first run, never behind a reverse proxy).
  - Roadmap: extend "Remote control" with D7's constraints; add entries for multi-poster landscape layout, frame per poster source with "Coming Attractions" artwork, animated frame bulbs and frame rotation, each with its reason from the spec's Non-goals table; remove "Scheduled dimming / sleep" and "Playback progress" (shipped).
  - The `Findings` list includes F4 because the README documents the loopback `config.json` and allowlist behaviour.

### 26. `release-bump` — Bump the version once; the release gate

- **Goal:** Set `VERSION` to 2.1.0 in `sw.js`, `js/main.js` and `package.json` (and the lockfile) so installed clients update, only after the token is rotated and both real-server validations PASS.
- **Findings:** — · **Requirements:** R-REL-1 · **Rulings:** D11, D13, D16
- **Mode:** afk · **Tags:** — · **Blocked by:** `docs`, `rotate-plex-token`, `real-server-validation`, `real-server-validation-extended`, `rename-now-showing` (D52)
- **Output:** `sw.js`, `js/main.js`, `package.json`, `package-lock.json`, `tests/e2e/release.spec.mjs`, `README.md`, `Roadmap.md` (D48: follow-up K61 and the docs r3 wording)
- **Acceptance criteria:**
  1. `node -e "const fs=require('fs');const g=(f)=>fs.readFileSync(f,'utf8').match(/VERSION = '([^']+)'/)[1];const a=g('sw.js'),b=g('js/main.js'),p=require('./package.json'),l=require('./package-lock.json');if(!(a===b&&b===p.version&&a==='2.1.0'&&l.version==='2.1.0'&&l.packages[''].version==='2.1.0')){console.error(a,b,p.version,l.version);process.exit(1)}"`
  2. `test -f docs/security/token-rotation.md && grep -qx 'Rotated: yes' docs/security/token-rotation.md`  (D11: token rotated)
  3. `for f in docs/validation/real-server-core.md docs/validation/real-server-extended.md; do test -f "$f" && grep -qx 'Overall: PASS' "$f" && ! grep -q 'PENDING' "$f" || { echo "validation not PASS: $f"; exit 1; }; done`  (D11: both validation files PASS; a FAIL or PENDING blocks the release)
  4. `npm test`
  5. `npm run test:e2e`  (includes `release.spec.mjs`: with service workers enabled, a stale `shell-2.0.0` cache is created in the page before registration, then after activation `shell-2.1.0` exists and `shell-2.0.0` is gone)
  6. `node scripts/check-precache.mjs`
  7. `test "$(git status --porcelain --untracked-files=all | awk '{print $2}' | grep -v '^\.orchestrator/' | LC_ALL=C sort | tr '\n' ' ')" = "README.md Roadmap.md js/main.js package-lock.json package.json sw.js tests/e2e/release.spec.mjs "`  (nothing else changed; the tracked `.orchestrator/` snapshot is the conductor's, D48)
  9. `grep -Eqi 'play ?list' Roadmap.md && grep -Eqi 'jellyfin|emby|other media servers' Roadmap.md && grep -qi 'TMDB\|The Movie Database' Roadmap.md && grep -qi '^## .*Suggested order' Roadmap.md && grep -qi 'Now Playing' Roadmap.md && grep -qi 'Coming Soon' Roadmap.md && grep -qi 'marquee' Roadmap.md && grep -qi 'Touch gestures' Roadmap.md && grep -qi 'Favourites\|Favorites' Roadmap.md && grep -qi 'Watch later' Roadmap.md && grep -qi 'Multiple displays' Roadmap.md && grep -qi 'Mirror' Roadmap.md && grep -qi 'Chain' Roadmap.md && grep -qi 'Controller' Roadmap.md && grep -q 'PIN-locked' Roadmap.md && grep -qi 'Frame and marquee styles' Roadmap.md && grep -qi 'Rating schedule' Roadmap.md && grep -qi 'Poster selection' Roadmap.md && grep -qi 'genre' Roadmap.md && grep -qi 'multi-select' Roadmap.md && grep -qi 'Theme music' Roadmap.md && grep -qi 'Poster transitions' Roadmap.md && grep -qi 'smart collection' Roadmap.md && for k in 'Movie-night countdown' 'Clear-logo marquees' 'Poster artwork sources' 'Viewer profiles' 'Birthday and occasion mode' 'Weighting and no repeats' 'On this day' 'Info captions' 'Ambient light sync' 'QR code to the title' 'Play now' 'Find a poster' 'Recently shown' 'Allowed devices' 'colour matte' 'smart crop' 'Browse first mode' 'Browse button' 'Home controls' 'Picture frame mode' 'screen saver'; do grep -qiF -- "$k" Roadmap.md || { echo "roadmap missing: $k"; exit 1; }; done`  (D51: the playlist, other-media-server and no-server (TMDB) ideas are on the Roadmap; D53: the suggested build order section; D54: the marquee caption entry; D56: the touch gestures entry; D57: the multiple-displays entry, which keeps D7's PIN-locked constraint; D58: the built-in style pack entry; D59: the rating schedule entry; D60: the poster selection entry; D61: the theme music entry; D62: the poster transitions entry; D63: metadata rules in the poster selection entry; D64: the ten suggested entries; D65: the play now entry; D66: the find a poster entry; D67: gap fill inside the frame; D68: the browse first mode entry; D69: the home controls entry; D70: the picture frame mode entry; D71: home controls as a main screen)
  8. narrated: the close-time reviews (full `code-review` of `46257c3..HEAD`, `security-scan` over the repo, `dependency-audit` of the devDependencies, `scrub-pii` on `docs/validation/*` and `docs/security/*`) are the conductor's Step 8 close work; this plan has no `publish` tag (D13).
- **Notes/hazards:**
  - Decision (D16): one bump here, not per phase, for clean releases (the r1 rationale that per-phase bumps would reload clients was wrong: any `sw.js` edit already triggers an update).
  - The release path includes the four D11 prerequisites only; optional and deferred phases (including `purge-git-history`) never block it. `release-bump` is blocked by `rotate-plex-token`, `real-server-validation` and `real-server-validation-extended`, so a FAIL in either file cannot pass criterion 3.
  - Closes M4 and the whole run: `npm test`, `npm run test:e2e` and the precache check are the final full-suite evidence (criteria 4-6), replacing the r1 gate phases.
  - Do not tag, push or publish anything: the conductor pushes the working branch only (D13); a PR or merge happens only when the owner asks.

### 27. `purge-git-history` — OPTIONAL: purge config.js from git history

- **Goal:** Remove `config.js` (the leaked token) from every commit and from everything GitHub serves, by deleting and re-creating the repository with the rewritten history (D49), only if the owner says the repository is public or shared; the re-created repository is `now-showing` (D76).
- **Findings:** S1 · **Requirements:** R-SEC-2 · **Rulings:** D14
- **Mode:** hitl · **Tags:** irreversible · **Blocked by:** `rotate-plex-token`, `release-bump`, `limit-and-reload-fixes` (D73)
- **Output:** `docs/security/history-purge.md`
- **Acceptance criteria:**
  1. `d=$(mktemp -d) && git clone -q "$(git remote get-url origin)" "$d/fresh" && test -z "$(git -C "$d/fresh" log --all --oneline -- config.js)" && test -z "$(git ls-remote "$(git remote get-url origin)" "refs/pull/*")" && while IFS= read -r line; do lit=${line%%==>*}; test -n "$lit" && test -z "$(git -C "$d/fresh" log --all -F -S"$lit" --oneline)" || exit 1; done < "$REPLACE_LIST"`  (D77: `REPLACE_LIST` is the run-time file outside the repository that step (3) used; each line is `<literal>==><replacement>` and the search uses the literal part only, once per line, with `-F`; never the whole line and never the whole file)  (run against a fresh clone of `origin`, not the conductor's checkout, which keeps the old objects until re-synced; the `refs/pull/*` check is D49: a plain clone fetches only branches, and pull request #1's read-only ref reached the token commit in the rehearsal)
  2. `test -f docs/security/history-purge.md && grep -qx 'Purged: yes' docs/security/history-purge.md`
  3. `git fsck --no-dangling >/dev/null 2>&1`
  4. narrated: **explicitly skipped unless the owner says the repository is public or shared (D14);** it is outside the release path and nothing depends on it. Before the approval pause the independent precondition review (target commit, clean tree, suite green, exact command) is written; the owner runs the force-push themselves.
- **Notes/hazards:**
  - Hand-off checklist (D49, delete and re-create): (1) `git clone --mirror` a backup somewhere safe; (2) `git-filter-repo` is installed (`/home/nathan/.local/bin/git-filter-repo`); (3) in a plain fresh clone: `git filter-repo --invert-paths --path config.js --replace-text "$REPLACE_LIST"`, where the list (a file outside the repository, written at run time, deleted afterwards, never committed or printed; D49 note, D77) holds one entry per line, each `<literal>==>%USERPROFILE%` or `==><owner>` or `==><shared server N>`: the leaked token value; the validation host's user-profile path in every spelling that occurred (backslashes, forward slashes, `%20` for the space, and the `<first> <last>`, `<first>%20<last>` and `<first>|<last>` forms); the owner's surname on its own in the three casings (lower, capitalised, upper; history holds the capitalised form, in 58 commit trees); and the four shared-server names from the C05 row; then keep `.git/filter-repo/commit-map` for the audit trail, keep the list on disk until criterion 1 has run against a fresh clone of the new repository (its recipe reads commits the re-sync removes), and verify the rewrite before any push (criterion 1's per-line check against the rewritten clone, and the tree id of each rewritten branch tip equal to the same branch's tree id in the mirror backup; the old tip objects are gone from the rewritten clone, so a diff against them cannot run); (4) delete the GitHub repository (Settings > Danger Zone, or `gh repo delete NateDogDotNet/plex-poster-app --yes`): this removes pull request #1 and its `refs/pull/1/head`, and the Pages setting; (5) create an empty public repository named `now-showing` and set its default branch to `main` explicitly after the push (D77: `gh repo edit --default-branch main`); filter-repo removes `origin`, so the run adds the new repository as `origin` before the push; the run script stops on any failed check before `gh repo delete` (`set -e`), the first point of no return (D76; no README or licence), set `origin` to it, then `git push --all && git push --tags`; (6) re-enable Pages (source `main`, `/`), set the homepage to `https://natedogdotnet.github.io/now-showing/`, and check the site loads (the old `…/plex-poster-app/` address stops working: GitHub does not redirect a deleted repository, so displays are re-pointed by the owner); (7) re-sync the conductor's checkout (`git fetch --prune --force`, reset each local branch, drop stale refs) and, as the session's last act, move it to `/home/nathan/now-showing` and run `git worktree repair` (D76); (8) optionally ask GitHub Support to drop cached views of commit `5c4a716`; (9) record `Purged: yes` and the date in `docs/security/history-purge.md`.
  - Irreversible: every SHA changes, so it runs after `release-bump`. Rotation (`rotate-plex-token`) is what actually removes the risk; a purge only removes the evidence. Do not rewrite history on the branch the conductor is committing to while it is running.

### 28. `display-decode-hang` — Rotation never stalls on a pending image decode (added at stop 9, D30)

- **Goal:** A draw that starts while the previous draw's cleanup timer is due can never leave `decode()` pending forever, so rotation never stops until a reload.
- **Findings:** Q25 (confirmed by the `content-rating-filter` r4 anchored review) · **Requirements:** — (rotation reliability; no spec row names it) · **Rulings:** D30
- **Mode:** afk · **Tags:** — · **Blocked by:** `rotation-layout-and-shell`
- **Output:** `js/display.js`, `tests/e2e/display-decode.spec.mjs`
- **Acceptance criteria:**
  1. `npm test`
  2. `npm run test:e2e -- display-decode`  (refreshes spaced exactly crossfadeMs + 200 ms apart, 60 presses each with `crossfadeMs: 0` and `crossfadeMs: 1200`: every press settles — the next refresh is accepted and the active poster layer changes — and no `decode()` is left pending; the spec fails against the `js/display.js` at the base commit)
  3. `node scripts/check-precache.mjs`
  4. `test -z "$(git status --porcelain -- js/main.js index.html css sw.js)"`
  5. narrated: independent reviewer tries to stall rotation (rapid refreshes, a now-playing switch, a forced tick, a slow image, an image that fails to load) and confirms the crossfade still looks the same.
- **Notes/hazards:**
  - Root cause (Chromium): removing `src` from an `<img>` before its load finishes leaves `decode()` pending forever; the cleanup timer for the previous draw (crossfadeMs + 200 ms) removes the `src` of the layer the next draw is decoding on. The fix must make the cleanup never touch a layer that a newer draw owns (e.g. a draw generation counter checked by the timer), and/or bound `decode()` so a stuck decode rejects instead of hanging.
  - `content-rating-filter` case 18 flaked on this race; once this lands that spec should be stable.

---

### 29. `rename-now-showing` — Rename the app "Now Showing" (D52)

- **Goal:** Every name a user sees reads "Now Showing" instead of "Plex Poster Display", while signed-in displays keep their settings and sign-in through the update.
- **Findings:** — · **Requirements:** — · **Rulings:** D52
- **Mode:** afk · **Tags:** ui, docs · **Blocked by:** `docs`
- **Output:** `index.html`, `manifest.webmanifest`, `js/plex.js`, `scripts/serve.mjs`, `package.json`, `package-lock.json`, `README.md`, `Roadmap.md`, any test under `tests/` that asserts the old name, and `tests/e2e/ui-rotation.spec.mjs` (D55: the empty-card race)
- **Acceptance criteria:**
  1. `grep -q '<title>Now Showing</title>' index.html && grep -q '<h1>Now Showing</h1>' index.html && node -e "const fs=require('fs');const m=JSON.parse(fs.readFileSync('manifest.webmanifest','utf8'));const p=require('./package.json'),l=require('./package-lock.json');if(!(m.name==='Now Showing'&&m.short_name==='Now Showing'&&p.name==='now-showing'&&l.name==='now-showing'&&l.packages[''].name==='now-showing')){console.error(m.name,m.short_name,p.name,l.name);process.exit(1)}" && grep -q "PRODUCT = 'Now Showing'" js/plex.js && grep -q '^# Now Showing' README.md`
  2. `! git grep -n 'Plex Poster Display' -- . ':!docs/' ':!.orchestrator/' ':!README.md'` and `test "$(grep -c 'Plex Poster Display' README.md)" -le 1`  (the old name survives at most once, in a "formerly" line in the README)
  3. `for k in plexPoster.settings plexPoster.clientId plexPoster.carry plexPoster.lastReload plexPoster.pinLock plexPoster.posterIndex plexPoster.whatsNew; do grep -rqF "$k" js/ || { echo "storage key renamed: $k"; exit 1; }; done && grep -q 'shell-\${VERSION}' sw.js`  (stored settings, the client identifier and the cache names keep their names)
  4. `npm test && npm run test:e2e && node scripts/check-precache.mjs`
  5. `for i in 1 2 3; do node tests/e2e/run.mjs ui-rotation || exit 1; done`  (D55: the rotation spec passes three runs in a row)
  6. narrated: the GitHub repository name and the Pages address are not changed here (D52: public, the owner decides, at the D49 re-creation at the earliest); `docs/` keeps its history as written.
- **Notes/hazards:**
  - plex.tv lists a device by its `X-Plex-Product`; displays signed in before the update keep their old entry until they sign in again. Say so in the README.

### 30. `limit-and-reload-fixes` — Four close-time review fixes that ship in 2.1.0 (D73)

- **Goal:** The offline household limit never judges a show by one episode's rating; a service-worker update reload honours the same wait rules as the daily reload; a fresh config.json install shows no "What's new" upgrade notice; the empty card blames the limit only when the limit is what emptied it.
- **Findings:** release-bump code review r1 findings 1, 7, 5, 6 · **Requirements:** R-RATE (fail closed offline), R-DOC-1 (README claim) · **Rulings:** D73, D37, D33
- **Mode:** afk · **Tags:** risk:high (content limit) · **Blocked by:** `release-bump`
- **Output:** `js/plex.js`, `js/poster-cache.js`, `js/main.js`, `js/engine.js` (only if the fix needs it), `tests/poster-cache.test.js`, `tests/plex.test.js`, `tests/e2e/content-rating.spec.mjs`, `tests/e2e/pi-stability.spec.mjs`, `tests/e2e/preset.spec.mjs`, `tests/e2e/status.spec.mjs`, `scripts/mock-plex.mjs`
- **Acceptance criteria:**
  1. `test -f tests/poster-cache.test.js && node --test tests/poster-cache.test.js`  (new cases: a now-playing episode poster, keyed by its show, never changes the show's stored contentRating through `put` or `refreshRating`; an episode with no rating never stores '' over the show's rating; the show's rating still follows Plex when the SHOW item is seen)
  2. `test -f tests/plex.test.js && node --test tests/plex.test.js`  (an episode's poster descriptor carries the show's rating when Plex sends `grandparentContentRating`, else marks the rating as the episode's so the cache can ignore it; the chosen mechanism is the builder's, the test pins the behaviour)
  3. `npm run test:e2e -- content-rating`  (new case: limit PG, a TV-MA show cached from the pool, a TV-PG episode of it plays, Plex becomes unreachable → the show's poster is NOT shown from the cache; and the inverse: an unrated episode does not hide a PG-rated show offline)
  4. `npm run test:e2e -- pi-stability`  (new case: a new service worker arrives while the PIN prompt is open → no reload until it closes; the reload then happens)
  5. `npm run test:e2e -- preset`  (new case, K60: a fresh boot provisioned from config.json writes `plexPoster.whatsNew` and shows no "What's new" toast; an upgraded stored install still shows it)
  6. `npm run test:e2e -- status`  (new case: limit set, empty cache, Plex times out → the empty card shows the timeout message, not the household-limit wording; with cached posters all above the limit → the limit wording)
  7. `npm test && npm run test:e2e && node scripts/check-precache.mjs`
  8. `test -z "$(git status --porcelain --untracked-files=all | awk '{print $2}' | grep -v '^\.orchestrator/' | grep -vxE '(js/plex.js|js/poster-cache.js|js/main.js|js/engine.js|tests/poster-cache.test.js|tests/plex.test.js|tests/e2e/content-rating.spec.mjs|tests/e2e/pi-stability.spec.mjs|tests/e2e/preset.spec.mjs|tests/e2e/status.spec.mjs|scripts/mock-plex.mjs)')"`  (nothing else changed; `VERSION` stays 2.1.0)
  9. narrated: cold and anchored reviews (risk:high); each of the four review findings is quoted in the handback with the test that now pins it.
- **Notes/hazards:**
  - Do not change the cache key scheme (posters stay keyed by the show's ratingKey so an episode's poster and the show's poster are one cache entry); fix what rating is stored and when, not the key.
  - `VERSION` is already 2.1.0 (release-bump); do not bump it. The fixes are part of 2.1.0, which is not yet published (D13).
  - The Roadmap's 2.1.x polish bullet for the What's new e2e (K60) is delivered by criterion 5; release-bump's Roadmap text may be amended in the close tail, not here.

---

## Run 2 — 2.1.1: the 2.1.x polish items and the `js/main.js` split (D79, D80)

Added at the invocation of run 2 (2026-10-15, conductor-3). Starting commit `9d15063` on `main`; working branch `2.1.x`; every `<start>..HEAD` range in this section means `9d15063..HEAD`. The conventions above apply unchanged, with `release-2.1.1` in place of `release-bump` in convention 5 and the branch `2.1.x` in convention 13. Phases 31 to 33 all edit `js/main.js`, so they run one at a time (convention 6) in the order 31, 32, 33; `split-main` moves the code they fix and so comes after all three; `release-2.1.1` bumps `VERSION` once because `split-main` changes `SHELL`.

### 31. `polish-small-fixes` — The preset label, one HH:MM parser, and a release e2e that reads the version

- **Goal:** The Recommended protection list shows the Dim option's label instead of its stored value; the daily reload parses its time with the one `parseHHMM`; the release e2e reads `VERSION` from `sw.js` so the next bump does not break it.
- **Findings:** Roadmap "2.1.x polish" bullets 1, 5, 6 (the parser bullet is D73's) · **Rulings:** D73, D80
- **Mode:** afk · **Tags:** — · **Blocked by:** none
- **Output:** `js/settings-ui.js`, `js/main.js`, `js/settings.js`, `tests/settings.test.js`, `tests/e2e/preset.spec.mjs`, `tests/e2e/release.spec.mjs`
- **Acceptance criteria:**
  1. `npm run test:e2e -- preset`  (new case: in the Recommended protection list the night-dim row's text is `Dim the whole picture: The whole picture`, the label of the Dim select's `stage` option, and no row's text contains the raw value `stage`; the "already set" / "now …" hint shows labels the same way)
  2. `test -f tests/settings.test.js && node --test tests/settings.test.js`  (the HH:MM sanitiser still coerces `24:00`, `9:00`, `09:60`, `''` and a non-string to the default and keeps `00:00` and `23:59`; a case pins each)
  3. `test -f js/main.js && grep -q 'parseHHMM' js/main.js && ! grep -q "dailyReloadTime.split" js/main.js`  (the daily reload uses `parseHHMM` from `js/schedule.js`)
  4. `test "$(grep -c '2\[0-3\]' js/settings.js js/schedule.js | awk -F: '{s+=$2} END{print s}')" = 1 && grep -q 'parseHHMM' js/settings.js`  (the HH:MM pattern lives once, in `js/schedule.js`; the sanitiser uses `parseHHMM`)
  5. `test -f tests/e2e/release.spec.mjs && ! grep -qE '2\.1\.0|2\.0\.0' tests/e2e/release.spec.mjs && npm run test:e2e -- release`  (the spec reads `VERSION` from `sw.js` and names the stale cache without a version literal; it passes at 2.1.0 and, unchanged, after the bump)
  6. `npm test && npm run test:e2e -- pi-stability && node scripts/check-precache.mjs`  (the daily-reload cases still pass)
  7. `test -z "$(git status --porcelain --untracked-files=all | awk '{print $2}' | grep -v '^\.orchestrator/' | grep -vxE '(js/settings-ui.js|js/main.js|js/settings.js|tests/settings.test.js|tests/e2e/preset.spec.mjs|tests/e2e/release.spec.mjs)')"`  (nothing else changed; `VERSION` stays 2.1.0)
  8. narrated: one anchored review (D42: low risk, no cold lens).
- **Notes/hazards:**
  - `js/settings.js` may import `parseHHMM` from `js/schedule.js` (`schedule.js` imports nothing from the app, so no cycle); the sanitiser's behaviour does not change (criterion 2 pins it).
  - `showValue` in `js/settings-ui.js` prints the raw value for a `select`; the label is the option's text in `index.html`, which is not Output: read it from the form, do not duplicate it.
  - The release spec may read `sw.js` with `fs` and a regex (it is not a module); `tests/e2e/lib.mjs` is not Output.

### 32. `tv-wake-fixes` — The TV is switched on at every wake, and a tick during the TV wake window is never lost

- **Goal:** After the display sleeps with the TV switched off through the helper, the wake sends power-on even when one helper read failed in between; a settings or schedule change inside the 4 s TV wake window leaves a timer behind, so the display shows a poster without a touch.
- **Findings:** Roadmap "2.1.x polish" bullets 3, 4 (D73 findings) · **Requirements:** R-HELP-2 · **Rulings:** D73, D8, D80
- **Mode:** afk · **Tags:** risk:high (an always-on display can be left dark) · **Blocked by:** none
- **Output:** `js/main.js`, `tests/e2e/helper.spec.mjs`, `tests/e2e/sleep.spec.mjs` (only if the tick case fits there)
- **Acceptance criteria:**
  1. `npm run test:e2e -- helper`  (new cases, fake helper: (a) the display sleeps and `display off` is recorded; one `__helper/status` read is made to fail while asleep (a `page.route` abort of that one request; the fake cannot fail); the display wakes → the recorded calls end with `display on`; (b) after the failed read a later successful read reports the helper available again and nothing extra is sent; (c) the display wakes with the helper on and, inside the TV wake window, a setting that calls `tick()` changes (the trigger is the builder's) → a poster is shown within one rotation after the window with no pointer, touch or key input, and the sleep spec's wake cases still pass)
  2. `npm run test:e2e -- sleep`  (unchanged cases still pass; the new cases may live here instead of `helper`)
  3. `npm test && npm run test:e2e && node scripts/check-precache.mjs`
  4. `test -z "$(git status --porcelain --untracked-files=all | awk '{print $2}' | grep -v '^\.orchestrator/' | grep -vxE '(js/main.js|tests/e2e/helper.spec.mjs|tests/e2e/sleep.spec.mjs)')"`  (nothing else changed; `VERSION` stays 2.1.0)
  5. narrated: anchored and cold reviews (risk:high); the handback quotes both Roadmap bullets with the case that now pins each.
- **Notes/hazards:**
  - A helper that has really gone (every read fails) is still reported unavailable in Diagnostics; the fix does not make `helper.available` permanent, and `releaseTv()` (the setting switched off while the TV is off) keeps sending exactly one power-on.
  - Power requests stay serialised through `powerChain`; a failed power call never blocks the wake or the poster fetch (helper spec case 3).
  - `js/helper.js` is not Output: the fix lives in `js/main.js`'s wake path and `tick()`. The existing wake-path contract holds: power on first, then `TV_WAKE_MS`, then the fetch.

### 33. `rating-recheck-batch` — One batched rating re-check, run alongside the pool

- **Goal:** Under a household limit an online pool load re-checks the cached titles' ratings with one index read and at most one index write, and the re-check runs concurrently with the pool request instead of after it.
- **Findings:** Roadmap "2.1.x polish" bullet "Rating re-check cost" (D73) · **Requirements:** R-RATE (fail closed offline) · **Rulings:** D37, D73, D75, D80
- **Mode:** afk · **Tags:** risk:high (content limit) · **Blocked by:** none
- **Output:** `js/poster-cache.js`, `js/engine.js`, `js/main.js`, `tests/poster-cache.test.js`, `tests/engine.test.js`
- **Acceptance criteria:**
  1. `test -f tests/poster-cache.test.js && node --test tests/poster-cache.test.js`  (new cases: `refreshRatings(posters)` exists; with N cached entries and N posters it reads the index once and writes it at most once, counted through the injected storage; it writes nothing when no rating changed; it applies the episode and series rules of D73/D75 exactly as `refreshRating` did (the existing cases, re-pointed or kept); no caller of a per-poster loop remains)
  2. `test -f tests/engine.test.js && node --test tests/engine.test.js`  (new cases: with a limit set, `client.pool` and the first `client.items` batch are both in flight before either resolves, recorded by an injected client; `onRatings` is called once per pool load with every cached key; a failed batch and keys never asked about still report `''`; with no limit set `client.items` is not called; a pool failure still rejects `loadPool`)
  3. `test -f js/main.js && grep -q 'refreshRatings' js/main.js && ! grep -q 'forEach((p) => cache.refreshRating' js/main.js`
  4. `npm run test:e2e -- content-rating cache-first`  (existing cases still pass)
  5. `npm test && npm run test:e2e && node scripts/check-precache.mjs`
  6. `test -z "$(git status --porcelain --untracked-files=all | awk '{print $2}' | grep -v '^\.orchestrator/' | grep -vxE '(js/poster-cache.js|js/engine.js|js/main.js|tests/poster-cache.test.js|tests/engine.test.js)')"`  (nothing else changed; `VERSION` stays 2.1.0)
  7. narrated: anchored and cold reviews (risk:high).
- **Notes/hazards:**
  - Fail closed is untouched: no path stores a rating for a key the server did not confirm other than `''`, and the live now-playing check keeps the playing item's own rating (D75).
  - The cache key scheme does not change (one entry per show, D73). `tick()`'s single `refreshRating(decision.poster)` call for the poster being shown may stay as the one-poster form or use the batch form with one poster; the plan does not prescribe which.
  - Concurrency must not reorder the pool's own fail-closed filter: the pool is still filtered by the limit before it is stored.

### 34. `split-main` — Sleep and display power, the reload, the PIN gate and display protection leave `js/main.js`

- **Goal:** `js/main.js` sheds its sleep and display-power section, the daily and update reload, the PIN gate and the brightness and night-dim protection into their own ES modules under `js/`, with no change in behaviour, so 2.2's feature phases stop editing one file.
- **Findings:** Roadmap engineering backlog "Split `js/main.js`" · **Rulings:** D80
- **Mode:** afk · **Tags:** risk:high (large refactor of the boot file) · **Blocked by:** `polish-small-fixes`, `tv-wake-fixes`, `rating-recheck-batch`
- **Output:** `js/main.js`, new modules under `js/` (their names and boundaries are the builder's; the plan fixes what leaves `js/main.js`), `sw.js` (SHELL entries only; `VERSION` stays 2.1.0), `README.md` (the Project layout table: one line per new module, nothing else), `tests/*.test.js` (new unit tests for pure parts of the new modules; existing tests unchanged)
- **Acceptance criteria:**
  1. `test "$(wc -l < js/main.js)" -le 1100`  (1454 at the start; the four sections hold about 420 lines, see the pre-flight probe)
  2. `for f in evaluateSleep wakeTv powerOffAfterVeil releaseTv probeHelper refreshTemperature dailyReloadTick runDailyReload reloadMustWait skipReload reloadAutomatically evaluateBrightness requestPin togglePin; do grep -qE "^(async )?function $f\b|^const $f =" js/main.js && { echo "still defined in main.js: $f"; exit 1; }; done; exit 0`  (each named implementation now lives in a module)
  3. `node scripts/check-precache.mjs`  (every new module is in `SHELL`)
  4. `for f in js/*.js; do grep -q "$(basename "$f")" README.md || { echo "README lacks $f"; exit 1; }; done`  (the Project layout lists every module)
  5. `grep -q "VERSION = '2.1.0'" sw.js && grep -q "VERSION = '2.1.0'" js/main.js`  (no bump here)
  6. `test -z "$(grep -l "from './main.js'" js/*.js)" && for f in js/*.js; do node --check "$f" || exit 1; done`  (no module imports the boot file; every file parses)
  7. `npm test && npm run test:e2e && node scripts/check-precache.mjs`  (behaviour unchanged: the whole suite)
  8. `test -z "$(git status --porcelain --untracked-files=all | awk '{print $2}' | grep -v '^\.orchestrator/' | grep -vE '^(js/[a-z-]+\.js|sw\.js|README\.md|tests/[a-z-]+\.test\.js)$')"`  (nothing outside the Output shape changed; `index.html`, `css/`, `tests/e2e/`, `scripts/` untouched)
  9. narrated: anchored and cold reviews (risk:high); the cold lens reads the diff for any moved line whose behaviour changed (a timer that starts at a different moment, a closure that now reads a copy instead of the live value).
- **Notes/hazards:**
  - `tests/shortcuts.test.js` reads `js/main.js` as text and asserts it imports `./shortcuts.js` and builds `KEYS` from the table: the key handler and `KEYS` stay in `js/main.js`.
  - `export const VERSION` stays in `js/main.js` (Diagnostics reads it; `release-2.1.1` bumps it there).
  - Match the repo's idiom for modules that need the page: a factory that takes its dependencies (`createHelper({ log })`, `createEngine({ client, getSettings, … })`), no module-level DOM reads at import time, and `main.js` starts every timer it started before, in the same order.
  - The README gains one table line per module and no other text; the modules' own header comments say what they hold.

### 35. `release-2.1.1` — Bump the version once; Roadmap and README say what shipped

- **Goal:** `VERSION` is 2.1.1 in `sw.js`, `js/main.js`, `package.json` and `package-lock.json`; the Roadmap moves the shipped polish items and the split into a "Done in 2.1.1" section; the README's status line names 2.1.1. No tag and no pull request (D13, D79).
- **Findings:** — · **Requirements:** R-REL-1 (one bump), R-DOC-7 · **Rulings:** D16, D79, D80
- **Mode:** afk · **Tags:** docs · **Blocked by:** `split-main`
- **Output:** `sw.js`, `js/main.js`, `package.json`, `package-lock.json`, `Roadmap.md`, `README.md`
- **Acceptance criteria:**
  1. `grep -q "VERSION = '2.1.1'" sw.js && grep -q "VERSION = '2.1.1'" js/main.js && test "$(grep -c '"version": "2.1.1"' package.json package-lock.json | awk -F: '{s+=$2} END{print s}')" = 3`  (one bump, all four files; the lockfile holds the version twice)
  2. `npm run test:e2e -- release`  (the spec, which now reads the version, passes at 2.1.1)
  3. `test -f Roadmap.md && ! grep -q '^### 2.1.x polish' Roadmap.md && ! grep -q '^### Split `js/main.js`' Roadmap.md && grep -q '^## ✅ Done in 2.1.1' Roadmap.md && ! grep -q '2.1.x:\*\* the six polish items' Roadmap.md`  (the shipped items are a Done section, one line per fix and one for the split; the Suggested order starts at 2.2)
  4. `grep -q '2.1.1' README.md`  (the status callout names the version on `main`)
  5. `npm test && npm run test:e2e && node scripts/check-precache.mjs`
  6. `test -z "$(git status --porcelain --untracked-files=all | awk '{print $2}' | grep -v '^\.orchestrator/' | grep -vxE '(sw.js|js/main.js|package.json|package-lock.json|Roadmap.md|README.md)')"`
  7. narrated: `/doc-review` of the Roadmap and README diff; `keep-docs-current` over `9d15063..HEAD` inside the phase before its commit; `/phase-gate` at Step 7 (this phase closes the plan).
- **Notes/hazards:**
  - No tag, no GitHub release, no pull request: the owner closed 2.1 without a tag (D79) and a pull request or merge happens only when the owner asks (D13).
  - The Roadmap's "Validate on a Raspberry Pi" backlog item stays as it is (optional, owner-only).
  - The "What's new in 2.1" toast and its marker are not changed by a point release.

### Run 2 dependency graph

- `polish-small-fixes`, `tv-wake-fixes`, `rating-recheck-batch`: no blockers; all three edit `js/main.js`, so they run one at a time (order 31, 32, 33).
- `split-main` ← `polish-small-fixes`, `tv-wake-fixes`, `rating-recheck-batch`.
- `release-2.1.1` ← `split-main`. Critical path: 31 → 32 → 33 → 34 → 35.

## Dependency graph

`phase -> blocked by` (real prerequisites only; the first column is the plan number, which implies no order beyond the arrows). Output overlap is not an edge (convention 6).

| # | Phase | Mode | Blocked by |
|---|---|---|---|
| 1 | `e2e-harness` | afk | — |
| 2 | `settings-and-schedule-core` | afk | `e2e-harness` |
| 3 | `rotate-plex-token` | hitl | — |
| 4 | `serve-config-guard` | afk | — |
| 5 | `rotation-layout-and-shell` | afk | `e2e-harness`, `settings-and-schedule-core` |
| 6 | `cache-first-fetch` | afk | `e2e-harness`, `settings-and-schedule-core` |
| 7 | `status-indicator` | afk | `rotation-layout-and-shell`, `settings-and-schedule-core` |
| 8 | `validation-checklists` | afk | — |
| 9 | `real-server-validation` | hitl | `validation-checklists`, `cache-first-fetch`, `serve-config-guard`, `rotation-layout-and-shell`, `status-indicator`, `rotate-plex-token` |
| 10 | `pixel-shift` | afk | `rotation-layout-and-shell`, `settings-and-schedule-core` |
| 11 | `frame-brightness` | afk | `settings-and-schedule-core` |
| 12 | `sleep-mode` | afk | `settings-and-schedule-core` |
| 13 | `content-rating-filter` | afk | `settings-and-schedule-core`, `cache-first-fetch` |
| 14 | `kiosk-and-pin` | afk | `rotation-layout-and-shell`, `settings-and-schedule-core` |
| 15 | `device-helper-server` | afk | `serve-config-guard` |
| 16 | `device-helper-integration` | afk | `device-helper-server`, `sleep-mode` |
| 17 | `pi-stability` | afk | `sleep-mode`, `settings-and-schedule-core` |
| 18 | `recommended-protection-preset` | afk | `sleep-mode`, `frame-brightness`, `pixel-shift`, `pi-stability`, `content-rating-filter`, `kiosk-and-pin`, `device-helper-integration` |
| 19 | `settings-sheet` | afk | `rotation-layout-and-shell`, `settings-and-schedule-core` |
| 20 | `touch-and-labels` | afk | `kiosk-and-pin`, `sleep-mode` |
| 21 | `metadata-and-now-playing` | afk | `content-rating-filter`, `settings-and-schedule-core` |
| 22 | `position-drag-nudge` (deferred, D41) | afk | `rotation-layout-and-shell`, `settings-and-schedule-core`, `settings-sheet`, `touch-and-labels`, `metadata-and-now-playing` |
| 23 | `fill-blur-and-info` (deferred, D41) | afk | `metadata-and-now-playing`, `rotation-layout-and-shell`, `pi-stability` |
| 24 | `real-server-validation-extended` | hitl | `validation-checklists`, `real-server-validation`, `content-rating-filter`, `settings-sheet`, `metadata-and-now-playing`, `device-helper-integration`, `pi-stability` |
| 25 | `docs` | afk | `recommended-protection-preset`, `touch-and-labels`, `real-server-validation-extended` |
| 26 | `release-bump` | afk | `docs`, `rotate-plex-token`, `real-server-validation`, `real-server-validation-extended`, `rename-now-showing` |
| 27 | `purge-git-history` | hitl | `rotate-plex-token`, `release-bump`, `limit-and-reload-fixes` (D73) |
| 28 | `display-decode-hang` | afk | `rotation-layout-and-shell` |
| 29 | `rename-now-showing` (D52) | afk | `docs` |
| 30 | `limit-and-reload-fixes` (D73) | afk | `release-bump` |

### Waves (longest-path levels)

Phases in one wave have no path between them (given the `Blocked by` edges), so they are dependency-concurrent. Output overlap then splits each wave into the concurrent groups below.

| Wave | Phases |
|---|---|
| 0 | `e2e-harness`, `rotate-plex-token`, `serve-config-guard`, `validation-checklists` |
| 1 | `settings-and-schedule-core`, `device-helper-server` |
| 2 | `rotation-layout-and-shell`, `cache-first-fetch`, `frame-brightness`, `sleep-mode` |
| 3 | `status-indicator`, `pixel-shift`, `content-rating-filter`, `kiosk-and-pin`, `device-helper-integration`, `pi-stability`, `settings-sheet` |
| 4 | `real-server-validation`, `recommended-protection-preset`, `touch-and-labels`, `metadata-and-now-playing` |
| 5 | `position-drag-nudge`, `fill-blur-and-info`, `real-server-validation-extended` |
| 6 | `docs` |
| 7 | `release-bump` |
| 8 | `purge-git-history` |

### Phases that can run concurrently

Waves are a planning aid: the conductor computes the real frontier live from `Blocked by`, and the Output-overlap rule applies across waves too (a wave-3 phase and a wave-2 phase that share a path are serialised). Concurrent phases run in separate git worktrees with their own `E2E_PORT`/`E2E_MOCK_PORT` (D12). Within each wave, afk phases are packed greedily into groups whose Output paths are pairwise disjoint; phases in the same group may run at the same time, groups of one wave run one after another. `hitl` phases never occupy an agent and always run alongside.

| Wave | Concurrent group |
|---|---|
| 0 | `e2e-harness` ‖ `serve-config-guard` ‖ `validation-checklists` |
| 0 | `rotate-plex-token` (hitl: owner acts, no agent) |
| 1 | `settings-and-schedule-core` ‖ `device-helper-server` |
| 2 | `rotation-layout-and-shell` ‖ `cache-first-fetch` |
| 2 | `frame-brightness` (alone: shares Output with a wave-mate) |
| 2 | `sleep-mode` (alone: shares Output with a wave-mate) |
| 3 | `status-indicator` (alone: shares Output with a wave-mate) |
| 3 | `pixel-shift` (alone: shares Output with a wave-mate) |
| 3 | `content-rating-filter` (alone: shares Output with a wave-mate) |
| 3 | `kiosk-and-pin` (alone: shares Output with a wave-mate) |
| 3 | `device-helper-integration` (alone: shares Output with a wave-mate) |
| 3 | `pi-stability` (alone: shares Output with a wave-mate) |
| 3 | `settings-sheet` (alone: shares Output with a wave-mate) |
| 4 | `recommended-protection-preset` (alone: shares Output with a wave-mate) |
| 4 | `touch-and-labels` (alone: shares Output with a wave-mate) |
| 4 | `metadata-and-now-playing` (alone: shares Output with a wave-mate) |
| 4 | `real-server-validation` (hitl: owner acts, no agent) |
| 5 | `position-drag-nudge` (alone: shares Output with a wave-mate) |
| 5 | `fill-blur-and-info` (alone: shares Output with a wave-mate) |
| 5 | `real-server-validation-extended` (hitl: owner acts, no agent) |
| 6 | `docs` |
| 7 | `release-bump` |
| 8 | `purge-git-history` (hitl: owner acts, no agent) |

### Critical path

`e2e-harness` -> `settings-and-schedule-core` -> `rotation-layout-and-shell` -> `kiosk-and-pin` -> `touch-and-labels` -> `docs` -> `release-bump` (`position-drag-nudge` deferred, D41)  (8 phases)

No optional or deferred phase is on it: the deferred items (D1) have no phases, and `purge-git-history` is a leaf outside the release path.

### Finding coverage (also in `docs/spec.md`, Traceability matrix)

Every finding ID is delivered by at least one phase, or is `deferred (D1)` with its reason in the spec (enablers, whose `Findings:` line starts with `—`, are left out of this table):

| Finding | Phase(s) |
|---|---|
| F1 | `rotation-layout-and-shell` |
| F2 | `rotation-layout-and-shell` |
| F3 | `cache-first-fetch` |
| F4 | `serve-config-guard`, `docs` |
| F5 | `status-indicator` |
| S1 | `rotate-plex-token`, `purge-git-history` |
| V1 | `validation-checklists`, `real-server-validation`, `real-server-validation-extended` |
| U1 | `settings-sheet` |
| U2 | `settings-sheet` |
| U3 | `settings-sheet` |
| U4 | `settings-sheet` |
| U5 | `position-drag-nudge` |
| U6 | deferred (D1): phone remote → Roadmap |
| U7 | `fill-blur-and-info` ; multi-poster part deferred (D1) → Roadmap |
| U8 | deferred (D1): frame per source and "Coming Attractions" artwork → Roadmap |
| U9 | `metadata-and-now-playing` |
| U10 | `metadata-and-now-playing` |
| U11 | `touch-and-labels` |
| U12 | `touch-and-labels` |
| U13 | `touch-and-labels` |
| U14 | `settings-sheet` |
| E1 | `sleep-mode` |
| E2 | `pixel-shift` |
| E3 | deferred (D1): animated bulbs → Roadmap |
| E4 | `frame-brightness` |
| E5 | deferred (D1): frame rotation → Roadmap |
| E6 | `device-helper-server`, `device-helper-integration` |
| E7 | `docs` |
| E8 | `cache-first-fetch`, `docs` |
| E9 | `device-helper-integration`, `pi-stability` |
| E10 | `pi-stability` |
| E11 | `docs` |
| E12 | `kiosk-and-pin` |
| E13 | `docs` |
| E14 | `content-rating-filter` |
| E15 | `docs` |
| E16 | `kiosk-and-pin` |
| E17 | `docs` |
| D1 | `docs` (Roadmap entries for every deferral) |

## Run 3 — 2.2 begins: the two deferred phases and a docs note (D41, D83)

Added at the invocation of run 3 (2026-10-15, conductor-4). Starting commit `06150e6` on `main`; working branch `2.2`; every `<start>..HEAD` range in this section means `06150e6..HEAD`. The conventions above apply unchanged, except that this run has no release phase: `VERSION` stays 2.1.1 (convention 5's one bump happens in the 2.2 release phase, later), and a FOLLOW-UP in the run index says `VERSION` is bumped before `2.2` merges to `main`. `fill-blur-and-info` (23) and `position-drag-nudge` (22) share `index.html`, `css/app.css` and `sw.js`, so they run one at a time (convention 6), fill first; `position-drag-nudge`'s criterion 4 is the full suite and closes the code work. D67's gap fill inside the frame is not in this run (D83).

### 36. `docs-2.2-progress` — Roadmap and README say what 2.2 has so far

- **Status:** landed in run 3 on branch `2.2` (e4a769d, D83).
- **Goal:** The Roadmap and README describe the two shipped 2.2 features as done-but-unreleased on branch `2.2`, so the docs match the code before the 2.2 release phase exists.
- **Findings:** — · **Requirements:** — · **Rulings:** D41, D67, D83
- **Mode:** afk · **Tags:** docs · **Blocked by:** `fill-blur-and-info`, `position-drag-nudge`
- **Output:** `Roadmap.md`, `README.md`
- **Acceptance criteria:**
  1. `test -f Roadmap.md && grep -qE '^## .*Done in 2\.2' Roadmap.md && grep -q 'Drag and nudge' Roadmap.md && grep -q 'Landscape fill' Roadmap.md`  (the two "Planned for 2.2" entries move under a "Done in 2.2 so far (unreleased, on branch `2.2`)" heading, one bullet each saying what shipped and what was not in scope; the gap fill inside the frame (D67) stays a planned 2.2 item)
  2. `test -f README.md && grep -q 'js/fill.js' README.md && grep -q 'js/position.js' README.md`  (the layout table gains one line per new module; the status callout says 2.2 work is on branch `2.2`, unreleased)
  3. `test -z "$(git status --porcelain --untracked-files=all | awk '{print $2}' | grep -v '^\.orchestrator/' | grep -vxE '(Roadmap.md|README.md)')"`  (nothing else changed; `VERSION` stays 2.1.1)
  4. narrated: keep-docs-current run inside the phase over `06150e6..HEAD`; the anchored documentation review (the `/doc-review` substitute, D83) APPROVE on disk.
- **Notes/hazards:**
  - Facts the text must not misstate: the blur is a tiny canvas upscaled by CSS, never a CSS blur filter; the backdrop brightness is capped at 0.25; `fillMode` default stays `none`; position mode is active only while Settings is in position mode, so the arrow keys and `+`/`-` are not global shortcuts; nothing has been run on a Raspberry Pi (D79); `VERSION` is 2.1.1.

## Run 4 — 2.2 continues: the polish items and the gap fill inside the frame (D87, D88)

Added at the close of run 3 (2026-10-16, conductor-4) on the owner's word (D88). Starting commit `14b1fd4` on branch `2.2`; working branch `2.2`; every `<start>..HEAD` range in this section means `14b1fd4..HEAD`. The run-3 conventions apply unchanged: no release phase, `VERSION` stays 2.1.1 until the owner's bump before the 2.2 merge; `ui` phases get the UX-walk reviewer with Playwright as the `/ux-simulate` substitute and the kernel gate as `/phase-gate` (D83). Two habits adopted from the run-3 optimization round: every `ui` builder brief carries the viewport-and-size checklist (1920×1080, 1080×1920, 1280×720, 1366×768, 1024×768, 1080×1080; poster scale 50–200; saved offsets; a resize; the first-run and error cards) to build and check before Step 4; and the conductor checks `free -m` and `pgrep -fc 'chrome-headless-shell --'` before any e2e run and waits below about 2 GB available. Order: `polish-2.2` first (it touches the shared files the gap fill reads), then `gap-fill-inside-frame`.

### 37. `polish-2.2` — The run-3 follow-ups and the spec drift, in one round

- **Status:** landed in run 4 on branch `2.2` (16246ba, D88).
- **Goal:** Clear the "Carried from 2.2 so far" list of everything that is a one-line or one-function fix, and make `docs/spec.md` say what the code does.
- **Findings:** run-3 reviews (fill r2 UX walk, position r1/r3/r4 anchored) · **Requirements:** R-SET-5, R-FILL-1 · **Rulings:** D85, D86, D87, D88
- **Mode:** afk · **Tags:** ui · **Blocked by:** `docs-2.2-progress`
- **Output:** `js/reload.js`, `tests/reload.test.js`, `js/layout.js`, `tests/layout.test.js`, `js/display.js`, `js/position.js`, `tests/position.test.js`, `index.html`, `docs/spec.md`, `Roadmap.md`
- **Acceptance criteria:**
  1. `node --test tests/reload.test.js tests/layout.test.js tests/position.test.js`  (`reloadMustWait` returns a reason while `body.positioning` is set, with a unit case; `shiftRoom` is exported from `js/layout.js` once and imported by both `js/display.js` and `js/position.js`, with the same number at 1920×1080, 1080×1920, 1280×720 and rotation 90 pinned in `tests/layout.test.js`; `js/position.js` no longer defines its own `shiftRoom` and its orbit loop follows the path length instead of a fixed 9)
  2. `grep -q 'positioning' js/reload.js && grep -q 'export function shiftRoom' js/layout.js && ! grep -q 'export function shiftRoom' js/position.js && grep -q "shiftRoom" js/display.js && grep -q "from './layout.js'" js/position.js`
  3. `grep -A1 'id="fill-help"' index.html | grep -qi 'backdrop' && grep -A1 'id="fill-help"' index.html | grep -qiE 'synopsis|panel' && grep -A1 'id="fill-help"' index.html | grep -qiE '4:3|narrow|too narrow'`  (the help text names both modes and says the panel is hidden when the side is too narrow, as on a 4:3 screen; it still says a portrait screen shows nothing extra and keeps the OLED sentence)
  4. `grep -q '8 em' docs/spec.md && grep -qi 'own synopsis' docs/spec.md && grep -qiE 'all (the )?global shortcuts|global shortcuts (are|do) (off|nothing)' docs/spec.md`  (R-FILL-1 says the panel hides below 8 em of the title size, D85, and that an episode shows its own synopsis, D84; the position section says all global shortcuts are off in position mode, D86)
  5. `npm test && node tests/e2e/run.mjs position fill pixel-shift && node scripts/check-precache.mjs`
  6. `! grep -q 'can still fire during position mode' Roadmap.md && ! grep -q 're-derives the pixel-shift glide room' Roadmap.md && ! grep -q 'explains only the portrait case' Roadmap.md && grep -q 'top or bottom margin' Roadmap.md && grep -q 'lit marquee bulbs' Roadmap.md`  (the three fixed items leave "Carried from 2.2 so far"; the two cosmetic notes stay, D88)
  7. narrated: the anchored review plus the UX-walk substitute over the help text and position mode at the checklist viewports; the kernel gate.
- **Notes/hazards:**
  - `js/reload.js:63–66` `reloadMustWait` is the one place to add the wait; the daily, after-wake and update reloads all go through it. The e2e `pi-stability` and `smoke` specs drive reloads with a fake clock: do not change their timing.
  - `js/display.js:10` `SHIFT_MARGIN = 0.015` and `:159`/`:182` compute the glide room; `js/position.js:56` repeats the formula. The shared function moves to `js/layout.js` beside `shiftOffset` (:30), pure and unit-tested; `display.js` keeps its constant name or imports it — either way one definition.
  - The help text is `index.html:249` `#fill-help`; keep it to two sentences plus the OLED sentence.
  - `docs/spec.md:125` and `:167–171` are the drifted lines (`.orchestrator/artifacts/close--docs-drift-r1.md` of run 3 quotes them).
  - Not in this phase (D88): the info panel margins and the translucent bar's hint contrast — cosmetic, kept as Roadmap notes.

### 38. `gap-fill-inside-frame` — Fill the gap between the poster and the frame window: blurred poster or colour matte

- **Status:** landed in run 4 on branch `2.2` (ae02ca4, D89); the e2e fixture is pillarbox bands from the mock's 2:3 posters, not a 16:9 poster (D89).
- **Goal:** When the poster does not match the frame window's shape, the empty bands inside the window show a dimmed blurred copy of the poster or a solid colour taken from the poster's edge, instead of black (D67, first cut: the two styles that need no new data source).
- **Findings:** D67 (owner request 2026-10-14) · **Requirements:** R-FILL-1 · **Rulings:** D1, D67, D85, D88
- **Mode:** afk · **Tags:** ui · **Blocked by:** `polish-2.2`
- **Output:** `js/fill.js`, `tests/fill.test.js`, `js/layout.js`, `tests/layout.test.js`, `js/display.js`, `js/settings.js`, `tests/settings.test.js`, `index.html`, `css/app.css`, `tests/e2e/gap-fill.spec.mjs`
- **Acceptance criteria:**
  1. `node --test tests/fill.test.js tests/layout.test.js tests/settings.test.js`  (`gapBands({ win, box })` returns the parts of the frame window not covered by the poster box — at fit `contain` the letterbox or pillarbox pair, at scale < 100 or with an offset the surrounding bands — and an empty list when the poster covers the window or the gap is under 4 px on both axes; `edgeColour(imageData)` returns the average colour of the outermost 2 % of a poster's pixels as `rgb(r, g, b)`, pure; `gapFill` is a settings key with default `none` and values `none | blur | matte`, migrated and exported)
  2. `npm run test:e2e -- gap-fill`  (`pixelShift:false`; 1080×1920, marquee frame, fit `contain`, a wide 16:9 poster from the mock: with `gapFill:'blur'` the two letterbox bands inside the window show a canvas ≤ 64 px intrinsic width whose effective brightness is ≤ 0.25 and below the poster's, and NO element has a non-`none` computed `filter`/`backdrop-filter`; with `gapFill:'matte'` the bands are a solid colour equal to `edgeColour` of the shown poster within ±8 per channel; with `gapFill:'none'` the DOM and pixels equal today's; at fit `cover` nothing shows; a 3 px gap is closed by scaling the poster, not filled; the gap fill cross-fades with the poster; night dim to the stage dims it with the poster; with `pixelShift:true` it moves with the stage)
  3. `grep -Eq 'pixelShift: *false' tests/e2e/gap-fill.spec.mjs`
  4. `npm test && npm run test:e2e && node scripts/check-precache.mjs`  (the full suite is the seam check: this phase edits `js/display.js`, `index.html` and `css/app.css` after `polish-2.2`)
  5. `test -f css/app.css && ! grep -nE 'backdrop-filter|filter: *blur' css/app.css`
  6. narrated: the anchored review and the UX-walk substitute (the checklist viewports, all three frames and no frame, both styles, both fits, scale 50–200); the kernel gate.
- **Notes/hazards:**
  - Blur technique as D85: a tiny canvas (reuse `drawBackdrop` from `js/fill.js`, 48 px, cap 64) scaled by CSS; never `filter: blur()`. OLED: the gap fill is dimmer than the poster (opacity cap 0.25 for blur; the matte is a flat colour and is dimmed by the same stage brightness and night-dim path, D85 item 5).
  - The poster box and window come from `js/layout.js` `posterBox` and the frame's `win`; the bands are stage-pixel rectangles clipped to the window (`css/app.css:67` `object-fit: var(--poster-fit)` decides what the poster covers — read how `contain` leaves bands).
  - `edgeColour` reads the decoded poster from a small canvas (reuse the backdrop canvas or draw once at 48 px); a cross-origin taint returns null and the matte falls back to `blur` behaviour or nothing — fail closed, never throw (D37 family: a blocked poster shows no gap fill either; `body.poster-blocked` hides it like the backdrop).
  - Settings: a "Gap fill" select beside "Landscape fill" in the Frame & layout fieldset, with help text that says what the gap is; default `none`; the live preview applies it. No new shortcut.
  - Deferred by D88 to later 2.2/2.4 phases: backdrop art (server data), smart crop (Pi-dependent detection), better-fitting artwork (TMDB sources).
  - Mock: the `MOVIES` rows are portrait posters; add one wide (16:9) image to `scripts/mock-plex.mjs` only if no row produces a letterbox at fit `contain` — if a mock change is needed it is a question, since `scripts/mock-plex.mjs` is outside Output.

## Run 5 — 2.2.0: the docs catch up with the gap fill, one version bump, the pull request (D90, D91)

Added after the close of run 4 (2026-10-18, conductor-4) on the owner's word (D91). Starting commit `edcc49e` on branch `2.2`. Conventions as runs 3–4. This run has a release phase: `VERSION` is bumped once, here (convention 5, R-REL-1, D16). The pull request `2.2` → `main` is opened at the end by the conductor on the owner's word; merging stays the owner's (D13).

### 39. `release-2.2.0` — Docs say what 2.2 has; bump the version once

- **Goal:** README, Roadmap and `docs/spec.md` describe the three 2.2 features as they are built (drag and nudge, the landscape fill, the gap fill), and `VERSION` is 2.2.0 in all four files; the full suite passes on a quiet machine.
- **Findings:** run-4 close drift check (`close--docs-drift-r1.md`) · **Requirements:** R-REL-1, R-DOC-7, R-FILL-1 · **Rulings:** D16, D67, D85, D86, D89, D90, D91
- **Mode:** afk · **Tags:** docs · **Blocked by:** `gap-fill-inside-frame`
- **Output:** `sw.js`, `js/main.js`, `package.json`, `package-lock.json`, `Roadmap.md`, `README.md`, `docs/spec.md`
- **Acceptance criteria:**
  1. `grep -q "VERSION = '2.2.0'" sw.js && grep -q "VERSION = '2.2.0'" js/main.js && test "$(grep -c '"version": "2.2.0"' package.json package-lock.json | awk -F: '{s+=$2} END{print s}')" = 3`
  2. `npm run test:e2e -- release`
  3. `grep -qE '^## .*Done in 2\.2' Roadmap.md && grep -q 'Gap fill' Roadmap.md && ! grep -q 'stays planned below' Roadmap.md && ! grep -q 'the gap fill is next' Roadmap.md && ! grep -q 'has no plan phase yet' Roadmap.md`  (the gap fill is a "Done in 2.2" bullet naming the two shipped styles; the three deferred styles — backdrop art, smart crop, better-fitting artwork — stay planned; the 2.2 heading says 2.2.0 on branch `2.2`, not yet on `main`)
  4. `grep -q '2.2.0' README.md && grep -q 'Gap fill' README.md && ! grep -q 'still planned for 2.2' README.md`  (status callout names 2.2.0 on branch `2.2`; a Features row for Gap fill; the layout row for fill.js mentions the gap fill)
  5. `grep -q 'gapFill' docs/spec.md && grep -qE 'R-FILL-3|[Gg]ap fill' docs/spec.md`  (a short requirement for gapFill none|blur|matte, the 4 px rule, the 0.25 cap, fail closed; a settings-table row; corrected in run 5 from `R-FILL-2|gap fill`, which matched only a retired ID — D91 correction)
  6. `npm test && npm run test:e2e && node scripts/check-precache.mjs`  (run once, by the conductor, when the machine is quiet: ≥ 2.5 GB available and no other session's browsers)
  7. `test -z "$(git status --porcelain --untracked-files=all | awk '{print $2}' | grep -v '^\.orchestrator/' | grep -vxE '(sw.js|js/main.js|package.json|package-lock.json|Roadmap.md|README.md|docs/spec.md)')"`
  8. narrated: keep-docs-current over `14b1fd4..HEAD` inside the phase; the anchored documentation review APPROVE on disk.
- **Notes/hazards:**
  - The "What's new in 2.1" toast (js/main.js:1088–1097) is NOT changed: a 2.2 upgrade notice is a product decision the owner has not made (D91 item 3).
  - No tag, no GitHub release. The pull request is opened after this phase lands; it is not merged (D13).
  - Facts not to misstate: blur is a tiny canvas, never a CSS blur filter; both fills capped at 0.25; `fillMode` and `gapFill` default `none`; nothing has run on a Raspberry Pi (D79).

## Run 6 — 2.2 is released: its upgrade notice, the merge, the merged docs, and the run-4 optimization proposals (D92, D93)

Added after the close of run 5 (2026-10-18, conductor-4) on the owner's word (D93). Starting commit: the D93 commit on branch `2.2`. Conventions as runs 3–5. Order: `whats-new-2.2` lands on `2.2`; the conductor merges pull request #3 (owner-approved, D93); `docs-2.2-merged` lands on `main`; `orchestrator-improvements` lands in `~/.claude`.

### 40. `whats-new-2.2` — A 2.2 upgrade notice, once per display

- **Goal:** A display that was configured before 2.2 is told once what 2.2 adds, and can open Settings where those controls are.
- **Requirements:** R-UPG-1 (superseded by R-UPG-2) · **Rulings:** D44, D73 (K60), D93
- **Mode:** afk · **Tags:** ui · **Blocked by:** `release-2.2.0`
- **Output:** `js/main.js`, `js/settings-ui.js`, `index.html`, `tests/e2e/preset.spec.mjs`, `tests/e2e/lib.mjs`, `tests/e2e/smoke.spec.mjs`, `docs/spec.md`, `README.md`, `Roadmap.md`
- **Acceptance criteria:**
  1. `grep -q "What's new in 2.2" js/main.js && ! grep -q "What's new in 2.1" js/main.js && grep -q "'2.2'" js/main.js`
  2. `npm run test:e2e -- preset`  (configured, marker absent → the 2.2 toast once, not after a reload; marker `'2.1'` → the 2.2 toast once and the marker becomes `'2.2'`; marker `'2.2'` → nothing; unconfigured → nothing, marker `'2.2'`; K60 config.json first boot → nothing, marker `'2.2'`; **Open settings** opens Settings with the Frame & layout fieldset in view, and through the PIN keypad when a PIN is set)
  3. `npm run test:e2e -- smoke`
  4. `grep -q "plexPoster.whatsNew" tests/e2e/lib.mjs && grep -q "'2.2'" tests/e2e/lib.mjs`  (the harness seeds `'2.2'`, so no other spec sees the toast)
  5. `grep -q 'R-UPG-2' docs/spec.md && grep -q "What's new in 2.2" README.md && ! grep -q "What's new in 2.1\" with" README.md`
  6. `npm test && npm run test:e2e && node scripts/check-precache.mjs`  (once, on a quiet machine)
  7. `test -z "$(git status --porcelain --untracked-files=all | awk '{print $2}' | grep -v '^\.orchestrator/' | grep -vxE '(js/main.js|js/settings-ui.js|index.html|tests/e2e/preset.spec.mjs|tests/e2e/lib.mjs|tests/e2e/smoke.spec.mjs|docs/spec.md|README.md|Roadmap.md)')"`
  8. narrated: anchored review and a UX walk (the toast at 1920×1080 and 1080×1920, rotation 0 and 90; Open settings lands on Frame & layout) APPROVE on disk.
- **Notes/hazards:**
  - The harness seeds the marker only when absent; it must seed `'2.2'` or every spec sees a toast.
  - `index.html` may only gain an id on the Frame & layout fieldset.
  - VERSION stays 2.2.0. The notice text names no feature that is off by default as if it were on.

### 41. `docs-2.2-merged` — The docs say 2.2.0 is on `main`

- **Goal:** After pull request #3 is merged, README and Roadmap say 2.2.0 is the current version on `main`, not "on branch 2.2, not yet merged".
- **Rulings:** D13, D79, D93 · **Mode:** afk · **Tags:** docs · **Blocked by:** `whats-new-2.2` and the merge of #3
- **Output:** `README.md`, `Roadmap.md`
- **Acceptance criteria:**
  1. `! grep -qi 'not yet merged' README.md Roadmap.md && ! grep -q 'on branch `2.2`' README.md Roadmap.md`
  2. `grep -q 'pull request #3' README.md && grep -q '2.2.0' README.md`
  3. `npm test`
  4. `test -z "$(git status --porcelain --untracked-files=all | awk '{print $2}' | grep -v '^\.orchestrator/' | grep -vxE '(README.md|Roadmap.md)')"`
  5. narrated: the documentation review APPROVE on disk.
- **Notes/hazards:** nothing has run on a Raspberry Pi (D79); no tag.

### 42. `orchestrator-improvements` — The five run-4 optimization proposals

- **Goal:** The next run spends fewer rounds on timing flakes and repeat geometry findings, waits less on memory, and reads true per-round token costs.
- **Rulings:** D93 · **Mode:** afk · **Tags:** docs · **Blocked by:** `docs-2.2-merged`
- **Repository:** `~/.claude` (dotclaude), branch `master`.
- **Output:** `skills/integration-orchestrator/SKILL.md`, `skills/integration-orchestrator/reference/run-economy.md`, `agents/orchestrator-builder.md`, `scripts/cc_utils/closer.py`, `scripts/cc_utils/test_closer.py`, `commands/orchestrate.md` (added at r1 review: it restates the branch rule; D93 correction)
- **Acceptance criteria:**
  1. Proposal 1 (fake clock): `grep -qi 'wall' agents/orchestrator-builder.md && grep -qi 'fake clock\|transitionend' agents/orchestrator-builder.md`
  2. Proposal 2 (sweep the edge cases): `grep -qi 'sweep' agents/orchestrator-builder.md`
  3. Proposal 3 (memory gate before the suite and the UX walk, one batch; a crash is still a failure): `grep -qi 'MemAvailable\|free memory' skills/integration-orchestrator/SKILL.md skills/integration-orchestrator/reference/run-economy.md`
  4. Proposal 4 (branch at the second consecutive fresh-gate failure in a timing-class criterion): `grep -qi 'second' skills/integration-orchestrator/SKILL.md && grep -qi 'timing' skills/integration-orchestrator/SKILL.md`
  5. Proposal 5 (per-round token delta in metrics): `python3 -m pytest -q scripts/cc_utils/test_closer.py` and a new test that a resumed row records its delta
  6. `cd ~/.claude && python3 scripts/cc_utils/closer.py evalguard --base e63906c2 --allow "<the owner's D93 words>"`  (ok, with `sections_changed` and `anchors_lost` empty and only `closer.py` and `test_closer.py` among the evaluator files: proposal 5 must change the kernel, so the kernel's own rule applies — an evaluator change passes only with the user's words; D93 correction)
  7. narrated: a fresh reviewer confirms each change stays inside its proposal's "must not touch" line.

## Run 7 — 2.2.1: the run-4 cosmetic follow-ups (D94, D95)

Added after the close of run 6 (2026-10-18, conductor-5) on the owner's word ("clean uo the branches. then /orchestrate the run-4 items."; D95). Starting commit: `main` eeb622c3, on a new branch `2.2.x`. Conventions as runs 3–6. Order: `polish-2.2.1` and `controls-autohide` (added by the owner during the run, D96; concurrent, disjoint Outputs), then `release-2.2.1`; the branch is pushed; no pull request, merge or tag unless the owner asks (D13, D79).

### 43. `polish-2.2.1` — Panel margins, hint contrast, no ghosts in wide blurred bands, two position workers

- **Goal:** The four cosmetic follow-ups carried from run 4 are fixed: the info panel keeps clear of the screen's top and bottom edge, the position hint stays readable over lit marquee bulbs, a wide blurred gap band shows no copy of the poster's inner detail, and the position spec no longer flakes under memory pressure by default.
- **Requirements:** R-FILL-1, R-FILL-3 · **Rulings:** D85, D86, D89, D94, D95
- **Mode:** afk · **Tags:** ui · **Blocked by:** none
- **Output:** `js/fill.js`, `js/layout.js`, `js/display.js`, `css/app.css`, `tests/fill.test.js`, `tests/layout.test.js`, `tests/e2e/fill.spec.mjs`, `tests/e2e/gap-fill.spec.mjs`, `tests/e2e/position.spec.mjs`, `docs/spec.md`
- **Acceptance criteria:**
  1. `node --test tests/fill.test.js tests/layout.test.js`  (unit cases: the info panel's box keeps a top and a bottom margin equal to its left gap, 4 % of the screen height, at 1920×1080, 2560×1080 and rotation 90; whatever function the blur fix changes is pinned with cases at a wide and a narrow band)
  2. `node tests/e2e/run.mjs fill`  (a new case: with a synopsis long enough to overflow, the title's top and the panel text's bottom are at least 4 % of the screen height from the screen's edges, at 1920×1080 and 2560×1080)
  3. `node tests/e2e/run.mjs gap-fill`  (a new case named "no ghost": blur, posterScale 80, offsets (0,0), (10,0), (0,10); in each band, every on-screen sample at least 24 px from the poster edge differs from the band's sample next to that edge by no more than the case's stated tolerance per channel, so the mock poster's year and ring do not reappear in the band; the existing cases stay green)
  4. `E2E_POSITION_WORKERS= node tests/e2e/run.mjs position && grep -q "E2E_POSITION_WORKERS || 2" tests/e2e/position.spec.mjs`  (default two workers, the variable still overrides; a new case: in the translucent "over" dock the hint's text colour, composited over the bar's background on pure white, has a WCAG contrast of at least 4.5:1, and the bar's background alpha stays below 1)
  5. `grep '^\*\*R-FILL-1' docs/spec.md | grep -qi 'margin' && grep '^\*\*R-FILL-3' docs/spec.md | grep -qiE 'ghost|inner detail' && grep -q '4\.5:1' docs/spec.md`  (R-FILL-1 states the panel's top and bottom margin; R-FILL-3 states that a wide band shows no copy of the poster's inner detail; the position section states the hint's 4.5:1 contrast in the "over" dock)
  6. `npm test && node tests/e2e/run.mjs fill gap-fill position pixel-shift && node scripts/check-precache.mjs`
  7. `test -z "$(git status --porcelain --untracked-files=all | awk '{print $2}' | grep -v '^\.orchestrator/' | grep -vxE '(js/fill.js|js/layout.js|js/display.js|css/app.css|tests/fill.test.js|tests/layout.test.js|tests/e2e/fill.spec.mjs|tests/e2e/gap-fill.spec.mjs|tests/e2e/position.spec.mjs|docs/spec.md)')"`
  8. narrated: the anchored review and a UX walk (the panel at 1920×1080 and 2560×1080 with a long synopsis; the gap fill at posterScale 80 with blur and matte; the position bar's "over" dock on the marquee frame at a near-square screen) APPROVE on disk.
- **Notes/hazards:**
  - D89 stands: the blurred copy continues the poster's edges, both fills keep the 0.25 cap, no CSS blur filter, the matte is unchanged. The fix removes the inner-detail ghost; it does not replace the blur with the matte.
  - D86 item 4 stands: the "over" dock stays translucent and takes input only on Done; the bar never overlaps the poster box at any point of the orbit.
  - D85 stands: the panel hides below 8 title-size em; a margin that narrows the box must not change which screens show the panel (4:3 and 5:4 still show none, 16:9 and wider still show it).
  - No new setting. VERSION stays 2.2.0 in this phase.

### 44. `release-2.2.1` — The version and the docs say 2.2.1

- **Goal:** `VERSION` is 2.2.1 everywhere it appears, the Roadmap moves the fixed items out of "Carried from 2.2" into a "Done in 2.2.1" section, and the README status line names 2.2.1 on branch `2.2.x`.
- **Rulings:** D13, D79, D95, D96 · **Mode:** afk · **Tags:** docs · **Blocked by:** `polish-2.2.1`, `controls-autohide`
- **Output:** `sw.js`, `js/main.js`, `package.json`, `package-lock.json`, `Roadmap.md`, `README.md`
- **Acceptance criteria:**
  1. `grep -q "VERSION = '2.2.1'" sw.js && grep -q "VERSION = '2.2.1'" js/main.js && test "$(grep -c '"version": "2.2.1"' package.json package-lock.json | awk -F: '{s+=$2} END{print s}')" = 3`
  2. `npm run test:e2e -- release`
  3. `grep -qE '^## .*Done in 2\.2\.1' Roadmap.md && ! grep -q 'no top or bottom margin of its own' Roadmap.md && ! grep -q 'lit marquee bulbs' <(sed -n '/Carried from 2.2/,$p' Roadmap.md) && ! grep -q 'Faint ghosts' <(sed -n '/Carried from 2.2/,$p' Roadmap.md)`
  4. `grep -q '2.2.1' README.md && grep -q '2.2.x' README.md`
  5. `npm test && npm run test:e2e && node scripts/check-precache.mjs`  (once, by the conductor, after the memory gate)
  6. `test -z "$(git status --porcelain --untracked-files=all | awk '{print $2}' | grep -v '^\.orchestrator/' | grep -vxE '(sw.js|js/main.js|package.json|package-lock.json|Roadmap.md|README.md)')"`
  7. narrated: keep-docs-current over `eeb622c3..HEAD` inside the phase; the anchored documentation review APPROVE on disk.
- **Notes/hazards:**
  - The "What's new in 2.2" notice and its marker `'2.2'` are not changed: 2.2.1 adds nothing to announce (WHATS_NEW_VERSION stays `'2.2'`).
  - No tag, no GitHub release, no pull request (D13, D79). Nothing has run on a Raspberry Pi; only 2.1.0 was checked against a real Plex server.

### 45. `controls-autohide` — The controls hide again after Settings closes

- **Goal:** The display's controls go away on their own again after Settings (or any other dialog opened from them) is closed, as they do before Settings is opened.
- **Rulings:** D96 · **Mode:** afk · **Tags:** ui · **Blocked by:** none (added during run 7; concurrent with `polish-2.2.1`, disjoint Output)
- **Output:** `js/main.js`, `tests/e2e/touch-controls.spec.mjs`
- **Acceptance criteria:**
  1. `node tests/e2e/run.mjs touch-controls`  (new cases: a mouse opens Settings from the controls and closes it by Cancel, by Esc and by Save; with no further input the controls hide and `body.idle` returns within 3.5 s plus a margin; a pointer move then shows them and they hide again; the same after Diagnostics and the shortcuts overlay; a touch opening and closing Settings; a mouse click on another control (Pause) — the controls still hide; and a keyboard user who Tabs into the controls keeps them shown while the focus ring is in them)
  2. `npm test && node tests/e2e/run.mjs touch-controls kiosk settings-sheet status ui-rotation sleep`  (kiosk mode, the status pill and the first-tap rule R-CTRL-2 unchanged)
  3. `test -z "$(git status --porcelain --untracked-files=all | awk '{print $2}' | grep -v '^\.orchestrator/' | grep -vxE '(js/main.js|tests/e2e/touch-controls.spec.mjs)')"`
  4. narrated: the anchored review and a UX walk (mouse, touch and keyboard, at 1920×1080 and a phone) APPROVE on disk.
- **Notes/hazards:**
  - Probe (`controls-autohide--probe-r1b.out`): after Settings closes by Cancel, Esc or Save, focus is back on the Settings control button (`<button data-action="settings">`), `#controls:focus-within` is true, and the controls stay visible with `body.idle` absent 6 s later and 6 s after a mouse move. `wake()` (js/main.js:741–747) re-arms itself while `#controls` matches `:hover, :focus-within`.
  - A closing dialog returns focus to the button that opened it; that is the browser's behaviour and keeps keyboard users in place — the fix must not move a keyboard user's focus elsewhere or drop the keyboard rule.
  - Kiosk mode (`revealControls`, `applyKiosk`), R-CTRL-2's first-tap rule and the status pill (body.idle) are unchanged.

## Run 8 — 2.3: rating schedule, poster selection, weighting and no repeats, viewer profiles (D101)

Added on the owner's word (2026-10-31, verbatim: "write the run 8 plan and orchestrate it as 2.3"; D101). Starting commit: `main` 22c11fa3, on a new branch `2.3`. Conventions as runs 3–7, with one change: convention 10 (settings keys added once) does not hold in this run — each feature phase adds its own keys to `js/settings.js`, and that is why those phases run one after another (D101 ruling 3). Order: `mock-selection-data` and `rating-schedule` (concurrent, disjoint Outputs), then `poster-selection`, then `weighting-no-repeats`, then `viewer-profiles`, then `release-2.3.0`. The branch is pushed; no pull request, merge or tag unless the owner asks (D13, D79). Tested against the mock Plex server only; every Plex parameter the mock cannot prove is marked (verify) and carried into `docs/validation/real-server-extended.md` (convention 9).

### 46. `mock-selection-data` — The mock Plex server has what selection and weighting need

- **Goal:** The mock Plex server can serve every request the run's features make: more than one movie library, genres, collections, a smart collection, a playlist, audience ratings and watch history, so the later phases test against data, not assumptions.
- **Rulings:** D101 · **Mode:** afk · **Tags:** none (test tooling) · **Blocked by:** none
- **Output:** `scripts/mock-plex.mjs`, `tests/mock-plex.test.js`
- **Acceptance criteria:**
  1. `test -f tests/mock-plex.test.js && node --test tests/mock-plex.test.js`  (cases against a started mock on a free port: `/library/sections` lists `1 Movies` and `2 Music` first, as today, then a third movie library `3 Kids Movies` with at least 4 titles; every movie in both movie libraries carries genre tags (`Genre` array of `{tag}`), `audienceRating`, `viewCount`, `lastViewedAt` for the watched ones, and `originallyAvailableAt`; `/library/sections/<id>/genre` lists that library's genres; `/library/sections/<id>/all?genre=<id or tag>` returns only titles of that genre; `/library/sections/<id>/collections` lists one regular collection and one smart collection (`smart="1"`), and `/library/collections/<id>/children` returns their items; `/playlists?playlistType=video` lists one playlist and `/playlists/<id>/items` returns its items; `POST /__mock/watch?ratingKey=<k>&viewCount=<n>` sets watch state; `X-Plex-Container-Size=0` still answers `totalSize` per library)
  2. `node tests/e2e/run.mjs content-rating cache-first first-run settings-sheet smoke metadata now-playing status`  (library 1 keeps exactly its 8 titles, their keys, ratings and order, so every existing count holds)
  3. `test -z "$(git status --porcelain --untracked-files=all | awk '{print $2}' | grep -v '^\.orchestrator/' | grep -vxE '(scripts/mock-plex.mjs|tests/mock-plex.test.js)')"`
  4. narrated: the anchored review APPROVE on disk, and the request and reply shapes match the Plex API as documented (a research note on the shapes is in the brief; the shapes the mock invents are named as (verify) in the review).
- **Notes/hazards:**
  - Library 1's eight titles are the fixture of about 30 existing specs: append, never reorder or re-rate.
  - New mock data never carries a real token or real title metadata; every title is invented.

### 47. `rating-schedule` — Time slots, each with its own household limit

- **Goal:** A household can set time slots, each with its own content-rating limit (for example G from 06:00, PG-13 from 15:00, no limit from 22:00), and the display holds every poster — random, cached and now playing — to the slot in force, failing closed.
- **Requirements:** R-FILT-1 (extended), new R-FILT-2 · **Rulings:** D5, D37, D59, D101 · **Mode:** afk · **Tags:** ui, risk:high · **Blocked by:** none
- **Output:** `js/limit-schedule.js` (new), `js/settings.js`, `js/settings-ui.js`, `index.html`, `css/app.css`, `js/engine.js`, `js/main.js`, `sw.js`, `tests/limit-schedule.test.js`, `tests/settings.test.js`, `tests/engine.test.js`, `tests/e2e/rating-schedule.spec.mjs`, `docs/spec.md`
- **Acceptance criteria:**
  1. `test -f tests/limit-schedule.test.js && node --test tests/limit-schedule.test.js tests/settings.test.js tests/engine.test.js tests/schedule.test.js`  (unit cases for one function that returns the limit in force for a settings object and a date: no slots → `maxContentRating` as today; slots → on each day, the latest start at or before the time among the slots that apply that day; before a day's first applicable slot, the slot in force at the end of the previous day carries over when it also applies today (a slot runs until the next one starts); otherwise the latest-starting of the previous day's slots that also apply today carries over (the stricter of two at the same start) but never looser than the base limit, and when there is none the base limit applies; in the repeated hour of a fall-back clock change a slot that has started does not stop applying; optional weekday sets; an implausible clock (`isPlausibleClock` false) → the strictest of every slot and the base limit; the sanitiser turns a slot with an unknown limit into the strictest value, and a schedule with any slot whose time is unreadable reads as the strictest limit all day; "no limit" is a valid slot value and is the least strict; at most 8 slots, and a schedule with more than 8 reads as the strictest limit all day)
  2. `test -f tests/e2e/rating-schedule.spec.mjs && node tests/e2e/run.mjs rating-schedule`  (fake clock; slots G 06:00, PG-13 15:00, none 22:00: at 07:00 30 picks show only G titles; the clock run from 21:59 across 22:00 lets an R title appear without a reload; the clock run from 05:59 across 06:00 with an R poster on screen takes it off within 2 s and the next drawn poster is G; offline (mock down) at a G slot, no cached poster above G is ever drawn; now playing an R title at a G slot is hidden when `limitNowPlaying` is on; the clock at 1970 → only G titles; the slot editor adds, edits and removes slots, Save persists them, Cancel restores them, and slots are never live-previewed; Save is refused, with a message, while a slot's time is empty or unreadable; a weekend-only slot does not apply on a Monday (the base limit does); the editor shows the limit in force now and until when; a slot boundary replaces the poster on screen only when it is no longer allowed (a paused display keeps an allowed poster); the editor fits at 1920×1080, a phone and rotation 90)
  3. `npm test && node tests/e2e/run.mjs rating-schedule content-rating settings-sheet preset now-playing sleep kiosk`
  4. `grep -q '^\*\*R-FILT-2' docs/spec.md && grep '^\*\*R-FILT-2' docs/spec.md | grep -qi 'slot'`
  5. `test -z "$(git status --porcelain --untracked-files=all | awk '{print $2}' | grep -v '^\.orchestrator/' | grep -vxE '(js/limit-schedule.js|js/settings.js|js/settings-ui.js|index.html|css/app.css|js/engine.js|js/main.js|sw.js|tests/limit-schedule.test.js|tests/settings.test.js|tests/engine.test.js|tests/e2e/rating-schedule.spec.mjs|docs/spec.md)')"`
  6. narrated: the anchored review, an independent cold review (risk:high) and a UX walk (the slot editor in Settings > Household at 1920×1080, a phone and rotation 90; a slot change on screen) APPROVE on disk.
- **Notes/hazards:**
  - Every reader of `maxContentRating` reads the limit in force instead: the engine (pool request, pool key, `permitted`), `allowedOnScreen`, the offline fallback and the empty-card wording in `js/main.js`. A missed reader is a child-safety hole.
  - A slot change is clock-driven: nothing in the app today changes the limit without a Save. The change must reach the screen at the boundary (a timer to the next slot start, re-armed after sleep and clock jumps), and a stricter change takes the poster off at once as a Save does today (`blockPoster`).
  - Slots, like the limit, are applied on Save only and never live-previewed (the preview carve-out in `applySettings`).
  - The PIN gate on opening Settings is the gate on the schedule (D101 ruling 6); no per-field gate.
  - Unrated titles stay hidden in every slot that sets a limit (R-FILT-1).

### 48. `poster-selection` — Choose libraries, genres and ratings, or a collection or playlist

- **Goal:** The pool can be any chosen movie libraries, narrowed to chosen genres and chosen ratings, or a single Plex collection (smart or not) or playlist, with the household limit (or the slot in force) still the ceiling.
- **Requirements:** new R-SEL-1 · **Rulings:** D5, D60, D63, D101 · **Mode:** afk · **Tags:** ui, risk:high · **Blocked by:** `mock-selection-data`, `rating-schedule` (shared Output files)
- **Output:** `js/selection.js` (new), `js/plex.js`, `js/engine.js`, `js/settings.js`, `js/settings-ui.js`, `index.html`, `css/app.css`, `js/main.js`, `js/poster-cache.js`, `sw.js`, `tests/selection.test.js`, `tests/plex.test.js`, `tests/engine.test.js`, `tests/settings.test.js`, `tests/poster-cache.test.js`, `tests/e2e/selection.spec.mjs`, `tests/e2e/settings-sheet.spec.mjs`, `tests/e2e/first-run.spec.mjs`, `docs/spec.md`, `docs/validation/real-server-extended.md`
- **Acceptance criteria:**
  1. `test -f tests/selection.test.js && node --test tests/selection.test.js tests/plex.test.js tests/engine.test.js tests/settings.test.js tests/poster-cache.test.js`  (unit cases: the requests built for one library, two libraries, a genre set, a rating set, a collection and a playlist; a two-library pool samples each library in proportion to its title count; a rating set is intersected with the limit in force and can never add an unrated or above-limit value; settings saved before 2.3 with only `libraryKey` load as that one library and nothing else changes; a cached entry without the new fields is never chosen while a narrowing selection is set)
  2. `test -f tests/e2e/selection.spec.mjs && node tests/e2e/run.mjs selection`  (against the mock: Movies + Kids Movies chosen → 200 picks draw from both within ±10 percentage points of their title shares; a genre chosen → only titles of that genre; ratings G and PG chosen under a PG-13 limit → only G and PG; the smart collection as the source → only its items; the playlist as the source → only its items; stored 2.2 settings (only `libraryKey: '1'`) → the same eight-title pool as before; offline with a selection → no cached poster outside it; a selection that matches nothing → the empty card names the selection; Settings lists the movie libraries as checkboxes with counts, loads the genres from the server, and offers only ratings at or under the limit)
  3. `npm test && node tests/e2e/run.mjs selection rating-schedule content-rating settings-sheet first-run cache-first preset smoke`
  4. `grep -q '^\*\*R-SEL-1' docs/spec.md && grep -qi 'genre' docs/validation/real-server-extended.md && grep -qi 'collection' docs/validation/real-server-extended.md`
  5. `test -z "$(git status --porcelain --untracked-files=all | awk '{print $2}' | grep -v '^\.orchestrator/' | grep -vxE '(js/selection.js|js/plex.js|js/engine.js|js/settings.js|js/settings-ui.js|index.html|css/app.css|js/main.js|js/poster-cache.js|sw.js|tests/selection.test.js|tests/plex.test.js|tests/engine.test.js|tests/settings.test.js|tests/poster-cache.test.js|tests/e2e/selection.spec.mjs|tests/e2e/settings-sheet.spec.mjs|tests/e2e/first-run.spec.mjs|docs/spec.md|docs/validation/real-server-extended.md)')"`
  6. narrated: the anchored review, an independent cold review (risk:high) and a UX walk (the selection controls in Settings at 1920×1080, a phone and rotation 90; a library with many genres) APPROVE on disk.
- **Notes/hazards:**
  - The limit (or the slot in force) is a ceiling and always wins (D5): a selection narrows the pool and never widens it.
  - The Plex `genre` filter, its multi-value form and the collection and playlist endpoints are (verify) items (convention 9). The client filters on the reply as well, so a server that ignores a parameter cannot widen the pool.
  - Step 2 of the Roadmap's poster selection (the in-app rule builder) and multiple servers are out of scope (D101 ruling 2).
  - The offline cache gains the fields a selection needs; an old entry without them fails closed under a narrowing selection.

### 49. `weighting-no-repeats` — Favour unwatched or well-rated titles, and keep a no-repeat window

- **Goal:** The pool can lean toward unwatched or highly rated titles, and a title once shown stays away for a chosen number of days, remembered across reloads.
- **Requirements:** new R-SEL-2 · **Rulings:** D64, D101, D112, D113 · **Mode:** afk · **Tags:** ui · **Blocked by:** `poster-selection`
- **Output:** `js/weighting.js` (new), `js/engine.js`, `js/plex.js`, `js/settings.js`, `js/settings-ui.js`, `js/selection.js`, `index.html`, `sw.js`, `tests/weighting.test.js`, `tests/selection.test.js`, `tests/engine.test.js`, `tests/plex.test.js`, `tests/settings.test.js`, `tests/e2e/weighting.spec.mjs`, `tests/e2e/selection.spec.mjs`, `docs/spec.md`
- **Acceptance criteria:**
  1. `test -f tests/weighting.test.js && node --test tests/weighting.test.js tests/selection.test.js tests/engine.test.js tests/plex.test.js tests/settings.test.js`  (unit cases with a seeded random: weighting off → picks as today; "unwatched first" → over 2,000 picks an unwatched title is drawn at least twice as often as a watched one; "highest rated first" → draw frequency rises with `audienceRating` (or `rating` when absent); the no-repeat window keeps a shown title out for N days across a simulated reload, falls back to the least recently shown title when every title is inside the window, and prunes entries older than the window; the history store survives a corrupt value by starting empty)
  2. `test -f tests/e2e/weighting.spec.mjs && node tests/e2e/run.mjs weighting`  (fake clock: no-repeat 3 days with the eight-title pool → the first eight draws are eight different titles, a reload keeps the window, and after 3 days the titles return; "unwatched first" with four of the eight titles marked watched in the mock, `unwatchedOnly` off, the window 0 and a seeded random → at least 36 of 60 draws are unwatched (D113); defaults (weighting off, window 0) → behaviour as before)
  3. `npm test && node tests/e2e/run.mjs weighting selection rating-schedule content-rating cache-first settings-sheet`
  4. `grep -q '^\*\*R-SEL-2' docs/spec.md`
  5. `test -z "$(git status --porcelain --untracked-files=all | awk '{print $2}' | grep -v '^\.orchestrator/' | grep -vxE '(js/weighting.js|js/engine.js|js/plex.js|js/settings.js|js/settings-ui.js|js/selection.js|index.html|sw.js|tests/weighting.test.js|tests/selection.test.js|tests/engine.test.js|tests/plex.test.js|tests/settings.test.js|tests/e2e/weighting.spec.mjs|tests/e2e/selection.spec.mjs|docs/spec.md)')"`
  6. narrated: the anchored review and a UX walk (the two controls in Settings) APPROVE on disk.
- **Notes/hazards:**
  - Defaults change nothing on upgrade: weighting off, window 0 days (D101 ruling 5). The existing in-memory history of 10 stays.
  - Weighting never lets in a title the limit or the selection excludes; it reorders chances inside the permitted pool only.
  - D112 adds three poster-selection items, each with its own test: a failed library beside an empty one reports a connection problem, every ticked library with titles gets at least one pool slot, and Save keeps genre ticks under a collection or playlist.

### 50. `viewer-profiles` — Named bundles the schedule can switch

- **Goal:** A household can save named profiles (for example Kids, Teens, Adults), each a bundle of a household limit, the now-playing rule, a poster selection, weighting and a frame, and a schedule slot can name a profile instead of a bare limit.
- **Requirements:** new R-PROF-1 · **Rulings:** D5, D64, D101, D117, D118 · **Mode:** afk · **Tags:** ui, risk:high · **Blocked by:** `rating-schedule`, `poster-selection`, `weighting-no-repeats`
- **Output:** `js/profiles.js` (new), `js/limit-schedule.js`, `js/settings.js`, `js/settings-ui.js`, `index.html`, `css/app.css`, `js/engine.js`, `js/main.js`, `js/weighting.js`, `sw.js`, `tests/profiles.test.js`, `tests/limit-schedule.test.js`, `tests/settings.test.js`, `tests/engine.test.js`, `tests/weighting.test.js`, `tests/e2e/profiles.spec.mjs`, `tests/e2e/rating-schedule.spec.mjs`, `tests/e2e/weighting.spec.mjs`, `docs/spec.md`
- **Acceptance criteria:**
  1. `test -f tests/profiles.test.js && node --test tests/profiles.test.js tests/limit-schedule.test.js tests/settings.test.js tests/engine.test.js tests/weighting.test.js`  (unit cases: settings with no profiles resolve exactly as before; a slot naming a profile yields that profile's limit, selection, weighting and frame; a slot naming a missing profile, or an implausible clock, yields the strictest limit among all profiles, slots and the base limit (fail closed); export and import carry profiles and never PIN material; at most 6 profiles)
  2. `test -f tests/e2e/profiles.spec.mjs && node tests/e2e/run.mjs profiles`  (fake clock; Kids (G, Kids Movies, marquee frame) from 06:00 and Adults (no limit, Movies, plain frame) from 21:00: at 07:00 only Kids Movies titles rated G and the Kids frame; across 21:00 the Adults bundle applies without a reload; across 06:00 an Adults-only poster on screen leaves within 2 s; the profile editor creates, renames and deletes profiles, Save persists, Cancel restores, nothing is live-previewed; an upgrade with no profiles changes nothing)
  3. `npm test && node tests/e2e/run.mjs profiles weighting selection rating-schedule content-rating settings-sheet preset`
  4. `grep -q '^\*\*R-PROF-1' docs/spec.md`
  5. `test -z "$(git status --porcelain --untracked-files=all | awk '{print $2}' | grep -v '^\.orchestrator/' | grep -vxE '(js/profiles.js|js/limit-schedule.js|js/settings.js|js/settings-ui.js|index.html|css/app.css|js/engine.js|js/main.js|js/weighting.js|sw.js|tests/profiles.test.js|tests/limit-schedule.test.js|tests/settings.test.js|tests/engine.test.js|tests/weighting.test.js|tests/e2e/profiles.spec.mjs|tests/e2e/rating-schedule.spec.mjs|tests/e2e/weighting.spec.mjs|docs/spec.md)')"`
  6. narrated: the anchored review, an independent cold review (risk:high) and a UX walk (the profile editor and the slot's profile choice at 1920×1080, a phone and rotation 90) APPROVE on disk.
- **Notes/hazards:**
  - A profile's limit is still a ceiling (D5); changing any profile is behind the Settings PIN gate.
  - Music and captions are not in a profile: neither feature exists yet (D101 ruling 4). A profile that follows the Plex Home user now playing is out of scope (D101 ruling 4).

### 51. `release-2.3.0` — Version 2.3.0, its upgrade notice and the docs

- **Goal:** `VERSION` is 2.3.0, a configured display shows a one-time "What's new in 2.3" notice, and the README, Roadmap and spec describe what 2.3 shipped, with the Roadmap's later releases renumbered.
- **Requirements:** new R-UPG-3 (supersedes R-UPG-2) · **Rulings:** D13, D79, D93, D101 · **Mode:** afk · **Tags:** docs, ui · **Blocked by:** `viewer-profiles`
- **Output:** `sw.js`, `js/main.js`, `package.json`, `package-lock.json`, `tests/e2e/preset.spec.mjs`, `tests/e2e/smoke.spec.mjs`, `tests/e2e/lib.mjs`, `Roadmap.md`, `README.md`, `docs/spec.md`, and (D124) `index.html` and `js/settings-ui.js` for the Household section only, and (D125) `tests/e2e/metadata.spec.mjs` and the two one-second timers in `js/main.js` and `js/settings-ui.js`, and (D126) `css/app.css` (one declaration), `tests/e2e/rating-schedule.spec.mjs` (one case) and a hint line in `index.html`
- **Acceptance criteria:**
  1. `grep -q "VERSION = '2.3.0'" sw.js && grep -q "VERSION = '2.3.0'" js/main.js && test "$(grep -c '"version": "2.3.0"' package.json package-lock.json | awk -F: '{s+=$2} END{print s}')" = 3`
  2. `node tests/e2e/run.mjs release preset smoke`  (the notice: marker `'2.3'`; a configured display upgraded from 2.2 shows "What's new in 2.3" once with an Open settings action that opens Settings at Household; a fresh install shows nothing but gets the marker; the harness seeds `'2.3'`)
  3. `grep -qE '^## .*Done in 2\.3' Roadmap.md && grep -qE '^[0-9]+\. \*\*2\.4:\*\* the source-adapter' Roadmap.md && grep -qE '^[0-9]+\. \*\*2\.5:\*\* the no-server mode' Roadmap.md && grep -qi 'rating schedule' README.md && grep -q '^\*\*R-UPG-3' docs/spec.md`
  4. `npm test && npm run test:e2e && node scripts/check-precache.mjs`  (once, by the conductor, after the memory gate)
  5. `test -z "$(git status --porcelain --untracked-files=all | awk '{print $2}' | grep -v '^\.orchestrator/' | grep -vxE '(sw.js|js/main.js|package.json|package-lock.json|tests/e2e/preset.spec.mjs|tests/e2e/smoke.spec.mjs|tests/e2e/lib.mjs|Roadmap.md|README.md|docs/spec.md|index.html|js/settings-ui.js|tests/e2e/metadata.spec.mjs|css/app.css|tests/e2e/rating-schedule.spec.mjs)')"`  (D124 adds `index.html` and `js/settings-ui.js`; D125 adds `tests/e2e/metadata.spec.mjs`; D126 adds `css/app.css` and `tests/e2e/rating-schedule.spec.mjs`)
  6. narrated: keep-docs-current over `22c11fa3..HEAD` inside the phase; the anchored documentation review and a UX walk of the notice APPROVE on disk.
- **Notes/hazards:**
  - The Roadmap renumbers (D101 ruling 1): the source adapters become 2.4, the no-server TMDB mode 2.5, and 3.0 stays.
  - No tag, no GitHub release, no pull request (D13, D79). Mock-tested only; nothing on a Raspberry Pi.

### Run 8 graph, tags and ports

| Phase | Blocked by | Tags | Builder ports |
|---|---|---|---|
| `mock-selection-data` | — | — | 18480/18801 |
| `rating-schedule` | — | ui, risk:high | 18580/18901 |
| `poster-selection` | `mock-selection-data`, `rating-schedule` | ui, risk:high | 18480/18801 |
| `weighting-no-repeats` | `poster-selection` | ui | 18480/18801 |
| `viewer-profiles` | `rating-schedule`, `poster-selection`, `weighting-no-repeats` | ui, risk:high | 18480/18801 |
| `release-2.3.0` | `viewer-profiles` | docs, ui | 18480/18801 |

Reviewers use 18680/19001 and 18780/19101. `mock-selection-data` and `rating-schedule` are the only concurrent pair (disjoint Outputs).

## Run 9 — 2.4: the source adapters, with Jellyfin and Emby (D134)

Drafted on the owner's word (2026-11-02, verbatim: "draft the run-9 plan for 2.4"); the policy answers are D134 ("1. b 2. a 3. a 4. a 5. b 6. a"). Every question during execution is answered "defaults" (D134 ruling 7, D44). Starting commit: `main` 9eeb995f, on a new branch `2.4`. Conventions as runs 3–8, with convention 10 set aside as in run 8 (each phase adds its own settings keys, so the phases that share `js/settings.js` run one after another). Order: `carried-tidy-ups` and `mock-jellyfin` (concurrent, disjoint Outputs), then `source-adapters`, then `jellyfin-source`, then `emby-source`, then `release-2.4.0`. The branch is pushed; no pull request, merge or tag unless the owner asks (D13, D79). Tested against the mock servers only (D134 ruling 4); every Jellyfin or Emby request the mock cannot prove is marked (verify) and carried into `docs/validation/real-server-extended.md` (convention 9).

Facts this section stands on (invocation probes, `.orchestrator/artifacts/research--jellyfin-api-r1.md` and `research--jellyfin-cors-r1b.md`): a stock Jellyfin server answers cross-origin requests from any origin with any header (`CorsHosts` defaults to `["*"]`), so the browser talks to it directly as it does to Plex; Quick Connect (a 6-digit code, 10 minutes, on by default) is the keyboard-free sign-in; `GET /Sessions` needs no admin rights; `OfficialRating` is a plain string (`PG-13`, `TV-MA`, `15`) with no country prefix.

### 52. `carried-tidy-ups` — The six items carried from 2.1.1 and the one carried from 2.3

- **Goal:** The engineering backlog's "Carried from 2.1.1" and "Carried from 2.3" lists are empty: each item is fixed or its comment corrected, with a test where behaviour changes.
- **Rulings:** D79, D122, D123, D134 · **Mode:** afk · **Tags:** ui · **Blocked by:** none
- **Output:** `js/helper.js`, `js/tv-power.js`, `js/engine.js`, `js/main.js` (the rating re-check only), `js/sleep.js` (comment), `js/settings-ui.js` (the Done and Discard preview only), `tests/helper.test.js`, `tests/tv-power.test.js`, `tests/engine.test.js`, `tests/e2e/content-rating.spec.mjs` (comments), `tests/e2e/helper.spec.mjs`, `tests/e2e/profiles.spec.mjs`
- **Acceptance criteria:**
  1. `node --test tests/helper.test.js tests/tv-power.test.js tests/engine.test.js`  (cases: one failed helper read after a good one keeps `helper.available` true, and two in a row clear it; a sleep and a wake again inside one TV wake window leave `tvWaking` true until the second window ends; after a pool failure the rating re-check sends no further batch; `tests/tv-power.test.js` restores `requestAnimationFrame` after each case; D135 1–4 add: fail, good, fail keeps `available` true, fail, fail, good, fail keeps it true, and good, fail, fail clears it; `tvWaking` is still true just after the first window's end; the next pool load after the failed one re-checks again; the restore runs in a hook that also runs on failure and deletes the global when it was absent)
  2. `test -f tests/e2e/content-rating.spec.mjs && ! grep -n 'refreshRating' tests/e2e/content-rating.spec.mjs && ! grep -nE 'const TV_WAKE_MS = [0-9]+; // js/main.js' tests/e2e/helper.spec.mjs`
  3. `node tests/e2e/run.mjs profiles`  (a new case, D134 ruling 5, superseding D123 1 and the "Done and Discard send one preview" sentence of D122 4: while a profile is open, a household control that does not preview live (the builder names it in the case) is changed, then Done, then Discard of another profile: the display shows neither change before Save, a Save applies it, and a whole-sheet Cancel restores it; the live controls still preview as D122 4 rules; the case fails when Done's preview is restored as in 2.3.1; D135 5 fixes the sequence: an edit in A, X changed, Done; an edit in B, Discard; checked after a named settle point; Save applies X; a second run ended by a whole-sheet Cancel leaves the display and the stored X as before; Done and Discard send no preview, and the case also fails when Discard's preview is restored)
  4. `npm test && node tests/e2e/run.mjs helper content-rating sleep status profiles settings-sheet`
  5. `test -z "$(git status --porcelain --untracked-files=all | awk '{print $2}' | grep -v '^\.orchestrator/' | grep -vxE '(js/helper.js|js/tv-power.js|js/engine.js|js/main.js|js/sleep.js|js/settings-ui.js|tests/helper.test.js|tests/tv-power.test.js|tests/engine.test.js|tests/e2e/content-rating.spec.mjs|tests/e2e/helper.spec.mjs|tests/e2e/profiles.spec.mjs)')"`
  6. narrated: the anchored review and a UX walk (a profile opened, a household control changed, Done, Discard, Save, Cancel) APPROVE on disk.
- **Notes/hazards:** the helper's `available` feeds the TV power-on decision at wake; "two failures in a row" is the rule, and a helper that never answered stays unavailable. No limit, selection or pin value is previewed, before or after the change (D120 1, D5).

### 53. `mock-jellyfin` — A mock Jellyfin server beside the mock Plex server

- **Goal:** `npm run demo` and the e2e harness can start a fake Jellyfin server with the data the Jellyfin source needs, so `jellyfin-source` is tested against data, not assumptions.
- **Rulings:** D134 · **Mode:** afk · **Tags:** none (test tooling) · **Blocked by:** none
- **Output:** `scripts/mock-jellyfin.mjs` (new), `tests/mock-jellyfin.test.js` (new), `scripts/serve.mjs` (the `--mock` branch only), `tests/e2e/lib.mjs` (expose the mock Jellyfin port), `package.json` (the `demo` script only)
- **Acceptance criteria:**
  1. `test -f tests/mock-jellyfin.test.js && node --test tests/mock-jellyfin.test.js`  (against a mock started on a free port: `GET /System/Info/Public` answers without a token with `ServerName` and `Id`; Quick Connect `GET /QuickConnect/Enabled`, `POST /QuickConnect/Initiate` → `{Code, Secret}`, `GET /QuickConnect/Connect?secret=` reports `Authenticated` false until `POST /__mock/quickconnect-approve`, then `POST /Users/AuthenticateWithQuickConnect` → `{AccessToken, User:{Id}}`; `POST /Users/AuthenticateByName` with the mock's user and password; a request without a valid `Authorization: MediaBrowser … Token="…"` header or `api_key` gets 401; `/UserViews` lists two movie libraries (`CollectionType: "movies"`) and one music library; `/Items` honours `ParentId`, `IncludeItemTypes=Movie`, `Recursive`, `SortBy=Random`, `Limit`, `StartIndex`, `GenreIds`, `OfficialRatings` (pipe-separated), `Filters=IsUnplayed`, `Ids`, and answers `TotalRecordCount`; every movie carries `Id`, `Name`, `ProductionYear`, `OfficialRating` (at least one each of G, PG, PG-13, R, one `TV-MA`, one `15` and one unrated), `CommunityRating`, `Genres`, `GenreItems`, `RunTimeTicks`, `Overview`, `UserData.PlayCount`, `ImageTags.Primary`; `/Genres?ParentId=` lists genres; one BoxSet and one playlist with their items; `GET /Sessions` returns the session set by `POST /__mock/jellyfin-sessions` (a movie, or an episode with `SeriesId`); `/Items/{id}/Images/Primary` returns an image; every reply carries `Access-Control-Allow-Origin: *`)
  2. `node --test tests/mock-plex.test.js && node tests/e2e/run.mjs smoke first-run settings-sheet`  (the Plex mock and the harness behave as before)
  3. `test -z "$(git status --porcelain --untracked-files=all | awk '{print $2}' | grep -v '^\.orchestrator/' | grep -vxE '(scripts/mock-jellyfin.mjs|tests/mock-jellyfin.test.js|scripts/serve.mjs|tests/e2e/lib.mjs|package.json)')"`
  4. narrated: the anchored review APPROVE on disk, and the shapes match `research--jellyfin-api-r1.md`; each shape the mock invents is named as (verify) in the review.
- **Notes/hazards:** every title is invented; no real token or metadata. The mock listens on its own free port; the e2e harness passes it to specs as it does the Plex mock port.

### 54. `source-adapters` — Plex becomes the first source adapter, with no change in behaviour

- **Goal:** The engine, the display, Settings and the first-run card talk to a media server only through a source-adapter interface, Plex is its first adapter, and a Plex user sees and gets exactly what 2.3.1 gives them.
- **Requirements:** new R-SRC-1 · **Rulings:** D5, D51, D73, D134 · **Mode:** afk · **Tags:** architecture, risk:high · **Blocked by:** `carried-tidy-ups` (shared Output files)
- **Output:** `js/sources/index.js` (new), `js/sources/errors.js` (new, D139 2), `js/sources/plex.js` (moved from `js/plex.js`), `js/plex.js` (removed), `js/duration.js` (`formatRuntime`), `js/engine.js`, `js/display.js`, `js/fill.js`, `js/main.js`, `js/settings.js`, `js/settings-ui.js`, `js/sleep-control.js`, `js/ratings.js`, `js/selection.js`, `js/poster-cache.js`, `sw.js`, `js/tv-power.js` (the comment D137 1 names, only), `tests/plex.test.js`, `tests/sources.test.js` (new), `tests/fill.test.js`, `tests/engine.test.js`, `tests/settings.test.js`, `tests/poster-cache.test.js`, `docs/spec.md`
- **Acceptance criteria:**
  1. `test -f tests/sources.test.js && node --test tests/sources.test.js tests/plex.test.js tests/engine.test.js tests/settings.test.js tests/poster-cache.test.js tests/fill.test.js`  (cases: `createSource(settings)` returns the Plex adapter when `serverType` is absent or `'plex'` and refuses an unknown type with an error of kind `config`; the adapter object has exactly the methods the interface lists in `js/sources/index.js` (identity, libraries, libraryCount, sessions, pool, sourceItems, genres, collections, playlists, item, items, imageUrl, nowPlaying, label); a 2.3.1 settings object loads with `serverType: 'plex'` and is otherwise unchanged; a 2.3.1 poster index, pinned key and no-repeat history are read as Plex entries with no rewrite; an error from any adapter keeps the `kind` strings `network`, `timeout`, `auth`, `http`, `parse`)
  2. `test -f js/sources/plex.js && test ! -e js/plex.js && test -z "$(grep -lE "from '\./plex\.js'|from '\./sources/plex\.js'" js/*.js)"`  (nothing outside `js/sources/` imports an adapter directly)
  3. `npm test && npm run test:e2e && node scripts/check-precache.mjs`  (every existing spec passes; no spec's expected text, count or request shape changes — `git diff <the phase's starting commit> -- tests/e2e` is empty)
  4. `grep -q '^\*\*R-SRC-1' docs/spec.md`
  5. `test -z "$(git status --porcelain --untracked-files=all | awk '{print $2}' | grep -v '^\.orchestrator/' | grep -vxE '(js/sources/index.js|js/sources/errors.js|js/sources/plex.js|js/plex.js|js/duration.js|js/engine.js|js/display.js|js/fill.js|js/main.js|js/settings.js|js/settings-ui.js|js/sleep-control.js|js/ratings.js|js/selection.js|js/poster-cache.js|sw.js|js/tv-power.js|tests/plex.test.js|tests/sources.test.js|tests/fill.test.js|tests/engine.test.js|tests/settings.test.js|tests/poster-cache.test.js|docs/spec.md)')"`
  6. narrated: the anchored review, an independent cold review (risk:high), `/arch-review` of the interface in `js/sources/index.js`, and a UX walk (first run, Sign in with Plex, Settings > Plex connection, the empty card and the status pill: every word and screen as in 2.3.1) APPROVE on disk.
- **Notes/hazards:**
  - The child-safety path does not move: every poster from any adapter still passes `allows()` in the engine (D5). Server-side rating filters stay an optimisation, never the gate.
  - Words the user sees come from the adapter's `label` ("Plex" for Plex), so every 2.3.1 string is unchanged for a Plex user. plex.tv sign-in text stays inside the Plex adapter's sign-in flow.
  - The setting is `serverType`, not `source`: `source` already names the collection or playlist source (D107), and a poster's `source` already means now-playing, random, static or cache.
  - Identity: items keep their server ids; `serverType` scopes them. Bare keys stored by 2.3.1 read as Plex (D134 ruling 3).
  - `PlexError` becomes `SourceError` with the same `kind` values; the empty card's "Sign in again" fix asks the adapter for its sign-in flow.
  - `js/plex.js` leaves `SHELL` and `js/sources/*.js` join it, in the same commit (convention 5).

### 55. `jellyfin-source` — Show posters from a Jellyfin server

- **Goal:** A household with a Jellyfin server can sign in with a Quick Connect code (or a user name and password), choose movie libraries, genres, ratings, a collection or a playlist, and get the same display, now playing, limit, schedule, profiles and weighting as a Plex household, failing closed on any rating it cannot read.
- **Requirements:** new R-SRC-2 · **Rulings:** D5, D51, D73, D134 · **Mode:** afk · **Tags:** ui, risk:high · **Blocked by:** `source-adapters`, `mock-jellyfin`
- **Output:** `js/sources/jellyfin.js` (new), `js/sources/index.js`, `js/ratings.js`, `js/settings.js`, `js/settings-ui.js`, `index.html`, `css/app.css`, `js/main.js`, `sw.js`, `tests/jellyfin.test.js` (new), `tests/ratings.test.js`, `tests/settings.test.js`, `tests/sources.test.js`, `tests/e2e/jellyfin.spec.mjs` (new), `docs/spec.md`, `docs/validation/real-server-extended.md`
- **Acceptance criteria:**
  1. `test -f tests/jellyfin.test.js && node --test tests/jellyfin.test.js tests/ratings.test.js tests/settings.test.js tests/sources.test.js`  (cases against the mock: the requests built for one library, two libraries, a genre set, a rating set, a BoxSet and a playlist; the Authorization header carries `Client`, `Device`, `DeviceId`, `Version` and `Token`; a Jellyfin item maps to the poster shape the engine reads (title, year, rating, runtime from `RunTimeTicks`, summary, genres, `viewCount` from `UserData.PlayCount`, `audienceRating` from `CommunityRating`); an episode playing shows its series poster with the series' own rating (D73), and an episode whose series rating cannot be read is treated as unrated; ratings: `G`…`NC-17` and `TV-*` map as for Plex, any other value (`15`, `12A`, empty) is unknown and hidden under any limit (fail closed); the token is in `SECRET_KEYS` and never exported without the secrets option; D141 adds: `CustomRating` when not empty, else `OfficialRating` (one that tightens, one that relaxes); `NR`, `PG13`, `US-PG` and a lower-case value are unknown; a missing `serverType` loads as `'plex'` and is not a switch; the password is never stored)
  2. `test -f tests/e2e/jellyfin.spec.mjs && node tests/e2e/run.mjs jellyfin`  (against the mock: first run with Jellyfin chosen shows a Quick Connect code large and upright, approving it on the mock signs in and lists the movie libraries; user name and password also sign in; 30 picks under a PG limit show only G and PG titles and never the `15`, `TV-MA` or unrated titles; 30 picks under a PG-13 limit show only G, PG and PG-13 titles (D141 11); an upgrade from 2.3.1 keeps the poster cache, pin and history (D141 2); a genre, a BoxSet and a playlist each narrow the pool; now playing a movie and an episode; a rating-schedule slot and a profile apply to Jellyfin posters as to Plex; switching from Plex to Jellyfin and back clears the poster cache, pin and no-repeat history (D134 ruling 3); the mock down → offline cache within the limit; Settings at 1920×1080, a phone and rotation 90)
  3. `npm test && node tests/e2e/run.mjs jellyfin first-run settings-sheet content-rating rating-schedule selection profiles weighting cache-first smoke`
  4. `grep -q '^\*\*R-SRC-2' docs/spec.md && grep -qi 'jellyfin' docs/validation/real-server-extended.md && grep -qi 'quick connect' docs/validation/real-server-extended.md`
  5. `test -z "$(git status --porcelain --untracked-files=all | awk '{print $2}' | grep -v '^\.orchestrator/' | grep -vxE '(js/sources/jellyfin.js|js/sources/index.js|js/ratings.js|js/settings.js|js/settings-ui.js|index.html|css/app.css|js/main.js|sw.js|tests/jellyfin.test.js|tests/ratings.test.js|tests/settings.test.js|tests/sources.test.js|tests/e2e/jellyfin.spec.mjs|docs/spec.md|docs/validation/real-server-extended.md)')"`
  6. narrated: the anchored review, an independent cold review (risk:high) and a UX walk (the server-type choice, Quick Connect on the first-run card and in Settings, the connection section at 1920×1080, a phone and rotation 90) APPROVE on disk.
- **Notes/hazards:**
  - Unrated and unknown ratings are hidden under any limit (D5, R-FILT-1). Jellyfin's own parental controls are not relied on; the engine's `allows()` is the gate.
  - The poster image URL carries the token as `api_key`, as the Plex URL carries `X-Plex-Token` today; the offline cache stores no token.
  - Quick Connect may be turned off on a server: the card checks `/QuickConnect/Enabled` and offers the user name and password form instead.
  - Every Jellyfin request and field the mock invents is a (verify) row in a new section of `docs/validation/real-server-extended.md`; no real Jellyfin server is used in this run.
  - Shared MediaBrowser code (the item mapping, the header, the rating map) may live in `js/sources/jellyfin.js` for `emby-source` to import; Emby itself is the next phase. Multiple servers, Play now and the rest of 2.4's list are out of scope (D134 ruling 1).

### 56. `emby-source` — Show posters from an Emby server

- **Goal:** A household with an Emby server can sign in with a user name and password and get what a Jellyfin household gets, failing closed on any rating it cannot read and on any reply the adapter does not recognise.
- **Requirements:** new R-SRC-3 · **Rulings:** D5, D51, D73, D134 · **Mode:** afk · **Tags:** ui, risk:high · **Blocked by:** `jellyfin-source` (shared Output files)
- **Output:** `js/sources/emby.js` (new), `js/sources/jellyfin.js` (shared helpers only), `js/sources/index.js`, `js/settings.js`, `js/settings-ui.js`, `index.html`, `js/main.js`, `sw.js`, `scripts/mock-jellyfin.mjs` (an Emby mode), `tests/mock-jellyfin.test.js`, `tests/jellyfin.test.js` (D145 7), `tests/e2e/jellyfin.spec.mjs` (D145 7), `tests/emby.test.js` (new), `tests/sources.test.js`, `tests/settings.test.js`, `tests/e2e/emby.spec.mjs` (new), `docs/spec.md`, `docs/validation/real-server-extended.md`
- **Acceptance criteria:**
  1. `test -f tests/emby.test.js && node --test tests/emby.test.js tests/jellyfin.test.js tests/sources.test.js tests/settings.test.js tests/mock-jellyfin.test.js`  (cases against the mock in Emby mode: sign-in by `POST /Users/AuthenticateByName` with `Username` and `Pw`; the `X-Emby-Authorization: Emby UserId=…, Client=…, Device=…, DeviceId=…, Version=…` header and `X-Emby-Token`; libraries, the random pool, genres, a BoxSet, a playlist, `/Sessions` and the image URL through the paths the plan's research names (each marked (verify)); the same poster mapping and rating map as Jellyfin (D134 ruling 3); a `/Sessions` reply of 401 or 403 means no now-playing, never an error card; the Jellyfin cases still pass; D145 adds: a `/Sessions` 404 or unparseable reply means no now-playing; after a sign-in no storage key holds the password; a Plex → Emby switch clears the cache, pin and history)
  2. `test -f tests/e2e/emby.spec.mjs && node tests/e2e/run.mjs emby`  (against the mock in Emby mode: Settings offers Emby beside Plex and Jellyfin; user name and password sign in and list the movie libraries; no Quick Connect code is shown for Emby; 30 picks under a PG limit show only G and PG titles; a genre, a BoxSet and a playlist each narrow the pool; now playing a movie; switching Jellyfin → Emby clears the poster cache, pin and no-repeat history (D134 ruling 2); Settings at 1920×1080, a phone and rotation 90)
  3. `npm test && node tests/e2e/run.mjs emby jellyfin first-run settings-sheet content-rating selection profiles smoke`
  4. `grep -q '^\*\*R-SRC-3' docs/spec.md && grep -qi 'emby' docs/validation/real-server-extended.md`
  5. `test -z "$(git status --porcelain --untracked-files=all | awk '{print $2}' | grep -v '^\.orchestrator/' | grep -vxE '(js/sources/emby.js|js/sources/jellyfin.js|js/sources/index.js|js/settings.js|js/settings-ui.js|index.html|js/main.js|sw.js|scripts/mock-jellyfin.mjs|tests/mock-jellyfin.test.js|tests/jellyfin.test.js|tests/e2e/jellyfin.spec.mjs|tests/emby.test.js|tests/sources.test.js|tests/settings.test.js|tests/e2e/emby.spec.mjs|docs/spec.md|docs/validation/real-server-extended.md)')"`
  6. narrated: the anchored review, an independent cold review (risk:high) and a UX walk (the server-type choice and the Emby sign-in at 1920×1080, a phone and rotation 90) APPROVE on disk.
- **Notes/hazards:**
  - Emby's item, session and view paths and its CORS default are unconfirmed (`research--jellyfin-api-r1.md` section 9): the builder's research note names a primary source for each path it uses or marks it (verify), and every one is a row in `docs/validation/real-server-extended.md`. A server that refuses cross-origin requests shows the existing connection error; no proxy is added in this run.
  - No Quick Connect for Emby: the first-run card for Emby points to Settings for the user name and password.
  - The password is never stored; only the access token is, in `SECRET_KEYS`.

### 57. `release-2.4.0` — Version 2.4.0, its upgrade notice and the docs

- **Goal:** `VERSION` is 2.4.0, a configured display shows a one-time "What's new in 2.4" notice, and the README, Roadmap and spec describe what 2.4 shipped and what of the Roadmap's 2.4 list moves later.
- **Requirements:** new R-UPG-4 (supersedes R-UPG-3) · **Rulings:** D13, D79, D134 · **Mode:** afk · **Tags:** docs, ui · **Blocked by:** `emby-source`
- **Output:** `sw.js`, `js/main.js`, `package.json`, `package-lock.json`, `tests/e2e/release.spec.mjs`, `tests/e2e/preset.spec.mjs`, `tests/e2e/smoke.spec.mjs`, `tests/e2e/followups.spec.mjs` (D153), `tests/e2e/lib.mjs`, `Roadmap.md`, `README.md`, `docs/spec.md`
- **Acceptance criteria:**
  1. `grep -q "VERSION = '2.4.0'" sw.js && grep -q "VERSION = '2.4.0'" js/main.js && test "$(grep -c '"version": "2.4.0"' package.json package-lock.json | awk -F: '{s+=$2} END{print s}')" = 3`
  2. `node tests/e2e/run.mjs release preset smoke`  (the notice: marker `'2.4'`; a configured display upgraded from 2.3 shows "What's new in 2.4" once, naming Jellyfin and Emby; a fresh install shows nothing but gets the marker; the harness seeds `'2.4'`)
  3. `grep -qE '^## .*Done in 2\.4' Roadmap.md && grep -qi 'jellyfin' README.md && grep -qi 'emby' README.md && grep -q '^\*\*R-UPG-4' docs/spec.md && ! grep -q '^### Carried from 2.1.1' Roadmap.md && ! grep -q '^### Carried from 2.3' Roadmap.md`
  4. `npm test && npm run test:e2e && node scripts/check-precache.mjs`  (once, by the conductor, after the memory gate)
  5. `test -z "$(git status --porcelain --untracked-files=all | awk '{print $2}' | grep -v '^\.orchestrator/' | grep -vxE '(sw.js|js/main.js|package.json|package-lock.json|tests/e2e/release.spec.mjs|tests/e2e/preset.spec.mjs|tests/e2e/smoke.spec.mjs|tests/e2e/followups.spec.mjs|tests/e2e/lib.mjs|Roadmap.md|README.md|docs/spec.md)')"`
  6. narrated: keep-docs-current over `9eeb995f..HEAD` inside the phase; the anchored documentation review and a UX walk of the notice APPROVE on disk.
- **Notes/hazards:** the README says Jellyfin and Emby are tested against mock servers only, and lists the (verify) rows. No tag, no GitHub release, no pull request (D13, D79).

### Run 9 graph, tags and ports

| Phase | Blocked by | Tags | Builder ports |
|---|---|---|---|
| `carried-tidy-ups` | — | ui | 18480/18801 |
| `mock-jellyfin` | — | — | 18580/18901 |
| `source-adapters` | `carried-tidy-ups` | architecture, risk:high | 18480/18801 |
| `jellyfin-source` | `source-adapters`, `mock-jellyfin` | ui, risk:high | 18480/18801 |
| `emby-source` | `jellyfin-source` | ui, risk:high | 18480/18801 |
| `release-2.4.0` | `emby-source` | docs, ui | 18480/18801 |

Reviewers use 18680/19001 and 18780/19101. `carried-tidy-ups` and `mock-jellyfin` are the only concurrent pair (disjoint Outputs).

## Run 10 — 2.4.1: multiple servers in poster selection, and the 2.4 follow-ups (D156)

Drafted on the owner's word (2026-11-03, verbatim: "draft the run-10 plan for 2.4.x"). The policy answer is D156 ("defaults": items 1a–8a). Starting commit: `main` 0025b501, on branch `2.4.1`, pushed; no pull request, merge or tag unless the owner asks (D13, D79). Every later question answers itself with the defaults under the standing D44 rule, except the irreversible or outward-facing actions it lists. Conventions are as in runs 3–9. Tested against the mock servers (`scripts/mock-plex.mjs`, `scripts/mock-jellyfin.mjs` in its Jellyfin and Emby modes) only (D156 5).

Facts this section stands on (invocation probes, 2026-11-03T16:38Z):
- `npm test` at 0025b501 passes 880 of 880, and the full e2e suite passed 30 of 30 at afb417bc.
- Of the Roadmap's 2.4.x list, the movie-night countdown needs the Poster playlist and the marquee captions, and birthday mode needs the Frame and marquee styles. None of those is built. The Picture frame main-screen choice ships with Browse first (3.0). So only multiple servers and Play now can be built now.
- The HOME validation machine answers ssh, but nothing listens on 8096 (Jellyfin) or 32400 (Plex) there. Rootless podman still fails on the devbox.

### 58. `followup-tidy-ups` — The D154 follow-ups and the inline scroll style
- **Goal:** Every D154 item is closed and the first-run card's rotated-phone scroll style lives in `css/app.css` (D150 1). No behaviour changes.
- **Rulings:** D154, D150 1, D148 1 · **Mode:** afk · **Tags:** docs · **Blocked by:** none
- **Output:** `docs/spec.md`, `package.json`, `js/sources/index.js`, `js/sources/http.js` (new), `js/sources/plex.js`, `js/sources/jellyfin.js`, `js/sources/emby.js`, `sw.js`, `index.html`, `css/app.css`, `tests/sources.test.js`
- **Acceptance criteria:**
  1. `! grep -q "nothing is sent anywhere except to the user's own Plex server and plex.tv" docs/spec.md && grep -qE 'R-SRC-1' <(sed -n '/[Tt]raceability/,$p' docs/spec.md) && grep -qE 'R-SRC-3' <(sed -n '/[Tt]raceability/,$p' docs/spec.md) && grep -qi 'jellyfin' package.json`
  2. `test -f js/sources/http.js && test -z "$(grep -lE "from '\./plex\.js'" js/sources/jellyfin.js js/sources/emby.js)" && node --test tests/sources.test.js`  (the shared HTTP helpers live in `js/sources/http.js`; no adapter imports another adapter; the `signInFlow` comment names each flow's members as the code has them)
  3. `! grep -q 'style="[^"]*overflow-y' index.html && npm test && node tests/e2e/run.mjs first-run emby jellyfin smoke && node scripts/check-precache.mjs`
  4. scope: only the Output paths changed.
  5. narrated: the anchored documentation review APPROVE on disk.
- **Notes/hazards:** No behaviour change: every existing spec passes unchanged. The security summary states where each token goes (the Plex token to Plex and plex.tv; a Jellyfin or Emby token to its own server, also as `api_key` in poster URLs; never to another server across a type change or an import, D142 2, D144 1).

### 59. `multiple-servers` — Poster selection across more than one server
- **Goal:** A household with more than one media server (up to three, any mix of Plex, Jellyfin and Emby, D156 7) can choose libraries, genres, ratings, a collection or a playlist across them, and gets one pool sampled fairly across them. Every child-safety rule holds per poster, whichever server it came from.
- **Requirements:** new R-SRC-4 · **Rulings:** D5, D37, D73, D107, D134, D141, D142, D144, D147, D149, D156, D157, D160 · **Mode:** afk · **Tags:** architecture, risk:high, ui · **Blocked by:** `followup-tidy-ups` (shared `js/sources/` files)
- **Output:** `js/settings.js`, `js/settings-ui.js`, `js/main.js`, `js/engine.js`, `js/selection.js`, `js/poster-cache.js`, `js/weighting.js`, `js/poster-pin.js`, `js/sources/index.js`, `index.html`, `css/app.css`, `sw.js`, `tests/settings.test.js`, `tests/engine.test.js`, `tests/selection.test.js`, `tests/poster-cache.test.js`, `tests/weighting.test.js`, `tests/sources.test.js`, `tests/e2e/multi-server.spec.mjs` (new), `docs/spec.md`, `docs/validation/real-server-extended.md`; added by D160: `js/sources/plex.js`, `js/sources/jellyfin.js`, `js/sources/emby.js`, `scripts/mock-plex.mjs`, `scripts/mock-jellyfin.mjs`, `tests/plex.test.js`, `tests/jellyfin.test.js`, `tests/emby.test.js`, `tests/mock-plex.test.js`, `tests/mock-jellyfin.test.js`
- **Acceptance criteria:**
  1. `node --test tests/settings.test.js tests/engine.test.js tests/selection.test.js tests/poster-cache.test.js tests/weighting.test.js tests/sources.test.js`  (cases:
     - A 2.4.0 settings object loads as a one-server list, with nothing else changed and no stored key rewritten (D156 2). A fourth server is refused (D156 7).
     - Every cached poster, the pin and the no-repeat history carry the id of the server their item came from; a bare key stored by 2.4.0 reads as the first server's, with nothing rewritten (D156 2). A server is known by its own id (Plex `machineIdentifier`, the `Id` of Jellyfin's or Emby's `/System/Info/Public`): a new address with the same server id keeps that server's entries, a different id clears them (D156 3).
     - A pool over two servers samples each chosen library in proportion to its title count.
     - A server that fails leaves the pool to the others.
     - Every poster from every server passes `allows()` (D5).
     - Removing a server, or a change of address or type that reveals a different server id (or none on Save), clears that server's cache entries, its pin and its history, and nothing of the others; a new address with the same id keeps them (D156 3, D157 2).
     - D157 adds: entries stored by 2.4.0 belong to the server entry carried over from 2.4.0, never to a list position, and go with it when it is removed; after an address change the server id is read without a token before the token is sent; each entry has its own token in `SECRET_KEYS`; a duplicate server id is refused; a server that is down keeps its entries and contributes nothing; a fourth stored entry is dropped on load.
     - Each server's token goes only to that server.)
  2. `test -f tests/e2e/multi-server.spec.mjs && node tests/e2e/run.mjs multi-server`  (against the Plex mock and the Jellyfin mock at once:
     - Settings adds a second server.
     - Libraries from both are chosen.
     - 30 picks under a PG limit show only G and PG titles from both servers.
     - Now playing from either server.
     - One server down leaves the other's posters and the offline cache within the limit.
     - Removing a server takes its posters, pin and history away.
     - The views at 1920×1080, on a phone and at rotation 90.)
  3. `npm test && npm run test:e2e && node scripts/check-precache.mjs`  (the whole suite; a one-server household sees no change)
  4. `grep -q '^\*\*R-SRC-4' docs/spec.md && grep -qi 'multiple servers\|two servers' docs/validation/real-server-extended.md`
  5. scope: only the Output paths changed.
  6. narrated: the anchored review, an independent cold review (risk:high), `/arch-review` of the server-list model, and a UX walk APPROVE on disk.
- **Notes/hazards:**
  - The household limit is one ceiling across every server; no server's own parental control is the gate.
  - Ids are scoped by server id (D156 2, 3).
  - Upgrade from 2.4.0 is not a switch, so nothing is cleared.
  - A server's token never travels to another server (D142 2, D144 1).
  - The pin is shown whatever its rating (D122 1), so a pin naming a server that is gone, or an id that server no longer holds, is cleared, never re-resolved elsewhere.
  - D143 6 and D149 3 (same-type address changes, Plex server identity) are settled here by D156 3.

### 60. `playwright-1.64` — Playwright 1.64.1 (Chromium build 1248)
- **Goal:** The e2e harness runs on Playwright 1.64.1, pinned exactly, and the whole suite passes on it (D159 2).
- **Rulings:** D159 · **Mode:** afk · **Tags:** (none: a build phase) · **Blocked by:** `multiple-servers` (the suite it runs includes `multi-server.spec.mjs`)
- **Output:** `package.json`, `package-lock.json`, and only those `tests/e2e/*.mjs` files that a 1.64 breaking change forces to change, each named in the handback with the release-note line that forced it.
- **Acceptance criteria:**
  1. `grep -q '"playwright": "1.64.1"' package.json && node -e "const l=require('./package-lock.json');const v=l.packages['node_modules/playwright'].version;if(v!=='1.64.1')process.exit(1)"`
  2. `node -e "import('playwright').then(m=>{const p=m.chromium.executablePath();console.log(p);if(!/-1248\//.test(p))process.exit(1)})"`
  3. `npm test && npm run test:e2e && node scripts/check-precache.mjs`  (once, by the conductor, after the memory gate)
  4. scope: only the Output paths changed.
- **Notes/hazards:** Pin the exact version, never a range. Do not run `npx playwright uninstall` or delete any browser build: other sessions on this machine use them. The conductor removes build 1194 only after the commit and only after checking no other session needs it.

### 61. `release-2.4.1` — Version 2.4.1, its notice and the docs
- **Goal:** `VERSION` is 2.4.1, a configured display upgraded from 2.4 shows once "What's new in 2.4.1: choose posters from more than one server." (D156 4), and the README, Roadmap and spec describe what 2.4.1 shipped.
- **Requirements:** new R-UPG-5 (supersedes R-UPG-4) · **Rulings:** D13, D79, D151, D152, D156 · **Mode:** afk · **Tags:** docs, ui · **Blocked by:** `playwright-1.64` (D159 2)
- **Output:** `sw.js`, `js/main.js`, `package.json`, `package-lock.json`, `tests/e2e/release.spec.mjs`, `tests/e2e/preset.spec.mjs`, `tests/e2e/smoke.spec.mjs`, `tests/e2e/followups.spec.mjs`, `tests/e2e/lib.mjs`, `Roadmap.md`, `README.md`, `docs/spec.md`
- **Acceptance criteria:**
  1. `grep -q "VERSION = '2.4.1'" sw.js && grep -q "VERSION = '2.4.1'" js/main.js && test "$(grep -c '"version": "2.4.1"' package.json package-lock.json | awk -F: '{s+=$2} END{print s}')" = 3`
  2. `node tests/e2e/run.mjs release preset smoke followups`  (the notice: marker `'2.4.1'`; a configured display upgraded from 2.4 shows the D156 4 wording once with Open settings landing on the server list; a fresh install shows nothing but gets the marker; the harness seeds `'2.4.1'`)
  3. `grep -qE '^## .*Done in 2\.4\.1' Roadmap.md && grep -qi 'multiple servers\|more than one server' README.md && grep -q '^\*\*R-SRC-4' docs/spec.md && grep -q '^\*\*R-UPG-5' docs/spec.md`
  4. `npm test && npm run test:e2e && node scripts/check-precache.mjs`  (once, by the conductor, after the memory gate)
  5. scope: only the Output paths changed.
  6. narrated: keep-docs-current over `0025b501..HEAD` inside the phase; the anchored documentation review and a UX walk of the notice APPROVE on disk.
- **Notes/hazards:** No tag, no GitHub release, no pull request and no merge into `main` unless the owner asks (D13, D79). Every spec file a suite criterion loads that names the notice is in the Output (D153's lesson).

### Run 10 graph, tags and ports

| Phase | Blocked by | Tags | Builder ports |
|---|---|---|---|
| `followup-tidy-ups` | — | docs | 18480/18801 |
| `multiple-servers` | `followup-tidy-ups` | architecture, risk:high, ui | 18480/18801 |
| `playwright-1.64` | `multiple-servers` | — | 18480/18801 |
| `release-2.4.1` | `playwright-1.64` | docs, ui | 18480/18801 |

Every reviewer gets its own pair: 18680/19001, 18580/18901, 18781/19102 and 18782/19103. The conductor uses 18780/19101.

## Run 11 — 2.4.2: the 2.4.1 follow-ups (D171)

Drafted on the owner's word (2026-11-05, verbatim: "draft the plan for the next 2.4.x run"). The policy answer is D171 ("defaults": items 1a–6a). Every later question answers itself with the defaults under the standing D44 rule, except the actions that wait for the owner's own words. Starting commit: `main` 217cdbe9, on branch `2.4.2`. No pull request, merge or tag unless the owner asks (D13, D79). Conventions are as in runs 3–10. Tested against the mock servers (`scripts/mock-plex.mjs`, `scripts/mock-jellyfin.mjs` in its Jellyfin and Emby modes) only.

Facts this section stands on (invocation probes, 2026-11-05):
- `npm test` at be98faed's parent a32a2d22 passed 953 of 953 (the D170 merge check), and the full e2e suite passed 31 of 31 at release-2.4.1's Step 4 r2 (`release-2.4.1--ac4-r2.json`).
- The five open follow-ups in `.orchestrator/state.md` (run 10): D165 1 (the selection in the early apply), D165 4 (the pin in the early apply, the all-down empty card's wording, one shared token-rule function) and D168 2 (the two-server focus loss).
- Of the Roadmap's 2.4.x list, only Play now can be built now (run 10's facts still hold: the countdown needs the Poster playlist and the marquee captions, birthday mode needs the Frame and marquee styles, and the Picture frame main-screen choice ships with Browse first, 3.0). Play now is not in this run (D171 1); it is offered as its own run, 2.4.3.

### 62. `save-settle` — No interim state of a Save mixes the old server with the new selection
- **Goal:** while a Save reads who answers at a changed first server (D162 5), the display shows the settings before the Save for the connection, the selection and the pin, and applies every other setting (the limit first) at once. Closes the D165 1 and D165 4 (pin) follow-ups.
- **Requirements:** R-SRC-4 · **Rulings:** D157, D162 5, D163, D165 1, D165 4, D172, D173 · **Mode:** afk · **Tags:** risk:high · **Blocked by:** —
- **Output:** `js/main.js`, `js/settings.js`, `tests/settings.test.js`, `tests/e2e/multi-server.spec.mjs`, `docs/spec.md`
- **Acceptance criteria:**
  1. `npm test` (the new unit cases, D172 1–2: with configured old settings, a Save whose first server entry changes — type, address as `addressOf` compares it, or a different server first — keeps the old selection and pin together in the early state, except that an unpin applies at once (D173 1); a token-only or name-only change, a change to the second or third server only, an unknown first id with no first-entry change, and a first configure apply the new selection and pin at once, as 2.4.1 does).
  2. `node tests/e2e/run.mjs multi-server` (case 16 unchanged; a new case, D172 7 and D173 2: a slow id read at a changed first server, with disjoint old and new libraries on servers with different ids and an old pin only the old selection holds; during the read no poster and no pin from the new selection shows, the lowered limit applies at once to the held selection's posters, and after the read the settled settings show).
  3. `grep -q 'D172' docs/spec.md` (R-SRC-4 states the rule for the interim state).
  4. scope: only the Output paths changed.
- **Notes/hazards:** `settleServers` took seven rounds in run 10 (D160–D165). Keep its return shape. The early apply's limit-first rule (D162 5) must still hold: a Save that only lowers the limit applies it before any read answers (the existing test stays).

### 63. `token-rule-shared` — One function decides when the old token may go
- **Goal:** `settleServers` (js/settings.js) and `tokenMayGo` (js/settings-ui.js) take the token decision from one exported function, with no change in behaviour. Closes the D165 4 (shared token rule) follow-up.
- **Requirements:** R-SRC-4 · **Rulings:** D142 2, D163, D165 3, D177 · **Mode:** afk · **Tags:** risk:high · **Blocked by:** `save-settle` (the same function)
- **Output:** `js/settings.js`, `js/settings-ui.js`, `tests/settings.test.js`, `tests/e2e/settings-sheet.spec.mjs` (D177)
- **Acceptance criteria:**
  1. `npm test` (a table test of the shared function over the cases both callers decide today: same server, type change in a one-server household, type change beside other servers, a scoped id held, a pasted token).
  2. `node tests/e2e/run.mjs multi-server jellyfin emby settings-sheet` (no behaviour change).
  3. `grep -q 'oldTokenMayGo' js/settings-ui.js && test "$(grep -c 'oldTokenMayGo(' js/settings.js)" -ge 2` (one exported function, `oldTokenMayGo`, defined in js/settings.js and called by `settleServers` there and by `tokenMayGo` in js/settings-ui.js).
  4. scope: only the Output paths changed.
- **Notes/hazards:** a refactor; the conductor's mutation sweep runs each old rule's case against the shared function. A cold review reads the diff without the plan.

### 64. `server-ui-fixes` — The all-down card names each server, and focus survives a list redraw
- **Goal:** with every server down, the empty card names each server as the Settings line does (D165 4); with two or more servers and no saved serverName, focus after Open settings stays on the first Remove button when the list redraws (D168 2).
- **Requirements:** R-SRC-4, R-UPG-5 · **Rulings:** D165 4, D168 · **Mode:** afk · **Tags:** ui · **Blocked by:** `token-rule-shared` (js/settings-ui.js)
- **Output:** `js/engine.js`, `js/sources/index.js`, `js/settings-ui.js`, `tests/e2e/multi-server.spec.mjs`, `tests/e2e/preset.spec.mjs`, `tests/engine.test.js`
- **Acceptance criteria:**
  1. `npm test`.
  2. `node tests/e2e/run.mjs multi-server preset` (all servers down: the card's text names each server once, the same names as the Settings line; two servers, no serverName: after Open settings and the connection test's redraw, focus is on the first Remove button).
  3. scope: only the Output paths changed.
- **Notes/hazards:** walk the focus case with a slow server (the connection test answering after about 1.5 s) and with the keyboard.

### 65. `release-2.4.2` — Version 2.4.2 and the docs
- **Goal:** `VERSION` is 2.4.2, and the README, Roadmap and spec describe what 2.4.2 fixed. No upgrade notice: the marker stays `'2.4.1'` (D171 2).
- **Requirements:** R-UPG-5 · **Rulings:** D13, D79, D170 · **Mode:** afk · **Tags:** docs · **Blocked by:** `server-ui-fixes`
- **Output:** `sw.js`, `js/main.js`, `package.json`, `package-lock.json`, `Roadmap.md`, `README.md`, `docs/spec.md`
- **Acceptance criteria:**
  1. `grep -q "VERSION = '2.4.2'" sw.js && grep -q "VERSION = '2.4.2'" js/main.js && test "$(grep -c '"version": "2.4.2"' package.json package-lock.json | awk -F: '{s+=$2} END{print s}')" = 3`
  2. `grep -qE '^## .*Done in 2\.4\.2' Roadmap.md && grep -q "WHATS_NEW_VERSION = '2.4.1'" js/main.js`
  3. `npm test && npm run test:e2e && node scripts/check-precache.mjs`  (once, by the conductor, after the memory gate)
  4. scope: only the Output paths changed.
  5. narrated: keep-docs-current over `217cdbe9..HEAD` inside the phase; the anchored documentation review APPROVE on disk.
- **Notes/hazards:** No tag, no GitHub release, no pull request and no merge into `main` unless the owner asks (D13, D79).

### Run 11 graph, tags and ports

| Phase | Blocked by | Tags | Builder ports |
|---|---|---|---|
| `save-settle` | — | risk:high | 18480/18801 |
| `token-rule-shared` | `save-settle` | risk:high | 18480/18801 |
| `server-ui-fixes` | `token-rule-shared` | ui | 18480/18801 |
| `release-2.4.2` | `server-ui-fixes` | docs | 18480/18801 |

Serial: every phase touches `js/settings.js`, `js/settings-ui.js` or `js/main.js` of the one before. Every reviewer gets its own pair: 18680/19001, 18580/18901, 18782/19103. The conductor uses 18780/19101.

## Run 12 — 2.4.3: Play now on a Plex player, the live preview fix, and the 2.4.2 follow-ups (D181)

Drafted on the owner's word (2026-11-05, verbatim: "draft the plan for the next 2.4.x run. include the follow-ups and Play now, the live settings preview fix."). The policy answer is D181 ("defaults"). Starting commit: `main` 984cd0a0, on branch `2.4.3`. No pull request, merge or tag unless the owner asks (D13, D79). Conventions are as in runs 3–11. Tested against the mock servers only; every Play now request to a real Plex server or player is a **(verify)** item.

Facts this section stands on (invocation probes, 2026-11-05; `.orchestrator/artifacts/research--play-now-r1.md` and `research--preview-and-followups-r1.md`):
- `npm test` passes 977 of 977 on `main` (the D180 merge check).
- The live preview builds its preview from a carve-out list (`js/main.js:585-597`), so an unsaved non-live value reaches the display: an unsaved Cross-fade of 4000 ms gave `--fade-ms` 4000 ms after a live change (reproduced). An allowlist of the `data-live` keys keeps 1200 ms and passes 977 of 977 in a scratch copy. D138 1 ruled "no change" in run 9; this run reverses it (D181 2).
- `addressOf` (`js/settings.js:31`) trims, then strips slashes, so `"x /"` gives `"x "` (D178 2). `/[\s/]+$/` is idempotent; `tests/settings.test.js:985-995` assert the old output and are rewritten.
- The status pill's `serverLabels()` (`js/main.js:541-544`) names types; it is also used by the limited empty card (`js/main.js:391`). The pill tests (`jellyfin.spec.mjs:698`, `status.spec.mjs:35`, `followups.spec.mjs:60`, `emby.spec.mjs:353`) set no server name, so their text is unchanged.
- The sheet's footer is not sticky (`css/app.css:491-498`). At rotation 90 (844x390 and 390x844) the focused first Remove sits below the visible part of the sheet's body; `scrollIntoView({block: 'nearest'})` after the focus (`js/main.js:1545`) brings it into view in a probe.
- Play now: a control button follows the Pin pattern (`index.html:103`, the `actions` map at `js/main.js:880-889`, `js/poster-pin.js`). `requestPin()` (`js/pin-gate.js:21`) is the one PIN check. Per-display, never-exported keys are `LOCAL_KEYS` (`js/settings.js:179`). The limit check is `allows()` (`js/ratings.js:48`). The mocks serve no plex.tv resources, no `/player/*` endpoint and no Sessions. Touch gestures are not built, so the double tap and long press entry is not in this run.
- Plex removed remote control from Plex Web and the desktop app in 2022; whether the owner's TV app still takes it in 2026 is unknown (verify on the owner's TV).

### 66. `followup-fixes` — The address cleaner, the pill's names, and the focused Remove in view
- **Goal:** closes the three run-11 follow-ups: `addressOf` is idempotent (D178 2); the status pill and the limited empty card name each server as the all-down card does (D179 4); at rotation 90 the Remove button that Open settings focuses is in view (D179 4).
- **Requirements:** R-SRC-4, R-UPG-5, R-STAT-1 · **Rulings:** D165 4, D168 1, D178 2, D179 4, D181 · **Mode:** afk · **Tags:** ui · **Blocked by:** —
- **Output:** `js/settings.js`, `js/main.js`, `tests/settings.test.js`, `tests/e2e/multi-server.spec.mjs`, `tests/e2e/preset.spec.mjs`, `tests/e2e/status.spec.mjs`
- **Acceptance criteria:**
  1. `npm test` (a table: `addressOf(addressOf(x)) === addressOf(x)` for `"x /"`, `"x/ "`, `"x//"`, `"  x  "`, `"http://h:1/ /"`; the rows at `tests/settings.test.js:985-995` state the new output).
  2. `node tests/e2e/run.mjs multi-server preset status followups jellyfin emby` (two named servers, both down: the pill and the card name the same servers in the same words; two named servers with a limit that hides every poster: the limited empty card names them the same way; two servers, Open settings at 844x390 and at 390x844 with rotation 90: the focused Remove's bounding rect lies inside the sheet body's visible rect, and `document.elementFromPoint` at its centre is the button).
  3. scope: only the Output paths changed.
- **Notes/hazards:** the card names a server by `nameOf` (`js/sources/index.js:156`, a closure: `entry.name || source.label`); `js/main.js` already holds the same rule as `serverNameOf` (`:539`). The pill and the limited empty card use `serverNameOf` over every server, joined with `joinNames`; a name two servers share is said once. No third copy of the rule (D182 1). The names are said only when the servers have two or more different names; otherwise the 2.4.2 wording (the type labels) stays, as the card says it (D183 1). At any rotation where the section does not fit the visible sheet, the focused control wins (D183 2, D184).

### 67. `live-preview` — A live change previews only the live values
- **Goal:** changing a live control in Settings previews that control's live values over the saved settings; an unsaved non-live value (Cross-fade, the limit, slots, profiles, the selection, the pin, kiosk) never reaches the display before Save (D181 2, reversing D138 1).
- **Requirements:** R-SET-1 · **Rulings:** D120 1, D122 4, D135 5, D137 3, D138 1, D181 · **Mode:** afk · **Tags:** risk:high · **Blocked by:** `followup-fixes` (js/main.js)
- **Output:** `js/main.js`, `tests/e2e/settings-sheet.spec.mjs`, `tests/e2e/profiles.spec.mjs`, `docs/spec.md`
- **Acceptance criteria:**
  1. `npm test`.
  2. `node tests/e2e/run.mjs settings-sheet profiles brightness helper kiosk now-playing fill content-rating` (new cases: an unsaved Cross-fade of 4000 ms, then a live change: `--fade-ms` stays at the saved value and the live value shows; Cancel restores every live value; with a profile open, a live control in the profile's section previews only that live value).
  3. `grep -q 'D181' docs/spec.md` (R-SET-1 says what a live preview carries).
  4. scope: only the Output paths changed.
- **Notes/hazards:** Hazard: the preview must never show a poster that the saved limit would not allow (D120 1, D122 4; a limit is never previewed, D185 2); the allowlist keeps every limit-bearing key saved. A preview carries every live value as the sheet holds it; an import previews only its live values; a profile open changes nothing; a test compares the allowlist with the controls inside the `data-live` sections (D185). `content-rating` needs a long timeout (it timed out at 180 s in the research probe).

### 68. `play-now-players` — The allowed devices list
- **Goal:** Settings, behind the PIN, lists the Plex players on the account and lets the owner allow each one for this display. The list is kept only on this display, starts empty, matches players by client identifier, and marks a player that has left the account as unavailable.
- **Requirements:** R-PLAY-1 (new) · **Rulings:** D65, the D65 note, D16, D181 · **Mode:** afk · **Tags:** risk:high, ui · **Blocked by:** `live-preview` (js/main.js)
- **Output:** `js/sources/plex.js`, `js/sources/index.js`, `js/settings.js`, `js/settings-ui.js`, `index.html`, `css/app.css`, `scripts/mock-plex.mjs`, `tests/e2e/lib.mjs`, `tests/settings.test.js`, `tests/plex.test.js`, `tests/e2e/play-now.spec.mjs`, `docs/spec.md`
- **Acceptance criteria:**
  1. `npm test` (the players read keeps resources whose `provides` names `player`; `allowedPlayers` is in `LOCAL_KEYS`: absent from every export and ignored on import; a renamed player with the same client identifier stays allowed; a player gone from the account is kept and shown unavailable).
  2. `node tests/e2e/run.mjs play-now settings-sheet preset first-run` (the list shows behind the PIN; a new display allows nothing; allowing and saving survives a reload; the list reads from the mock plex.tv resources).
  3. `grep -q 'R-PLAY-1' docs/spec.md`.
  4. scope: only the Output paths changed.
- **Notes/hazards:** the players read uses the existing plex.tv request helper; the token goes only to plex.tv, as it does today. Jellyfin and Emby servers show no players (D181 1). The readings of D186 bind: no PIN set, no prompt; the display never contacts a player, and gone, offline and plex.tv-unread are three states; every Plex account of the household, each identifier once; one prompt opens the list; Save stores and Cancel discards, and Save never drops an entry on a failed read; Reset clears the list, a removed server and an import leave it; an allow-list where empty allows nothing. D187: a change to the servers in the sheet closes the open list; a partial read is a failed read and the line names the account; the read and the store share one bound on the identifier; an answer that is not a list is a failed read. D188: a failed read offers "Try again" and says in plain words what happened; each row's control is described by its state, and the state says what it means; each part of `provides` is trimmed. D189: a list closed by a server change says why, and a sign-in that stops partway closes it too; with no Plex server signed in the stored entries read not checked; a server error from plex.tv has its own plain sentence. D190: an import closes the list only when it changes the servers.

### 69. `play-now-plex` — Play now on an allowed Plex player
- **Goal:** a Play now control button sends the poster's title to an allowed Plex player through the poster's own Plex server, resuming at the saved position when there is one. It is hidden while no device is allowed and on a Jellyfin or Emby poster, asks for the PIN each time when a PIN is set, and refuses a title the limit in force does not allow before any request.
- **Requirements:** R-PLAY-1, R-CTRL-1 · **Rulings:** D16, D65, D120 1, D181 · **Mode:** afk · **Tags:** risk:high, ui · **Blocked by:** `play-now-players`
- **Output:** `index.html`, `css/app.css`, `js/play-now.js` (new), `js/main.js`, `js/sources/plex.js`, `js/sources/index.js`, `sw.js`, `scripts/mock-plex.mjs`, `tests/play-now.test.js` (new), `tests/e2e/play-now.spec.mjs`, `tests/e2e/lib.mjs`, `docs/spec.md`, `tests/sources.test.js` (D192 4, which D193 leaves as it is)
- **Acceptance criteria:**
  1. `npm test` (a decision table in `js/play-now.js`: no allowed device → hidden, nothing sent; one allowed and available → straight to it; two or more → a menu; an unavailable device is listed and cannot be picked; a title the limit or the slot in force refuses → nothing sent; a PIN set → `requestPin` before every send; resume offset from the item's saved position, and "Play from start" sends 0).
  2. `node tests/e2e/run.mjs play-now multi-server jellyfin emby smoke` (the mock player records the command: the poster's key, the offset, the server's machine identifier and the target client identifier, with no token in the command sent to the player; a refused title records nothing; the button is reachable by the arrow keys; Jellyfin and Emby posters show no button).
  3. `node scripts/check-precache.mjs` (`js/play-now.js` is precached).
  4. scope: only the Output paths changed.
- **Notes/hazards:** Hazard: a title the limit refuses must never reach the player (re-check with `allows()` at send time, not at button time). The proxy call and its parameters are (verify) on a real server; the mock follows the community-documented shape. The readings of D191 bind: a pin does not make a title playable; the limit in force at the moment of sending, with an unrated title refused under a limit; the title pressed is the title played, re-checked with the device at the send; the PIN first; plex.tv read once per press, and a device that is offline or gone cannot be picked; one device with a saved position offers resume or from the start; a movie or an episode from a Plex server only, never the now-playing poster; no token for the player and none in any message, log or Diagnostics. D192: nothing waits between the send-time check and the command, and a send handed to the server stays busy until its answer; the limit at the send is the stored one; the display says what it is waiting for; the Plex-only members are ordinary members with their own exported list; one dialog at a time; a failure stays 15 seconds and a server error has its own sentence. D193: at the send the stricter of the stored and the page's own limit, and a device on both allowed lists; "Sending" shows when the request goes; no answer in time says it is not known whether the device started; a stopped Play now says so. D194: "was not sent" only when the browser is offline (withdrawn by D195: the play request never says it was not sent); another notice wins over the stopped line; an answer that arrives under a dialog is held and shown; the button and the dialog use both allowed lists.

### 70. `release-2.4.3` — Version 2.4.3, the notice and the docs
- **Goal:** `VERSION` is 2.4.3; a "What's new in 2.4.3" notice names Play now; README, Roadmap, the spec and `docs/validation/real-server-extended.md` (new (verify) rows for Play now on a real Plex server and player) describe 2.4.3.
- **Requirements:** R-UPG-5, R-PLAY-1 · **Rulings:** D13, D79, D181 · **Mode:** afk · **Tags:** docs · **Blocked by:** `play-now-plex`
- **Output:** `sw.js`, `js/main.js`, `package.json`, `package-lock.json`, `Roadmap.md`, `README.md`, `docs/spec.md`, `docs/validation/real-server-extended.md`, `tests/e2e/release.spec.mjs`, `tests/e2e/lib.mjs`, `tests/e2e/smoke.spec.mjs`, `tests/e2e/preset.spec.mjs`, `tests/e2e/followups.spec.mjs` (the last four by D196 1)
- **Acceptance criteria:**
  1. `grep -q "VERSION = '2.4.3'" sw.js && grep -q "VERSION = '2.4.3'" js/main.js && test "$(grep -c '"version": "2.4.3"' package.json package-lock.json | awk -F: '{s+=$2} END{print s}')" = 3`
  2. `grep -qE '^## .*Done in 2\.4\.3' Roadmap.md && grep -q "WHATS_NEW_VERSION = '2.4.3'" js/main.js && ! grep -q 'Carried from 2.4' Roadmap.md`
  3. `npm test && npm run test:e2e && node scripts/check-precache.mjs` (once, by the conductor, after the memory gate)
  4. scope: only the Output paths changed.
  5. narrated: keep-docs-current over `984cd0a0..HEAD` inside the phase; the anchored documentation review APPROVE on disk.
- **Notes/hazards:** No tag, no GitHub release, no pull request and no merge into `main` unless the owner asks (D13, D79). The notice's words, who sees it and where Open settings lands: D196 2, D196 3. The Chromium build note: D196 4.

### Run 12 graph, tags and ports

| Phase | Blocked by | Tags | Builder ports |
|---|---|---|---|
| `followup-fixes` | — | ui | 18480/18801 |
| `live-preview` | `followup-fixes` | risk:high | 18480/18801 |
| `play-now-players` | `live-preview` | risk:high, ui | 18480/18801 |
| `play-now-plex` | `play-now-players` | risk:high, ui | 18480/18801 |
| `release-2.4.3` | `play-now-plex` | docs | 18480/18801 |

Serial: each phase touches `js/main.js`, `js/settings.js` or the Play now files of the one before. Every reviewer gets its own pair: 18680/19001, 18580/18901, 18782/19103. The conductor uses 18780/19101.

Out of scope for run 12 (D181 1): "Here" (local playback in the display's browser: the transcoder path, a token-safe media URL and Pi codecs cannot be tested without real devices); Play now on Jellyfin and Emby (a later run, per adapter); the double tap and long press entry (touch gestures are not built); the movie-night countdown, birthday and occasion mode, and the Picture frame sources (run-11 facts).

## Run 13 — 2.5.0: the no-server mode with TMDB, artwork sources, clear-logo titles and the production-house filter (D203)

Drafted on the owner's word (2026-11-25, `/orchestrate 2.5` and the answers: "Draft Run 13", "Adapter + all three extras", "Popular / in theatres + Discover + your filters", "Branch 2.5, no PR/merge/tag"). The policy answer is D203. Starting commit: `main` 9f722923, on a new branch `2.5`, which is pushed. No pull request, merge or tag unless the owner asks (D13, D79). Conventions are as in runs 3–12. Everything is tested against mock servers only; every TMDB request, field or image the mock invents is a **(verify)** row in `docs/validation/real-server-extended.md` (new section M), and so is every Plex or Jellyfin field this run starts reading.

Facts this section stands on (invocation probes, 2026-11-25; `.orchestrator/artifacts/research--tmdb-api-r1.md` and `research--tmdb-code-r1.md`):
- `npm test` runs 1099 tests on `main`; one run of three failed `tests/device-helper.test.js:595` on its 1500 ms wall-clock budget (2162 ms) and the next passed. It is not in this run's area (unknown U1).
- The adapter contract is `createSource` (`js/sources/index.js:97-103`, switch on `serverType`; members at `:80-82`). The engine calls `client.sessions()` and `client.nowPlaying()` without a guard (`js/engine.js:168`, `:246`, `:261`), so an adapter with no now-playing must provide both and return "nothing playing".
- The household limit is `allows()` (`js/ratings.js:48-54`): an empty, unknown or unmapped rating is refused while a limit is set. The US ladder is `js/ratings.js:11-22`. The one enforcement for posters is `permitted` (`js/engine.js:177`).
- The token is stored in the settings blob, kept out of exports unless the PIN is given, and shown only behind the PIN (`js/settings.js:240-258`, `js/settings-ui.js:645`, `:1877`, `:1938`).
- No TMDB id, `Guid` or `ProviderIds` is read anywhere; Plex's pool requests do not ask for `includeGuids` (`js/sources/plex.js:395-401`), and Jellyfin's `FIELDS` has no `ProviderIds` (`js/sources/jellyfin.js:20`). No studio field and no studio filter exist (`js/selection.js:180-185`).
- The "NOW SHOWING" words are part of the frame PNGs (`js/frames.js:3-22`); the title drawn in code is the title card's title line (`js/display.js:423-447`, `#title-card`).
- The poster cache is cache-first and keyed by `thumb` (`js/main.js:246-270`, `js/poster-cache.js:56`); a new `js/` file must be in `sw.js`'s `SHELL` (`scripts/check-precache.mjs`); e2e specs fail on any request to a non-local host (`tests/e2e/lib.mjs:109-121`), so TMDB hosts are routed to the mock.
- TMDB (developer.themoviedb.org, read 2026-11-25): `api.themoviedb.org` and `image.tmdb.org` answer with `Access-Control-Allow-Origin: *`, and a Bearer `Authorization` header passes the preflight; `GET /3/authentication` checks a key or token; lists `movie/popular|top_rated|now_playing|upcoming`, `tv/popular|on_the_air|airing_today`; `discover/movie` takes `with_genres` (comma = AND, pipe = OR), `with_companies`, `certification_country` + `certification.lte`, `include_adult`; `discover/tv` has no certification filter; a movie's certification is in `movie/{id}/release_dates` (`""` when none), a show's in `tv/{id}/content_ratings`; images come from `movie/{id}/images` (posters, backdrops, logos) with `include_image_language` (`null` = no language); `find/{id}` maps IMDb and TVDB ids. Rate limit "somewhere in the 40 requests per second range". Terms: attribution "uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB", placed prominently, with the TMDB logo less prominent than the app's own; no commercial use; nothing cached longer than 6 months.

### 71. `mock-tmdb` — A mock TMDB server beside the mock Plex and Jellyfin servers
- **Goal:** `scripts/mock-tmdb.mjs` serves the TMDB v3 requests this run uses, in their documented shapes, with control routes for the failure cases; `scripts/serve.mjs --mock` starts it, and the e2e helpers route `api.themoviedb.org` and `image.tmdb.org` to it.
- **Requirements:** R-TMDB-1 · **Rulings:** D203 · **Mode:** afk · **Tags:** — · **Blocked by:** —
- **Output:** `scripts/mock-tmdb.mjs` (new), `scripts/serve.mjs`, `tests/mock-tmdb.test.js` (new), `tests/e2e/lib.mjs`, `tests/e2e/smoke.spec.mjs` (criterion 2's case, D205)
- **Acceptance criteria:**
  1. `node --test tests/mock-tmdb.test.js` (the mock answers `GET /3/authentication` 200 for the demo token as a Bearer header and for the 32-character demo v3 key as `api_key`, 401 otherwise (the demo token sent as `api_key` is 401, D207); `configuration`; `genre/movie/list` and `genre/tv/list`; the seven list endpoints with `page` and `total_pages`; `discover/movie` honouring `with_genres` AND and OR, `with_companies`, `certification_country=US` + `certification.lte`, and `include_adult=false`; `discover/tv` with `with_genres` and `with_companies`; `movie/{id}/release_dates` with a US certification, an empty `""` one and none for the US; `tv/{id}/content_ratings`; `movie/{id}/images` and `tv/{id}/images` with posters of `iso_639_1` `null`, `en` and `fr`, and logos (one title has none); `search/company`; `find/{id}`; image files under `/t/p/<size>/<file>`. Control routes `/__mock/down`, `/__mock/badkey`, `/__mock/ratelimit` (429) and `/__mock/empty` change the answers and `/__mock/reset` restores them.)
  2. `node tests/e2e/run.mjs smoke` (with the mock started by the shared server, a page `fetch` to `https://api.themoviedb.org/3/configuration` is answered by the mock and the network guard records no outside request.)
  3. scope: only the Output paths changed.
- **Notes/hazards:** the mock follows the documented shapes; whatever it invents (page size 20, the TV certification list, logo file types) is a (verify) row written by `release-2.5.0`. Port: the TMDB mock takes its own derived port like `jellyfinPortFor`.

### 72. `tmdb-ids` — Server posters carry their TMDB id when the server has one
- **Goal:** a poster from Plex, Jellyfin or Emby carries `tmdbId` (and `tmdbType` `movie` or `tv`) when the server's metadata has a TMDB id, so the artwork sources and the clear-logo title can find the title on TMDB without a search.
- **Requirements:** R-SRC-1, R-ART-1 · **Rulings:** D203 · **Mode:** afk · **Tags:** — · **Blocked by:** —
- **Output:** `js/sources/plex.js`, `js/sources/jellyfin.js`, `js/sources/index.js`, `scripts/mock-plex.mjs`, `scripts/mock-jellyfin.mjs`, `tests/plex.test.js`, `tests/jellyfin.test.js`, `tests/emby.test.js`, `tests/sources.test.js`
- **Acceptance criteria:**
  1. `npm test` (Plex: the pool, `sourceItems` and `item` requests carry `includeGuids=1`; `toPoster` reads `Guid` entries `tmdb://<digits>` into `tmdbId`; a poster with no TMDB Guid, two different TMDB Guids or a non-digit id has no `tmdbId`; an episode takes its show's id (`grandparentGuid` route or none) and `tmdbType` `tv`. Jellyfin and Emby: `FIELDS` gains `ProviderIds`; `ProviderIds.Tmdb` of digits becomes `tmdbId`; anything else gives none. Every existing poster field is unchanged.)
  2. `node tests/e2e/run.mjs smoke multi-server jellyfin emby` (the mocks now send TMDB ids for some titles and none for others, and every existing spec still passes.)
  3. scope: only the Output paths changed.
- **Notes/hazards:** Hazard: a wrong id shows another title's art; a poster takes an id only when the server gives exactly one well-formed TMDB id. `includeGuids` makes replies larger (verify on a real large library). Whether a real Plex server needs `includeGuids=1` and whether Jellyfin returns `ProviderIds` with the field asked are (verify) rows.

### 73. `tmdb-source` — Show posters from TMDB with no media server
- **Goal:** a household with no media server picks **TMDB** as the server type, enters a TMDB key, and gets posters from a TMDB list (Popular, Top rated, Now playing in theatres, Upcoming; TV Popular, On the air, Airing today) or from Discover with the genres, ratings and years it chooses. Every poster passes the household limit through its US certification, failing closed. Nothing is ever "now playing". TMDB's attribution is in Settings and the README (D203 1).
- **Requirements:** R-TMDB-1, R-TMDB-2, R-SRC-1 · **Rulings:** D5, D203 · **Mode:** afk · **Tags:** risk:high, ui · **Blocked by:** `mock-tmdb`, `tmdb-ids`
- **Output:** `js/sources/tmdb.js` (new), `js/sources/index.js`, `js/settings.js`, `js/settings-ui.js`, `js/main.js`, `js/engine.js`, `js/selection.js`, `js/poster-cache.js`, `index.html`, `css/app.css`, `sw.js`, `assets/tmdb/` (new: the TMDB logo SVG from the attribution page), `tests/tmdb.test.js` (new), `tests/settings.test.js`, `tests/engine.test.js`, `tests/selection.test.js`, `tests/poster-cache.test.js`, `tests/e2e/tmdb.spec.mjs` (new), `tests/e2e/lib.mjs`, `docs/spec.md`, `scripts/mock-tmdb.mjs` and `tests/mock-tmdb.test.js` (the years filter, D206 1)
- **Acceptance criteria:**
  1. `npm test` (a decision table in `tests/tmdb.test.js`: the key is sent as `Authorization: Bearer` when it is a read access token and as `api_key` when it is a 32-character v3 key, and Test connection calls `GET /3/authentication`; 401 is kind `auth`, 429 and a network failure are not; each list choice maps to its endpoint; Discover maps genres (TMDB genre ids) AND/OR, the ratings subset and the years; `include_adult=false` on every list and Discover request, and a result with `adult: true` is dropped anyway; the certification: a movie's US `release_dates` certification on the US ladder, a show's US `content_ratings` rating on the TV ladder, `""`, a missing US entry or an unknown string is unrated, so `allows()` refuses it while a limit is set; `nowPlaying` and `sessions` say nothing is playing; the key is kept out of exports unless the PIN is given, like the Plex token; a TMDB image or reply older than 180 days is never served from the cache. D210: the strictest of several US certifications counts; a failed certification lookup hides the title while a limit is set; every list and Discover title is checked client-side; the key-form rules of D210 4 (32 hex after trim and `Bearer ` removal is v3, image requests carry no key, the key is in no cache key); `tmdbKey` is its own setting kept across type switches; an entry stored with no time or a future time is expired, and 180 × 86 400 000 ms exactly is expired; Discover's Movies / TV choice, years (inclusive, swapped when From > To), `popularity.desc`, `region=US`, `language=en-US`; at most 5 pages, duplicates dropped, at most 4 lookups at once. D211: an import that makes TMDB the first server on a display with other servers names each dropped server in a toast before Save; the re-rating of cached TMDB titles checks at most 20 per pass, those checked longest ago first, never on the 1-minute partial-pool retry, and a title not yet checked keeps its stored rating.)
  2. `node tests/e2e/run.mjs tmdb smoke settings-sheet multi-server` (choose TMDB, enter the demo token, Test connection says connected; Popular shows posters from the mock; Discover with a genre shows only that genre; with limit PG an R-certified movie, an uncertified movie and a TV-MA show never appear; `/__mock/badkey` shows the Sign in again card; `/__mock/down` shows the server-down card naming TMDB; Settings' TMDB section shows the attribution sentence and the TMDB logo, and the display shows no TMDB mark (D203 1); switching from Plex to TMDB and back clears the cache, the pin and the history each way as R-SRC-2 says for a type switch, and the TMDB key survives the switch back (D210 5); offline with only expired TMDB posters shows the server-down card (D210 7); a movie with PG-13 and R US entries is refused at PG-13 (D210 1); the first-run card's "No media server? Use TMDB" link opens Settings with TMDB chosen (D211 1); no request leaves for a non-mock host.)
  3. `node scripts/check-precache.mjs` (`js/sources/tmdb.js` and the TMDB logo are precached.)
  4. scope: only the Output paths changed.
- **Notes/hazards:** Hazard: a title the limit refuses must never be shown; the certification decides, never TMDB's `adult` flag alone, and a missing or empty certification is unrated. Hazard: TV certification is checked per show (`discover/tv` has none), so a TV pool asks `content_ratings` for each candidate before it can be shown. Hazard: the key must never reach a URL that leaves for anything but TMDB, never appear in Diagnostics beyond 4 characters, never appear in an export without the PIN. The tests that guard a TMDB rule fail when that rule is removed (the conductor's mutants: the US-only certification read, the `adult` drop, the `include_adult=false` parameter, the key's export guard, the 180-day refetch). Play now, the no-repeat window, weighting and profiles behave as for any source; Play now stays hidden for a TMDB poster. TMDB cannot be one of several servers in this run (D203).

### 74. `production-house-filter` — Choose posters by production house
- **Goal:** poster selection gains **Production house**: in TMDB mode any production company (searched by name through `search/company`, sent as `with_companies`); for a Plex, Jellyfin or Emby server, the studio the server stores for the title. Several houses are OR. The household limit stays a ceiling.
- **Requirements:** R-SEL-1, R-TMDB-2 · **Rulings:** D203, D213, D214, D215, D216 · **Mode:** afk · **Tags:** ui · **Blocked by:** `tmdb-source`
- **Output:** `js/selection.js`, `js/settings.js`, `js/settings-ui.js`, `js/engine.js`, `js/sources/plex.js`, `js/sources/jellyfin.js`, `js/sources/tmdb.js`, `js/sources/index.js`, `index.html`, `css/app.css`, `scripts/mock-plex.mjs`, `scripts/mock-jellyfin.mjs`, `scripts/mock-tmdb.mjs`, `tests/selection.test.js`, `tests/tmdb.test.js`, `tests/plex.test.js`, `tests/jellyfin.test.js`, `tests/settings.test.js`, `tests/engine.test.js` (D213), `js/poster-cache.js`, `tests/poster-cache.test.js`, `tests/sources.test.js` (D214), `tests/e2e/selection.spec.mjs`, `tests/e2e/tmdb.spec.mjs`, `docs/spec.md`
- **Acceptance criteria:**
  1. `npm test` (`posterAllowed` with a house list passes a poster whose studio (server) or company id (TMDB) is in the list and refuses one with none; an empty list filters nothing; Plex `studio` and Jellyfin `Studios[].Name` become the poster's `studios`; TMDB sends `with_companies` joined by `|`; a stored house list survives export and import; a house list never lets in a title the limit refuses. Carried from `tmdb-ids`: a Plex item with no `type` gets no `tmdbId` (D211 4), and a test fails when `ProviderIds` leaves the Jellyfin and Emby `sourceItems` collection and playlist requests (`tmdb-ids` review F1). Carried from `tmdb-source` (D212, D213): the TMDB re-rating time is stamped where the ratings are applied, so a pass whose pool request fails does not restart the half hour. D214: a cached entry records the poster's `studios` and TMDB company ids, and offline under a house list an entry from a chosen house is drawn while one with neither is refused; studios (server) and a company search by name (TMDB) are a source member of their own, listed in `tests/sources.test.js`, and `genres` returns genres only; a viewer profile uses the household's house list. D216: on a TMDB list a house list only narrows the list's titles, and the help and the empty card say Discover finds every title from those houses.)
  2. `node tests/e2e/run.mjs selection tmdb multi-server` (Plex mock: choose "Pixar", only Pixar titles show; TMDB mock: search "A24", pick it, only its titles show; both with limit PG show no R title.)
  3. scope: only the Output paths changed.
- **Notes/hazards:** a server stores one studio per title as usually configured, so a server's list is "the main studio", not every production company; the Settings help line says so. Plex's and Jellyfin's studio field names are (verify) rows.

### 75. `artwork-sources` — Poster art from TMDB: textless, a chosen language, or larger
- **Goal:** a new setting **Poster art** — "As the source gives it" (default, today's behaviour), "Textless when TMDB has it", "In <language> when TMDB has it", "Largest TMDB poster" — changes the image of any poster that has a TMDB id (TMDB mode, or a server poster from `tmdb-ids`) when a TMDB key is set; otherwise the source's own art is shown. The fetched art goes through the cache-first path and the cache limit.
- **Requirements:** R-ART-1 · **Rulings:** D64, D203, D217 · **Mode:** afk · **Tags:** ui · **Blocked by:** `production-house-filter`
- **Output:** `js/artwork.js` (new), `js/main.js`, `js/settings.js`, `js/settings-ui.js`, `js/poster-cache.js`, `js/sources/tmdb.js`, `index.html`, `sw.js`, `scripts/mock-tmdb.mjs`, `tests/artwork.test.js` (new), `tests/poster-cache.test.js`, `tests/settings.test.js`, `tests/e2e/artwork.spec.mjs` (new), `docs/spec.md`
- **Acceptance criteria:**
  1. `npm test` (a decision table in `js/artwork.js`: no TMDB key or no `tmdbId` → the source's art and no TMDB request; Textless → the highest-voted poster with `iso_639_1` null, else the source's art; a language → that language's highest-voted poster, else the source's art; Largest → the poster with the greatest width at size `original`; a failed images request → the source's art, no error card; the cache key of TMDB art names TMDB and the id, so it never collides with a server's `thumb`, and it counts against `posterCacheLimit`; TMDB art older than 180 days is fetched again. D217: the Poster art section holds the one `tmdbKey` field for every server type, and clearing it there clears it for TMDB mode; a now-playing poster and a poster with no `tmdbId` keep the source's art; a cached poster keeps the art it was saved with; the language choice is a fixed list of about 20 ISO 639-1 codes shown in their own names, defaulting to the display's language when listed, else English.)
  2. `node tests/e2e/run.mjs artwork smoke multi-server` (Plex mock with a TMDB key set: Textless shows the mock's null-language poster for a title with an id and the Plex art for one without; `/__mock/down` on TMDB still shows Plex art; the fill (blurred poster, colour matte) still draws from TMDB art.)
  3. `node scripts/check-precache.mjs`
  4. scope: only the Output paths changed.
- **Notes/hazards:** Hazard: the art must be of the poster's own title; it is looked up only by the poster's own `tmdbId`, never by a title search. Hazard: the fill reads pixels; TMDB images are fetched into the cache as blobs (same-origin object URLs), so the canvas is never tainted. The TMDB key is one setting shared by the TMDB source, the artwork and the logo title (D203).

### 76. `clear-logo-title` — The title shown as its logo art
- **Goal:** a new setting **Title as logo** shows the title's logo art from TMDB in place of the title line of the title card, when the poster has a TMDB id, a TMDB key is set and TMDB has a logo; otherwise the title is text as today. The rating, runtime and year line is unchanged.
- **Requirements:** R-ART-2 · **Rulings:** D64, D203 · **Mode:** afk · **Tags:** ui · **Blocked by:** `artwork-sources`
- **Output:** `js/display.js`, `js/artwork.js`, `js/main.js`, `js/settings.js`, `js/settings-ui.js`, `index.html`, `css/app.css`, `scripts/mock-tmdb.mjs`, `tests/artwork.test.js`, `tests/settings.test.js`, `tests/e2e/artwork.spec.mjs`, `docs/spec.md`
- **Acceptance criteria:**
  1. `npm test` (the logo choice: the poster's language (`en` by default), else a null-language logo, else none; the logo image carries the title as `alt`; with no logo the title line is text.)
  2. `node tests/e2e/run.mjs artwork tmdb smoke` (Title as logo on: a title with a mock logo shows an `img` in the title card whose `alt` is the title and whose box fits inside the title line's box at 1080x1920 and at 1920x1080; a title with none shows text; the title-card toggle off shows neither; the logo follows night dim like the text.)
  3. scope: only the Output paths changed.
- **Notes/hazards:** logo file types (PNG or SVG) are a (verify) row; an SVG logo is drawn through `<img>` only, never inlined.

### 77. `release-2.5.0` — Version 2.5.0, its notice and the docs
- **Goal:** `VERSION` is 2.5.0; a "What's new in 2.5" notice names the TMDB mode, Poster art, Title as logo and Production house; README, Roadmap, the spec and `docs/validation/real-server-extended.md` (new section M: TMDB with a real key, and the new Plex and Jellyfin fields) describe 2.5.0.
- **Requirements:** R-UPG-7, R-TMDB-1 · **Rulings:** D13, D79, D203, D224, D225, D226 · **Mode:** afk · **Tags:** docs · **Blocked by:** `clear-logo-title`
- **Output:** `sw.js`, `js/main.js`, `package.json`, `package-lock.json`, `Roadmap.md`, `README.md`, `docs/spec.md`, `docs/validation/real-server-extended.md`, `tests/e2e/release.spec.mjs`, `tests/e2e/lib.mjs`, `tests/e2e/smoke.spec.mjs`, `tests/e2e/preset.spec.mjs`, `tests/e2e/followups.spec.mjs` (D225 1), `tests/e2e/metadata.spec.mjs` (D226)
- **Acceptance criteria:**
  1. `grep -q "VERSION = '2.5.0'" sw.js && grep -q "VERSION = '2.5.0'" js/main.js && test "$(grep -c '"version": "2.5.0"' package.json package-lock.json | awk -F: '{s+=$2} END{print s}')" = 3`
  2. `grep -qE '^## .*Done in 2\.5' Roadmap.md && grep -q "WHATS_NEW_VERSION = '2.5.0'" js/main.js && grep -q 'not endorsed, certified, or otherwise approved by TMDB' README.md`
  3. `npm test && npm run test:e2e && node scripts/check-precache.mjs` (once, by the conductor, after the memory gate)
  4. scope: only the Output paths changed.
  5. narrated: keep-docs-current over `9f722923..HEAD` inside the phase; the anchored documentation review APPROVE on disk.
- **Notes/hazards:** No tag, no GitHub release, no pull request and no merge into `main` unless the owner asks (D13, D79). The notice is shown once per display, also to a TMDB household (today it shows only with a Plex server, `js/main.js:1676-1679`).

### Run 13 graph, tags and ports

| Phase | Blocked by | Tags | Builder ports |
|---|---|---|---|
| `mock-tmdb` | — | — | 18480/18801 |
| `tmdb-ids` | — | — | 18490/18811 |
| `tmdb-source` | `mock-tmdb`, `tmdb-ids` | risk:high, ui | 18480/18801 |
| `production-house-filter` | `tmdb-source` | ui | 18480/18801 |
| `artwork-sources` | `production-house-filter` | ui | 18480/18801 |
| `clear-logo-title` | `artwork-sources` | ui | 18480/18801 |
| `release-2.5.0` | `clear-logo-title` | docs | 18480/18801 |

`mock-tmdb` and `tmdb-ids` run together (disjoint Outputs; `tmdb-ids` does not touch `tests/e2e/lib.mjs` or `scripts/serve.mjs`). From `tmdb-source` on the phases are serial: each touches `js/settings.js`, `js/settings-ui.js`, `index.html` and the TMDB files of the one before. Reviewers get their own pairs: 18680/19001, 18580/18901, 18782/19103. The conductor uses 18780/19101.

Out of scope for run 13 (D203): TMDB as one of several servers; Coming Soon for titles not in the library (after 2.5, Roadmap); fanart.tv logos (TMDB only; fanart.tv's terms and CORS were not readable); Play now, Watch later and favourites for TMDB posters; IMDb (no free public API).

## Run 14 — 2.5.2: the kiosk cursor and two more gap-fill styles (D231)

Drafted on the owner's word (2026-11-27, `/orchestrate 2 and 3`, then "defaults" to the policy stop). The policy answer is D231. Starting commit: `main` f1b49726, on a new branch `2.5.2`, which is pushed. No pull request, merge or tag unless the owner asks (D13, D79). Conventions are as in runs 3–13. The gap-fill phases are tested against mock servers only; every server field or image the mocks invent is a **(verify)** row in `docs/validation/real-server-extended.md` (new section N).

Facts this section stands on (invocation probes, 2026-11-28; `.orchestrator/phases/_invocation.md`):
- The cursor rule is `body.idle.hide-cursor, body.idle.hide-cursor * { cursor: none !important; }` (`css/app.css:32`). `hide-cursor` follows the `hideCursor` setting (`js/main.js:752`); `idle` is added only by `hideControls()` (`js/main.js:1210-1215`) and removed by `showControls()`. D96 holds the controls shown while a mouse pointer rests over them.
- The kiosk `marquee` (Orange Pi Zero 2W, DietPi, Chromium 156 under bare X) is not reachable from the devbox: `ssh -o BatchMode=yes marquee` answers "Host key verification failed".
- `gapFill` is `none | blur | matte` (`js/settings.js:240`, `GAP_STYLES` in `js/fill.js`). `layoutGap` (`js/display.js:134-196`) lays the fill out from `gapBands`, `closeGap` and `blurPlan` (`js/layout.js`). The fill is a tiny canvas scaled up by CSS at `BACKDROP_OPACITY` 0.25, never a CSS `filter` (R-FILL-3).
- No adapter's poster carries background art today: Plex `toPoster` (`js/sources/plex.js`) reads no `art`, Jellyfin's (`js/sources/jellyfin.js:67-93`) no backdrop tag, TMDB's (`js/sources/tmdb.js:137-157`) no `backdrop_path`. The mock TMDB already sends `backdrop_path` (`scripts/mock-tmdb.mjs:145`); the mock Plex and Jellyfin servers send no background art.
- `posterFit` is `cover` (default) `| contain | fill`; a `cover` poster is cropped about its centre by CSS.
- The pre-commit substitute is the one of run 13: `node --check` on staged `.js`/`.mjs`, `git diff --cached --check`, `npm test`, and the security grep over the staged diff.

### 78. `kiosk-access` — The devbox can reach the kiosk
- **Goal:** the devbox can run commands on `marquee` over ssh, and the owner has said what may be changed there.
- **Rulings:** D231 1 · **Mode:** hitl · **Tags:** — · **Blocked by:** —
- **Output:** none in the repository.
- **Acceptance criteria:**
  1. `ssh -o BatchMode=yes -o ConnectTimeout=8 marquee true`
- **Notes/hazards:** the owner's act. The conductor never reads `~/.ssh/config` and never writes a host key itself.

### 79. `cursor-kiosk-diagnosis` — Why the idle cursor stays on the kiosk
- **Goal:** a written finding, from the real device, of why the pointer stays on the poster with `hideCursor` on, and which browser-side fix (if any) removes it there.
- **Rulings:** D96, D231 1 · **Mode:** afk · **Tags:** — · **Blocked by:** `kiosk-access`
- **Output:** `docs/validation/kiosk-cursor.md` (new)
- **Acceptance criteria:**
  1. `test -s docs/validation/kiosk-cursor.md && grep -q '^## Finding' docs/validation/kiosk-cursor.md && grep -q '^## Commands run on the device' docs/validation/kiosk-cursor.md`
  2. narrated: the file states, each with the command that showed it: the Chromium version and launch flags; whether `body` has `idle` 6 s after the last pointer move, once with the pointer over the poster and once with it over the controls row; the computed `cursor` under the pointer at that time; whether the pointer is still drawn (an XFixes cursor read where a tool for it is on the device, otherwise the owner's observation, named as his).
  3. narrated: for each candidate fix the file lists (at least: the idle class when the pointer rests over the controls; a forced cursor refresh with no pointer event), the result of trying it on the device from the DevTools console, with no change to the repository.
  4. `grep -q '^## Device restored' docs/validation/kiosk-cursor.md` and the conductor's own ssh probe shows Chromium running with its first launch flags and `unclutter` running as before.
  5. scope: only the Output path changed.
- **Notes/hazards:** Hazard: the device is the owner's living-room display. `unclutter` is stopped only for the test and started again; Chromium is restarted with `--remote-debugging-port` bound to 127.0.0.1 only and reached through an ssh tunnel; its first command line is saved before the restart and used to restore it. No package is installed on the device without the owner's word. Hazard: the file names no address, token or server name of the owner's network.

### 80. `cursor-idle-fix` — The pointer hides on an idle kiosk
- **Goal:** with `hideCursor` on, the app does everything a page can do to hide an idle mouse pointer, and the README names `unclutter` as the kiosk's own layer.
- **Requirements:** R-CTRL-4 · **Rulings:** D96, D231 · **Mode:** afk · **Tags:** ui · **Blocked by:** `cursor-kiosk-diagnosis`
- **Output:** `js/main.js`, `css/app.css`, `tests/e2e/touch-controls.spec.mjs`, `README.md`, `docs/spec.md`
- **Acceptance criteria:** fixed to the finding of `cursor-kiosk-diagnosis` (`docs/validation/kiosk-cursor.md`, D236):
  1. `node tests/e2e/run.mjs touch-controls kiosk position` (new cases, `hideCursor` on: with a mouse resting on a control button the controls stay shown as today, and 3.5 s after the last pointer move the computed `cursor` on that button and on the poster is `none`; the next pointer move brings the cursor back at once; with `hideCursor` off it is never `none`; a keyboard user's focus in the controls does not hide a moving pointer. The D96 cases, kiosk mode and the position-mode `grab` cursor are unchanged.)
  2. `npm test`
  3. `grep -q 'unclutter' README.md && grep -qi 'window manager' README.md` (in "Raspberry Pi setup" and in "Kiosk": the package, the line for the X session, that the app's own hiding is the second layer, and why: a browser window without focus, as in an X session with no window manager, keeps the pointer drawn until the next pointer event.)
  4. scope: only the Output paths changed.
- **Notes/hazards:** Hazard: a keyboard user's 30 s hold (D96) and the first-tap rule (R-CTRL-2) must not change. If the finding is that no browser-side fix works, the phase is the README and spec text alone and criterion 1 is the unchanged suites.

### 81. `gap-fill-backdrop` — Gap fill: the title's backdrop art
- **Goal:** a new Gap fill choice **Backdrop art** shows the title's own background art, dimmed, in the bands the poster leaves inside the frame window.
- **Requirements:** R-FILL-3 · **Rulings:** D67, D88, D95, D231, D232 (the ten cases the criteria left open) · **Mode:** afk · **Tags:** ui · **Blocked by:** —
- **Output:** `js/fill.js`, `js/display.js`, `js/main.js`, `js/settings.js`, `js/settings-ui.js`, `js/sources/plex.js`, `js/sources/jellyfin.js`, `js/sources/emby.js`, `js/sources/tmdb.js`, `js/sources/index.js`, `index.html`, `css/app.css`, `scripts/mock-plex.mjs`, `scripts/mock-jellyfin.mjs`, `tests/fill.test.js`, `tests/settings.test.js`, `tests/plex.test.js`, `tests/jellyfin.test.js`, `tests/emby.test.js`, `tests/tmdb.test.js`, `tests/sources.test.js`, `tests/mock-plex.test.js`, `tests/mock-jellyfin.test.js`, `tests/e2e/gap-fill.spec.mjs`, `docs/spec.md`
- **Acceptance criteria:**
  1. `npm test` (`gapFill` accepts `backdrop`; each adapter's poster carries `backdrop` only when the server names background art for that title: Plex `art`, and for an episode the series' `grandparentArt`; Jellyfin and Emby a non-empty `BackdropImageTags`, for an episode the series'; TMDB `backdrop_path`. A decision table in `js/fill.js`: style `backdrop` with a loaded backdrop image → the backdrop drawn to cover the window; with no `backdrop`, a failed or unfinished load, or a poster from the offline cache → the `blur` fill of that poster; never the backdrop of another title.)
  2. `node tests/e2e/run.mjs gap-fill fill smoke` (Plex mock, fit "Fit inside window", Gap fill "Backdrop art": the bands show the mock's backdrop for a title that has one, at brightness at most 0.25 and with no computed `filter`; a title without one shows the blur; with the backdrop request failing the blur shows and no error card; after the next poster the earlier title's backdrop is gone; `matte`, `blur` and `none` are unchanged.)
  3. `node scripts/check-precache.mjs`
  4. scope: only the Output paths changed.
- **Notes/hazards:** Hazard: the backdrop canvas is at most 256 px on its longer side and is scaled up by CSS; no `filter` and no full-size image layer (the Pi GPU cost, R-FILL-3). Hazard: a Plex or Jellyfin backdrop address carries the token like a poster's; it is never logged or shown. Hazard: the fill moves with pixel shift and fades with the poster's transition, as the blur does. The backdrop is fetched once per shown poster and is not stored in the offline cache in this run. Every invented mock field is a (verify) row for `release-2.5.2`.

### 82. `gap-fill-smart-crop` — Gap fill: smart crop
- **Goal:** a new Gap fill choice **Smart crop** fills the frame window by cropping the poster about its most detailed part instead of its centre.
- **Requirements:** R-FILL-3 · **Rulings:** D67, D231 2, D233 · **Mode:** afk · **Tags:** ui, architecture · **Blocked by:** `gap-fill-backdrop`
- **Output:** `js/crop.js` (new), `js/fill.js`, `js/display.js`, `js/layout.js`, `js/settings.js`, `js/settings-ui.js`, `index.html`, `css/app.css`, `sw.js`, `tests/crop.test.js` (new), `tests/fill.test.js`, `tests/layout.test.js`, `tests/settings.test.js`, `tests/e2e/gap-fill.spec.mjs`, `scripts/mock-plex.mjs`, `tests/mock-plex.test.js`, `docs/spec.md`
- **Acceptance criteria:**
  1. `npm test` (`gapFill` accepts `crop`. `js/crop.js` is pure and has no dependency: from an image sample of at most 64 px on its longer side and a target aspect it returns a focus `{ x, y }`, each 0 to 1, and the same input gives the same output. A decision table: a uniform image → the centre; an image whose aspect is the target's → the centre; detail only in the top third with a wider target → a crop that keeps the top third whole; detail only at the left with a taller target → a crop that keeps the left; the crop rectangle never leaves the image. A canvas that cannot be read → the centre.)
  2. `node tests/e2e/gap-fill.spec.mjs`'s cases through `node tests/e2e/run.mjs gap-fill fill position smoke` (Smart crop with fit "Fit inside window" and a poster wider than the window: no band shows and the poster's `object-position` is the focus, not `50% 50%`, for the mock poster whose detail is off-centre; bands that come from a scale under 100 or an offset still show, with the blur fill; `none`, `blur`, `matte` and `backdrop` are unchanged.)
  3. `node scripts/check-precache.mjs`
  4. scope: only the Output paths changed.
- **Notes/hazards:** D231 2: content-aware cropping in plain JavaScript; no face or text detector, no WASM model, no new package. The scoring method is chosen from prior art before the design (`.orchestrator/artifacts/research--smart-crop-r1.md`). Hazard: the analysis runs once per poster on the tiny sample, never per frame. Hazard: position mode's drag and nudge still move the poster as before.

### 83. `release-2.5.2` — Version 2.5.2 and the docs
- **Goal:** `VERSION` is 2.5.2; README, Roadmap, the spec and `docs/validation/real-server-extended.md` (new section N: backdrop art on real servers) describe 2.5.2. No "What's new" notice (D231 4).
- **Rulings:** D13, D79, D231 · **Mode:** afk · **Tags:** docs · **Blocked by:** `cursor-idle-fix`, `gap-fill-smart-crop`
- **Output:** `sw.js`, `js/main.js`, `package.json`, `package-lock.json`, `Roadmap.md`, `README.md`, `docs/spec.md`, `docs/validation/real-server-extended.md`, `tests/e2e/release.spec.mjs`
- **Acceptance criteria:**
  1. `grep -q "VERSION = '2.5.2'" sw.js && grep -q "VERSION = '2.5.2'" js/main.js && test "$(grep -c '"version": "2.5.2"' package.json package-lock.json | awk -F: '{s+=$2} END{print s}')" = 3`
  2. `grep -qE '^## .*Done in 2\.5\.2' Roadmap.md && grep -q "WHATS_NEW_VERSION = '2.5.0'" js/main.js && grep -q '^## N\. ' docs/validation/real-server-extended.md`
  3. `npm test && npm run test:e2e && node scripts/check-precache.mjs` (once, by the conductor, after the memory gate)
  4. scope: only the Output paths changed.
  5. narrated: keep-docs-current over `f1b49726..HEAD` inside the phase; the anchored documentation review APPROVE on disk.
- **Notes/hazards:** No tag, no GitHub release, no pull request and no merge into `main` unless the owner asks (D13, D79). The Roadmap's cursor bug and "Gap fill inside the frame: the deferred styles" entries are rewritten to what is left (better-fitting artwork, D231 3).

### Run 14 graph, tags and ports

| Phase | Blocked by | Tags | Builder ports |
|---|---|---|---|
| `kiosk-access` | — | hitl | — |
| `cursor-kiosk-diagnosis` | `kiosk-access` | — | — |
| `cursor-idle-fix` | `cursor-kiosk-diagnosis` | ui | 18490/18811 |
| `gap-fill-backdrop` | — | ui | 18480/18801 |
| `gap-fill-smart-crop` | `gap-fill-backdrop` | ui, architecture | 18480/18801 |
| `release-2.5.2` | `cursor-idle-fix`, `gap-fill-smart-crop` | docs | 18480/18801 |

The cursor chain and the gap-fill chain have no prerequisite between them, but `cursor-idle-fix` and both gap-fill phases list `js/main.js`, `css/app.css` and `docs/spec.md`. When `cursor-idle-fix` is takeable while a gap-fill phase runs, it runs in its own worktree and lands after that phase, with a seam run of both suites on the merged tree. Reviewers get their own pairs: 18680/19001, 18580/18901. The conductor uses 18780/19101.

Out of scope for run 14 (D231): better-fitting artwork (D231 3, stays on the Roadmap); face or text detection (D231 2); TMDB backdrops for a server's poster; backdrops in the offline cache; an OS-level pointer hider installed by the app or the device helper.

## Run 15 — 2.5.3: the loose ends of 2.5.2 and of runs 11 and 12 (D241)

Drafted on the owner's word (2026-12-25, D241: every stop is answered with its recommended default). Starting commit: `main` db7fbb68, on branch `2.5.3`, which is pushed when the release closes. No pull request, merge, tag or GitHub release unless the owner asks (D13, D79). Conventions are as in runs 3–14. Everything is tested against mock servers only.

Facts this section stands on (each read or run on 2026-12-25 at 2d7b34e3, which has the app code of db7fbb68; the probes ran in a scratch clone):

*The fades (`js/display.js`)*
- The end of a band's fade is the tint's own `transitionend`, or a timer: `gapHideTimer = setTimeout(done, (settings?.crossfadeMs ?? 0) + 500);` (`js/display.js:241`). `done` takes `gap-open` off `#poster-box`, whose own background is black (`css/app.css:61`), and hides `#gap-fill` when the style is off (`js/display.js:227-231`). The timer counts from the layout pass that closed the band, not from the fade.
- Probe, `crossfadeMs` 4000, fades paused at 40 %, the page's clock run on: with the tint still at opacity 0.079, `gap-open` was gone and the box was `rgb(0, 0, 0)`. The band had snapped to black.
- Both poster layers take their fit from one property on their box: `el.box.style.setProperty('--poster-fit', fit)` (`js/display.js:375`), read by `.poster-layer { object-fit: var(--poster-fit, cover); }` (`css/app.css:69`). `closeGap` answers `cover` for a contained poster whose bands are under `MIN_GAP_PX = 4` (`js/layout.js:80`, `:158`). `show()` runs `layout()` for the incoming poster at the start of the fade (`js/display.js:511`).
- Probe, fit "Fit inside window", Gap fill blur or matte, a 2:3 poster followed by a 759 x 1000 one: the outgoing poster was `contain` before the change and `cover` during it, at opacity 0.32. With Gap fill off it stayed `contain`.
- `crossfadeMs` defaults to 1200 and may be 0 to 10000 (`js/settings.js:228`). Under reduced motion `.poster-layer` has no transition (`css/app.css:724-725`), but `.gap-tint` and `.fill-canvas` are not in that rule, so the band still fades. At `crossfadeMs` 0 nothing fades and no `transitionend` comes.
- `tests/e2e/gap-fill.spec.mjs` ends at case 45. Its case 15 already holds back the 6500 ms timer (6000 + 500) because it fired during the reading on a slow machine.
- The outgoing poster's image goes by a timer too: `prev.removeAttribute('src')` at `crossfadeMs` + 200 ms after the change (`js/display.js:515-525`). Probe, `crossfadeMs` 4000, fades paused at 40 %: at 4100 ms the outgoing layer had its image, at 4201 ms it had none, at opacity 0.32.
- Each layout pass clears the band's timer and starts it again (`js/display.js:217`, `:241`). Probes, `crossfadeMs` 4000, every `transitionend` swallowed, and at 2000 ms into the fade-out one of: a resize event, a third poster without a band, Cross-fade saved as 10000. Each time `gap-open` was still on the box 4501 ms after the change; after the first two it was gone at 6601 ms.
- Probe, the same change with every transition cancelled part-way: the tint was at 0 at once and `gap-open` was gone at 5001 ms.
- Probe, fit "Fit inside window", Gap fill switched from off to blur at 40 % of the fade from a 2:3 poster to a 759 x 1000 one: both layers were `contain` before the switch and both were `cover` after it, though the 2:3 poster closes to `contain` by its own shape.

*The flaky tests*
- `random()` draws with `for (const meta of pool.sort(() => Math.random() - 0.5))` (`js/poster-cache.js:211`). That is not a fair shuffle. In 2,000,000 shuffles of four entries the first place went to them 35.9, 14.1, 18.7 and 31.3 % of the time.
- `drawn` in `tests/poster-cache.test.js:448-452` makes 40 draws and expects to see every entry. With those shares, 40 draws miss one of four entries about once in 387; the real `random()` did so in 21 of 8000 sets (1 in 381). A fair draw misses about once in 24,900. The case at `:514` asks for four entries at `:522`.
- `groupAlive` reads `/proc/<pid>/stat` of every process on the machine, one after another (`scripts/device-helper.mjs:43-57`). With 377 to 387 processes, one look took 46 to 1273 ms on the devbox as it was, and up to 3442 ms under load (eight `yes` processes on its 4 CPUs, beside another test loop of this drafter's).
- The zombie case asserts `Date.now() - t0 < 1500` (`tests/device-helper.test.js:607`). In a separate probe that made the same group, the group's only state was `Z` in every look read (18), so the helper's answer is right and only the time is long.
- Failures counted: the zombie case alone, 0 of 40 as the host was and 1 of 40 with eight `yes`; the whole file with eight `yes`, 6 of 20, and with the other loop too, 5 of 25; `npm test` with both, 10 of 12. In those 12 runs a second case failed 5 times: "after every command, success or failure, its process group is killed before the lock is released" (`:517`, `test timed out after 15000ms`). It makes four real commands, each with one look; one passing run spent 10.0 s in its four looks.
- `random()` goes on to the next entry in its order when an image is missing (`js/poster-cache.js:211-214`). Six entries, one of them `excludeKey` and one with its image gone, a seeded generator, 4000 draws: the other four came up 1358, 1074, 809 and 759 times, the two never.

*The follow-ups*
- `addressOf` **is already idempotent**: `v.trim().replace(/[\s/]+$/, '')` (`js/settings.js:31`), changed by 0661cdbe in 2.4.3, with a table test at `tests/settings.test.js:1008`. A sweep of 137,257 strings (up to 6 characters from `a`, space, `/`, tab, `:`, U+00A0, U+FEFF) found no exception. The Roadmap entry is out of date.
- The first server's stored address is not cleaned with it: `serverUrl: ['', (v, d) => str(v, d).replace(/\/+$/, '')]` (`js/settings.js:167`). `"http://jf:8096 /"` loads as `"http://jf:8096 "`, while another server's address is cleaned by `cleanServer` (`js/settings.js:48`). Nothing in the code speaks against cleaning it: with that line changed in the scratch clone, all 1421 unit tests passed.
- The pill and the limited empty card say names only for two or more different names (`js/main.js:608-614`). Probe, every server down: one server named "Den" → card "Could not reach Plex (network or CORS error).", pill "Can't reach Plex". A Plex and a Jellyfin server both named "Den" → pill "Can't reach Plex and Jellyfin", and with now playing on the card says "Could not reach Den (network or CORS error)." twice.
- An error is worded with a server's name by `named` (`js/sources/index.js:229-232`), only in `createSources`. One failing server throws its own error (`:249`), and a household of one uses `createSource` (`:108`), which knows no name.
- **Which servers are counted today.** The pill and the limited card take every server in the stored list, whether it failed or answered (`serverNames`, `js/main.js:608-613`; used at `:455` and `:537`). The empty card and the notice take only servers that failed: with now playing on and every server failing, all of them, in list order (`sessions()` through `everywhere`, `js/sources/index.js:242-254`, `:292`); otherwise the failing servers of the chosen libraries, in the order of the chosen libraries, a repeated sentence said once (`js/engine.js:88-113`).
- Probe, "Den", "Den" and "Attic" all down, Attic's library chosen first. Now playing on: the card says "Could not reach Den (network or CORS error)." twice and then Attic. Now playing off: Attic first, then Den once.
- `named` gives the name to `String.replace` as the replacement (`js/sources/index.js:231`). Probe: a server named `A$&B` is told as "Could not reach APlexB (network or CORS error).", and `A$'B` as "Could not reach A (network or CORS error).B (network or CORS error).".
- An automatic reload waits while any dialog is open and, separately, while the position tool is on (`reloadMustWait`, `js/reload.js:64-66`). `tests/reload.test.js:83` and `:101` pin the two, each alone.
- The longest title, "Enter PIN to show the allowed devices", fits at 844x390 with rotation 270. Measured with the text set on today's prompt: it wraps to two lines (298 x 54 px, against 298 x 27 for "Enter PIN"), the prompt grows from 340 x 520 to 340 x 547 px of the 390 x 844 the viewer has, and to 340 x 567 with the lock message; nothing scrolls and nothing is cut off.
- `tests/e2e/multi-server.spec.mjs` cases 25, 26, 34, 35 and 36 assert today's wording. It ends at case 39.
- The PIN prompt's title is always "Enter PIN" (`js/kiosk.js:357`). `requestPin` takes no words (`js/pin-gate.js:19`). It is called at `js/main.js:512`, `:821`, `:841`, `:931` (Play now) and in `js/settings-ui.js:2267`, `:2275`, `:2284` (Allowed devices), `:2335`, `:2345`, `:2383`.
- "Settings opened while the position tool is active resumes without the PIN": the way in is **Done** or **Escape**. Probe with a PIN set, kiosk mode off and on: both opened the sheet with no prompt (`resumeSheet`, `js/settings-ui.js:2100-2105`, called by `finish`, `js/position.js:262-265`). A notice's **Open settings** pressed while the tool is on does ask (`requestSettings`, `js/main.js:821`).
- `tests/e2e/play-now.spec.mjs:179` (case P6d) asserts today's "asks for no second PIN" after Done.
- The focus ring: **Open settings** now focuses "Image to show", a `<select>` (`js/main.js:1774-1781`), and Chromium draws its ring (`outline: solid 2px`) after a mouse click, a touch, and a PIN given by mouse or touch. The entry was about the Remove button, which is no longer the target. A `.btn` focused in its place got no ring.

### 84. `fade-fixes` — The outgoing poster keeps its look to the end of the fade
- **Goal:** a band fades out to the end however late the device runs, and the outgoing poster keeps the fit it was shown with, and its image.
- **Requirements:** R-FILL-3 · **Rulings:** D67, D89, D234 4, D235 5, D241 · **Mode:** afk · **Tags:** ui · **Blocked by:** `flaky-tests` (order only: its load run)
- **Output:** `js/display.js`, `tests/e2e/gap-fade.spec.mjs` (new: the cases 46 to 55, D243), `tests/e2e/gap-fill.spec.mjs` (only what an old case needs to keep holding)

When a band's fade-out ends ("handed back" means `#poster-box` loses `gap-open`, and `#gap-fill` is hidden if Gap fill was turned off). "A fade runs" means that a transition is in progress on the tint; a paused one is in progress. "The change" is the layout that began the fade-out. A "look" is the app checking whether a fade runs; the first look comes no later than `crossfadeMs` + 500 ms after the change:

| # | Case | Right result | Today |
|---|---|---|---|
| E1 | `transitionend` on time | handed back then | same |
| E2 | `transitionend` late: a fade still runs more than `crossfadeMs` + 500 ms after the change | nothing is handed back while the fade runs; handed back when it ends | handed back at `crossfadeMs` + 500 ms: the band snaps to black |
| E3 | the event never comes, though the fade has finished, before or after `crossfadeMs` + 500 ms | handed back at most 500 ms after the later of the fade's end and `crossfadeMs` | handed back at `crossfadeMs` + 500 ms |
| E4 | no fade runs: `crossfadeMs` 0 | handed back at most 500 ms after the change | same |
| E5 | the event comes twice, or an earlier fade's event comes after a new band has opened | the second one does nothing; the new band stays open | same |
| E6 | the next poster comes during the fade-out and leaves a band | the band stays open; no earlier event or timer closes it | same |
| E7 | the next poster comes during the fade-out and leaves no band, or a resize or pixel shift lays out again | one fade-out goes on and is handed back once; E1 to E4, E10 and E11 apply to it, with the time counted from the change: a later layout does not start it again | the timer starts again at each layout |
| E8 | Gap fill turned off during a fade or on a still poster | as E1 to E4, and `#gap-fill` leaves the page only then | as E2 |
| E9 | reduced motion | the posters change at once and the band still fades, as today; E1 to E8, E10 and E11 apply | as E2 |
| E10 | a look finds no fade running: the transition was cancelled, never started, or the tint was already at 0 (a fade that has finished is E3; `crossfadeMs` 0 is E4) | handed back at most 500 ms after that look | handed back at `crossfadeMs` + 500 ms |
| E11 | Cross-fade is changed in Settings during the fade-out | the `crossfadeMs` in force at the change counts; the new value does not move the first look | the timer starts again with the new value |

There is no upper limit on E2: a fade that is still running is waited for.

What fit each poster is drawn with:

| # | Case | Right result | Today |
|---|---|---|---|
| T1 | a poster with bands (`contain`), then one whose gap is closed (`cover`) | the outgoing one stays `contain` for the whole fade, and its picture does not move while the shared box keeps its size (the few pixels by which `closeGap` can grow the box are unchanged by this phase) | it turns `cover` at the start of the fade |
| T2 | the reverse | the outgoing one stays `cover` for the whole fade | it turns `contain` |
| T3 | a third poster during the fade | each poster has its own fit; the reused layer has the new poster's, never the one it held before | one fit for both layers |
| T4 | `crossfadeMs` 0, or reduced motion | the incoming poster has its own fit at once; the outgoing one is not seen | same |
| T5 | a resize or pixel shift during the fade, or a setting other than those of T6 that lays out again (rotation, scale, offset, frame) | each poster keeps its own fit, as T1 and T2; when the window really changes, both are laid out in the new window | as T1 and T2 |
| T6 | Poster fit or Gap fill changed in Settings during the fade | at once, each layer gets the new setting's result for its own poster's shape | both layers get the incoming poster's result |
| T7 | Gap fill off or Smart crop | unchanged: off, both have the Poster fit setting; Smart crop, both `cover`, each with its own focus | same |

When the outgoing poster's image goes (the rule of the band, on the outgoing layer's own fade, with today's 200 ms in place of 500):

| # | Case | Right result | Today |
|---|---|---|---|
| O1 | the outgoing layer still fades more than `crossfadeMs` + 200 ms after the poster change | the image stays until that fade has ended, and goes at most 200 ms after it, also when the event is missed | gone at `crossfadeMs` + 200 ms: the poster vanishes part-way |
| O2 | no fade runs on it: `crossfadeMs` 0, reduced motion, a cancelled transition | gone at most 200 ms after the look that finds none; the first look comes no later than `crossfadeMs` + 200 ms after the poster change | gone at `crossfadeMs` + 200 ms |
| O3 | a third poster takes the layer first | the new poster's image is never removed by the old one's end | same |

- **Acceptance criteria:**
  1. `out=$(npm run test:e2e -- gap-fade 2>&1); rc=$?; printf '%s\n' "$out" | tail -60; test $rc -eq 0 && test "$(printf '%s\n' "$out" | grep -oE '^  ok  (46|47|48|49|50|51|52|53|54|55) ' | sort -u | wc -l)" = 10` — new cases, in their own spec `tests/e2e/gap-fade.spec.mjs` (D243: with them `gap-fill` came within seconds of the runner's 180 s limit and was cut off on a loaded host). Case 46 also holds a running fade past twelve looks (10 501 ms after the change: `gap-open` is still on), and case 52 also shows that a poster still loading into the layer when the old fade ends keeps its image (D243). Each prints exactly one `check` line, which starts with its number; its parts are steps inside it:
     - **46** (E2, E8): Gap fill blur, fit "Fit inside window", `crossfadeMs` 4000, a poster with bands and then one without. The fades are paused part-way and the page's clock is run to 4501 ms after the change (4000 + the 500 of `js/display.js:241`, + 1). Right: `gap-open` is still on the box and its background is transparent. Today: it is gone and the box is black. Then the fade is finished and `gap-open` goes. The same again with Gap fill turned off in Settings: `#gap-fill` is not hidden until the fade is finished.
     - **47** (E3, E4): the page swallows every `transitionend`; the fade is finished and the clock is run 500 ms past the later of its end and `crossfadeMs`: the band is handed back. The same with `crossfadeMs` 0, 500 ms after the change. These two guard the fallback: they pass for today's code and fail if the fallback is deleted. Then, with `crossfadeMs` 4000 and the event swallowed, the fade ends later than `crossfadeMs` + 500 ms: it is held to 6000 ms after the change, `gap-open` is still on then (today it went at 4500 ms), and it is gone when the clock has run 500 ms past the fade's end.
     - **48** (E5, E6): during the fade-out a poster with bands comes; two `transitionend` events for `opacity` are sent to the tint and the clock is run 4501 ms: `gap-open` stays. A guard, as 47.
     - **49** (T1, T5): the posters of case 46, fades paused at 40 %. Right: the outgoing layer's computed `object-fit` is `contain`, before and after a resize event that changes no size, and the picture's edges are within 1 px of where they were before the change. Then the viewport goes from 1080x1920 to 900x1600: the outgoing layer is still `contain` and its box has the new window's size. Today: `cover` in all three.
     - **50** (T2, T3): the reverse order: the outgoing layer stays `cover` (today `contain`). Then a third poster comes in the same fade. It is a 2:3 one, so its fit (`contain`) is not the one its layer held for the first poster (`cover`): the incoming layer is `contain`, and the second poster, now going out, keeps its own `contain`.
     - **51** (E9, T4): reduced motion: the incoming poster is at opacity 1 with its own fit at once, and with the tint paused part-way at 4501 ms `gap-open` is still on (today it is gone).
     - **52** (O1, O2, O3): `crossfadeMs` 4000, fades paused part-way, the clock run to 4201 ms after the change (4000 + the 200 of `js/display.js:524`, + 1). Right: the outgoing layer still has its image; today it has none. Then the fade is finished and the clock run 200 ms: the image is gone, with the event and with it swallowed. With reduced motion it is gone at 4400 ms. With a third poster in the same fade, that poster's image is still there after the clock has run past every one of these times.
     - **53** (E10): `crossfadeMs` 4000, the transition cancelled part-way, and the clock run to 5001 ms after the change (the first look at 4500 at the latest, + 500, + 1): the band is handed back, not held for good. A guard: it passes for today's code.
     - **54** (T6): fit "Fit inside window", a 2:3 poster going out and a 759 x 1000 one coming in, fades paused part-way, and Gap fill switched from off to blur in Settings: the outgoing layer is `contain` and the incoming one `cover`. Today both are `cover`.
     - **55** (E7, E11): every `transitionend` swallowed, `crossfadeMs` 4000. At 2000 ms into the fade-out comes, in turn: a resize event; a third poster without a band; Cross-fade saved as 10000. The fade is then finished before 4000 ms. Right, each time: `gap-open` leaves the box once, and is gone 4501 ms after the change. Today it is still on then.
  2. `npm run test:e2e -- gap-fill fill smoke display-decode position` (unchanged suites; `gap-fill` holds its old cases only)
  3. `npm test`
  4. `node scripts/check-precache.mjs`
  5. scope: only the Output paths changed.
- **Notes/hazards:** Hazard: no case may wait on real time. Use the page's fake clock (`clock` in `withApp`, then `page.clock.pauseAt` before the change and `runFor`) and pause the fades with `document.getAnimations()`; the fake clock does not move CSS transitions. `clock.install` alone lets the clock run on. Hazard: `css/app.css` is not in Output and is not needed: a `--poster-fit` set on a layer itself wins over its box's. Hazard: case 15's hold on the 6500 ms timer must still work or become needless; the case itself stays. Hazard: the box is shared too, and `closeGap` can grow it by a few pixels for the incoming poster (`js/layout.js:161-164`); that small move is not part of this phase, so case 49 uses posters for which the box does not change (924 px wide in both, in the probe). Hazard: a layer's image is a Blob URL that is released with it (`js/display.js:515-525`): O1 delays the release, it does not drop it. A real slow device is **(verify)**, a row for `release-2.5.3`.

### 84b. `fade-watch-fix` — The fade watch must not slow or hang a page whose clock is driven (D245)
- **Goal:** After `fade-fixes` landed (00c1504b), `jellyfin` case 14 no longer finishes: alone it took 115 s at 4e51fea1 and was cut off at 200 s at 00c1504b, on a quiet host (`E2E_JELLYFIN_ONLY='^14 ' E2E_SPEC_TIMEOUT=200 node tests/e2e/run.mjs jellyfin`). The case rotates cached posters twenty times with `page.clock.runFor(361_000)` between them. The cause is found and stated with evidence, and fixed where it lies. If a watch of `afterFade` can stay alive after its fade is over, or go on looking for a node that no longer fades, that is an app fault and is fixed in `js/display.js` with a case that pins it.
- **Requirements:** R-FILL-3 · **Rulings:** D242 1 to 3, D243, D245 · **Mode:** afk · **Tags:** ui · **Blocked by:** `fade-fixes`
- **Output:** `js/display.js`, `tests/e2e/gap-fade.spec.mjs`; `tests/e2e/jellyfin.spec.mjs` only if the cause is shown to lie in the case itself and not in the app, with the reason in the hand-back
- **Acceptance criteria:**
  1. `s=$(date +%s); E2E_JELLYFIN_ONLY='^14 ' node tests/e2e/run.mjs jellyfin; rc=$?; t=$(( $(date +%s) - s )); echo "secs $t"; test $rc -eq 0 && test $t -le 140` (case 14 alone passes, in no more than 140 s: its time before `fade-fixes` plus a fifth)
  2. `npm run test:e2e -- jellyfin` (the whole spec, under the runner's default limit)
  3. `out=$(npm run test:e2e -- gap-fade 2>&1); rc=$?; printf '%s\n' "$out" | tail -60; test $rc -eq 0 && test "$(printf '%s\n' "$out" | grep -oE '^  ok  (46|47|48|49|50|51|52|53|54|55|56) ' | sort -u | wc -l)" = 11` — the ten cases of `fade-fixes` and a new case **56** that pins the cause: its input, the right result and what the code of 00c1504b does are written in the hand-back and in the case's comment.
  4. `npm run test:e2e -- gap-fill fill smoke display-decode position emby tmdb selection followups`
  5. `npm test`
  6. `node scripts/check-precache.mjs`
  7. scope: only the Output paths changed.
- **Notes/hazards:** Every row of the E, T and O tables of phase 84 still holds: a running fade is waited for with no upper limit, a missed end is noticed within the stated margins. Hazard: a "fix" that only shortens the case (a smaller `runFor`, fewer rotations, `crossfadeMs` 0) without a shown cause is not accepted. Hazard: no case waits on real time.

### 85. `flaky-tests` — Two tests that failed by chance or by load, and an uneven offline draw
- **Goal:** both tests pass every time on a loaded host, and an offline display draws every cached poster that can be drawn equally often.
- **Requirements:** R-SEL-1 (the offline draw) · **Rulings:** D107 ruling 4, D241 · **Mode:** afk · **Tags:** — · **Blocked by:** —
- **Output:** `js/poster-cache.js`, `tests/poster-cache.test.js`, `tests/device-helper.test.js`
- **Acceptance criteria:**
  1. `test -f tests/poster-cache.test.js && node --test --test-reporter=tap --test-name-pattern='random\(\) draws every entry equally often' tests/poster-cache.test.js | grep -E '^ok [0-9]+ - random\(\) draws every entry equally often$'` — a new case: four cached entries, a seeded generator in place of the random source, 4000 draws. Right: each entry is drawn 880 to 1120 times (1000 expected; 120 is 4.4 standard deviations of a fair draw, and the seed makes the result fixed). Today, with such a generator: 1267, 736, 580 and 1417. Second part of the same case: six entries, one of them `excludeKey` and one whose stored image is missing. Right: those two are never drawn, and each of the other four is drawn 880 to 1120 times. Today, with such a generator: 1358, 1074, 809 and 759.
  2. `test -f tests/device-helper.test.js && ! grep -qF 't0 < 1500' tests/device-helper.test.js && node --test --test-reporter=tap --test-name-pattern='a group of zombies counts as gone at the first look' tests/device-helper.test.js | grep -E '^ok [0-9]+ - a group of zombies counts as gone at the first look$'` — replaces the case at line 595: the same real zombie group and the real `/proc` read, with no limit on time. Right: `killProcessGroup` looks at the group once (one signal 0 through its `kill` option) and gives no warning.
  3. `( P=; trap 'kill $P 2>/dev/null' EXIT; trap 'exit 143' HUP INT TERM; for i in 1 2 3 4 5 6 7 8; do yes >/dev/null & P="$P $!"; done; f=0; for i in $(seq 20); do node --test tests/device-helper.test.js >/dev/null 2>&1 || f=$((f+1)); done; echo "$f of 20 failed"; test $f -eq 0 )` — eight `yes` is two per CPU of the devbox (`nproc` 4). The same loop on today's tree: 6 of 20 failed, in 6 minutes. It stops its own load through a `trap`, also when a time limit ends it with a TERM signal. Give it a time limit of 10 minutes or more.
  4. `test -f tests/device-helper.test.js && grep -qE "^test\('after every command, success or failure, its process group is killed before the lock is released', \{ timeout: 60_?000 \}" tests/device-helper.test.js` — that case's limit is 60 s (today 15 s).
  5. `npm test`
  6. `node scripts/check-precache.mjs`
  7. scope: only the Output paths changed.
- **Notes/hazards:** **Cause 1 is a fault of the app.** `pool.sort(() => Math.random() - 0.5)` favours some places, so an offline display showed some posters over twice as often as others and 40 draws could miss one. Shown by counting which entry comes first over 2,000,000 such shuffles, and by 8000 sets of 40 draws through the real `random()`. The existing 40-draw cases stay as they are: with a fair draw the four-entry case misses about once in 24,900 (it was 1 in 387). `random()` still tries another entry when a stored image is missing, still honours `excludeKey`, the limit and the selection, and returns null for an empty pool. "Equally often" holds among the entries that can be drawn: those left after `excludeKey`, the limit and the selection, without the ones whose stored image is missing. A missing image does not make its neighbour more likely. **Cause 2 is a fault of the test.** The helper answers correctly, but one look reads every process on the machine and takes seconds on a loaded host, longer than the test's 1500 ms. Shown by timing one look with and without load. `scripts/device-helper.mjs` is not changed. The case at line 517 fails from the same cause through its 15 s limit: a `timeout` in this file is a guard against a hang, not a measure of speed, so where a case makes real looks at `/proc` it must leave room for them (the longest look measured was 3.4 s, and that case makes four, which leaves no room in 15 s once a second load runs; its limit becomes 60 s). **The conductor's mutant for criterion 2:** with `m[1] !== 'Z'` taken out of `groupAlive`, the case must fail. The conductor makes that change in a scratch clone; it is not part of the command. Hazard: the generator put in place of the random source is taken out again when the case ends, also when it fails.

### 86. `followup-fixes` — What runs 11 and 12 left open
- **Goal:** the first server's address is cleaned like the others'; a server with a name is called by it; the PIN prompt says what it is for; and coming back from the position tool asks for the PIN.
- **Requirements:** R-SRC-4, R-KIOSK-1, R-KIOSK-2, R-PLAY-1, R-SET-5 · **Rulings:** D165 4, D178 2, D179 3, D183, D188 5, D241 · **Mode:** afk · **Tags:** ui · **Blocked by:** `flaky-tests` (order only: its load run)
- **Output:** `js/settings.js`, `js/sources/index.js`, `js/engine.js`, `js/main.js`, `js/kiosk.js`, `js/pin-gate.js`, `js/position.js`, `js/settings-ui.js`, `css/app.css` (only if case K2 needs it), `tests/settings.test.js`, `tests/sources.test.js`, `tests/reload.test.js`, `tests/kiosk.test.js`, `tests/e2e/multi-server.spec.mjs`, `tests/e2e/kiosk.spec.mjs`, `tests/e2e/play-now.spec.mjs`, `tests/e2e/selection.spec.mjs` (D244: only the console line that case 25 waits for, which now names the server "Mock Plex")

What a household is told when servers do not answer. The name is the stored name; a server with none is called by its type ("Plex"), as now. The names told are the distinct names of the servers concerned, each said once, in the stored order (the order of the server list). Which servers are concerned does not change: the pill and the limited card count every server in the list, also one that answered; the empty card and the notice count only servers that failed (see the facts):

| # | Household and failure | Empty card and notice | Pill and limited card | Today |
|---|---|---|---|---|
| N1 | one server, named "Den" | "Could not reach Den (network or CORS error)." | "Can't reach Den"; "… while Den is unreachable." | "Plex" in all of them |
| N2 | one server, no name | "Could not reach Plex …" | "Plex" | same |
| N3 | several servers that share the name "Den", all down, of one type or two | "Could not reach Den …"; a sentence that would be the same for both is said once, now playing on or off | "Den", with "is" | type names, or the card says it twice |
| N4 | two different names, both down | each named once | "Den and Attic", with "are" | same |
| N5 | two different names, one down, the other returns no posters | the failing server's name | "Den and Attic": the pill counts the server that answered too, as today | the card says "Plex"; the pill already says this |
| N6 | one named and one unnamed Jellyfin, both down | "Den" and "Jellyfin", once each | "Den and Jellyfin" | same |
| N7 | a server that answers with an error (timeout, refused sign-in, HTTP error, unreadable reply) | the same rule: the type's name in the message becomes the server's name | as N1 to N6 where the pill shows | "Plex" |
| N8 | a message that names no type ("That library item no longer exists."), or advice about an empty selection | unchanged when one server fails; when several fail, the name goes in front of it, as now | — | same |
| N9 | TMDB | "TMDB", also when an old server name is still stored | "TMDB" | same |
| N10 | three servers, "Den", "Den" and "Attic", all down | Den, then Attic, once each | "Den and Attic", with "are" | with now playing on the card says Den twice; with it off the card follows the order of the chosen libraries; the pill already says this |
| N11 | two servers named "Den", one down, the other returns no posters | "Den", once | "Den", with "is" | the card says the type; the pill says the type names |

When the PIN is asked on the way back from the position tool:

| # | Case | Right result | Today |
|---|---|---|---|
| P1 | no PIN saved; Done or Escape; kiosk mode off or on | the sheet comes back at once | same |
| P2 | a PIN saved; Done; kiosk mode off or on | the prompt opens; the right PIN brings the sheet back with the new values, and Cancel on the sheet still restores the old ones | the sheet opens with no prompt |
| P3 | a PIN saved; Escape | as P2 | as P2 |
| P4 | the prompt is cancelled (its Cancel, or Escape) | the position tool is still on, with the bar, the values and focus on Done; the sheet stays closed; that Escape does not ask again | — |
| P5 | a wrong PIN, or the PIN is locked | the prompt says so and stays, as everywhere else | — |
| P6 | digits, arrows, `+`, `-` or Enter typed in the prompt | the poster does not move | — |
| P7 | Done pressed twice | one prompt | — |
| P8 | Open settings on a notice or a card while the tool is on, a PIN saved | one prompt, then the sheet; no second prompt | same |
| P9 | a PIN set or removed in the sheet and not saved yet | the saved PIN decides, as for every other prompt | — |
| P10 | the Allowed devices list was open before the tool | after the one PIN it is still open with its changes, and is not read again | no PIN |

What the prompt's title says (it is also the dialog's accessible name; the note under the keypad does not change):

| Asked by | Title |
|---|---|
| Settings by any route, and back from the position tool | Enter PIN to open Settings |
| Diagnostics | Enter PIN to open Diagnostics |
| Show allowed devices | Enter PIN to show the allowed devices |
| Play now | Enter PIN to use Play now |
| Show, for the token | Enter PIN to show the token |
| Show, for the TMDB key | Enter PIN to show the TMDB key |
| Export with the token | Enter PIN to export the token |
| Import | Enter PIN to import settings |
| Reset everything | Enter PIN to reset everything |
| Turn off "unwatched only" | Enter PIN to change this setting |

A request that comes while a prompt is open shares it, and the first one's words stay. Setting a new PIN ("New PIN", "Confirm the new PIN") does not change.

- **Acceptance criteria:**
  1. `test -f tests/settings.test.js && node --test --test-reporter=tap --test-name-pattern='the first server address is cleaned on load as the others are' tests/settings.test.js | grep -E '^ok [0-9]+ - the first server address is cleaned on load as the others are$'` — a table: for `"http://jf:8096 /"`, `"http://jf:8096 / /"`, `"http://jf:8096/ "`, `" http://jf:8096"` and `"http://jf:8096"`, `sanitize({ serverUrl }).serverUrl` is `"http://jf:8096"`, the same as `addressOf` and `cleanServer` give, and loading it again changes nothing; `""` and a value that is not text give `""`. Today the first gives `"http://jf:8096 "` and the second `"http://jf:8096 / "`.
  2. `out=$(npm run test:e2e -- multi-server 2>&1); rc=$?; printf '%s\n' "$out" | tail -60; test $rc -eq 0 && test "$(printf '%s\n' "$out" | grep -oE '^  ok  (25|26|34|35|36|40|41|42|43|44) ' | sort -u | wc -l)" = 10` — cases 25, 26, 34, 35 and 36 now assert N1, N5 and N3 in place of today's words (26 also the pill of N5), and each prints exactly one `check` line, which starts with its number, as each new case does. New: **40** two servers named "Den" with now playing on: the card says "Could not reach Den" once (today twice). **41** one server named "Den" that refuses the sign-in: "Den rejected the token (unauthorised)." (today "Plex rejected …"), with no pill. **42** TMDB with an old `serverName` stored, down: "TMDB" in the card and the pill (a guard). **43** (N10) "Den", "Den" and "Attic" all down, Attic's library chosen first, with now playing on and then off: the card says "Could not reach Den" once and then "Could not reach Attic" once, and the pill "Den and Attic" (today Den twice, then Attic first). **44** (N11) two servers named "Den", one down and one with no posters: "Could not reach Den" once in the card and "Den" in the pill, no type name in either. Unchanged cases that guard the rest: **38** (N6, the pill and the limited card).
  3. `test -f tests/kiosk.test.js && node --test --test-reporter=tap --test-name-pattern='the PIN prompt says what it is for' tests/kiosk.test.js | grep -E '^ok [0-9]+ - the PIN prompt says what it is for$'` — `verify` with words shows "Enter PIN to …"; with none, "Enter PIN"; a second request while it is open keeps the first words; the next prompt has its own words and not the last one's. Today the title is always "Enter PIN".
  4. `out=$(npm run test:e2e -- kiosk play-now 2>&1); rc=$?; printf '%s\n' "$out" | tail -150; test $rc -eq 0 && test "$(printf '%s\n' "$out" | grep -oE '^  ok  (K1|K2|K3|K4|K5|K6|W1|W2|P6d) ' | sort -u | wc -l)" = 9` — each case prints exactly one `check` line, which starts with its number. In `kiosk.spec.mjs`: **K1** each route of the title table except Allowed devices and Play now opens a prompt with its title. **K2** the longest title fits: at 844x390 with rotation 270 the prompt is inside the viewport and nothing in it is cut off. **K3** P2 and P3, kiosk mode off and on (today the sheet opens with no prompt). **K4** P4, P5, P6 and P7; for P5, a wrong PIN: the prompt says so and stays, and the tool is still on behind it; the same when the PIN is locked. **K5** P8 and P9. **K6** P1, kiosk mode off and on (a guard). In `play-now.spec.mjs`: **W1** and **W2** the titles for Allowed devices and Play now. **P6d** changes to P10.
  5. `npm run test:e2e -- position status jellyfin emby tmdb selection followups preset first-run settings-sheet`
  6. `npm test`
  7. `node scripts/check-precache.mjs`
  8. `test -f tests/sources.test.js && out=$(node --test --test-reporter=tap tests/sources.test.js | sed -nE 's/^ok [0-9]+ - (a server name with a dollar sign is shown as written|every kind of failure names the server, not its type|a failure that names no server type keeps its words, with the name in front only when several fail)$/\1/p' | sort -u); printf '%s\n' "$out"; test "$(printf '%s\n' "$out" | grep -c .)" = 3` — three new cases. **Dollar sign:** servers named `A$&B` and `A$'B`, down: the message holds the name as written (today "APlexB" for the first). **Every kind (N7):** one server named "Den", a Plex and then a Jellyfin one, built as `js/main.js:96` builds it: for a timeout, an HTTP error, a reply that cannot be read and a refused sign-in, the error of the engine's `decide()` is the adapter's own message with "Den" in place of the type's name (today the type's name). **No type (N8), a guard:** two servers whose errors name no type (an XML reply in node, "Unexpected XML response."): "Den: …" and "Attic: …", as today; the same error from one server, named or not: its own words, nothing in front.
  9. `test -f tests/reload.test.js && node --test --test-reporter=tap --test-name-pattern='a wanted reload waits while the PIN prompt of the position tool is open' tests/reload.test.js | grep -E '^ok [0-9]+ - a wanted reload waits while the PIN prompt of the position tool is open$'` — a guard: with a reload due, it waits while the tool is on and the prompt open, still waits when only one of the two is left, whichever it is, and goes once neither is.
  10. scope: only the Output paths changed.
- **Notes/hazards:** `addressOf` is not changed: it is idempotent since 2.4.3, and its table test stays. The comments above the rows at `tests/settings.test.js:981-996` say that the first address is kept with a trailing space; they become untrue and are corrected, and the rows' results stay. Hazard: a server's name is the household's own text: it is set as text, never as markup, and a name that holds `$&` or `$'` is shown as written (`named` uses `String.replace` with the name as the replacement, which reads those as patterns; criterion 8). N6's card is guarded by the case at `tests/sources.test.js:684` (one named and one unnamed server, both down), N8's advice about an empty selection by `tests/engine.test.js:1015`, and N9 by case 42; those two unit cases stay as they are. Hazard: N5 changes D165 4 and D179 3, and N1 and N3 change D183 1; those entries are not edited, the new ruling amends them. Hazard: the position tool listens for keys on `document` (`js/position.js:137`, `onKeyDown`), so keys typed in the prompt reach it unless it is told to ignore them; without that, Escape in the prompt asks again (P4) and the arrows move the poster (P6). Hazard: an automatic reload waits while the tool is on (D86) and must still wait while its prompt is open (criterion 9). The longest title was measured and fits (see the facts), so `css/app.css` should not be needed. Hazard: the Settings sheet's Test connection line keeps its own words. **The focus ring needs no code** (see the facts); it is closed in `release-2.5.3`.

### 87. `release-2.5.3` — Version 2.5.3 and the docs
- **Goal:** `VERSION` is 2.5.3, and README, Roadmap, the spec and the validation checklist describe it. No "What's new" notice: the marker stays at 2.5.0, as in 2.5.2 (D231 4).
- **Requirements:** R-REL-1 · **Rulings:** D13, D79, D241 · **Mode:** afk · **Tags:** docs · **Blocked by:** `fade-fixes`, `flaky-tests`, `followup-fixes`
- **Output:** `sw.js`, `js/main.js`, `package.json`, `package-lock.json`, `Roadmap.md`, `README.md`, `docs/spec.md`, `docs/validation/real-server-extended.md`
- **Acceptance criteria:**
  1. `grep -q "VERSION = '2.5.3'" sw.js && grep -q "VERSION = '2.5.3'" js/main.js && test "$(grep -c '"version": "2.5.3"' package.json package-lock.json | awk -F: '{s+=$2} END{print s}')" = 3`
  2. `grep -qE '^## .*Done in 2\.5\.3' Roadmap.md && grep -q "WHATS_NEW_VERSION = '2.5.0'" js/main.js`
  3. `test -f Roadmap.md && ! grep -qE '^- \*\*(.addressOf. is not idempotent|The fade-end fallback timer|Fit inside, then cover, during a fade|Two flaky tests|A single named server|A focus ring after a pointer click)' Roadmap.md && grep -q "Smart crop's focus rule" Roadmap.md && grep -q 'Backdrop art offline and on a Pi' Roadmap.md && grep -q 'real screen reader' Roadmap.md` (what is done is gone from the open lists; what is left stays; each "gone" pattern is tied to a line that starts `- **`, so the "Done in 2.5.3" part may quote the old words, but none of its lines starts with one of them in bold)
  4. `grep -q '^Current version: \*\*2\.5\.3\*\*' docs/spec.md && grep -q '2\.5\.3' README.md && grep -q 'Enter PIN to' docs/spec.md && grep -q 'V1-N14' docs/validation/real-server-extended.md && grep -qF 'the outgoing poster keeps its own fit until its fade has ended' docs/spec.md && grep -qF 'every cached poster that matches is equally likely' docs/spec.md && grep -qF 'a server with a name is called by it' docs/spec.md && grep -qF 'Done and Escape ask for a saved PIN' docs/spec.md && grep -qF 'coming back from the position tool' README.md` (the last five are the wording the docs must use, see the Notes)
  5. `npm test && npm run test:e2e && node scripts/check-precache.mjs` (once, by the conductor, after the memory gate)
  6. scope: only the Output paths changed.
  7. narrated: keep-docs-current over `db7fbb68..HEAD` inside the phase; the anchored documentation review APPROVE on disk.
- **Notes/hazards:** The docs that change: `docs/spec.md` R-FILL-3 (the end of the fade, the outgoing poster's fit), R-SEL-1 (offline, every matching poster is equally likely), the server list part of R-SRC-4 (`docs/spec.md:404`, the names), R-KIOSK-1 (the prompt's words) and R-SET-5 (Done and Escape ask for a saved PIN), and a traceability row; README "The PIN" (`README.md:367`: add coming back from the position tool). Each uses this wording, word for word, which criterion 4 looks for: R-FILL-3 "the outgoing poster keeps its own fit until its fade has ended"; R-SEL-1 "every cached poster that matches is equally likely"; R-SRC-4 "a server with a name is called by it"; R-SET-5 "Done and Escape ask for a saved PIN"; README "coming back from the position tool". Row **V1-N14 (verify)**, in section N: on a real slow device, with Gap fill on and posters of different shapes, no band snaps to black and no outgoing poster jumps during the cross-fade. The Roadmap's "Done in 2.5.3" says that the `addressOf` and focus ring entries were closed because the code already did it. "2.5.3" is on its branch, not on `main`, until the owner says so. No tag, GitHub release, pull request or merge (D13, D79).

### Run 15 (2.5.3) graph, tags and ports

| Phase | Blocked by | Tags | Builder ports |
|---|---|---|---|
| `fade-fixes` | `flaky-tests` (order only) | ui | 18500/18821 |
| `flaky-tests` (first, alone) | — | — | 18510/18831 (no browser run) |
| `followup-fixes` | `flaky-tests` (order only) | ui | 18520/18841 |
| `fade-watch-fix` (D245) | `fade-fixes` | ui | 18500/18821 |
| `release-2.5.3` | `fade-fixes`, `fade-watch-fix`, `flaky-tests`, `followup-fixes` | docs | 18530/18851 |

The `node --test … | grep -E` criteria print the `ok` line and must not use `grep -q`, which closes the pipe while node still writes. A criterion of that form fails when the named case is missing, fails or is skipped. The named cases are top-level `test(...)` calls, not inside a `describe`, whose `ok` line is indented and would not match. The browser criteria count distinct case numbers (`sort -u`), so two lines for one case cannot stand in for a missing one. `closer forms` cannot read this plan's phase headings, so each phase's pre-flight runs its commands on today's tree instead. The browser criteria take longer than two minutes on the devbox (`gap-fill` 102 s, `fill smoke display-decode position` 266 s, `kiosk play-now` 137 s, criterion 5 of `followup-fixes` 682 s), and `tests/e2e/run.mjs` stops a single spec at 180 s (`E2E_SPEC_TIMEOUT`).

The conductor holds the order: `flaky-tests` is built and verified first, alone; `fade-fixes` and `followup-fixes` start after its criterion 3 has run for the last time. Those two share no Output path and may run together, each in its own worktree. None of the three edits `docs/spec.md`, `README.md` or `Roadmap.md`; `release-2.5.3` does it for all. Criterion 3 of `flaky-tests` loads every CPU, so no browser suite runs beside it. Reviewers get 18600/18921 and 18610/18931, the conductor 18700/19021. (A mock Plex port also takes the ports 1000 and 2000 above it, `tests/e2e/lib.mjs:27-28`.)

### Rulings the owner has not seen

Each is the recommended choice under D241; he may overturn any of them.

1. **A late fade is waited for with no upper limit** (E2). A limit would bring the snap to black back on a slower device.
2. **When the fade's end is missed, the band is handed back at most 500 ms later** (E3), the margin the app has now.
3. **The outgoing poster keeps its own fit until it is gone** (T1, T2), except when Poster fit or Gap fill itself is changed (T6), so a live preview still shows at once.
4. **Under reduced motion the band still fades, as today** (E9). Stopping that too would be a new behaviour nobody asked for.
5. **Offline posters are drawn evenly.** The uneven draw was a fault, not a setting.
6. **A named server is called by its name everywhere a failure is told, also in a household of one** (N1, N3, N5; amends D165 4, D179 3 and D183 1). With two servers, "Could not reach Plex" does not say which one.
7. **Servers that share a name are called by that name, once** (N3; amends D183 1). It is the name the household gave them.
8. **Done and Escape in the position tool ask for a saved PIN, every time** (P2, P3; changes what case P6d pinned). The tool can be left on for hours, and one press then opened Settings. The cost is one more PIN after placing a poster.
9. **Cancelling that prompt goes back to the tool** (P4), so no placement is lost.
10. **Every PIN prompt says what it is for**, not only the two on the Roadmap; the words are in the title table.
11. **The focus ring entry is closed with no code**: the control that Open settings focuses today has its ring.
12. **The helper's look at `/proc` is not made faster.** Its answers are right; only the tests were too strict about time.
13. **When no fade runs, the band is handed back at most 500 ms after the app has looked** (E10, E11), the first look at `crossfadeMs` + 500 ms at the latest, with the cross-fade time in force when the fade-out began. So a cancelled fade never holds a band for good.
14. **Changing Poster fit or Gap fill during a fade gives each poster the new setting's result for its own shape** (T6). Any other setting that lays out again leaves each poster its own fit (T5).
15. **Names are told once each, in the order of the server list, and which servers are counted stays as it is** (N10, N11). So the pill can name a server that answered (N5).
16. **The outgoing poster's image stays until its own fade has ended** (O1; the owner's lists did not have it). It is the band's fault with a shorter margin.
17. **"Equally often" holds among the posters that can be drawn.** A missing image does not make another poster more likely.
18. **The helper test that makes four looks at `/proc` gets 60 s** in place of 15 s. The limit guards against a hang, not against a slow host.

Out of scope for run 15's 2.5.3 (D241): a check with a real screen reader (hands-on, stays with the owner); Smart crop's focus rule on real posters; the backdrop in the offline cache (2.9.0); a gentler reduced-motion rule for the gap fill; a focus ring on buttons that are focused by the app after a click elsewhere in the sheet, such as Position poster after Done; the kiosk `marquee`.

### Conductor's additions to the 2.5.3 section (D242)

- `flaky-tests`: the case near `tests/device-helper.test.js:612` also makes real looks at `/proc` and checks a time of 3000 ms. The rule of cause 2 holds for it as for every case in that file: a time bound there guards against a hang and does not measure speed, so it leaves room for the looks (at least 60 s where real looks are made). Criterion 3 runs the whole file and must be 0 of 20.
- `followup-fixes` (D246, from its review): while the PIN prompt is open over the position tool nothing moves the poster, a held drag included (it ends when Done or Escape is pressed); a held key does not ask again after a cancel. Case K4 pins both, still as one `K4` line. The kind that a failure of several servers carries is left as it is; `release-2.5.3` adds the Engineering backlog entry "When several servers fail in different ways, the card's buttons follow the order of the chosen libraries and its sentences the order of the server list".
- `fade-watch-fix` (D246, from its review): a look counts only animations that are not finished (`playState`), so a finished animation that keeps its end state never holds a watch or spins it; a new case **57** in `gap-fade` pins it (a finished `fill: 'forwards'` animation on a watched node: the band is handed back and the page stays alive), and criterion 3 then counts twelve cases, 46 to 57. Case 52 also asserts that the outgoing poster's object URL is released.
- `release-2.5.3`: the Roadmap's open entry "Allowed devices and Play now" keeps only "a check with a real screen reader"; its two finished items (the PIN prompt's words; Settings from the position tool) leave the open list. `test -f Roadmap.md && ! grep -qE 'the PIN prompt does not say what it is for|resumes without the PIN' Roadmap.md` is part of its criterion 3.

## Run 15 — 2.6.0: the marquee (D241)

Drafted on the owner's word (2026-12-25, D241: every stop is answered with its recommended default). It starts from the last commit of 2.5.3, on a new branch `2.6.0`, which is pushed when the release closes. No pull request, merge, tag or GitHub release unless the owner asks (D13, D79). Conventions are as in runs 3–14 and in the Preamble. Everything is tested against mock servers only: a server field or link form that no real server has proved is marked **(verify)** and gets a row in `release-2.6.0`. A cold reader found 32 gaps in the first draft; the rulings on them (D247) are worked into the tables and cases below. A second reader found seven more; the rulings on those (D247 too) are worked in as well.

There are nine phases, 88 to 96: the seven features, the release, and one enabling phase in front, `marquee-core`. Why it exists: every feature needs a setting, a control in the sheet, a place on the stage and a call from `js/main.js`. Those edits all fall in the same six files (`js/settings.js`, `js/settings-ui.js`, `js/main.js`, `js/display.js`, `index.html`, `css/app.css`), so without it no two features could be built at once. `marquee-core` makes those edits once, with modules that do nothing yet. After it, each feature fills its own module.

Facts this section stands on (each read or run on 2026-12-25 at 6ccfc5ba, which has all the app code of 2.5.3; its release phase changes only version strings and docs. Lines move as phases land, so a builder searches for the quoted text):

*Frames*
- `FRAMES` holds three entries `{ id, name, src, window: { x, y, w, h } }`, in percent of the image (`js/frames.js:3-22`): `marquee` 7.3/14.6/85.6/80.8, `marquee-narrow` 7.4/15.0/85.5/80.3, `marquee-glow` 7.3/16.0/85.6/78.9. `findFrame(id)` gives null for an unknown id (`:27`). An unknown id falls back to the marquee's image (`js/display.js:137`) but not to its declared window.
- All three PNGs have the words NOW SHOWING drawn into the lintel. Measured on the pixels: the words fill x 8.7–91.5 %, y 2.5–8.3 % (`marquee`); x 8.8–91.4, y 2.5–8.5 (`marquee-narrow`); x 8.7–91.3, y 2.7–9.1 (`marquee-glow`). The lintel behind them goes from about rgb(56, 16, 0) at 2 % to rgb(76, 29, 0) at 8 %. By eye the ring of bulbs starts below 10 % in all three.
- Precache today: 52 files, 3,655,021 bytes; the three frames are 2,728,094 of them (`sw.js:8-62`, `:53-55`). `scripts/check-precache.mjs` checks that every `SHELL` entry exists and that every file under `js/` is listed. It does not notice an unlisted image or stylesheet.
- `loadFrame` decodes the image and then swaps it, and takes the frame's aspect from `naturalWidth / naturalHeight` (`js/display.js:135-158`). An SVG therefore needs a `width` and a `height`.
- `setBrightness(level, target)` puts a `brightness()` filter on `#frame`, or on `#stage` (`js/display.js:457-463`). Anything new that is drawn on the frame must get the frame's filter too.
- **Today everything waits for the frame.** `apply(s)` takes the new settings, then waits for `loadFrame`, and only then lays out and redraws the title card (`js/display.js:464-476`). A Save that asks a server who it is stores the early settings and calls `enforceOnScreen()` (`js/main.js:698-700`), but `display.apply` comes only after the answers (`:702`, `:722`).
- The repository has no `LICENSE` file.

*Posters, settings and the display*
- `apply(s)` gets the settings in force, `resolveSettings(state.settings, new Date())` (`js/main.js:143`, `:212`, `:722`). A profile's bundle always holds a `frameId`, `marquee` by default (`js/profiles.js:41`). While one is in force the resolved settings have `profileName` (`js/profiles.js:155-164`).
- A live preview sends the sheet's own values through `applySettings(s, { persist: false, preview: true })` (`js/main.js:848`). The keys it carries are `LIVE_KEYS` (`js/main.js:648-669`), and case LP5 of `settings-sheet.spec.mjs:926` demands that they are exactly the named controls inside `data-live` sections.
- The sheet binds every control whose `name` is a settings key: a checkbox as a boolean, anything else as text (`write`, `js/settings-ui.js:240`; `readControls`, `:293`). It has no form for a list.
- `sanitize` drops keys that are not in `SCHEMA` (`js/settings.js:159-282`, `:319`). `crossfadeMs` is `[1200, num(0, 10000)]` (`:228`).
- Now playing wins over a pinned poster, and a pinned poster replaces the rotation (`js/engine.js:290-315`). A poster's `source` is `now-playing`, `static`, `random` or `cache`. When the server stops answering, `handleFailure` calls `display.setNowPlaying(null)` but the poster stays up, still with `source: 'now-playing'` (`js/main.js:408`, `:417`). An image that cannot be fetched goes to `handleFailure` as well (`throw new Error(`, `js/main.js:315`; `:393`): a cached poster may follow, and the next try comes after the backoff (`:462`).
- A poster that is not allowed comes off through `blockPoster`: `body.poster-blocked`, `currentPoster = null` (`js/main.js:182-194`). The css rule names each element it hides (`css/app.css:75`), so each new overlay must hide itself under it. A poster that is still leaving is taken off with `.cut` (`js/main.js:169`).
- The random draw is `pickRandom` over the pool after `pickable` has filtered it (`js/engine.js:221-228`, `:327`). The pool holds at most `randomPoolSize` titles, so a title outside it is never drawn.
- **A pixel-shift glide and a fade can overlap today.** The shift timer runs `shiftStep++; layout();` every `pixelShiftMinutes` and does not look at the fade (`js/display.js:121-133`). The glide is `translate 1.5s` on `.stage` (`css/app.css:55`).
- **Reduced motion changes posters at once today**, not with a fade: `.poster-layer, .stage … { transition: none }` (`css/app.css:724-726`). Case 51 of `gap-fade.spec.mjs` (phase 84) pins that.
- A reload waits `crossfadeMs` + 250 ms after a draw (`js/reload.js:69`).
- **Where the limit is checked at a draw.** `showPoster` asks `if (!allowedOnScreen(poster) || !inSelectionNow(poster)) return false;` before `await display.show(poster, image, { logo });` and again after it (`js/main.js:238`, `:241`, `:245`). `show` changes the layers in the task in which the image is decoded, so there is no later wait today. The second check comes after the change and answers with `blockPoster()`, which takes the poster that was there away too. `showPoster` also takes `.cut` off the layers before `display.show` begins (`:239`). `tick` returns while another runs (`if (!engine || state.busy) return;`, `:341`), so the app asks for one poster at a time. A refused poster is followed by another after `REFUSED_RETRY_MS` = 1000 ms (`:133`, `:391`).
- **Whose session is told.** `updateNowPlaying` gives the display the session only while `shown.source === 'now-playing' && shown.ratingKey === session.ratingKey && allowedOnScreen(shown)`, else null, at the end of a tick (`js/main.js:225-230`). The engine drops a session above the limit: `np = null; // above the limit or unrated: nothing is playing` (`js/engine.js:297`).
- **Kiosk mode is the settings key `kioskMode`** (`kioskMode: [false, bool],`, `js/settings.js:272`); `js/main.js` reads nothing else (`document.body.classList.toggle('kiosk', state.settings.kioskMode)`, `:1345`). `resolveSettings` starts from `{ ...settings, maxContentRating: limit }` (`js/profiles.js:157`) and no profile holds the key (`BUNDLE_KEYS`, `js/profiles.js:19`), so the settings in force carry it. It is not in `LIVE_KEYS`: a preview is `{ ...prev, … }` with the live keys only (`js/main.js:684`), so it keeps the saved `kioskMode`.
- `.poster-box` has `overflow: hidden` (`css/app.css:58-62`): a layer is clipped to the poster box. The box is the frame's window only while Size is 100 % and nothing is offset. With no frame the window is the whole stage (`NO_FRAME`, `js/frames.js:24`).
- **The fade watch** (`afterFade(node, first, done)`, `js/display.js:33-57`; phases 84 and 84b). It looks at the watched node only, not at its children: the tint for the band (`gapHandBack ||= afterFade(el.gap.firstElementChild, fade + 500, …`, `:277`) and the leaving layer for its image (`imageWatches.set(prev, afterFade(prev, (settings?.crossfadeMs ?? 0) + 200, …`, `:564`). It ends at a `transitionend` with no fade running, or at its one timed look. A fade that still runs at the look is waited for by its own `finished` promise, with no upper limit. What counts as running is `node.getAnimations().filter((fade) => fade.playState !== 'finished')` (`:40`): CSS transitions, CSS animations and the Web Animations API alike. Only a CSS transition sends `transitionend`. Today `css/app.css` has only transitions on the layers and the tint, and no file in `js/` calls `.animate(`.
- **A layer that is still fading out loses its picture when the next poster loads into it.** `show` takes the layer that is not in front, ends its watch (`imageWatches.get(next)?.()`, `js/display.js:524`) and sets `next.src = url;` (`:530`) before the decode (`:533`). Each layer has its own `--poster-fit` (`:420`), and the leaving one keeps its own (`refitOutgoing`, `:200-208`). The last part of case 52 of `gap-fade.spec.mjs` holds the `decode()` of a poster layer and expects the new poster's `src` on that layer meanwhile; case 18 of `content-rating.spec.mjs` holds a decode by the image's `alt`.
- `tests/e2e/run.mjs` takes a spec by its exact name: `const file = join(DIR, `${name}.spec.mjs`);` (`:43`; "exact names", `:4`). So `-- captions` never runs `info-captions.spec.mjs`, and no spec name here needs to change.

*What the adapters give today*
- No adapter gives a release date, an added date, a tagline or cast. Plex: `toPoster` (`js/sources/plex.js:122-159`) has `rating` and `audienceRating`; an XML reply keeps only the `Genre` children (`:33-35`). Jellyfin and Emby ask for `CustomRating,Overview,Genres,GenreItems,ProviderIds,Studios` (`js/sources/jellyfin.js:20`) and share one `toPoster` (`:68-95`). TMDB reads the details of every title it lists (`read`, `js/sources/tmdb.js:244-248`), and uses `release_date` for the year only (`:138-145`).
- `machineIdentifier({ id })` is a member of the Plex adapter only (`PLEX_ONLY_MEMBERS`, `js/sources/index.js:96`). Every adapter must have the members in `SOURCE_MEMBERS` (`:91`).
- **What a reply holds for an episode's series.** Plex: the series' key, `grandparentRatingKey`; the poster's `ratingKey` is that key, but falls back to the episode's own: `String(isEpisode ? m.grandparentRatingKey || m.ratingKey : m.ratingKey)` (`js/sources/plex.js:139`). No series TMDB id: "a reply carries no show TMDB id, so an episode gets none" (`:105`), and no series score. Jellyfin and Emby: `SeriesId` (`js/sources/jellyfin.js:76`); `sessions()` also reads the series as an item (`const series = item.Type === 'Episode' ? found.get(item.SeriesId) : null;`, `:263`) with `ProviderIds` in `FIELDS` (`:20`), and keeps only its rating. TMDB has no episodes. On every server an episode's `audienceRating` is the episode's own. Over several servers `scoped` rewrites `ratingKey`, `thumb` and `backdrop` only (`const scoped = …`, `js/sources/index.js:284`).
- **What a cached poster holds today:** `ratingKey`, `title`, `year`, `thumb`, `contentRating`, `duration`, `libraryKey`, `genres`, `members`, `studios`, `companyIds`, `width`, `height`, `savedAt` and, for a TMDB title, `checkedAt` (`const meta = { … }`, `js/poster-cache.js:96`; `recorded`, `:32-40`). No score (`audienceRating` is set by every adapter: `js/sources/plex.js:153`, `js/sources/jellyfin.js:91`, `js/sources/tmdb.js:153`, but is not stored), no TMDB id (only a TMDB household's `ratingKey` `movie:<id>` says it), no media type, no item key of an episode's series apart from `ratingKey`, no server identifier. `machineIdentifier` is read from the server only for Play now (`js/main.js:932`), and the stored `serverId` may be `''` (`js/settings.js:182`).
- The Jellyfin mock does not list its series as an item: `SERIES` is used for images only (`scripts/mock-jellyfin.mjs:56`, `:349`, `:356`).
- The mocks: Plex title 3 is "Velvet Curtain", PG-13, `originallyAvailableAt` 1972-05-19; title 4 "Popcorn Skies", R, 1985-07-04 (`scripts/mock-plex.mjs`, `LIB1`, `LIB1_EXTRA`). No mock has an added date, a tagline, cast or a critic score of Jellyfin's kind. A TMDB mock movie's date is June 15 of its year.

*Schedule*
- `isPlausibleClock` is false before 2026 (`js/schedule.js:5`, `:57`). With such a clock `slotInForce` gives the strictest of the base limit, every slot and, when a slot names a profile, every profile (`js/limit-schedule.js:137-142`).
- `limitInForce` is the one limit every reader gets (`js/limit-schedule.js:176`). With the household toggle off it is `''`, and no slot or profile applies: `return base === NO_LIMIT ? { limit: NO_LIMIT, slot: null } : found;` (`:131`; `limitInForce` says the same at `:178`). That line comes after the clock is looked at, so a clock that is not set changes nothing: off is no limit. `createLimitWatch` compares the limit and the slot's profile once a second (`:272-297`), and its `onChange` takes a poster off that is no longer allowed or no longer in the selection (`js/main.js:205-219`), then applies the settings in force, the frame among them (`display.apply(inForceSettings())`, `:213`). It reads the clock through its option `now`; `resolveSettings` in `js/main.js` reads it again (`:143`). It is also called when the tab becomes visible (`:1425`). `nextLimitChange` returns at once when there are no slots (`js/limit-schedule.js:211`).
- `npm test` at this commit, on the devbox: 1430 of 1430 pass, in 12 s.

### 88. `marquee-core` — Settings, poster fields and seams for 2.6
- **Goal:** the settings keys, the controls, the poster fields and the module seams that phases 89 to 95 fill. Nothing on screen changes with default settings.
- **Requirements:** R-REL-1 (enabler for R-FRM-5, R-FRM-6, R-CAP-1, R-CAP-2, R-TRANS-1, R-DAY-1, R-QR-1) · **Rulings:** D241, Preamble convention 10 · **Mode:** afk · **Tags:** ui, risk:high (it changes the last check of the limit before a poster is drawn) · **Blocked by:** `release-2.5.3`
- **Output:** `js/settings.js`, `js/settings-ui.js`, `js/main.js`, `js/display.js`, `js/poster-cache.js`, `js/frame-choice.js` (new), `js/captions.js` (new), `js/info-caption.js` (new), `js/transitions.js` (new), `js/on-this-day.js` (new), `js/qr.js` (new), `js/sources/plex.js`, `js/sources/jellyfin.js`, `js/sources/tmdb.js`, `js/sources/index.js` (the comment that lists the poster's fields), `index.html`, `css/app.css`, `css/captions.css` (new), `css/info-caption.css` (new), `css/transitions.css` (new), `css/qr.css` (new), `sw.js` (`SHELL` only), `scripts/mock-plex.mjs`, `scripts/mock-jellyfin.mjs`, `scripts/mock-tmdb.mjs`, `tests/settings.test.js`, `tests/sources.test.js` (`tests/plex.test.js`, `tests/jellyfin.test.js`, `tests/emby.test.js`, `tests/tmdb.test.js` only where a case there compares a whole poster, a whole request or the whole member list), `tests/poster-cache.test.js`, `tests/frame-choice.test.js` (new), `tests/mock-plex.test.js`, `tests/mock-jellyfin.test.js`, `tests/mock-tmdb.test.js`, `tests/e2e/marquee-core.spec.mjs` (new), `tests/e2e/content-rating.spec.mjs` (case 18 only, D247); any other `tests/*.test.js`, only for a case that compares a whole settings object, poster, request or cache entry and now meets a new key or field (D248); `tests/e2e/metadata.spec.mjs` (case 6 only: the list of an index entry's keys, D249 4)

The settings. All are sanitized in `SCHEMA` of `js/settings.js`; a value outside the range gives the default, and a list loses its unknown and repeated entries. A frame id is known when `FRAMES` has it. "Live" means the control is inside a `data-live` section and its key is in `LIVE_KEYS`:

| Key | Type and range | Default | Control | Live | Read by |
|---|---|---|---|---|---|
| `frameRotation` | `off`, `daily`, `weekly` | `off` | select, Frame & layout | yes | `frame-styles` |
| `frameRotationFrames` | list of ids of `FRAMES`; an unknown id is dropped; an empty list means that the rotation is off | `[]` | checkboxes, one per entry of `FRAMES` | yes | `frame-styles` |
| `captions` | boolean | `false` | checkbox "Caption on the marquee", Frame & layout | yes | `marquee-captions` |
| `captionPlayer` | boolean | `false` | checkbox "Say which player" | yes | `marquee-captions` |
| `comingSoonDays` | whole number 0 to 60; 0 = never for an added title, also when its date lies ahead | `14` | number | yes | `marquee-captions` |
| `frameNowPlaying` | id of `FRAMES`, or `''` (no change); an unknown id becomes `''` | `''` | select: "Same frame", then `FRAMES` | yes | `marquee-captions` |
| `frameComingSoon` | as above | `''` | as above | yes | `marquee-captions` |
| `infoCaption` | `none`, `tagline`, `cast`, `score` | `none` | select, Frame & layout | yes | `info-captions` |
| `transition` | `crossfade`, `cut`, `fadeblack`, `slide`, `push`, `zoom`, `random` | `crossfade` | select, beside Cross-fade in Advanced | no | `poster-transitions` |
| `transitionMix` | list of the six styles other than `random` | `['crossfade', 'slide', 'push', 'zoom']` | checkboxes, shown while `transition` is `random` | no | `poster-transitions` |
| `transitionEasing` | `ease`, `linear`, `ease-in`, `ease-out`, `ease-in-out` | `ease` (today's, `css/app.css:71`) | select | no | `poster-transitions` |
| `transitionDirection` | `left`, `right`, `up`, `down`: the way the posters move | `left` | select, shown for `slide`, `push` and `random` | no | `poster-transitions` |
| `onThisDay` | `off`, `all`, `round` | `off` | select, What to show | no | `on-this-day` |
| `showQr` | boolean | `false` | checkbox, Frame & layout | yes | `qr-code` |
| `qrInKiosk` | boolean | `false` | checkbox, Kiosk | no | `qr-code` |
| `qrAllowLan` | boolean | `false` | checkbox, beside `showQr` | yes | `qr-code` |

The label of `crossfadeMs` becomes "Transition length"; its key, range and default stay. The key `seasons` is not made here: `seasonal-schedules` owns it whole.

The help sentences that the feature phases rely on. This phase writes each one word for word into `index.html`, on one line, in the help text that describes the control (`aria-describedby`), because it owns that file:

| # | Control | Sentence |
|---|---|---|
| H1 | `infoCaption` | TMDB gives no cast, so a TMDB title shows no line when the cast is chosen. |
| H2 | `onThisDay` | Turn on the caption on the marquee to see why such a title is shown. |
| H3 | `onThisDay` | Only the titles in the loaded poster pool are looked at, so a title outside the pool size is missed. |
| H4 | `showQr` | For a Plex title the code names your server by its identifier; it never holds your sign-in. |
| H5 | `showQr` | On a small frame window the code is not shown. |

The poster fields. An adapter leaves a field off when the server sends nothing usable. **An episode carries none of these five**, because its poster is its series'. `js/poster-cache.js` stores every field of this table and the next with an entry, so an offline poster has them:

| Field | Form | Plex (verify) | Jellyfin, Emby (verify) | TMDB (verify) |
|---|---|---|---|---|
| `releaseDate` | text `YYYY-MM-DD`, a real calendar date | `originallyAvailableAt` | `PremiereDate`, its first 10 characters | `release_date` or `first_air_date` |
| `addedAt` | milliseconds since 1970, above 0 | `addedAt` (seconds) × 1000 | `DateCreated`, parsed | never |
| `tagline` | trimmed text, at most 200 characters | `tagline` | first entry of `Taglines` | `tagline` of the details already read |
| `cast` | list of 1 to 3 names, in the server's order | `Role[].tag` (JSON, and the XML children) | `People` with `Type` `Actor`, `Name` | never (it would make every title's details reply much larger) |
| `criticScore` | whole number 1 to 100; 0 is "no score" and is left off | `rating` × 10, rounded | `CriticRating`, rounded | never |

The fields a link and an episode's score need. `tmdbId` and `tmdbType` exist already (never on an episode) and are now stored with a cached poster too:

| Field | Form | Plex | Jellyfin, Emby | TMDB |
|---|---|---|---|---|
| `itemType` | `movie`, `show` or `episode`; any other type: left off | `type` | `Type`: `Movie`, `Series`, `Episode` | `movie` for a film, `show` for a series |
| `seriesKey` | an episode's series, by the server's own id, never scoped, never the episode's own id | `grandparentRatingKey`; none sent: left off | `SeriesId` | never |
| `seriesTmdbId` | an episode's series, digits as text | never: no reply holds it (verify) | `ProviderIds.Tmdb` of the series item that `sessions()` already reads (verify) | never |
| `seriesCriticScore`, `seriesAudienceRating` | an episode's series; the first as `criticScore`, the second above 0 and at most 10 | never: no reply holds them (verify) | `CriticRating` and `CommunityRating` of the same series item (verify) | never |
| `audienceRating` | a number, out of 10; exists already and does not change; now stored with a cached poster too, but not from an episode, whose own score is not its series' | `audienceRating` | `CommunityRating` | `vote_average`, above 0 |
| `serverIdent` | the server's own identifier, as text | from the member `machineIdentifier` (C12) | never: no link needs it | never |

A new name, `itemType`, and not Plex's `kind`: Play now offers itself on a poster with `kind` and `playKey` (`js/play-now.js:37-38`), and a cached poster or another server's must not get it. With these two tables every field that the info line of phase 91 reads (`tagline`, `cast`, `criticScore`, `audienceRating`, `seriesCriticScore`, `seriesAudienceRating`, `itemType`) is set by each adapter that has it and is stored.

Interfaces this phase ships. The names and shapes are fixed; the bodies marked "nothing yet" are filled by the phase named:

| Export | Contract | Filled by |
|---|---|---|
| `js/frame-choice.js` `frameInForce(settings, { poster, session, date })` | a frame id. Now: `settings.frameId`. Never throws | `frame-styles`, then `marquee-captions` |
| `js/captions.js` `createCaption({ el })`, `js/info-caption.js` `createInfoCaption({ el, titleCard, playerLabel, progress, qr })`, `js/qr.js` `createQr({ el, getClient, log })` | an overlay `{ update(ctx) }`; nothing yet | `marquee-captions`, `info-captions`, `qr-code` |
| `js/transitions.js` `transitionFor(settings, { reducedMotion, last, random })` | `{ style, ms, easing, direction }`. `ms` is the length of the posters' change. Now: always `crossfade` and `ease`, with `crossfadeMs`, or 0 under reduced motion | `poster-transitions` |
| `js/on-this-day.js` `occasionOf(poster, date, mode)` | `null`, or `{ years, round, text }`. Now: `null` | `on-this-day` |
| `display.show(poster, image, { logo, session, allowed })` | `session`: the session that belongs to this poster, or null, so `ctx.session` is right from the first task. `allowed()` is asked in the task that puts the poster on screen, after every wait `show` makes. Resolves `'shown'`; `'refused'` (`allowed()` said no: nothing on screen changed); or `'replaced'` (a later `show` took its place while it waited). Rejects when the image cannot be decoded, as today | `poster-transitions` adds waits, not another contract |
| `display.onLayout(fn)` | `fn(ctx)` runs at the end of every layout, after a change of poster, session or settings (in the task of that change, C13), when another frame has come on, on a new local day, and when a transition has ended | — |
| `display.apply(s, date)` | as today, with the date for which `s` was worked out. The layout, the title card and the overlays get `s` in the same task; only another frame comes later (C13) | — |
| `display.checkFrame(date)` | called once a second by `js/main.js`, after the limit watch and with the same date (C15); works out the frame and the `ctx` again only when the local day has changed since the last `apply` or `checkFrame`, or when a frame that failed is due to be tried again (C4) | — |
| `display.endSession()` | the `ctx` has `session: null` from this task on (C14); the progress bar and the player label stay with `setNowPlaying`, as today | — |

`ctx` is `{ poster, session, settings, date, frame, box, rotation, moving }`. `poster` is null when nothing is on screen or it was blocked; `session` is the session of the poster on screen (the same item) or null, never one that the limit hides or that belongs to another title; `settings` are the settings in force, so `settings.kioskMode` says whether kiosk mode is on, and in a preview it is the saved value; `moving` is true from the task that starts a transition to the task in which it has ended (for the crossfade as phases 84 and 84b define the end), and never true for a change of 0 ms; `frame` is the entry of `FRAMES`, or null for a custom image or no frame; `box` is `{ stage: { w, h }, window: { x, y, w, h }, poster: { x, y, w, h } }` in stage pixels before rotation; `box` is null only before the first layout (D250 5). The stage gets three empty elements: `#caption` directly after `#frame`, and `#info-caption` and `#qr` inside `#poster-box`. `setBrightness` gives `#caption` the same filter as `#frame`. A new poster's frame is decoded before the change, and frame and poster change in the same task. `frameInForce` is asked at the same moments as the overlays get their `ctx`, with the same date, and at no other. For a poster that stays, every change (settings, session, day, a blocked poster) reaches the overlays in the task in which it happens, with the frame and the box that are on screen; nothing waits for a frame. When `frameInForce` then names another frame, only that frame waits for its decode, and it brings one more `ctx`, in the task in which it comes on. So the frame may follow the caption, but never changes ahead of it. A frame that is no longer the one named when its decode ends is not put on. `date` is the one that came with the last `apply` or `checkFrame`: the display never reads the clock for it, so a layout between two checks cannot join a new day to the settings of the old one.

What the seams must hold:

| # | Case | Right result |
|---|---|---|
| C1 | default settings | the frame, the poster box and the fade are as before this phase; the three new elements are hidden |
| C2 | one overlay throws | the poster still shows and the other overlays still get their `ctx`; one log line |
| C3 | the poster is blocked by the limit | every overlay gets `poster: null` in the same task |
| C4 | `frameInForce` names a frame that cannot be loaded, or that is not decoded within `DECODE_TIMEOUT_MS` (20 s, `js/display.js:13`) | the frame on screen stays, and the poster, the caption and the rotation go on with it. One log line for that id until it loads or another id is named. It is tried again no sooner than 60 s after it failed |
| C5 | the local day changes with the same poster up | the overlays get one `ctx` with the new date, and no poster is drawn |
| C6 | a list control (`frameRotationFrames`, `transitionMix`) is ticked, saved, reopened, cancelled | it saves as a list in the order of the options, shows ticked again, and Cancel restores it |
| C7 | night dim or frame brightness with target `frame`, then `stage` | `#caption` has the frame's filter, then none of its own |
| C8 | the limit, or the selection, changes while a decoded poster waits (for its frame's decode here; for a glide in phase 92) | it is checked in the task that would put the poster on screen, after every wait. A poster that is not allowed then is dropped and never seen; the poster on screen stays if it is allowed; the next one is taken after `REFUSED_RETRY_MS` |
| C9 | a second poster becomes ready while one waits | the later one takes its place; the first is never on screen, is not recorded as shown, and causes no draw of its own |
| C10 | a transition starts, and ends, also late | one `ctx` with `moving: true` and the new poster at the start, one with `moving: false` at the end; with `crossfadeMs` 0 or reduced motion never `moving: true` |
| C11 | a poster is stored in the offline cache and drawn from it | it has every field of the two tables, `tmdbId` and `tmdbType`; an entry of 2.5 has none of them until its title is seen online again |
| C12 | `showQr` is on and a Plex poster is drawn | `js/main.js` reads that server's identifier once per page and puts it on the poster and in its cache entry, also when the answer comes after the entry was stored. A failed read is tried again at the next poster. It never holds a poster back. With `showQr` off no request is sent |
| C13 | a change of settings (a Save, a live preview, a slot, profile or season coming into force) takes something off or tightens a rule: kiosk mode on, `showQr` off, `qrAllowLan` off, `captions` off, `infoCaption` `none`, a lower limit. It may name another frame too | every overlay has the new settings in that task, never later. Only the frame waits, for its own decode; when it cannot be loaded, C4. A Save that first asks a server who it is tells the overlays when its early settings are stored, not after the answers |
| C14 | the poll says that the session of the poster on screen is over, and another frame, or the next poster, is still loading | `js/main.js` calls `display.endSession()` as soon as `engine.decide` has answered, before it asks for an image or a frame. The frame that is up stays, with the words of a poster without a session, until the household's frame has decoded |
| C15 | the local day changes, the page starts, or the clock becomes plausible | one reading of the clock serves the whole check, once a second and when the tab becomes visible: the limit watch first, which applies the settings of the new day, then `checkFrame`, which finds that day already done when the watch has applied it. One task, one layout, and `frameInForce` never gets the new date with the settings of the day before |

- **Acceptance criteria:**
  1. `test -f tests/settings.test.js && out=$(node --test --test-reporter=tap tests/settings.test.js | sed -nE 's/^ok [0-9]+ - (the 2.6 settings have their defaults and refuse what is out of range|the 2.6 list settings lose unknown and repeated entries|an unknown frame id for what is playing or coming becomes no change|settings saved by 2.5 load with nothing changed but the new keys)$/\1/p' | sort -u); printf '%s\n' "$out"; test "$(printf '%s\n' "$out" | grep -c .)" = 4` — the first is a table over every row above: the default, each allowed value, and one value outside (`comingSoonDays` 61, `transition` `wipe`) that gives the default. Wrong: 61 is clamped or kept. The second: `transitionMix` `['slide', 'slide', 'random', 'x']` gives `['slide']`; `frameRotationFrames` `['marquee', 'x']` gives `['marquee']`, and `['x']` gives `[]`; wrong: `x` is kept, and the rotation counts a frame that does not exist. The third: `frameNowPlaying` `'x'` and `frameComingSoon` `'x'` give `''`; wrong: `'x'` is kept, and the marquee takes the household's frame away while something plays. The fourth: a 2.5.3 object with a profile keeps every old value, the profile's `frameId` too.
  2. `test -f tests/sources.test.js && out=$(node --test --test-reporter=tap tests/sources.test.js | sed -nE 's/^ok [0-9]+ - (every adapter gives the 2.6 poster fields it can and leaves the others off|a release date is never moved to another day by the time zone|an episode carries none of the five title fields|an episode names its series and the score of its series apart from its own|a Plex reply in XML gives the cast too)$/\1/p' | sort -u); printf '%s\n' "$out"; test "$(printf '%s\n' "$out" | grep -c .)" = 5` — the first is the two field tables, one row per adapter, with a good value and an unusable one (`'1999'`, `'1999-02-30'`, an empty tagline, no actors, score 101). Second: `PremiereDate` `1999-03-31T00:00:00.0000000Z` read in a process with `TZ=America/Los_Angeles` gives `1999-03-31`; wrong: `1999-03-30`, from a build that goes through `Date`. A critic score of 0 is left off. Fourth: a Plex episode with key 501 and series 3 gives `itemType` `episode` and `seriesKey` `3`, and with no `grandparentRatingKey` no `seriesKey`; wrong: `501`, from the fallback of `ratingKey`. A Jellyfin and an Emby episode give `SeriesId`, and from the series item its TMDB id and scores; wrong: the episode's own `CommunityRating` or `ProviderIds.Tmdb`. Over two servers `seriesKey` stays bare while `ratingKey` is scoped.
  3. `test -f tests/poster-cache.test.js && out=$(node --test --test-reporter=tap tests/poster-cache.test.js | sed -nE 's/^ok [0-9]+ - (a cached poster keeps its 2.6 fields and an entry from 2.5 has none|a cached poster keeps what its code needs|a cached poster keeps what its score line needs)$/\1/p' | sort -u); printf '%s\n' "$out"; test "$(printf '%s\n' "$out" | grep -c .)" = 3` — wrong: `random()` returns the poster without `releaseDate`. The second (C11): a Jellyfin film with `tmdbId` 2001, a TMDB series, a Plex film with `serverIdent`, a Plex episode with `seriesKey` and a Jellyfin episode with `seriesTmdbId` each come back from `random()` with those fields and `itemType`, and `refreshRatings` gives them to an entry of 2.5; wrong: only the five title fields are stored. The third: a Plex, a Jellyfin and a TMDB film with only an `audienceRating` (8.1) come back from `random()` with it, and `refreshRatings` gives it to an entry of 2.5; a Jellyfin episode with its own 9.1 and `seriesAudienceRating` 7.4 comes back with 7.4 in `seriesAudienceRating` and no `audienceRating`; wrong: no score, so the line vanishes when the server is down, or 9.1 stored under the series' key.
  4. `test -f tests/frame-choice.test.js && out=$(node --test --test-reporter=tap tests/frame-choice.test.js | sed -nE 's/^ok [0-9]+ - (with default settings the frame in force is the one chosen in Settings)$/\1/p' | sort -u); printf '%s\n' "$out"; test "$(printf '%s\n' "$out" | grep -c .)" = 1`
  5. `for t in plex jellyfin tmdb; do test -f tests/mock-$t.test.js || exit 1; done; out=$(node --test --test-reporter=tap tests/mock-plex.test.js tests/mock-jellyfin.test.js tests/mock-tmdb.test.js | sed -nE 's/^ok [0-9]+ - (the (Plex|Jellyfin|TMDB) mock serves the 2\.6 fields)$/\1/p' | sort -u); printf '%s\n' "$out"; test "$(printf '%s\n' "$out" | grep -c .)" = 3` — one case per mock. Added date of title n: 2026-01-01 12:00 UTC plus n days. The Plex mock also gets `POST /__mock/release?ratingKey=&date=` and `POST /__mock/added?ratingKey=&at=`, which change one title's dates. The Jellyfin mock lists its episode and its series as items (`/Items?Ids=`) only after `jellyfin-sessions` with `kind=episode&series=1`; the series has `ProviderIds.Tmdb`, `CriticRating` and `CommunityRating`, each unlike the episode's own. Without `series=1` it answers as today, so the suites that rely on an unread series do not change.
  6. `out=$(npm run test:e2e -- marquee-core 2>&1); rc=$?; printf '%s\n' "$out" | tail -60; test $rc -eq 0 && test "$(printf '%s\n' "$out" | grep -oE '^  ok  (1|2|3|4|5|6|7|8|9|10|11|12|13|14|15|16|17|18|19|20) ' | sort -u | wc -l)" = 20` — **1** C1: stage, frame and box rectangles for the three frames equal numbers written in the spec, measured at this phase's starting commit; wrong: an empty element that takes room moves the box. **2** C2, with an overlay made to throw by a route that serves a changed `js/captions.js`; wrong: the empty card. **3** C3: with the limit lowered in Settings under an R poster, the test overlay's last `ctx` has `poster: null`; wrong: the old poster stays in it. **4** C4: a frame file answers 404. The poster changes and the old frame stays; the page's clock runs 59 s with a rotation in it: still one request for the file and one log line; past 60 s: a second request, still one line; then the file answers and the next try puts the frame on. Wrong: the frame goes, the poster does not change, or a request and a line each second. **5** C5: the page's clock passes midnight; wrong: no `ctx`, or one each second. **6** C6. **7** C7; wrong: `#caption` stays bright at night. **8** C8: a route serves a `js/frame-choice.js` that names another frame for the R title, and holds that frame's file; the R title is decoded and waits, the limit becomes PG in Settings, the file is let go: the R title is never on screen (its layer is never `active`), the PG poster stays, and a PG title follows; wrong: the limit is read only before the wait, or the screen goes black in between. **9** C9, with a display of the test's own, made in the page from `js/display.js` because the app asks for one poster at a time: A waits for its frame, B comes: B is shown, A never, and A's call gives `'replaced'`; wrong: A, then B. **10** C10 with `crossfadeMs` 4000 and the fade paused past its time, then with 0. **11** C12: with `showQr` on, one request for the identifier over three posters, and each cache entry holds it, also when the answer was held until a poster was up; with `showQr` off, no such request. **12** C13, with an overlay of the test's own (served as `js/qr.js`) that notes each `ctx`: one Save turns `kioskMode` on and names `marquee-narrow`, whose file the test holds back 20 s: a `ctx` with `kioskMode` true and the old frame comes in the task of the Save, and the new frame's `ctx` when the file is let go; the same for `showQr`, `qrAllowLan` and `captions` off, `infoCaption` `none` and a lower limit, each with a held frame; and once with a new server address in the same Save whose identity answer is held; wrong: the old settings stay in the `ctx` until the frame, or the server, has answered. **13** C14, with a served `js/frame-choice.js` that names `marquee-narrow` while the poster has a session: the title stops; the next poster's image is held, then the file of its frame: `ctx.session` is null before either is let go, the playing title's poster and `marquee-narrow` stay meanwhile, and at no moment is the other frame up with the old session in the `ctx`; wrong: the session goes only at the end of the tick, after both waits. **14** C15, with a served `js/frame-choice.js` that names `marquee-narrow` from the new day on, and the profile's frame while `profileName` is set: a slot at 00:00 names a profile with `marquee-glow`, under which the poster on screen stays allowed, and the clock passes midnight: the one frame change is to `marquee-glow`, with one layout for the new day, and `frameInForce` was never asked with the new date and no `profileName`; the same when the tab becomes visible after midnight, at a start on that day, and when the clock goes from 2020 to it; wrong: `marquee-narrow` first, from a `checkFrame` that runs before the watch.
  Cases 15 to 20 of criterion 6 (D250): **15** a second draw inside one cross-fade, held part-way, with the second poster (R) waiting for its frame; PG-13 is saved: no layer shows the R title at any opacity above 0 from the start of its draw on, and when an allowed poster comes on after a blocked screen its `alt` is its title; wrong: the R title is painted into the layer that is fading out. **16** a frame file that never answers: after 20 s of the page's clock the poster changes with the frame that is up, and the next rotation draws again; wrong: the rotation stops. **17** the selection changes (the waiting title's library is unticked) while it waits: it is never on screen; wrong: only the limit is asked. **18** a session starts for the poster on screen: the last `ctx` of that task comes after the player label and the progress bar are drawn; wrong: no `ctx` follows them. **19** a Save that names a frame which failed less than 60 s ago asks for the file again at once and reports the failure, with one log line in all; wrong: no request, or two lines. **20** a resize and a clock check before the first settings do not throw, and an error thrown by the frame check does not skip the sleep check.
  7. `npm run test:e2e -- settings-sheet brightness smoke profiles gap-fill gap-fade` (unchanged suites; LP5 holds the live keys to the controls)
  8. `npm test`
  9. `node scripts/check-precache.mjs && test "$(grep -oE "'css/(captions|info-caption|transitions|qr)\.css'" sw.js | sort -u | wc -l)" = 4`
  10. `test -f index.html && for s in 'TMDB gives no cast, so a TMDB title shows no line when the cast is chosen.' 'Turn on the caption on the marquee to see why such a title is shown.' 'Only the titles in the loaded poster pool are looked at, so a title outside the pool size is missed.' 'For a Plex title the code names your server by its identifier; it never holds your sign-in.' 'On a small frame window the code is not shown.'; do test "$(grep -cF "$s" index.html)" = 1 || { echo "missing: $s"; exit 1; }; done` (H1 to H5)
  11. scope: only the Output paths changed.
  12. `npm run test:e2e` (the whole browser suite once, run by the conductor at Step 4, D245 2: this phase changes `js/display.js` and adds a call to the once-a-second check)
- **Notes/hazards:** Hazard: `showPoster` takes `.cut` off the layers before it calls `display.show` (`js/main.js:239`). With a wait inside `show`, `.cut` and `poster-blocked` must stay until the task that puts the new poster on, or a layer the limit took away can come back while it waits (case 8 looks for that). **Ruled (Q9, D247):** case 18 of `content-rating.spec.mjs` pinned the old answer to a limit saved during a decode, an empty and blocked screen whatever was up. C8 stands, and the case is rewritten in this phase with both halves: (a) the poster on screen is allowed under the new limit: the waiting R poster is never `active`, the allowed poster stays up, `poster-blocked` is not set, and the next poster shown is an allowed one; (b) the poster on screen is itself above the new limit: it is taken off at once and `poster-blocked` is set, as today (C3), and the waiting R poster is never `active`. Wrong build for (b): the poster above the limit stays because "the one on screen stays". The case keeps its number and prints one `check` line. `js/settings.js` may import `js/frames.js`, which imports nothing. `sw.js` is shared by every phase that adds a file (88, 89, 94, 95) and by the release. The new controls do nothing until their phase lands; the branch is not released before all eight are in, so no user meets them. Hazard: list checkboxes share one `name`, and `write` would tick each of them from the whole list as a boolean (`js/settings-ui.js:243`), so a list control needs its own path in both `write` and `readControls` (case 6). Hazard: a frame's option text comes from the registry: the name, plus " (large bright areas)" when the entry has `bright: true`, so `frame-styles` needs no edit here. Hazard: the empty stylesheets are linked after `css/app.css`, in the order captions, info-caption, transitions, qr.

### 89. `frame-styles` — Five new frames, and a frame that changes by day or week
- **Goal:** the frame list offers five new looks beside the classic marquee, and the display can change its frame every day or every week.
- **Requirements:** R-FRM-5 (styles, new), R-FRM-6 (rotation, new) · **Rulings:** D1 (rotation was shelved because the three marquees put their bulbs in nearly the same place), D58, D241 · **Mode:** afk · **Tags:** ui · **Blocked by:** `marquee-core`
- **Output:** `js/frames.js`, `js/frame-choice.js`, `assets/frames/deco.svg` (new), `assets/frames/minimal.svg` (new), `assets/frames/neon.svg` (new), `assets/frames/drive-in.svg` (new), `assets/frames/gallery.svg` (new), `assets/frames/LICENSES.md` (new), `sw.js` (`SHELL` only), `tests/frames.test.js` (new), `tests/frame-choice.test.js`, `tests/e2e/frame-styles.spec.mjs` (new)

The styles. Every new image is an SVG of 1000 × 1500, drawn by the builder. Each window has the shape 2:3 (for example 780 × 1170), so a normal poster leaves no band. `caption` is where `marquee-captions` writes. Every style with a caption box states a plate, which is drawn over the whole box behind the words, so the art under it does not matter. All numbers are percent of the image and are this plan's proposal:

| Id | Name | Look | `window` x/y/w/h | `caption` x/y/w/h | `size` | `plate` | `bright` |
|---|---|---|---|---|---|---|---|
| `marquee` | as today | as today | as today | 7.5/1.8/85/7.2 | 75 | the brown of the lintel | — |
| `marquee-narrow` | as today | as today | as today | 7.5/1.8/85/7.4 | 75 | the brown of the lintel | — |
| `marquee-glow` | as today | as today | as today | 7.5/2.0/85/7.8 | 75 | the brown of the lintel | — |
| `deco` | Art Deco | black and brass, stepped fan lines | 11/15/78/78 | 15/4/70/7 | 65 | `#0b0a08` | no |
| `minimal` | Modern Minimal | near-black, one thin line | 4/3/92/92 | 20/95.8/60/3.4 | 75 | `#0a0a0a` | no |
| `neon` | Retro Neon | dark wall, two thin glowing tubes | 9/6/82/82 | 14/90.5/72/6 | 75 | `#120c18` | no |
| `drive-in` | Drive-In | night sky, screen edge, a sign board below | 11/5/78/78 | 14/86/72/9 | 55 | `#0a0f1e` | no |
| `gallery` | Gallery Mat | a wide plain light mat, a thin dark edge | 16/14/68/68 | none (`null`) | — | — | yes |

`caption` is `{ x, y, w, h, size, ink, font, plate }`: `size` the font size a caption starts with, in percent of the box's height; `ink` and `plate` one opaque colour each, `#rrggbb`; `font` a css font family that needs no download. On the three marquees the plate also hides the NOW SHOWING that is drawn into them: its box covers the measured words (see the facts) and ends above the bulbs.

What every caption box must hold:

| # | Rule | Limit |
|---|---|---|
| X1 | `ink` | relative luminance (WCAG) at most 0.75 |
| X2 | `plate`, never missing | relative luminance at most 0.05; both are this plan's numbers, and the bulbs of the marquee are brighter |
| X4 | `ink` on its `plate` | a contrast (WCAG) of at least 4.5 to 1, so a plate of luminance 0.05 needs an ink of at least 0.40 |
| X3 | each fixed text fits its box at 60 % of `size` | NOW SHOWING, NOW PLAYING, COMING SOON, ON THIS DAY IN 1972 and 100 YEARS AGO TODAY, at 0.8 em a character, which is more than bold capitals of a plain font take |

The sizes in the table come from X3: the longest text has 19 characters, 19 × 0.8 × 0.6 = 9.12, so `size` is at most (width ÷ height of the box) ÷ 9.12. That is 82 % for the marquees (their boxes are at least 7.5 times as wide as high), 73 % for `deco`, 129 % for `minimal`, 87 % for `neon` and 58 % for `drive-in`.

Which frame is in force, first match wins. Rows F1 and F2 are left for `marquee-captions`; this phase does F3 to F8:

| # | Case | Frame |
|---|---|---|
| F1 | the poster on screen is now playing by the caption's own rule (`captionKind` gives `playing`), and `frameNowPlaying` is set | that one |
| F2 | `captionKind` gives `soon`, and `frameComingSoon` is set | that one |
| F3 | `settings.seasonFrameId` is set (`seasonal-schedules` sets it in the resolved settings) | that one, from the first moment of the season's first day: the rotation's frame (F5) is never shown on that day (C15 of `marquee-core`) |
| F4 | a viewer profile is in force (`settings.profileName`) | the profile's `frameId` |
| F5 | `frameRotation` is `daily` or `weekly`, the clock is plausible, and at least one known frame is chosen | the frame at (period number) mod (count), in the order of `FRAMES`. Daily: the number of the local calendar day. Weekly: weeks that start on Monday |
| F6 | rotation on, but no frame chosen, or the clock is not set | `settings.frameId` |
| F7 | otherwise, a custom image and "no frame" too | `settings.frameId` |
| F8 | the result is an id that does not exist (a file from another version) | `marquee`, with its declared window |

- With rotation on, a custom image or "no frame" in `frameId` is not shown: rotation is among the chosen built-in frames only.
- The frame depends only on the date, so a reload, a sleep or an outage never moves the order on. The change comes at local midnight, asleep or awake.
- `frameId` stays the stored key. The three old ids are unchanged, so nothing is migrated.

- **Acceptance criteria:**
  1. `test -f tests/frames.test.js && out=$(node --test --test-reporter=tap tests/frames.test.js | sed -nE 's/^ok [0-9]+ - (every built-in frame has an id a name an image and a window inside it|every built-in frame is precached and the new ones keep to the size budget|every caption box lies inside its image and clear of its window|every ink and every plate keeps to its brightness limit|every fixed caption fits every caption box at 60 percent of its size|each new frame puts its window at least 3 points from the marquee window|the new artwork holds no text no script no filter and no outside address)$/\1/p' | sort -u); printf '%s\n' "$out"; test "$(printf '%s\n' "$out" | grep -c .)" = 7` — the second reads `sw.js`: every `src` is in `SHELL` and on disk, each SVG is at most 40,000 bytes and the five together at most 200,000 (this plan's cap: 5.5 % on top of today's 3,655,021). Wrong: an SVG that is missing from `SHELL` passes `check-precache.mjs` and is absent offline. The fourth is X1, X2 and X4 over every style, and that a style with a caption box has a plate; wrong: an ink of `#ffffff` (1.0), `plate: null` on a new style, or an ink of `#555555` on `#0a0a0a`, which keeps both limits and has a contrast of only 2.7 to 1. The fifth is X3, style by text; wrong: `drive-in` with a `size` of 75. The sixth: at least one window edge differs by 3 points or more from `marquee`'s; that is what D1 found missing. The seventh forbids `<text`, `<script`, `<filter`, `<image`, `<foreignObject`, `on…=` attributes, and `href` or `url(` that does not start with `#`.
  2. `test -f tests/frame-choice.test.js && out=$(node --test --test-reporter=tap tests/frame-choice.test.js | sed -nE 's/^ok [0-9]+ - (the frame of a day or week follows the calendar and not the time of the last change|weeks start on Monday|a season frame then a profile frame come before the rotation|rotation with no frame chosen or no clock uses the chosen frame|an unknown frame id gives the marquee)$/\1/p' | sort -u); printf '%s\n' "$out"; test "$(printf '%s\n' "$out" | grep -c .)" = 5` — F5: three frames, 2026-03-01 23:59 and 2026-03-02 00:00 local differ, three days later the first is back, and 2026-03-29 (a clock change in Europe) moves by one; wrong: a build that divides local milliseconds skips or repeats a day there. Weekly: Sunday 2026-03-01 and Monday 2026-03-02 differ, Monday and the next Sunday do not. F3 and F4 with rotation on; wrong: the rotation wins. F6: an empty list and a date in 2020.
  3. `test -f assets/frames/LICENSES.md && for f in deco minimal neon drive-in gallery marquee marquee-narrow marquee-glow; do grep -qE "^\| .?$f\.(svg|png)" assets/frames/LICENSES.md || exit 1; done && test "$(grep -E '^\| .?(marquee|marquee-narrow|marquee-glow)\.png' assets/frames/LICENSES.md | grep -cF 'licence not recorded')" = 3 && test "$(grep -E '^\| .?(deco|minimal|neon|drive-in|gallery)\.svg' assets/frames/LICENSES.md | grep -cF 'original work made for this project; the repository has no licence file yet')" = 5` — one table row per file: who drew it, when, and its licence in exactly those words. For the three old PNGs the row also says what git history shows; it invents nothing. Wrong: a licence that nobody has chosen (CC0, MIT).
  4. `out=$(npm run test:e2e -- frame-styles 2>&1); rc=$?; printf '%s\n' "$out" | tail -60; test $rc -eq 0 && test "$(printf '%s\n' "$out" | grep -oE '^  ok  (1|2|3|4|5|6|7) ' | sort -u | wc -l)" = 7` — `pixelShift: false`. **1** Each of the five frames at 1080x1920 and 1920x1080: the poster box is on the declared window within 1 px, and `detectWindow` on the drawn image finds that window within 1 point; wrong: art that covers part of the window. **2** The mean relative luminance of the opaque pixels is under 0.2 for the four dark styles and over 0.4 for `gallery`, and only `gallery`'s option says "(large bright areas)" (both limits are this plan's). **3** Rotation daily with two frames: the clock passes midnight, the frame changes with no reload, the poster stays the same; wrong: it waits for the next poster. **4** The same while asleep, then a wake: the new frame is there, and the veil never lifted. **5** A reload the same day keeps the frame; wrong: a counter that starts again. **6** The limit: an R poster is blocked and midnight brings a new frame while `body.poster-blocked` is on: no poster layer is visible at any time; wrong: the frame's change shows the old layer again. **7** `frameId` `custom` with rotation on shows the rotation's frame; rotation off shows the custom image again.
  5. `npm run test:e2e -- smoke gap-fill gap-fade profiles settings-sheet`
  6. `npm test`
  7. `node scripts/check-precache.mjs`
  8. narrated: a person or reviewer looks at a screenshot of each style: clearly different looks, no known chain's or studio's design, nothing that looks like photographed wood or metal (3.0.0).
  9. scope: only the Output paths changed.
- **Notes/hazards:** F7 and F8 are pinned by the last case of criterion 2 and by case 7. `frameInForce` never reads the clock itself: the date comes in. Hazard: an SVG with no `width` and `height` has no natural size in some browsers, so the frame's shape would be wrong (case 1). Hazard: do not draw a glow with `<filter>`; use gradients, because a Pi redraws it when the frame is resized. Hazard: on a light mat, night dim and frame brightness matter more; the option text says so and README repeats it in the release.

### 90. `marquee-captions` — Now Showing, Now Playing, Coming Soon
- **Goal:** the frame's sign says whether the poster is showing, playing or coming, and the frame itself can follow that.
- **Requirements:** R-CAP-1 (new), R-FRM-6 · **Rulings:** D54, D241 · **Mode:** afk · **Tags:** ui · **Blocked by:** `frame-styles`
- **Output:** `js/captions.js`, `js/frame-choice.js`, `css/captions.css`, `tests/captions.test.js` (new), `tests/frame-choice.test.js`, `tests/e2e/captions.spec.mjs` (new), `js/main.js` (D254 1 only: a session ends in the task in which the limit in force starts to hide its title)

`js/captions.js` exports, for later phases and releases:
- `captionKind({ poster, session, settings, date, occasionOf })` (it does not read `settings.captions`: the caption and the frame per source are two settings) gives `'playing'`, `'occasion'`, `'soon'`, `'showing'`, or null with no poster. `occasionOf` defaults to the one of `js/on-this-day.js`; a test hands in its own.
- `captionText(...)`, same arguments, gives the words, or `''`, also with `captions` off.
- `fitCaption({ text, tail, width, size, measure })` gives `{ text, size }`, or null when the text does not fit (L7). It is pure; `measure(text, size)` gives a width.
- `createCaption({ el })` is the overlay of phase 88.

What the caption says, first match wins:

| # | Case | Words |
|---|---|---|
| M1 | `poster.source` is `now-playing` and `session` is of the same item (`session.ratingKey` is `poster.ratingKey`), paused too | NOW PLAYING; with `captionPlayer` and a known player: NOW PLAYING IN *player* |
| M2 | `occasionOf(poster, date, settings.onThisDay)` gives something | its `text` in capitals |
| M3 | `releaseDate` is later than today, in local time | COMING SOON |
| M4 | `comingSoonDays` is above 0, and `addedAt` is less than that many days before now (in the future too) | COMING SOON |
| M5 | anything else | NOW SHOWING |

How that meets the hard cases:

| # | Case | Right result |
|---|---|---|
| M6 | something plays over a pinned poster | the playing title is on screen (`js/engine.js:295`), so NOW PLAYING |
| M7 | a pinned poster, "Show what is playing" off, something plays | M2 to M5 for the pinned title |
| M8 | the session is gone while the playing title's poster is up: the server stops answering, or the title stops playing | not now playing any more, for the caption and for the frame (F1). The caption goes to M2 to M5 at once, in that poll's tick (C14 of `marquee-core`); the frame goes back when the household's frame has decoded, and until then the frame that is up stays, without the words NOW PLAYING. The frame never goes first |
| M9 | a cached poster, offline | M2 to M5 from the stored fields |
| M10 | TMDB | never M1 or M4; M3 for a date that is still to come |
| M11 | the playing title is hidden by the limit | the engine shows another poster, and the caption is that one's; the hidden title and its player appear nowhere |
| M12 | the clock is not set | M2, M3 and M4 do not apply |
| M13 | released today | NOW SHOWING |
| M14 | the poster is blocked, or nothing is on screen | no caption and no plate |
| M15 | `captions` off | no caption and no plate, from the task of the Save on (C13 of `marquee-core`); the marquees show the words drawn into them |
| M16 | a style with no caption place (`gallery`), a custom image, no frame | no caption; nothing else changes |
| M17 | `captions` off, `frameNowPlaying` or `frameComingSoon` set | the frame changes as F1 and F2 say; no caption |
| M18 | a session for another title than the poster on screen | not used: no word of it appears anywhere, and the caption is M2 to M5 by the end of that poll's tick, also while another frame or the next poster is still loading (M8) |
| M19 | a poster stays up past the moment its `comingSoonDays` end, at noon | caption and frame both stay as they are until the next layout, poster change or new day; then the words change, and the frame with them or, when it must still be decoded, after them |

How it is drawn:

| # | Case | Right result |
|---|---|---|
| L1 | any style with a place | one line, centred in the caption box, wholly inside it, in the style's `ink` and `font`, starting at the style's `size`; the plate covers the whole box, behind the words |
| L2 | the text is too wide | the size goes down as far as needed, but not below 60 %; a line with a player's name not below 50 % (D254 2) |
| L3 | still too wide at 60 % | only the player's name is shortened, with "…"; NOW PLAYING IN stays whole |
| L4 | display rotation 0, 90, 180, 270, and pixel shift | the caption is part of the stage and turns and moves with the frame |
| L5 | frame brightness, night dim | as the frame (phase 88) |
| L6 | OLED | the limits of the ink and the plate are X1, X2 and X4 of `frame-styles`, which owns the colours; this phase only reads them |
| L7 | too wide at the floor after L3 | no caption and no plate, as M15 |
| L8 | the limit in force starts to hide the title of the session, at a slot boundary or by a Save, while its poster stays up by a pin (D254 1) | the session ends in that task, before anything the Save waits for: no player's name, no NOW PLAYING and no frame for what is playing from then on, and the "Playing in" label goes with them; a numbered case of `captions.spec.mjs` pins the boundary |
| L9 | the occasion rule throws (D254 3) | the frame and the caption are chosen as if there were no occasion; posters go on |

- **Acceptance criteria:**
  1. `test -f tests/captions.test.js && out=$(node --test --test-reporter=tap tests/captions.test.js | sed -nE 's/^ok [0-9]+ - (the caption follows the poster and the first rule that fits wins|the caption stops saying Now Playing when playback is no longer known|Coming Soon counts days in local time and stops with a clock that is not set|TMDB titles are Coming Soon by date only|a caption shrinks to 60 percent and then only the player name is shortened|every fixed caption fits every built-in style and a text that cannot fit is not shown)$/\1/p' | sort -u); printf '%s\n' "$out"; test "$(printf '%s\n' "$out" | grep -c .)" = 6` — the first is a table over M1 to M7, M9, M11, M13, M14 and M18; M2 uses a stand-in `occasionOf`. Wrong builds: `source` alone decides M1 (fails M8); any session that is not null decides it (M18: poster A with the session of B gives B's player); a release date of today is Coming Soon (M13). Third: added 13 days and 23 hours ago with 14: COMING SOON, and 14 days ago: NOW SHOWING; `comingSoonDays` 0 with a title added a minute ago, and one with an `addedAt` an hour ahead: NOW SHOWING; wrong: COMING SOON for the second, from "less than 0 days before now". Fifth: L2 and L3 with a `measure` of 10 px a character at size 20. Sixth: every style of `FRAMES` with a caption box, by each text of X3, starting at the style's `size` with a `measure` of 0.8 em a character: never null and the text whole; and NOW PLAYING IN with a player in a box 100 px wide gives null (L7); wrong: a caption at 60 % that runs over the box.
  2. `test -f tests/frame-choice.test.js && out=$(node --test --test-reporter=tap tests/frame-choice.test.js | sed -nE 's/^ok [0-9]+ - (the frame for what is playing comes before every other|the frame for a coming title comes next|the frame follows the poster source with captions on or off and goes back when the session is gone)$/\1/p' | sort -u); printf '%s\n' "$out"; test "$(printf '%s\n' "$out" | grep -c .)" = 3` — F1 and F2 with a season frame and a profile in force. Wrong: the profile's frame wins, or F2 fires with `frameComingSoon` empty. Third: M17 and M8; wrong: `captions` off turns F1 off, or `source` alone keeps the frame after the session has gone.
  3. `out=$(npm run test:e2e -- captions 2>&1); rc=$?; printf '%s\n' "$out" | tail -60; test $rc -eq 0 && test "$(printf '%s\n' "$out" | grep -oE '^  ok  (1|2|3|4|5|6|7|8|9|10|11|12) ' | sort -u | wc -l)" = 12` — `pixelShift: false`, the page's clock at 2026-06-01. **1** Every style with a place shows NOW SHOWING inside its box (L1), and on the three marquees no pixel of the drawn words shows round the plate; wrong: two sets of words. **2** Play with `/__mock/play`: NOW PLAYING IN the player, set as text (a player named `<b>x</b>` shows those characters); stop: NOW SHOWING. **3** M6, M7. **4** M8 with `frameNowPlaying` `neon`: the mock is down at the next poll: the words go back in that tick and the frame as soon as it has decoded, never before the words; the same when the title stops while its poster is pinned; wrong: the caption goes and the neon frame stays. **5** The limit is PG and an R title plays: neither its player nor NOW PLAYING is on the page, and `frameNowPlaying` does not apply; wrong: the caption reads the raw session. **6** M14 with the limit lowered under the poster: caption and plate are gone in the same task as the poster. **7** M15, M16 and M17: with `captions` off a playing title brings `neon` with no caption, and a coming one the frame chosen for it. **8** L4: at each rotation the caption's rectangle is inside the caption box turned with the frame. **9** M3 with `/__mock/release` and `frameComingSoon` `neon`: words and frame change with the poster, in one task; M9 with the server down gives the same. **10** M18: PG title A, pinned, plays in "Kitchen" under a PG limit with `captionPlayer` on; the next poll reports only R title B in "Bedroom": "Bedroom" is nowhere on the page in any task, and A's caption is NOW SHOWING; the same without the pin while the next poster's image is held, and "Bedroom" still appears nowhere; wrong: NOW PLAYING IN BEDROOM. **11** M19: a pinned title whose 14 days end at noon, `frameComingSoon` `neon`: the clock runs from 11:59 to 12:01 and neither changes; at midnight the words change and the frame follows when it has decoded; wrong: the once-a-second check takes the frame back at noon under the words COMING SOON. **12** M8 and M18 with a slow frame: the page starts while title A, pinned, plays in "Kitchen", with `captionPlayer` on, `frameNowPlaying` `neon` and `frameId` `deco`, whose file the test holds; the next poll reports only title B: in that tick the caption is NOW SHOWING and `neon` stays up; the file is let go: `deco` comes, with NOW SHOWING. The same without the pin, with the next poster's image held as well: NOW PLAYING IN KITCHEN is gone before either arrives. Wrong: the words wait for the file, up to 20 s, or `deco` comes up under NOW PLAYING IN KITCHEN.
  4. `npm run test:e2e -- frame-styles metadata now-playing status`
  5. `npm test`
  6. `node scripts/check-precache.mjs`
  7. scope: only the Output paths changed.
- **Notes/hazards:** M10 is pinned by the fourth case of criterion 1, M12 by the third, L5 by case 7 of `marquee-core`, L6 by the fourth case of criterion 1 of `frame-styles`, L7 by the last case of criterion 1. `ctx.session` is already only the poster's own and never one the limit hides (phase 88); M1 checks the item again, because a wrong player is the household's private matter. The words are English and fixed. "COMING SOON" for a title that was just added is the Roadmap's own rule (D54), though such a title can be watched; `comingSoonDays` 0 turns it off. Titles that no configured source has wait for 2.9.0 (`coming-soon-extras`), and "Coming Attractions" artwork is the owner's to supply. Hazard: a player's name is the household's text: never markup, never in a log line. The "Playing in …" label on the poster (`showPlayer`) stays a setting of its own.

### 91. `info-captions` — A tagline, the cast or a score on the poster
- **Goal:** one short line about the title, at the foot of the poster window.
- **Requirements:** R-CAP-2 (new) · **Rulings:** D64, D241 · **Mode:** afk · **Tags:** ui · **Blocked by:** `marquee-captions`
- **Output:** `js/info-caption.js`, `css/info-caption.css`, `tests/info-caption.test.js` (new), `tests/e2e/info-captions.spec.mjs` (new)

`js/info-caption.js` exports `infoLine(poster, mode)`, which gives the words or `''` from the poster alone (it gets no session), and the overlay of phase 88.

| # | Case | Words |
|---|---|---|
| I1 | `tagline` | the tagline |
| I2 | `cast` | "Starring A, B and C"; two names "Starring A and B"; one name "Starring A" (D256: the word leads every cast line, so a bare name is never read as a tagline) |
| I3 | `score`, `criticScore` known (1 to 100) | "Critics 84 %" |
| I4 | `score`, no critic score, `audienceRating` known (above 0, at most 10) | "Audience 8.1 / 10", one decimal |
| I5 | the title has no such field | nothing; no other field takes its place |
| I6 | `none`, or no poster, or a blocked one | nothing, from the task of the Save or of the block on (C3, C13 of `marquee-core`) |
| I7 | a score of 0, the critics' or the audience's (also one that would read 0.0) | it is "no score": the next rule applies, or nothing |
| I8 | an episode (`itemType` `episode`) | `score` only, by I3, I4 and I7 from `seriesCriticScore` and `seriesAudienceRating`; with neither, nothing. Its own `audienceRating` is never shown |
| I9 | a cached poster, offline | the same line as online: every field that the line reads is stored with the poster (C11 of `marquee-core`) |

By adapter: Plex, Jellyfin and Emby can fill all three. TMDB has the tagline and the audience score; it gives no cast and no critic score, so `cast` shows nothing there, and the control's help says so (sentence H1 of `marquee-core`). An episode has no tagline or cast. Its poster carries its series' score on Jellyfin and Emby; no Plex reply holds one, so a Plex episode shows no line.

| # | Case | Right result |
|---|---|---|
| P1 | anywhere | wholly inside the poster window; centred; at most two lines, then "…" |
| P2 | the title card shows (text or logo, with or without the meta line) | directly above the card's own lines, not touching them |
| P3 | no title card | at the foot of the window, above the progress bar when that shows |
| P4 | the player label or the QR code shows | does not touch them |
| P5 | no room without touching one of them, or the line would reach above the middle of the window | not shown |
| P6 | the poster changes | the line changes in the same task as the title card |
| P7 | OLED | no box behind it but a dark gradient at most as strong as the title card's; ink of relative luminance at most 0.75 |

- **Acceptance criteria:**
  1. `test -f tests/info-caption.test.js && out=$(node --test --test-reporter=tap tests/info-caption.test.js | sed -nE 's/^ok [0-9]+ - (the line says the tagline the cast or the score and nothing when the title has none|a score names whose it is and 0 is no score|an episode shows the score of its series and never its own|a poster from the offline cache keeps its score line)$/\1/p' | sort -u); printf '%s\n' "$out"; test "$(printf '%s\n' "$out" | grep -c .)" = 4` — I1 to I9. Second: `criticScore` 0 with `audienceRating` 8 gives "Audience 8.0 / 10"; `audienceRating` 0 alone gives `''`; wrong: "Critics 0 %" or "Audience 0.0 / 10" for a title nobody has voted on; an audience score told as the critics'. Third: an episode with `audienceRating` 9.1 and `seriesAudienceRating` 7.4 gives "Audience 7.4 / 10", and without the second `''`; wrong: 9.1, the episode's own. Fourth (I9): a film with only `audienceRating` 8.1 is put through `createPosterCache` and drawn with `random()`: "Audience 8.1 / 10", as before it was stored; the same for a film with `criticScore` 84 and for an episode with `seriesAudienceRating` 7.4; wrong: `''`, because the entry holds no audience score.
  2. `out=$(npm run test:e2e -- info-captions 2>&1); rc=$?; printf '%s\n' "$out" | tail -60; test $rc -eq 0 && test "$(printf '%s\n' "$out" | grep -oE '^  ok  (1|2|3|4|5|6|7|8) ' | sort -u | wc -l)" = 8` — `pixelShift: false`. **1** Each mode with the Plex mock, the text set as text (a tagline with `<i>`). **2** P2 with the title as text, then with a TMDB logo; no rectangle of the line meets one of the card. **3** P3 while playing with the progress bar on. **4** P4 with the player label and the code's element made visible by the test; P5 at 640x360: the line is hidden and the title card is unchanged. **5** P1 with a tagline of 200 characters at each rotation; wrong: a third line, or text over the frame. **6** P6 and the limit: the limit is lowered under the poster: the line goes with it in the same task, and the line of an R title never appears while PG is in force. **7** TMDB with `cast`: nothing, and no extra request is sent. **8** P7, read from the computed styles.
  3. `npm run test:e2e -- captions metadata artwork fill`
  4. `npm test`
  5. `node scripts/check-precache.mjs`
  6. scope: only the Output paths changed.
- **Notes/hazards:** Hazard: a logo is an image that loads later, so the card's height changes after the poster is up; the line must follow (case 2). Hazard: "Critics" is a plain word: no review site's name or symbol. The landscape info panel is outside the window and does not change. The line has nothing to do with kiosk mode or the PIN.

### 92. `poster-transitions` — How one poster gives way to the next
- **Goal:** a choice of transition, with length, easing and direction, that never moves the frame.
- **Requirements:** R-TRANS-1 (new), R-FILL-3, R-PROT-2 · **Rulings:** D62, D242, D246 3, D241 · **Mode:** afk · **Tags:** ui, risk:high (it adds a wait between the check of the limit and the draw) · **Blocked by:** `marquee-core`
- **Output:** `js/transitions.js`, `js/display.js`, `css/transitions.css`, `css/app.css`, `tests/transitions.test.js` (new), `tests/e2e/transitions.spec.mjs` (new), `tests/e2e/transitions-watch.spec.mjs` (new), `tests/e2e/pixel-shift.spec.mjs` (D253 4: `rotateSeconds: 3600` in its settings only)

`L` is the length, `crossfadeMs`. "Out" is the poster that leaves, "in" the one that comes. The easing applies to the whole length of the change. Movement is in the stage's own directions, so it follows the viewer's rotation:

| # | Style | Out | In |
|---|---|---|---|
| S1 | `crossfade` | opacity 1 to 0 over L | 0 to 1 over L; exactly as today |
| S2 | `cut` | gone at once | there at once, whatever L is |
| S3 | `fadeblack` | 1 to 0 over the first half | 0 to 1 over the second half; at L/2 neither is seen. Each half takes half of L and runs the chosen easing from start to end |
| S4 | `slide` | stays where it is, under the new one, and fades 1 to 0 over L, so nothing pops at the end | moves in over it from the far side, full opacity. Where it does not fill the window, its bands follow the rules of 2.5.3 (D242 1, 2) |
| S5 | `push` | moves out by one window, full opacity | moves in behind it by one window; the two edges meet all the way |
| S6 | `zoom` | 1 to 0 over L | 0 to 1 over L, from scale 1.08 to 1; never below 1, so no gap opens at the edges |
| S7 | `random` | one style from `transitionMix`, equal chances, never the same twice running when there are two or more; an empty mix gives `crossfade` | |

`transitionDirection` `left` means that the posters move to the left, so the new one comes from the right.

| # | Case | Right result |
|---|---|---|
| R1 | L is 0 | every style is a cut |
| R2 | reduced motion | every style does what `crossfade` does under reduced motion today: the poster changes at once, `transitionFor` gives `ms` 0, nothing moves and nothing is held for it (R9). The band still fades (E9 of phase 84) |
| R3 | what is animated | only `opacity` and `transform`, on the poster layers and the gap fill; the frame, the box, the caption and the title card never move |
| R4 | gap fill bands and backdrop art | they cross-fade over L in every style but `cut`, where they change at once; they never slide |
| R5 | each layer's fit, Smart crop's focus | its own from start to end (D242) |
| R6 | the end is late | the end is waited for as phases 84 and 84b have it (rows W1 to W6): the leaving poster's image and the band stay until the movement has ended |
| R7 | a third poster comes during a transition | in every style, `crossfade` too, the running one goes to its end at once, a pixel-shift step that is due is applied then (R9), and the new one starts from there. Each poster keeps its own fit (T3 of phase 84), and R16 says when the layer takes the new picture |
| R8 | a poster is blocked by the limit during a transition | in every style, a poster that is not allowed is not visible from that task on, in or out |
| R9 | a pixel-shift step is due during a transition | it waits, and starts when the transition has ended, also when a next poster ends it early (R7): the step is applied at that moment, and the next poster waits for its glide (R10). So a step is held for one transition at most, never longer than L, however closely the posters follow; one step, however many fell due |
| R10 | a poster is ready during a glide | it waits for the end of the glide, at most 2 s (the glide is 1.5 s, `css/app.css:55`), then starts |
| R11 | a resize or a new frame during a transition | the posters take the new box at once and the transition goes on |
| R12 | Settings changed during a transition | the running one ends as it began; the next takes the new values |
| R13 | the limit or the selection changes during that wait | C8 of `marquee-core`: `allowed()` is asked after the last wait, in the task that starts the transition. A poster that is no longer allowed is dropped, never seen, and the next one is taken |
| R14 | a second poster is ready during that wait | C9 of `marquee-core`: the later one takes its place |
| R15 | a poster moves or is scaled | it is clipped to the poster window in every style, also with no frame: a transition paints nothing of a poster outside that rectangle. A poster that the household itself made larger than the window (Size, position) keeps at rest what it shows today |
| R16 | the next poster loads while the layer it will use is still leaving | the leaving poster keeps its picture and its transition goes on while the new one is loaded and decoded, outside the page. Then, if `allowed()` agrees, the running transition goes to its end (R7), a step that is due starts its glide (R9), the layer, now unseen, takes the new picture, and the new transition starts when the layer has decoded it and the glide is over (R10); `allowed()` is asked again in that task (R13). When the new poster is refused before that, or cannot be decoded, the running transition is not touched. A layer that is not leaving takes the new picture directly, as today |

A style may be built with CSS transitions, CSS animations or the Web Animations API. What each does to the fade watch (see the facts), which this phase uses as it is:

| # | The layer or the tint has | What the watch does | What the phase must do |
|---|---|---|---|
| W1 | a CSS transition | sees its `transitionend`; when that is missed, the first look (L + 200 ms for the image, L + 500 ms for the band), and from there `finished` | count L as 0 for a `cut` in both looks |
| W2 | a CSS animation or one of the Web Animations API | gets no `transitionend`: the first look sees the end, or, when it still runs then, `finished` does | nothing more: image and band go within the same margins |
| W3 | several at once (opacity and transform), or one that waits out a delay | all count, the delay too; the end of the first ends nothing | nothing more |
| W4 | a finished one that keeps its end state (`fill` `forwards` or `both`) | does not count it, so it holds nothing | take it off in the task that ends the transition. It would go on winning over the layer's css, so the next poster in that layer could stay unseen, and `.cut` would not hide it |
| W5 | one that is taken to its end (R7) or cancelled (R8) | `finished` settles and the watch ends | leave none behind on either layer |
| W6 | one with no end, or one that the app pauses | waits for good, since the wait has no upper limit (D242 1) | never make one |

So at rest neither layer, nor the tint, nor a canvas of the gap fill has any animation left, finished or not.

- **Acceptance criteria:**
  1. `test -f tests/transitions.test.js && out=$(node --test --test-reporter=tap tests/transitions.test.js | sed -nE 's/^ok [0-9]+ - (each setting gives its style length easing and direction|a cut and a zero length change at once|under reduced motion every style changes at once and nothing is held for it|the random mix draws only chosen styles and never one twice running)$/\1/p' | sort -u); printf '%s\n' "$out"; test "$(printf '%s\n' "$out" | grep -c .)" = 4` — `transitionFor` with a seeded `random`: 3000 draws of three styles give each 900 to 1100 (1000 expected). Wrong: `cut` keeps L and holds the next shift back. Third: with L 4000 each of the seven settings gives `ms` 0; wrong: 4000, and a shift step waits 4 s for a change nobody sees.
  2. `out=$(npm run test:e2e -- transitions 2>&1); rc=$?; printf '%s\n' "$out" | tail -60; test $rc -eq 0 && test "$(printf '%s\n' "$out" | grep -oE '^  ok  (1|2|3|4|5|6|7|8|9|10|11|12|13|14) ' | sort -u | wc -l)" = 14` — L 4000, the page's clock paused, the animations paused at 25, 50 and 75 % with `document.getAnimations()`. **1** S1: the opacities at each point equal those of the css fade with `ease`. **2** S2 and R1: the new poster is at opacity 1 in the same task. **3** S3: at 50 % both are at 0, within 0.02; with `ease-in`, at 25 % the old poster is at 0.68, within 0.02 (the curve is at 0.315 half-way through its half); wrong: 0.81, from a curve laid over the whole of L. **4** S4 and S5 in all four directions; at each point the two rectangles of a push meet within 1 px; wrong: a gap of black between them. **5** S6: the scale is never below 1. **6** Rotation 90, direction `left`: on the screen the new poster comes from below and moves up; wrong: from the right-hand side of the screen. **7** R3 and R4: in every style the rectangles of `#frame`, `#poster-box`, `#caption` and `#title-card` are the same at each point, every running animation's properties are only `opacity` and `transform`, and the bands only fade. **8** R5, R6, R11: Smart crop, then "Fit inside window" with two shapes: `object-fit` and `object-position` of the leaving layer do not change; it still has its image at 4201 ms while it is held. **9** R7, R8, R12: for each style the limit goes to PG at 50 % with an R poster leaving, then with one coming in: it is not visible at the next look; wrong: `.cut` sets only the opacity's transition and a sliding layer stays. **10** R9, R10: a step falls due at 50 %: `translate` of the stage does not change until the end, then once; a poster that is ready in a glide starts after it; wrong (today's): both run together. **11** R13: an R poster is ready during a glide that the test holds, the limit becomes PG in Settings, the glide ends: the R poster's layer is never `active` and never seen, the PG poster stays, and a PG title comes next; wrong: the limit is checked only before the wait. **12** R14, with a display of the test's own as in case 9 of `marquee-core`: A waits for the glide, B comes, the glide ends: B starts, A is never on screen; wrong: A starts, and B cuts it off. **13** S4 with easing `linear`, "Fit inside window", a 2:3 poster and then a 759 x 1000 one: at 95 % the old poster's opacity is 0.05, within 0.02, it has not moved, and it keeps its own fit; wrong: 1 beside the new poster until it vanishes at the end. **14** R15 at 1920x1080 at the middle of a push (each direction), a slide and a zoom, with no frame and with `marquee`, `#frame` hidden by the test: every pixel of the screen outside the window's rectangle is what it was before the transition; wrong: the leaving poster crosses the black beside the stage.
  3. `out=$(npm run test:e2e -- gap-fade 2>&1); rc=$?; printf '%s\n' "$out" | tail -60; test $rc -eq 0 && test "$(printf '%s\n' "$out" | grep -oE '^  ok  (46|47|48|49|50|51|52|53|54|55|56|57) ' | sort -u | wc -l)" = 12` — unchanged: the default style is the crossfade that these cases of phases 84 and 84b pin.
  4. `out=$(npm run test:e2e -- transitions-watch 2>&1); rc=$?; printf '%s\n' "$out" | tail -60; test $rc -eq 0 && test "$(printf '%s\n' "$out" | grep -oE '^  ok  (15|16|17) ' | sort -u | wc -l)" = 3` — the clock and the animations are driven as in criterion 2. **15** No style leaves a finished animation that holds the band, the image or the page (R6, W1 to W5): each of the six styles, Gap fill blur, "Fit inside window", L 4000, a poster with bands and then one without. Held at 40 % with the clock run to 10501 ms: the band is still open and the leaving layer still has its image (`cut` has nothing to hold: both are gone 500 ms after the change). Then finished, once with every `transitionend` and `animationend` swallowed and once not, and the clock run 500 ms: the band is handed back, the leaving layer has no `src`, the last `ctx` has `moving: false`, `getAnimations()` is empty on both layers, the tint and the canvases, and the page answers (the test's own limit, as in case 57 of `gap-fade`). Two more posters then come to rest at opacity 1 with no shift and no scale, one in each layer. Wrong: a `forwards` animation that stays, so a later poster is never seen; or a watch that counts it, and the page hangs. **16** R16, for `crossfade`, `slide` and `push`: at 40 % of the change from A to B the decode of C is held outside the page: A's layer still has A's `src`, a decoded picture and its opacity, also after the clock has run on; C is let go: at no moment does A's layer show C at the opacity or place that A had, and C starts from the style's own start; the same with a C that is above the limit by then, and with one that cannot be decoded: A and B finish undisturbed. Wrong (today's): A's layer gets C's `src` as soon as C begins to load, and A is gone in mid-transition. **17** R7, R9 and R10 together, `pixelShift` on, L 10000, for `crossfade` and `push`, with a display of the test's own as in case 12 of `transitions`: a step falls due 2 s into the change from A to B; C is ready at 3 s, D and E follow, each before the change under way has ended, all within one L: at 3 s B is at rest and the stage's `translate` takes the step in the same task, once; C starts when the glide is over; D and E cut in with no further step; no glide ever runs together with a transition; wrong: the step waits for a transition that ends by itself, and none does while posters keep coming, or C starts at once and the glide runs under it.
  5. `npm run test:e2e -- gap-fill display-decode fill pixel-shift content-rating` (unchanged by this phase)
  6. `npm test`
  7. `node scripts/check-precache.mjs`
  8. scope: only the Output paths changed.
  9. `npm run test:e2e` (the whole browser suite once, run by the conductor at Step 4, D245 2: this phase changes `js/display.js`)
- **Notes/hazards:** S7 is pinned by criterion 1. R2 is pinned by criterion 1 and by case 51 of `gap-fade`; the Roadmap's "turns every style into a crossfade" is read that way (D247). `js/main.js` is not edited here: `display.show` keeps the contract of `marquee-core`. Hazard: `.poster-box` clips to the poster box, which is the window only at Size 100 % with no offset (R15). Hazard: a reload waits `crossfadeMs` + 250 ms after a draw (`js/reload.js:69`); no style may take longer than L. Hazard: R10 must not hold a poster for good when the glide's end event never comes, hence the 2 s. Hazard: the content limit's `.cut` rule is in `css/app.css:77`, and a CSS animation or one of the Web Animations API wins over it, running or kept at its end: R8 must cancel it. Hazard (R16): the picture loaded outside the page has the poster's `alt` and not the class `poster-layer`, and the layer then decodes it too: case 52 of `gap-fade` and case 18 of `content-rating` hold those decodes, and this phase does not change them. Dropped frames on a real Pi are **(verify)**. The swipe and its direction belong to 2.7.0 (`touch-gestures`), which will call `transitionFor` and pass its own direction.

### 93. `on-this-day` — Titles released on today's date
- **Goal:** on the day a title came out, it gets a place in the rotation, and the marquee says why.
- **Requirements:** R-DAY-1 (new), R-SEL-2 · **Rulings:** D64, D113, D241 · **Mode:** afk · **Tags:** ui · **Blocked by:** `marquee-captions`
- **Output:** `js/on-this-day.js`, `js/engine.js`, `tests/on-this-day.test.js` (new), `tests/engine.test.js`, `tests/e2e/on-this-day.spec.mjs` (new)

Which titles are today's (`occasionOf`; the date is the display's local date):

| # | Case | Right result |
|---|---|---|
| D1 | month and day of `releaseDate` are today's, 1 year ago or more | today's; `years` is the difference of the years |
| D2 | the anniversary is round: `years` is a multiple of 10 or of 25 | also `round: true`; text "25 Years Ago Today" |
| D3 | not round | text "On This Day in 1999" |
| D4 | `onThisDay` is `round` | only round ones are today's |
| D5 | released on 29 February | on 29 February in a leap year, on 28 February in any other |
| D6 | no `releaseDate`, a year only, or a year before 1880 (a server's placeholder such as `0001-01-01`, D259 3) | never |
| D7 | the release date is today itself, or later | never (0 years) |
| D8 | the clock is not set, or `onThisDay` is `off` | never |

How they come into the rotation:

| # | Case | Right result |
|---|---|---|
| G1 | a random poster is due, and no title of today has had a turn for 60 minutes. A turn is a draw made for today, shown or not (G9), or an ordinary draw of such a title that was shown (G2, D259 1) | one of today's titles that is not on screen is drawn: the one whose turn was longest ago (never is longest), among equals a round one first, then by chance |
| G2 | otherwise | the ordinary draw with its weighting, over the whole pool, today's titles too. One of today's titles that the ordinary draw picks has had its turn only when it was shown (`engine.shown`); an ordinary draw that fails notes no turn and starts no hour (D259 1) |
| G3 | the no-repeat window or the last-10 rule would hold it back | G1 ignores both; the title is still recorded as shown |
| G4 | a title of today is on screen already, through a pin that has just been taken off or an ordinary draw | it is not drawn again as today's title: the next one whose turn was longest ago is taken; when there is no other, the ordinary draw |
| G5 | the title is above the limit, or outside the genres, houses or ratings chosen | not a candidate: G1 draws from the same filtered pool as G2 |
| G6 | a pinned poster, or something playing | they win as before, and do not count as a showing |
| G7 | offline | the ordinary draw from the cache; a title whose stored date is today's still gets its caption |
| G8 | the day changes while such a poster is up | the caption goes back to the ordinary words at midnight; the poster stays |
| G9 | the draw of a title of today fails or is refused: no artwork, a picture that cannot be decoded, above the limit at the moment it would be shown | it was that hour's turn all the same. The title goes to the back of today's order and the ordinary rotation goes on (G2); it is not tried again before the other titles of today have had their turn. With no other, it is tried again in the next hour |

- **Acceptance criteria:**
  1. `test -f tests/on-this-day.test.js && out=$(node --test --test-reporter=tap tests/on-this-day.test.js | sed -nE 's/^ok [0-9]+ - (a title is of today when its month and day are today in local time|a round anniversary is a multiple of 10 or 25|a title of 29 February has its day on 28 February in common years|a title without a full date or with a clock that is not set is never of today)$/\1/p' | sort -u); printf '%s\n' "$out"; test "$(printf '%s\n' "$out" | grep -c .)" = 4` — D1 to D8. Wrong: a build that turns the text into a `Date` is a day off west of Greenwich (run with `TZ=America/Los_Angeles`); 15 years counts as round.
  2. `test -f tests/engine.test.js && out=$(node --test --test-reporter=tap tests/engine.test.js | sed -nE 's/^ok [0-9]+ - (a title of today is drawn once an hour and the ordinary draw goes on between|a title of today passes the no-repeat window but never the limit or the selection|with no title of today the draw is as before|a title of today that cannot be shown has had its turn)$/\1/p' | sort -u); printf '%s\n' "$out"; test "$(printf '%s\n' "$out" | grep -c .)" = 4` — a fake `now` and a seeded `random`. First (G1, G2): a pool of 50 with 2 of today, a rotation every 5 minutes for 4 hours: one at 0, 60, 120 and 180 minutes, in turn; wrong: every draw, or only one a day. The ordinary draws are kept off the two, so the times are exact: the two stand last in the pool, weighting is off, and the test's `random` gives only values below 0.9 (the last two of the 40 or more candidates begin at 0.95). Then G4: the one whose turn was longest ago is on screen when the hour is over: the other one is drawn; and with a single title of today on screen, the ordinary draw; wrong: the same poster is drawn over itself. Second: G3, then an R title of today under PG and one outside the chosen genre: never drawn (G5); wrong: candidates taken from the unfiltered pool. Third: the draws equal those with `off`, for the same seed. Fourth (G9): titles of today A and B; `decide` gives A, and the test never calls `shown` for it, as `js/main.js` does after a failed or refused draw: every draw of the next hour is an ordinary one, at 60 minutes comes B, at 120 A again; with A alone, A at 0 and at 60 and never between; wrong: A at every draw until midnight, because only `shown` starts the hour.
  3. `out=$(npm run test:e2e -- on-this-day 2>&1); rc=$?; printf '%s\n' "$out" | tail -60; test $rc -eq 0 && test "$(printf '%s\n' "$out" | grep -oE '^  ok  (1|2|3|4|5|6) ' | sort -u | wc -l)" = 6` — **1** Clock at 2032-05-19, all of library 1: "Velvet Curtain" (1972-05-19) comes first and the caption says 60 YEARS AGO TODAY. **2** Clock at 2027-05-19: ON THIS DAY IN 1972; with `round`: the ordinary draw and caption. **3** Clock at 2035-07-04, limit PG: "Popcorn Skies" (R, 1985-07-04) never shows in 20 forced draws; with no limit it comes first. **4** G8. **5** G7: the server is down and the cache holds only that title: it shows with its caption. **6** G9: clock at 2032-05-19, and the image of "Velvet Curtain" answers 404: one request for it in the first hour while other titles keep coming; `/__mock/release` gives a second title that date: the next hour brings that one; wrong: a request for the same broken image at every draw, and a screen that stands still.
  4. `npm run test:e2e -- captions selection weighting`
  5. `npm test`
  6. `node scripts/check-precache.mjs`
  7. scope: only the Output paths changed.
  8. `npm run test:e2e` (the whole browser suite once, run by the conductor at Step 4, D245 2: this phase changes `js/engine.js`)
- **Notes/hazards:** G4 and G6 are cases inside the first engine test. G9 needs no edit in `js/main.js`: `decide` notes the turn when it hands the title out, because the engine is told of a poster only when it was shown (`engine.shown`, `js/main.js:379`). What the viewer sees is the marquee's caption; with captions off, or a frame with no caption place, the title still comes and nothing says why (the control's help says to turn captions on, sentence H2 of `marquee-core`). Only the loaded pool is searched, because no server can be asked for a month and a day; a title outside the pool size is missed, and the help says that too (sentence H3). Hazard: some servers may store January 1 when they know only the year **(verify)**; New Year's Day would then be full of such titles. The 60 minutes are kept in memory, so a reload can bring a title back sooner.

### 94. `qr-code` — A code that opens the title on a phone
- **Goal:** a small code in the poster window that opens the title's page on a phone, and that never gives away the token or, unless allowed, a home address.
- **Requirements:** R-QR-1 (new), R-KIOSK-1, R-SEC-2 · **Rulings:** D64, D241 · **Mode:** afk · **Tags:** ui, risk:high (it puts an address on screen that is built next to the token, and it has a kiosk rule) · **Blocked by:** `marquee-core`
- **Output:** `js/main.js` (`syncServerIdent` only, D252), `js/qr.js`, `js/qr-encode.js` (new), `css/qr.css`, `sw.js` (`SHELL` only), `js/sources/index.js`, `js/sources/plex.js`, `js/sources/jellyfin.js`, `js/sources/emby.js`, `js/sources/tmdb.js`, `tests/qr-encode.test.js` (new), `tests/qr.test.js` (new), `tests/sources.test.js` (`tests/plex.test.js`, `tests/jellyfin.test.js`, `tests/emby.test.js`, `tests/tmdb.test.js` only where a case there compares a whole poster, a whole request or the whole member list), `tests/e2e/qr.spec.mjs` (new)

Every adapter gets one new member, `titleLink(poster, { allowLan })`, a promise of a text or null; it joins `SOURCE_MEMBERS`, and the source over several servers asks the poster's own server. It never throws. What it gives, all forms **(verify)**:

| # | Source | Link |
|---|---|---|
| Q1 | Plex | `https://app.plex.tv/desktop/#!/server/<machine identifier>/details?key=<%2Flibrary%2Fmetadata%2F + key>`: the key is the title's own, for an episode its `seriesKey`. The identifier is the poster's `serverIdent`, else the one the server gives. Null when either is not known |
| Q2 | TMDB | `https://www.themoviedb.org/movie/<id>` or `/tv/<id>` |
| Q3 | Jellyfin or Emby, `allowLan` false | Q2's form from `tmdbId` and `tmdbType`; for an episode `/tv/<seriesTmdbId>`; without one, null |
| Q4 | Jellyfin, `allowLan` true | `<address>/web/#/details?id=<id>`; for an episode the id is `seriesKey` |
| Q5 | Emby, `allowLan` true | `<address>/web/index.html#!/item?id=<id>`; for an episode the id is `seriesKey` |
| Q6 | the stored address holds a user name, a password, a query or a fragment | those are left out; an address that cannot be read gives null |
| Q7 | an episode (`itemType` `episode`) whose series' key or id is not known | null: the episode's own key or id never stands in a link |

The encoder `encodeQr(text)` in `js/qr-encode.js` gives `{ version, size, modules }` or null: byte mode, UTF-8, error correction level M, the smallest version from 1 to 10 that fits (14 to 213 bytes), the mask with the lowest penalty. A longer or an empty text gives null.

When and how the code shows:

| # | Case | Right result |
|---|---|---|
| K1 | `showQr` off, no poster, a blocked poster, or no link | no code |
| K2 | kiosk mode on (`settings.kioskMode` of the `ctx`), `qrInKiosk` off | no code, also while the controls are revealed by the long press, and also in the live preview while `showQr` is ticked in the open sheet: the saved `kioskMode` and `qrInKiosk` count there |
| K3 | kiosk mode on, `qrInKiosk` on | the code shows |
| K4 | something is playing | the code of the playing title; an episode opens its series (Q1 to Q7) |
| K5 | offline, a cached poster | the code from the fields stored with it (C11, C12 of `marquee-core`): by a TMDB id (Q2, Q3), a Plex title with its `serverIdent`. A cached Jellyfin or Emby title gets the TMDB link or none, never a link with the server's address (D255 2): the cache cannot tell whether the address in use is still that server's. A field that is missing: no code. No request is waited for |
| K6 | the poster changes, or the limit blocks it, also while a link is being built | the code goes in the task in which the change starts (the info line and the title card change there too, P6) and stays away while `ctx.moving` is true; the new poster's code comes when the transition has ended. The late answer for a poster that has gone is dropped: a code is never beside another title's poster (Q8, D247) |
| K11 | a change of settings ends the right to show the code or its link: kiosk mode on (K2), `showQr` off, `qrAllowLan` off with a home address in the code | the code is gone in the task of that Save, also when the same Save names another frame that is still loading (C13 of `marquee-core`). Where another link is allowed (Q3), its code comes when that link is known |
| K7 | size | a module is a whole number of CSS pixels, at least 3. The side, with its margin of 4 modules, is the largest such that is at most 20 % of the window's width, or else 3 px a module when that is at most 30 % of the width. When it is not, no code, and one line in the diagnostics log, at most once in ten minutes (D255 6) |
| K8 | place | a top corner of the poster window, below the player label when that shows. A new poster takes the corner opposite to the one the poster before it started in, and while one poster stays up (a pin, a long film) the code changes corner every 10 minutes, so no pixel is held for hours at any rotation length (D255 1: with the two moves independent, a rotation of 10 minutes kept the code in one corner). The 10-minute timer runs only while a code is wanted (D255 5) |
| K9 | colours | light modules and margin #bdbdbd, dark ones #101010: a contrast of about 10 to 1, and dimmer than white |
| K10 | rotation, pixel shift, whole-poster night dim, sleep | it is part of the poster box: it turns, moves and dims with it, and the veil covers it |

**Conductor's additions (D249).** (a) When `showQr` turns on while a Plex poster is on screen, the server's identifier is read at the switch (C12 of `marquee-core` reads it only at a draw), and the code appears for that poster when the answer comes, without a new draw; a numbered case of `qr.spec.mjs` pins it (wrong build: no code until the next poster). (b) `at` of the Plex mock's `POST /__mock/added` is in seconds since 1970. (c) A tagline is at most 200 characters, cut at a word boundary with an ellipsis. (d) D252: a poster carries the identifier of the server it was chosen from, and gets none when that server is no longer in use (a picture of the old server still loading while a Save moves to another server must not get the new server's identifier, on the poster or in its cache entry); a numbered case of `qr.spec.mjs` pins it. (e) Q14: after a change of address a cached entry keeps the old server's identifier until the new server has answered for that title; the code of such an entry names the server the cached title came from.

- **Acceptance criteria:**
  1. `test -f tests/qr-encode.test.js && out=$(node --test --test-reporter=tap tests/qr-encode.test.js | sed -nE 's/^ok [0-9]+ - (the error correction of the standard example is right|the format and version bits match the standard|every version from 1 to 10 reads back to the same text|a text that is too long or empty gives no code)$/\1/p' | sort -u); printf '%s\n' "$out"; test "$(printf '%s\n' "$out" | grep -c .)" = 4` — First: the data codewords `10 20 0C 56 61 80 EC 11 EC 11 EC 11 EC 11 EC 11` (ISO/IEC 18004's 1-M example) give `A5 24 D4 C1 ED 36 C7 87 2C 55`; recomputed for this plan with a separate script. Second: level M with mask 5 is `100000011001110`, version 7 is `000111110010010100`; recomputed too. Third: a reader written in the test file that shares no code with `js/qr-encode.js` finds the patterns, takes off the mask, puts the blocks back in order, checks that every block's syndromes are 0, and reads the bytes, at the smallest and largest length of each version and with non-ASCII text. Wrong: blocks not interleaved, which only shows from version 4-M on. Fourth: 213 bytes encode and 214 do not.
  2. `test -f tests/sources.test.js && out=$(node --test --test-reporter=tap tests/sources.test.js | sed -nE 's/^ok [0-9]+ - (every adapter links a title in its own form|a title link never holds a token or a key|a title link holds a home address only when it is allowed|a title link leaves out a name and password in the address|an episode links its series in every form and never itself)$/\1/p' | sort -u); printf '%s\n' "$out"; test "$(printf '%s\n' "$out" | grep -c .)" = 5` — Q1 to Q6 and two servers in one household (the link is of the poster's own server). The second runs every adapter with a marked token and TMDB key, `allowLan` both ways, and looks for them plain and URL-encoded. The third looks for the host in every result with `allowLan` false; wrong: Q3 falls back to Q4. The fifth (Q7), with an episode of key 501 (id `e501`) in series 3 (id `s3`, TMDB id 1399): Q1 holds `%2F3` and not `501`; Q3 is `/tv/1399`; Q4 and Q5 hold `s3`; each without its series field gives null; wrong: the episode's own id, which opens another page or none.
  3. `test -f tests/qr.test.js && out=$(node --test --test-reporter=tap tests/qr.test.js | sed -nE 's/^ok [0-9]+ - (a late link is dropped when its poster has gone|the code changes corner with each poster and every 10 minutes under one poster|a module is a whole number of pixels and at least 3 or there is no code and one log line)$/\1/p' | sort -u); printf '%s\n' "$out"; test "$(printf '%s\n' "$out" | grep -c .)" = 3` — the timers of `node:test` are the clock. Second: at 9:59 the corner is the same, at 10:00 the other; wrong: it moves only with the poster. Third, a code of 45 modules (53 with its margin): in a window 1000 px wide a module is 3 px (200 ÷ 53 = 3.8) and the side 159 px; at 530 px it is 3 px, for 159 px is 30 %; at 480 px there is no code, and three posters there leave one log line; wrong: 3.8 px, or a line for each poster.
  4. `out=$(npm run test:e2e -- qr 2>&1); rc=$?; printf '%s\n' "$out" | tail -60; test $rc -eq 0 && test "$(printf '%s\n' "$out" | grep -oE '^  ok  (1|2|3|4|5|6|7|8|9|10|11|12) ' | sort -u | wc -l)" = 12` — `pixelShift: false`. **1** Plex: the drawn modules, read from the screen's pixels, equal `encodeQr` of the expected link, and the ratio of the two colours is at least 7 to 1. **2** K2 and K3, the long press too; wrong: the code shows with the controls. **3** K1 and K6: the limit is lowered under an R poster, once with its link still on its way: no code from that task on. **4** Jellyfin with `qrAllowLan` off, then on, for a title with and without a TMDB id. **5** K4 on Plex: a film, then an episode: the code is the one of its series' key; on Jellyfin with `series=1` (mock) an episode gives `/tv/` and the series' TMDB id. **6** K7, K8 and K10 at rotations 0 and 90, and at 640x360. **7** K5, after a reload with the server down: a cached Jellyfin title with a TMDB id shows its code (`qrAllowLan` off), a cached TMDB title and a cached Plex title with `serverIdent` too, and an entry without the fields shows none; wrong: no code offline, because the entry holds no TMDB id. **8** No console line, Diagnostics text or attribute in the page holds the token, and the code's text is not logged. **9** K8: a pinned poster with pixel shift off: the page's clock runs 9:59: same corner; 10:00: the other one. With pixel shift on, code and poster move by the same offset. **10** K2 in the preview: kiosk mode saved on, `qrInKiosk` off, Settings opened with the hold: ticking `showQr` shows no code, nor does ticking `qrInKiosk` or unticking `kioskMode` before Save; wrong: the preview shows the code on the kiosk. **11** K6 with `crossfadeMs` 4000, paused at 50 %: no code; it comes for the new poster when the fade has ended; with 0 ms it changes at once; wrong: the new code beside the leaving poster, or the old one beside the coming poster. **12** K11: a code is up; one Save turns kiosk mode on and names `marquee-narrow`, whose file is held back 20 s: the code is gone in the task of the Save, while the old frame is still there, and does not come back with the new one; the same for `showQr` off, and for `qrAllowLan` off on a Jellyfin title with no TMDB id; wrong: the code stays on the kiosk until the frame has loaded.
  5. `npm run test:e2e -- kiosk jellyfin emby tmdb smoke`
  6. `npm test`
  7. `node scripts/check-precache.mjs`
  8. scope: only the Output paths changed.
  9. `npm run test:e2e` (the whole browser suite once, run by the conductor at Step 4, D245 2: this phase adds the 10-minute timer of K8)
- **Notes/hazards:** K9 is pinned by case 1. The Plex link names the server's machine identifier: it is not a secret and opens nothing without an account on that server, but it does identify the server, so the help says so (sentence H4 of `marquee-core`). H5 says that a small window shows no code: a Plex link needs about 53 modules with the margin, so a window under 530 px wide has none, for example a 2:3 frame on a screen 720 px high (480 px). The code's module sees kiosk mode only through `ctx.settings.kioskMode`. Hazard: the element has `aria-hidden="true"` and is not a link: there is nothing to press on a kiosk. Hazard: phase 88 created `js/qr.js`; `js/qr-encode.js` is new here and must be in `SHELL`. The 2.7.0 and later uses of a code (pairing) call `encodeQr` too. A real phone reading the code from a real screen is **(verify)**.

### 95. `seasonal-schedules` — A collection, a profile or a frame by date
- **Goal:** the household can say "horror in October" or "the gallery frame in summer", and the limit still rules.
- **Requirements:** R-SEAS-1 (new), R-FILT-2, R-PROF-1 · **Rulings:** D101, D103, D105, D117, D120, D241 · **Mode:** afk · **Tags:** ui, risk:high (it changes `limitInForce`, the one function every reader of the household limit uses) · **Blocked by:** `frame-styles` (F3 reads `seasonFrameId`)
- **Output:** `js/seasons.js` (new), `js/limit-schedule.js`, `js/profiles.js`, `js/settings.js`, `js/settings-ui.js`, `index.html`, `css/seasons.css` (new), `sw.js` (`SHELL` only), `tests/seasons.test.js` (new), `tests/limit-schedule.test.js`, `tests/profiles.test.js`, `tests/settings.test.js`, `tests/e2e/seasons.spec.mjs` (new); after its reviews (D260 3) also `js/sources/index.js` (`needsSources` only) and `tests/sources.test.js`

The key `seasons` (default `[]`, sanitized by `cleanSeasons` in `js/seasons.js`, called from `SCHEMA`) is a list of entries `{ id, name, from, to, profile?, source?, frameId }`: the editor lets a person add up to 8 (as `MAX_SLOTS`), and a stored or imported list with more is kept whole; `name` 1 to 40 characters; `from` and `to` `MM-DD`; `profile` a profile's id, or absent, `null` or `''` for none; `source` a collection or playlist, in the form of the setting `source`; `frameId` a frame's id or `''`. `js/seasons.js` exports `cleanSeasons(raw)`, `seasonsInForce(settings, date)` (every entry that holds the day, in list order), `seasonInForce(settings, date)` (the one of them that wins by A5, or null) and `seasonLimit(settings, date)` (the strictest limit that the profiles of all of them give, not only the winner's). A season gives a limit only through its profile, so one that names none gives no limit of its own. `resolveSettings` adds `seasonName` and `seasonFrameId` to what it gives.

| # | Case | Right result |
|---|---|---|
| A1 | `from` to `to` | both days count, whole days, local time |
| A2 | `from` after `to` (12-20 to 01-06) | across the year's end |
| A3 | `from` equals `to` | that one day |
| A4 | 02-29 in a common year | as `from` it begins on 1 March, as `to` it ends on 28 February; 02-29 to 02-29 does not come |
| A5 | two or more seasons hold the same day | for the frame and for the collection or selection, the shorter one, counted in days of a leap year; of equals the first in the list. The others give neither, not even a frame the winner lacks. **Their limits all count** (B9) |
| A6 | the clock is not set | no season gives a frame or a selection; the limit is the strictest of today's rule and of every profile a season names, and a season that names a profile that does not exist counts as G. With the household toggle off there is no limit, as the rating schedule has it today (`js/limit-schedule.js:131`, see the facts) |
| A7 | a stored entry that cannot be read (a bad date, neither a profile, a source nor a frame) | left out, **unless it names a profile and its dates cannot be read: then it is kept as a season of the whole year (01-01 to 12-31) with its name and its profile and with no source and no frame, so its limit holds every day until someone mends or removes it (D260 2). A stored `seasons` that is neither absent, `null` nor a list is read as one such season, "Season 1", whose profile cannot be read: G (D260 2, in place of D258 1).** Otherwise: a `profile` that is neither text nor `null` counts as a profile here (B6), while an absent one, `null` and `''` count as none; the rest stay. The household limit and the slots hold as ever, since a season can only tighten |
| A9 | a stored entry that can be read but has a fault of form | kept: a name is trimmed and cut to 40 characters, an empty or missing one becomes "Season <n>", its place in the stored list counted from 1; an `id` that is missing, empty, not text or already used by an entry before it is replaced by `season-<n>`, n the first number from the entry's place on that no entry of the list has, so the same list always gets the same ids. An entry past the eighth is kept too: dropping one could remove a limit the household set |
| A8 | an entry names a profile and a source | the profile |

What a season changes. "The slot" is the rating schedule's slot in force:

| # | Case | Selection | Limit | Frame |
|---|---|---|---|---|
| B1 | a season with a collection | the collection, in place of the household's libraries, genres and houses; the ratings ticked still apply | unchanged | the season's, if set |
| B2 | a season with a profile | the profile's selection, weighting and window. **The now-playing rule ("Apply the limit to what's playing right now") can only be switched on by a season, never off (D260 1): it is on when it is on without the seasons (the household's own, or the slot's profile's), or the household's own is on and no slot profile is in force, or the profile of any season that holds the day has it on (a profile that is missing or cannot be read counts as on; with a clock that is not set, every season counts)** | the stricter of the limit in force and the profile's own | the season's, else the profile's |
| B3 | a season with a looser profile (R under a household PG) | as B2 | stays PG | as B2 |
| B4 | the slot names a profile | the slot's profile, not the season's | as B2 if the season names one too, else the slot's | the season's, if set |
| B5 | the household toggle is off | B1 as it is; a season's profile is kept but not applied (D120 4) | none, however many seasons hold the day | the season's |
| B6 | the season names a profile that does not exist, or its stored `profile` is neither text nor one of the forms of B10 (kept as `false`, which stays so however often it is sanitized; not as the empty text, which means none) | the household's | G, as for a slot (D120 2; `cleanSlot`, `js/limit-schedule.js:62`) | the season's, if set |
| B7 | a pinned poster, something playing | they win as before; the limit in force is judged as before | — | — |
| B8 | midnight begins or ends a season | a poster that is no longer allowed or in the selection comes off at once, as at a slot's boundary | at once | at once, no reload |
| B9 | several seasons hold the day ("December" with a Kids profile, G, and "Christmas week" with only a frame) | the winner's (A5); with only a frame, the household's | the strictest of the household's own (base limit, slot, profile) and of every one of those seasons: G | the winner's, if set |
| B10 | the season's `profile` is absent, `null` or `''` | its collection as B1; without one, the household's | unchanged: the season gives no limit of its own, with a clock that is not set too | the season's, if set |
| B11 | `frameRotation` is on and a season with a frame begins at this midnight, or holds the day at a start or when the clock becomes plausible | as B1 or B2 | as B1 or B2 | the season's, in one change: the season's settings are worked out first and the frame once after them (C15 of `marquee-core`). The rotation's frame is never shown on that day |

The editor, in Settings > Household below the slots, in the same form (rows, Add, Remove, an error beside the row):

| # | Case | Right result |
|---|---|---|
| V1 | a row | name, first day, last day, "Show" (No change, a profile, a collection or playlist the server lists), "Frame" (No change, or a built-in one). A row whose profile is missing or could not be read shows "Profile: missing", as a slot's does (`js/settings-ui.js:380-389`), and keeps it at Save until another choice is made |
| V2 | Save with an unreadable date, no name, or a row that changes nothing | refused; the row says why and gets the focus |
| V3 | the list has 8 rows or more | Add is off and says that 8 is the most; rows past the eighth, from an import, are shown and saved like the others |
| V4 | the server's collections cannot be read | the stored choice stays, by its stored title |
| V5 | a profile that a season uses is deleted | refused, and the message names the season, as for a slot |
| V6 | a server is removed, or its id changes | a season's collection from it goes, or moves along, as a profile's does (`js/settings.js`, `withoutServers`, `moveSelection`, `earlySettings`); a season left with nothing goes |
| V7 | the status line | names the season when it changes the limit (of several, the first in the list whose profile gives the limit in force) ("G (Halloween season) until …"), and counts its end as a change |
| V8 | the PIN, kiosk mode | the editor is only in Settings, so behind the PIN; nothing else shows or changes a season |

- **Acceptance criteria:**
  1. `test -f tests/seasons.test.js && out=$(node --test --test-reporter=tap tests/seasons.test.js | sed -nE 's/^ok [0-9]+ - (a season holds both its days and may cross the end of the year|a season of 29 February follows the calendar|of two seasons the shorter wins and then the first|no season is in force while the clock is not set|a season that cannot be read is left out and the others stay|a season with a fault of form is mended and never dropped|a season with no id or a repeated one gets an id of its own)$/\1/p' | sort -u); printf '%s\n' "$out"; test "$(printf '%s\n' "$out" | grep -c .)" = 7` — A1 to A5, A7 to A9. Sixth: `'  Easter  '` gives `Easter`, 41 characters give the first 40, `''` in third place gives `Season 3`, each with its dates and its G profile; a list of ten keeps ten; wrong: the entry is left out, or the list is cut to 8, and a limit goes with it. Seventh: five entries with a G profile and the ids `a`, none, `''`, `a` and `season-2`: all five stay with their profile and dates, the first and the last keep their ids, the other three get new ones, no two are equal, and the same list read again, and the result read again, give the same ids; wrong: the entry is dropped as a viewer profile's is (`js/profiles.js:67`), and its limit with it, or the ids change at every read and the watch sees a new season each second. A2: 12-19 no, 12-20, 12-31, 01-01 and 01-06 yes, 01-07 no; wrong: `from <= day && day <= to` is never true. A1 at 23:59 on the last day.
  2. `test -f tests/limit-schedule.test.js && out=$(node --test --test-reporter=tap tests/limit-schedule.test.js | sed -nE 's/^ok [0-9]+ - (a season profile can tighten the limit and never loosen it|a season that names a missing profile gives G|a season whose stored profile is not text gives G|with a clock that is not set every season profile counts|with the household limit off a season sets no limit|the next change of the limit counts the first and last day of a season|every season of the day counts for the limit|a season with only a frame or only a collection is noticed when it begins and ends|a season that names no profile gives no limit of its own)$/\1/p' | sort -u); printf '%s\n' "$out"; test "$(printf '%s\n' "$out" | grep -c .)" = 9` — B2, B3, B5, B6, B9, B10, A6, V7. The first is a sweep: every pair of a household limit and a profile's limit, with and without a slot, and each again with a second season over the same day, longer or shorter, with a profile, with only a frame and with only a collection; the result is never looser than without either season, and adding a season never loosens it. Wrong: the profile's limit replaces the household's. The case of a profile that is not text: a stored season with `profile` 7, `{}`, `true` or `false`, read through `sanitize` once and twice, gives G on its days under a household PG-13; wrong: the entry is dropped or its profile ignored, and the limit stays PG-13, or the second reading takes the kept form for "none". "With a clock that is not set": with a date in 2020, a season that names a missing profile gives G; wrong: it is skipped. "With the household limit off": with the toggle off the limit is `''` with the clock set and not set, a missing profile too. "Every season of the day" (B9): PG-13, "December" with G and "Christmas week" with only a frame: G on 12-24, and the frame is that of Christmas week; wrong: PG-13, from the winner's limit alone. "Is noticed": `createLimitWatch` calls `onChange` once at the midnight that begins and once at the one that ends a season with only a frame, and the same for one with only a collection, each with the household toggle on and off; wrong: never, for a watch that compares limits and profiles. The last (B10): a season with a frame, and one with a collection, each with `profile` absent, `null` and `''`, read through `sanitize` once and twice: the limit stays PG-13 on its days and in 2020, and the frame or the collection applies on its days; wrong: G for `null`, from "is not text".
  3. `test -f tests/profiles.test.js && out=$(node --test --test-reporter=tap tests/profiles.test.js | sed -nE 's/^ok [0-9]+ - (a season lays its collection or profile over the household selection|a slot profile keeps its own selection in a season|the season frame is named beside the settings in force|a profile that a season uses cannot be deleted|without seasons the settings in force are as before)$/\1/p' | sort -u); printf '%s\n' "$out"; test "$(printf '%s\n' "$out" | grep -c .)" = 5` — B1, B2, B4, V5.
  4. `test -f tests/settings.test.js && out=$(node --test --test-reporter=tap tests/settings.test.js | sed -nE 's/^ok [0-9]+ - (a season follows its server when that is moved or removed|an exported season is read back)$/\1/p' | sort -u); printf '%s\n' "$out"; test "$(printf '%s\n' "$out" | grep -c .)" = 2` — V6.
  5. `out=$(npm run test:e2e -- seasons 2>&1); rc=$?; printf '%s\n' "$out" | tail -60; test $rc -eq 0 && test "$(printf '%s\n' "$out" | grep -oE '^  ok  (1|2|3|4|5|6|7|8|9|10|11|12) ' | sort -u | wc -l)" = 12` — the page's clock. **1** B1: on 2026-10-01 only titles of the collection show; the rest of the household's titles show on 2026-11-01. **2** The limit PG and a season whose collection holds an R title: 20 forced draws, never the R title; wrong: a collection skips the limit. **3** B8: the clock passes midnight into a G season with a PG-13 poster up: it comes off with no reload, and the frame changes; wrong: at the next rotation. **4** B4 with a Kids slot. **5** V1 and V4, add, save, reopen. **6** V2 and V3, also with ten imported seasons: all ten are there after Save. **7** V5 and the text of V7. **8** V8: with a PIN saved, Settings asks first, and in kiosk mode no route shows the editor. **9** B6 and B7: the G limit with a missing profile; a pinned poster stays up. **10** B8 with only a frame: the clock passes midnight into the season, with the household's limit on and again with it off: the frame changes with no reload and the poster stays; and back at its end. **11** B8 with only a collection, on and off too: a poster that is not in the collection comes off at midnight and one of the collection follows, never one above the limit when it is on; wrong for both: nothing until the next rotation. **12** B11: `frameRotation` `daily` with two frames, a season with `gallery` from 10-01, and every change of the frame noted: the clock passes midnight into 10-01: the only change is to `gallery`; a reload on that day, and a clock that goes from 2020 to it, bring `gallery` with no frame of the rotation before it; at the season's end the one change is to the rotation's frame of that day; wrong: the rotation's next frame first, then `gallery`.
  6. `npm run test:e2e -- rating-schedule profiles settings-sheet multi-server`
  7. `npm test`
  8. `node scripts/check-precache.mjs && grep -qF "'css/seasons.css'" sw.js && grep -qF "'js/seasons.js'" sw.js`
  9. scope: only the Output paths changed.
  10. `npm run test:e2e` (the whole browser suite once, run by the conductor at Step 4, D245 2: this phase changes what the once-a-second limit watch compares)
- **Notes/hazards:** V7's sentence is only for the limit: a season that sets just a collection or a frame is told in the row itself ("In force now"). Weekend mornings need no season: a slot can name a profile for them already. Hazard: `js/seasons.js` must not import `js/limit-schedule.js` or `js/settings.js`, which import it. Hazard: `createLimitWatch` compares the limit and the slot's profile only; it must also see the season, one with only a frame or a collection and with the toggle off as well (cases 3, 10, 11 and 12 and the limit test "is noticed"), and that needs no edit in `js/main.js`, whose `onChange` already does the rest. Hazard: `nextLimitChange` returns early with no slots. Hazard: the season's collection counts as a selection everywhere the household's does: the pool key, the offline cache's membership, `inSelectionNow`. They all read the resolved settings, which is why the season is laid in `resolveSettings` and nowhere else. The dates are typed as month and day; the control must not ask for a year.

### 96. `release-2.6.0` — Version 2.6.0, the notice and the docs
- **Goal:** `VERSION` is 2.6.0, an upgraded display is told once what is new, and README, Roadmap, the spec and the validation checklist describe it.
- **Requirements:** R-REL-1, R-UPG-8 (the 2.6 notice, new; it takes the place of R-UPG-7) · **Rulings:** D13, D79, D224, D241 · **Mode:** afk · **Tags:** ui, docs · **Blocked by:** `marquee-core`, `frame-styles`, `marquee-captions`, `info-captions`, `poster-transitions`, `on-this-day`, `qr-code`, `seasonal-schedules`
- **Output:** `sw.js`, `js/main.js`, `package.json`, `package-lock.json`, `Roadmap.md`, `README.md`, `docs/spec.md`, `docs/validation/real-server-extended.md`, `tests/e2e/lib.mjs`, `tests/e2e/smoke.spec.mjs`, `tests/e2e/preset.spec.mjs`, `tests/e2e/whats-new.spec.mjs` (new, only when `preset` takes more than 100 s, see the Notes); after the builder's question Q36 (D261) also `tests/e2e/followups.spec.mjs`, for the notice's words and the place of the focus only

The notice, word for word: "What's new in 2.6: five new frames that can change by day or week, captions on the marquee, poster transitions, On this day, a QR code to the title, and seasonal schedules." Its one action, **Open settings**, goes through the PIN to the Frame & layout section with the focus on the Frame select. It comes once, for a configured display with any older marker; an unconfigured one gets only the marker (`js/main.js:1753-1782`).

- **Acceptance criteria:**
  1. `grep -q "VERSION = '2.6.0'" sw.js && grep -qE "(^|[^_])VERSION = '2\.6\.0'" js/main.js && test "$(grep -c '"version": "2.6.0"' package.json package-lock.json | awk -F: '{s+=$2} END{print s}')" = 3`
  2. `grep -q "WHATS_NEW_VERSION = '2.6.0'" js/main.js && grep -q "WHATS_NEW_MARKER = '2.6.0'" tests/e2e/lib.mjs && grep -qE '^## .*Done in 2\.6' Roadmap.md`
  3. `w=; if test -f tests/e2e/whats-new.spec.mjs; then w=whats-new; fi; out=$(npm run test:e2e -- preset smoke $w 2>&1); rc=$?; printf '%s\n' "$out" | tail -80; test $rc -eq 0 && test "$(printf '%s\n' "$out" | grep -oE '^  ok  (U1|U2|U3|U4|U5) ' | sort -u | wc -l)" = 5` — the cases of `preset.spec.mjs` about the 2.5 notice become: **U1** a configured display with marker 2.5.0 sees the words above once, and not after a reload; wrong: the marker is not written. **U2** the same for no marker, 2.4 and 2.4.3. **U3** a Plex, a Jellyfin, an Emby and a TMDB-only household. **U4** Open settings: the Frame select has the focus and is in view, with a PIN set and without; wrong: the Poster art section. **U5** an unconfigured display gets the marker and no notice.
  4. `test -f Roadmap.md && ! grep -qE '^### (On this day|Info captions|Frame and marquee styles|Poster transitions|QR code to the title|Seasonal schedules|Marquee captions: Now Showing, Now Playing, Coming Soon)$' Roadmap.md && grep -q 'Coming Soon for titles not in the library' Roadmap.md && grep -q 'Coming Attractions' Roadmap.md`
  5. `grep -q '^Current version: \*\*2\.6\.0\*\*' docs/spec.md && for r in R-FRM-5 R-FRM-6 R-CAP-1 R-CAP-2 R-TRANS-1 R-DAY-1 R-QR-1 R-SEAS-1 R-UPG-8; do grep -qE "^\*\*$r " docs/spec.md || exit 1; done`
  6. `for w in 'a season can tighten the limit and never loosen it' 'the code never holds a token' 'the frame never moves' 'large bright areas' 'assets/frames/LICENSES.md'; do grep -qF "$w" README.md || { echo "missing: $w"; exit 1; }; done`
  7. `test "$(grep -oE '^- \[ \] (\*\*)?V1-O[0-9]{2}' docs/validation/real-server-extended.md | grep -oE 'V1-O[0-9]{2}' | sort -u | wc -l)" = 15` (the id may be in bold)
  8. `npm test && npm run test:e2e && node scripts/check-precache.mjs` (once, by the conductor, after the memory gate)
  9. narrated: keep-docs-current over the range of this release; the anchored documentation review APPROVE on disk; a new portrait screenshot is not needed, since the default look is unchanged.
  10. scope: only the Output paths changed.
- **Notes/hazards:** The times of `preset` and `smoke` today: not measured. U1 to U5 take the place of the cases about the 2.5 notice; the builder times `preset` first, alone, and when it takes more than 100 s those cases leave it and U1 to U5 go into `whats-new.spec.mjs`. Section **O** of the validation file, fifteen rows, all (verify), with no address, token or server name in them: **V1-O01** Plex `originallyAvailableAt`; **O02** Plex `addedAt` in seconds; **O03** Plex `tagline` and `Role` in a library listing; **O04** Plex `rating` as a critic score out of 10; **O05** Jellyfin and Emby `PremiereDate` and `DateCreated`, and what they store when only the year is known; **O06** Jellyfin and Emby `Taglines`, `People`, `CriticRating`; **O07** TMDB `tagline` and dates; **O08** the Plex link opens the title on a phone, with and without the app; **O09** the Jellyfin and Emby links; **O10** a phone reads the code from the screen, by day and dimmed; **O11** every transition on a Pi: dropped frames; **O12** the glide and a slide on a Pi do not overlap; **O13** the five frames on an OLED and an LCD screen, by eye; **O14** a season's first midnight on a real display; **O15** an episode: Plex `grandparentRatingKey`, and whether any Plex reply holds the series' TMDB id or score (without them an episode has no score line); Jellyfin and Emby `SeriesId`, and `ProviderIds.Tmdb`, `CriticRating` and `CommunityRating` on the series item. README uses the five phrases of criterion 6 word for word, and the Roadmap keeps two entries for what is left, "Coming Soon for titles not in the library" (2.9.0) and the "Coming Attractions" artwork. Requirement R-UPG-7 stays in the spec, marked as superseded. "2.6.0" is on its branch, not on `main`, until the owner says so. No tag, GitHub release, pull request or merge.

### Run 15 (2.6.0) graph, tags and ports

| Phase | Blocked by | Not beside (they share an Output path) | Tags | Builder ports |
|---|---|---|---|---|
| 88 `marquee-core` (alone) | `release-2.5.3` | any phase | ui, risk:high | 18540/18861 |
| 89 `frame-styles` | `marquee-core` | 90, 94, 95 | ui | 18550/18871 |
| 90 `marquee-captions` | `frame-styles` | 89 | ui | 18570/18891 |
| 91 `info-captions` | `marquee-captions` | — | ui | 18630/18951 |
| 92 `poster-transitions` | `marquee-core` | — | ui, risk:high | 18560/18881 |
| 93 `on-this-day` | `marquee-captions` | — | ui | 18640/18961 |
| 94 `qr-code` | `marquee-core` | 89, 95 | ui, risk:high | 18620/18941 |
| 95 `seasonal-schedules` | `frame-styles` | 89, 94 | ui, risk:high | 18650/18971 |
| 96 `release-2.6.0` (alone) | all of the above | any phase | ui, docs | 18660/18981 |

Reviewers get 18710/19031 and 18720/19041, the conductor 18730/19051. `sw.js` is shared by every phase that adds a file (88, 89, 94, 95) and by the release: no two of them run together. 91, 92 and 93 share a path only with 88 (and 92 not with 96). None of the ports is in the 2.5.3 table, and none meets another's mock ports 1000 and 2000 higher (`tests/e2e/lib.mjs:27-28`).

Output paths that more than one phase of 89 to 95 has:

| Path | Phases | How the order is held |
|---|---|---|
| `js/frame-choice.js`, `tests/frame-choice.test.js` | 89, 90 | 90 is blocked by 89 |
| `sw.js` (`SHELL`) | 89, 94, 95 | 95 is blocked by 89; **94 does not run beside 89 or 95** |
| everything else | one phase only | — |

The order the conductor holds, at most two builders at a time, each in its own worktree and with its own ports:

1. 88 alone. Must have landed: `release-2.5.3`.
2. 89 with 92. Must have landed: 88.
3. 90 with 94. Must have landed: 88 and 89. If 92 is still running, 90 starts beside it, and 94 when 92 has landed.
4. 91 with 95. Must have landed: for 91, 88, 89 and 90; for 95, 88, 89 **and 94**. If 94 is still running when 90 lands, 91 (or 93) runs beside 94, and 95 waits.
5. 93, alone or beside whichever of 91, 94 and 95 is still running (it shares no path with them). Must have landed: 88, 89 and 90.
6. 96 alone. Must have landed: 88 to 95.

Phase 88 and 96 share files with nearly all others and never run beside one. No phase but 96 edits `README.md`, `Roadmap.md`, `docs/spec.md` or the validation file.

The forms of the criteria are those of the 2.5.3 section: `node --test` cases are top-level `test(...)` calls with exactly the names given; each numbered browser case prints one `  ok  <number> …` line, whatever steps it has; distinct numbers are counted. The runner takes spec names exactly (see the facts), so a filter never runs a second spec. Each new spec should stay under about 100 s on the devbox, because `tests/e2e/run.mjs` stops one at 180 s (D243, D244). Phases 88 to 95 put all their browser cases in new specs and add none to an existing one; `gap-fill`, `jellyfin`, `play-now`, `multi-server` and `kiosk` get no new case from any phase. Only 96 changes existing specs (see its Notes). No case waits on real time: the page's clock is paused (`page.clock.pauseAt`, `runFor`) and transitions are held with `document.getAnimations()`, as `gap-fade.spec.mjs` does. A `TZ` case starts its own process.

**The whole browser suite** (D245 2) is a criterion of the phases that change `js/display.js`, `js/engine.js` or a timer: 88, 92, 93, 94 and 95. 89, 90 and 91 change none of these; 96 runs the suite in its criterion 8. The conductor runs it once per phase, at Step 4, with `E2E_SPEC_TIMEOUT=360` on the loaded devbox (D244 2). The two full runs recorded at 2.5.3 took 36 and 40 minutes.

### Rulings the owner has not seen

Each is the recommended choice under D241; he may overturn any of them.

1. **An enabling phase, `marquee-core`, comes first.** Without it no two features could be built at once.
2. **Everything new is off by default.** An upgraded display looks the same until somebody chooses otherwise.
3. **Five new frames**: Art Deco, Modern Minimal, Retro Neon, Drive-In and Gallery Mat; the three marquees stay as the classic look.
4. **The new art is marked "original work made for this project; the repository has no licence file yet"**, and the three old PNGs "licence not recorded", in `assets/frames/LICENSES.md`. Both are the owner's to settle.
5. **The new frames are all precached**, at most 40 kB each and 200 kB together. That is little beside today's 3.7 MB, and a frame is then there offline.
6. **The frame's order of precedence** is: what is playing or coming, then the season, then a profile, then the rotation, then the chosen frame. A profile always has a frame, so the rotation rests while one is in force.
7. **Rotation follows the calendar** and changes at midnight, weeks on Monday. Nothing is stored, so a reload cannot upset it.
8. **On the three marquees a caption covers the drawn words with a plate.** Without it two sets of words would show.
9. **"Coming Soon" also marks a title added in the last 14 days** (0 turns it off). That is the Roadmap's rule, though the title can be watched already.
10. **The caption stops saying Now Playing when the server is lost or the title stops**, since nobody knows any more, and a frame chosen for what is playing goes back as soon as the other frame has loaded.
11. **A frame with no sign shows no caption** (Gallery Mat, a custom image, no frame), and nothing takes its place.
12. **The caption's player line reads "Now Playing in" and the player's own name**, without "the", because a name such as "Sam's tablet" would read wrongly with it.
13. **The score names whose it is**: "Critics 84 %", or "Audience 8.1 / 10" where there is no critic score.
14. **TMDB shows no cast.** It would make every title's reply much larger, for all titles in the pool.
15. **Under reduced motion every style changes at once**, as the crossfade does there today. The Roadmap's "turns every style into a crossfade" is read that way.
16. **A transition and the pixel-shift glide wait for each other** (a poster at most 2 s). Today they can overlap.
17. **The bands beside the poster always cross-fade**, also when the poster slides. Moving them would need the frame's window to be cut twice.
18. **A title of today comes first about once an hour**, past the no-repeat rule. Once a day would mostly be at night, and every turn would be too much.
19. **A round anniversary is a multiple of 10 or 25**; other years count as well unless "round only" is chosen.
20. **A title of 29 February has its day on 28 February in common years.**
21. **The code opens Plex's web page for the title, or TMDB's page.** A Jellyfin or Emby address shows only when the owner allows it, since it is a home address.
22. **The code is grey on black, not white, and changes corner with each poster**, and every 10 minutes while one poster stays up, to spare an OLED.
23. **A season names a collection or a profile and a frame, by whole days.** Libraries and genres go through a profile.
24. **A season can tighten the limit and never loosen it**: the strictest of the household's own limit and of every season of that day holds. A slot's profile keeps its own selection in a season: it says who is watching.
25. **Of two seasons the shorter wins, for the frame and the collection only**, so Christmas week can sit inside December, and December's limit still holds in it.
26. **A season that cannot be read is left out**, unlike a slot, which makes the day G. A season can only tighten, and the household's own limit still holds.
27. **The "What's new" button goes to Frame & layout**, where most of the new controls are.
28. **The limit is checked again at the moment a poster comes up**, after every wait. A poster that is no longer allowed is dropped unseen, and the next one is taken.
29. **When a second poster is ready during a wait, it takes the place of the waiting one.**
30. **In a slide the old poster fades out under the new one**, so nothing pops when the two have different shapes.
31. **A poster in motion never leaves the frame's window**, also with no frame.
32. **"Frame per poster source" works with the captions on or off.** They are two settings.
33. **A frame that does not load is tried again after 60 seconds**, with one line in the log; the posters go on in the frame that is there.
34. **The caption speaks only of the title on screen.** A player that shows another title, or one the limit hides, is never named.
35. **A caption that does not fit is not shown**, rather than drawn too small or cut.
36. **The frame never changes ahead of the caption**, at a new poster, a new layout or a new day; it may follow a moment later, when it still has to load. A title that stops being new at noon is so marked until then.
37. **A score of 0 is no score.** Servers give 0 to titles nobody has voted on.
38. **An episode shows its series' score on Jellyfin and Emby, and none on Plex**, which does not send one.
39. **An episode's code opens its series**, never the episode; where the series is not known there is no code.
40. **Codes work offline** for posters stored since 2.6, because what a link needs is kept with them. While the code is on, the display asks a Plex server once for its identifier.
41. **The code goes away during a transition** and comes back with the new poster.
42. **On a small frame window there is no code**, since a phone could not read it; the help says so.
43. **While kiosk mode is on, ticking the code in Settings does not preview it** unless the code is allowed there.
44. **With a clock that is not set, a season that names a deleted profile counts as G.** With the household limit switched off there is no limit, as for the slots today.
45. **A season with a bad name is mended, and one past the eighth is kept**, because dropping it could drop a limit. The editor adds at most 8.
46. **A title of today that is on screen is not drawn again**; the next one takes the turn.
47. **The letters of a caption stand out from their plate by at least 4.5 to 1**, so a dim caption can still be read.
48. **A season whose stored profile cannot be read counts as G**, as a slot's does.
49. **A leaving poster keeps its picture while the next one loads.** When the next is ready, the running transition jumps to its end and the new one starts, in the crossfade too; today the leaving picture is replaced in mid-fade.
50. **A setting that takes something away works at once**: kiosk mode, the code, the home address, a caption, a lower limit. Only a new frame may come later, when it has loaded.
51. **When playback ends, the words NOW PLAYING go at the next poll**, also when the other frame or the next poster is still loading; until then the frame that is up stays, with the ordinary words.
52. **A title of today that cannot be shown has used its turn.** The rotation goes on, and the next hour takes the next title of today.
53. **A pixel-shift step waits for one transition at most.** When posters follow closely, the step comes first and the next poster waits for it.
54. **On a day whose season names a frame, the rotation's frame never shows**, not even for a moment at midnight.
55. **The score line stays when the server is down**, because the scores are kept with the stored posters.
56. **A season that names no profile sets no limit**, and one with a missing or repeated id gets a new one and is kept.

Out of scope for run 15's 2.6.0 (D241): Coming Soon for titles no source has, and backdrop art offline (2.9.0); the swipe between frames and a slide that follows a finger (2.7.0, `touch-gestures`); photo frames of wood or metal, and Picture frame mode (3.0.0); "Coming Attractions" artwork (the owner's to supply); a trailer link in the code; captions in other languages or in the household's own words; birthday and occasion mode; seasons by weekday or hour; the kiosk `marquee`.
