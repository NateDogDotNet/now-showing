# Project Roadmap – Now Showing

## ✅ Done in 2.0 (PWA rewrite)

- **Progressive web app**: manifest, icons, service worker, installable, auto-update
- **Offline poster caching**: last 30 posters in the Cache API, rotated while Plex is unreachable, with an "offline" indicator
- **Retry with backoff**: exponential backoff with jitter; status pill shows when the next retry happens
- **Position and scale poster**: size, X/Y offset and fit mode, relative to the frame's window, with live preview
- **Rotate display**: 0/90/180/270° via button, `O` key or settings
- **Toggle now playing**: on/off, optional per-user filter, optional TV episodes
- **Static poster**: pin the current poster from the controls; unpin from controls or settings
- **Config import/export**: JSON file with optional token, plus `config.json` provisioning
- **Pause refresh**: toggle with icon change, not persisted
- Sign in with Plex (plex.tv/link PIN) and automatic server/connection discovery
- Screen wake lock, auto-hiding cursor, keyboard shortcuts, diagnostics log

## ✅ Done in 2.1 (display protection and kiosk)

2.1.0 is closed (D79). It is built and covered by unit and browser tests against a mock Plex server, and the real-server validation is done (2026-10-14, against a real Plex Media Server: the core checklist 17 of 17 and the extended checklist 15 of 15 rows that need no Raspberry Pi). The 12 Raspberry Pi rows (V1-E11 to V1-E22) were skipped because no Pi was available, and the owner closed the release without them, so the README keeps "(verify)" on every flag, command and path that only a Pi can prove until someone runs those rows (see the engineering backlog). The leaked Plex token was rotated and the git history purged (`docs/security/`). Version 2.1.0 is on `main` (pull request #1, merged 2026-10-15) and is what GitHub Pages serves; no git tag or GitHub release was made for it, by the owner's choice.

- **Sleep schedule and idle sleep**: a black screen on a schedule or after N hours without playback; the wake lock stays held so playback can wake it
- **Pixel shift**: the picture glides a few pixels every few minutes, on by default
- **Frame brightness and night dim**: a fixed frame brightness and a stepped dim that eases in and out at night
- **Quiet status dot**: no status text on screen, only a tiny dim dot when something needs attention
- **Kiosk mode and a settings PIN**: hidden controls, a corner or Enter hold to reveal them, a lockout after wrong tries, and a loopback-only `resetPin` recovery (the PIN is a deterrent, not security)
- **Household content-rating limit**: random, cached and now-playing posters held to a chosen rating, failing closed
- **Now-playing extras**: rating, runtime and year, a progress bar, and the player name
- **Cache-first posters**: cached posters are reused, not downloaded again, with a cache limit of 100 by default
- **Guarded daily reload**: only where a service worker controls the page and the server answers
- **Device helper**: opt-in `serve.mjs --helper` to switch the TV off while asleep and show the CPU temperature
- **Recommended protection**: one tap turns on the protections for a 24/7 screen, plus a one-time "What's new" notice
- **First-run code on the empty screen**: a keyboardless display shows the plex.tv code by itself
- **Settings rework**: connected summary, minute presets, an Advanced fold, library counts, and error messages with fix buttons
- **Touch and labels**: control labels, a first tap that only wakes the controls, and a `?` shortcuts overlay
- **Rotation of the whole UI**: controls and dialogs turn with the picture
- **Local server hardening**: only app files are served, and `config.json` only to the device itself
- **Browser tests**: `npm run test:e2e` runs Playwright specs against the mock server

## ✅ Done in 2.1.1 (the 2.1.x polish items and the `js/main.js` split)

2.1.1 is a point release of the 2.1.x polish items and the split of `js/main.js`. It was merged to `main` on 2026-10-15 (pull request #2), with no git tag and no GitHub release (D79, D13). The TV power behaviour below is covered by tests with a fake helper and has not been run on a Raspberry Pi with HDMI-CEC.

- **Recommended protection list shows the Dim label**: the night-dim row reads "The whole picture", the label the Dim select uses, not the stored value `stage`
- **TV power-on after a failed helper read (partial fix)**: the wake no longer depends on `helper.available`; power-on is sent whenever the display switched the TV off, also when the setting is switched off while the TV is off. "Do not let a single failed read clear `available`" is not done, because it lives in `js/helper.js` (done in 2.4, see "Done in 2.4"): until the next probe (boot, Settings opening, the setting switched on), a sleep right after a failed read may skip the power-off
- **`tick()` during a TV wake**: a tick inside the 4 s wake window is queued and runs after it; Pause inside the window drops it
- **One batched rating re-check**: `refreshRatings(posters)` reads the cache index once and writes it at most once, and the re-check is fetched alongside the pool and applied after it
- **One HH:MM parser**: the daily reload and `js/settings.js` use `parseHHMM` from `js/schedule.js`
- **The release e2e reads the version**: `tests/e2e/release.spec.mjs` reads `VERSION` from `sw.js`, so a version bump no longer breaks it
- **`js/main.js` split**: sleep, TV power, the reloads, brightness and the PIN gate moved to `js/sleep-control.js`, `js/tv-power.js`, `js/reload.js`, `js/brightness-timer.js`, `js/pin-gate.js` and `js/poster-pin.js` (1,472 lines became 1,098), with no change in behaviour; each module is a factory that main.js constructs, with unit tests

## ✅ Done in 2.2 (2.2.0, on `main`)

Three 2.2 features and the upgrade notice are built and tested. The version (2.2.0 in `sw.js`, `js/main.js` and `package.json`) is on `main`, merged on 2026-10-18 through pull request #3, with no git tag, and nothing here has been run on a Raspberry Pi (D79).

- **Drag and nudge positioning (D86)**: Settings > Frame & layout > **Position poster** sets the modal sheet aside for a small non-modal bar. Drag the poster with a mouse or a finger, or nudge it with the arrow keys (0.1 % of the stage per press, Shift for ten times that; Shift applies to the arrows only). `+`, `=`, `-` and `_` (and the numpad keys) change the size by 1 within 50 to 150. **Done** or Esc returns to the sheet with the new values; **Cancel** still reverts. The global keyboard shortcuts are off while positioning. The bar keeps off the poster and the frame wherever a clear spot exists (bottom, else the wider side margin, else the top, measured over the whole pixel-shift orbit); where nothing clears, as on a near-square screen, it is a see-through strip at the bottom with only Done taking clicks or taps; the keys still work. The offset sliders now span -100 to 100. Position poster is disabled, with the reason shown as text, whenever the empty card shows (the sign-in card or an error card), because there is no poster to place.
- **Landscape fill (D85)**: Settings > Frame & layout > **Landscape fill** uses the empty sides of a landscape screen for a dimmed poster backdrop or an info panel. It is off by default (`fillMode` is `none`). The backdrop is a tiny canvas (48 px wide, 64 px at most) scaled up by CSS, not a CSS blur filter, and its opacity is capped at 0.25 so it lights little of an OLED. The info panel shows the title, rating, runtime and year, and a synopsis cut to 300 characters plus an ellipsis; an episode shows its own synopsis (D84). The panel uses the right side only, and it is hidden when its box is narrower than 8 em of the title size, so 4:3 and 5:4 screens get the backdrop and no panel in info mode. The backdrop cross-fades with the poster; the text switches at once.
- **Gap fill (D89)**: Settings > Frame & layout > **Gap fill** (Off, Dimmed blurred poster, Colour matte; 2.5.2 added Backdrop art and Smart crop) fills the bands the poster leaves inside the frame window, as at "Fit inside window" or at a size below 100 %. In 2.2.0 the blurred copy was a tiny canvas lined up with the poster (same centre and aspect, scaled up from its centre to cover the window); 2.2.1 replaced that placement (see "Done in 2.2.1"); the matte is one flat colour, the average of the poster's outer 2 %. Both are capped at 0.25 brightness, like the landscape backdrop, and both cross-fade with the poster. A gap under 4 px on its own is closed by growing or cropping the poster a few pixels, not filled. It is off by default (`gapFill` is `none`), and nothing of a blocked poster shows (D37). Not in scope in 2.2.0: backdrop art and smart crop (both shipped in 2.5.2) and better-fitting artwork, which stays planned.
- **Upgrade notice (D93)**: a configured display upgraded to 2.2 shows a one-time "What's new in 2.2" toast whose **Open settings** button opens Frame & layout (R-UPG-2).

## ✅ Done in 2.2.3 (2.2.3, on `main`)

A TV remote's arrow keys now work on the controls. This is on `main` with no tag and no GitHub release. It is tested against the mock Plex server only; nothing has been run on a Raspberry Pi.

- **D-pad navigation of the controls (R-CTRL-5, D100)**: the arrow keys move focus between the control buttons, in the direction they point on the screen (so rotation is followed). The first press on hidden controls only shows them and puts focus on a control. An arrow counts as keyboard use, so the 30 s hold applies. Dialogs, position mode and kiosk mode keep their own handling, and **Ignore the keyboard shortcuts** does not switch it off.
- **Version**: 2.2.3 in `sw.js`, `js/main.js`, `package.json` and `package-lock.json`. The "What's new in 2.2" notice is unchanged.

## ✅ Done in 2.2.2 (2.2.2, on `main`)

Keyboard focus on the controls now times out, and the mouse wheel counts as activity. This is on `main` with no tag and no GitHub release. It is tested against the mock Plex server only; nothing has been run on a Raspberry Pi.

- **Keyboard focus times out (R-CTRL-4, D96)**: focus on the controls holds them shown for at most 30 s after the last key press. After that they hide, focus stays where it is, and the next key press shows them again. The mouse-hover hold, the touch rule and kiosk mode are unchanged.
- **Mouse wheel is activity (R-CTRL-4, D96)**: a wheel turn shows the controls and restarts the 3.5 s timer, and, being a mouse, ends keyboard use. Kiosk mode still ignores it.
- **Version**: 2.2.2 in `sw.js`, `js/main.js`, `package.json` and `package-lock.json`. The "What's new in 2.2" notice is unchanged.

## ✅ Done in 2.2.1 (2.2.1, on `main`)

The three polish items carried from 2.2 are fixed, and the controls now hide again after a dialog closes. This is on `main`, merged on 2026-10-18 through pull request #4, with no tag and no GitHub release (D79, D95, D98). It is tested against the mock Plex server only; only 2.1.0 was checked against a real Plex server, and nothing has been run on a Raspberry Pi.

- **Info panel margins (D85, D95)**: the Title-and-synopsis panel keeps a top and bottom margin equal to its left gap, 4 % of the screen height. Which screens show the panel is unchanged.
- **Position bar contrast (D86, D95)**: the translucent "over" position bar is darker (background alpha 0.72) and its hint is at full strength, so the hint reads above 4.5:1 even over a lit bulb.
- **Blurred gap fill (D89, D95)**: the blurred copy is now a tiny canvas (at most 64 × 128 px) laid out by `blurPlan` in `js/layout.js`. The poster sits on its own tile, which lands exactly on the poster on screen, and the poster's visible outermost row and column are stretched outward, so a wide band shows no ghost of the poster's inner detail. At fit cover the tile is cropped as the screen crops it. The matte keeps covering the window after a blur.
- **Position spec workers (D95)**: the position e2e spec defaults to two workers; `E2E_POSITION_WORKERS` still overrides it.
- **Controls hide again (D96)**: the owner reported "They work until I go into settings and come out again then the controls always show and never go away". The controls now hide about 3.5 s after Settings, Diagnostics or the shortcuts overlay closes, and after a touch tap on any control. Focus inside the controls holds them only for a keyboard user (a Tab outside a dialog; a pointer press or a real mouse move ends it).
- **Version**: 2.2.1 in `sw.js`, `js/main.js`, `package.json` and `package-lock.json`. The "What's new in 2.2" notice is unchanged.

## ✅ Done in 2.3 (2.3.0, on `main`)

Four 2.3 features and the upgrade notice are built and tested (D101). Version 2.3.0 was built on the branch `2.3` and merged into `main` on 2026-11-02 on the owner's word, with no pull request. It has **no tag** and no GitHub release (D13, D79). It is tested against the mock Plex server only, and nothing has been run on a Raspberry Pi. In every feature below, the household limit in force (the base limit, or the slot or profile in force) stays a ceiling and always wins (D5): nothing here lets in a title that limit hides, an implausible clock gives the strictest limit the household has set (the base limit and every slot, and, when any slot names a profile, every profile), and an unreadable schedule or a missing profile gives G. Two things stay outside a profile's limit, as they are outside the household limit: an owner-pinned poster (D5, D32), and the title playing now when the profile's now-playing rule is off.

- **Rating schedule (D102–D106)**: Settings > Household > **Change the limit during the day**. A household sets up to 8 time slots, each with a start time, a limit (or "No limit") and Every day, Weekdays or Weekends, for example G from 06:00, PG-13 from 15:00 and no limit from 22:00. The slot in force replaces the base limit while it lasts; a day with no slot yet takes the carry-over from yesterday's slots, never looser than the base limit unless a slot runs on from yesterday. At a change to a stricter limit a poster above it leaves the screen at once, and the offline cache is filtered by the slot in force. The editor says what applies now.
- **Poster selection (D107–D112)**: Settings > Poster selection. Tick several movie libraries (each library's share of the pool follows its title count), narrow them to chosen genres and ratings, or take one Plex collection (smart or not) or one playlist as the source. Settings saved before 2.3 with one library load as that one library. This is Step 1 only; the in-app rule builder (Step 2) and multiple servers are not in 2.3.
- **Weighting and no repeats (D113–D116)**: Settings > What to show. **Favour in random posters** leans the draw toward unwatched titles or the best reviewed (by audience score), never to certainty; **Keep a shown poster away for** N days (0 to 30, 0 = off) is remembered across reloads, and when every title was shown within the days, the one shown longest ago comes back. Favouring never lets in a title that the limit, a slot or the selection leaves out.
- **Viewer profiles (D117–D123)**: Settings > Household. A profile (for example Kids, Teens, Adults) bundles a limit, the now-playing rule, a poster selection, weighting and a frame. It is edited apart from the household's own values, and a time slot can name a profile instead of a bare limit. A missing profile gives G. With "Household with children" off, slots and profiles are kept and not applied. A profile that follows the Plex Home user now playing, and music and captions in a profile, are not in 2.3.
- **Upgrade notice (R-UPG-3)**: a configured display upgraded to 2.3 shows a one-time "What's new in 2.3" toast whose **Open settings** button opens Settings (behind the PIN when one is set) at Household. A new, unconfigured display shows nothing. It replaces the 2.2 notice.
- **Version**: 2.3.0 in `sw.js`, `js/main.js`, `package.json` and `package-lock.json`.
- **Still to check on a real server** (carried into `docs/validation/real-server-extended.md`): the Plex `genre` filter and the collection and playlist endpoints are (verify) items; nothing in 2.3 was run against a real Plex Media Server.

## ✅ Done in 2.3.1 (on `main`)

The run-8 follow-ups (D132). Version 2.3.1 was merged into `main` on 2026-11-02 on the owner's word, with no pull request (D133). It has no tag and no GitHub release, and it is tested against the mock Plex server only.

- **Profile editor**: opening a profile clears the household's genres at once ("Loading the genres…"), and the "<name> kept" notice goes when the sheet or a profile opens.
- **Pinned poster**: the status line under the slots, and the pin help, say a pinned poster stays up whatever the limit, time slot or profile.
- **Unreadable schedule**: it still reads as G all day, and the editor now says so until the slots are edited or saved.
- **"Can't reach Plex"** shows only when Plex did not answer, not beside an empty card for a rejected token or a selection that matches nothing.
- **The toast**: as wide as its text allows on a phone, clear of the control bar, a 44 px button, and text readable on a TV; Open settings puts focus on the Household toggle.
- **The settings sheet** no longer scrolls sideways on a 390 px phone.
- **Version**: 2.3.1 in `sw.js`, `js/main.js`, `package.json` and `package-lock.json`. The "What's new in 2.3" notice is unchanged.

## ✅ Done in 2.4 (2.4.0, on `main`)

Jellyfin and Emby as poster sources beside Plex, and the upgrade notice (D134). Version 2.4.0 is on `main`, merged on 2026-11-03 from the branch `2.4`, with no tag, no GitHub release and no pull request (D13, D79, D155). It is tested against mock servers only (the mock Plex server, and `scripts/mock-jellyfin.mjs` for Jellyfin and Emby), and nothing has been run on a Raspberry Pi. The rows to run on real Jellyfin and Emby servers are in `docs/validation/real-server-extended.md`: section I (V1-J01 to V1-J22) and section J (V1-M01 to V1-M14), all (verify).

- **Source adapters (R-SRC-1)**: the engine, the display, Settings and the first-run card talk to a media server only through one adapter object, with Plex as the first adapter and no change in how it behaves.
- **Jellyfin (R-SRC-2)**: the Plex | Jellyfin | Emby choice in the connection section at the top of Settings, and "Your media server" on the first-run card. It signs in with a Quick Connect code, or with a user name and password when Quick Connect is off.
- **Emby (R-SRC-3)**: the same choice, signed in with a user name and password on the first-run card or in Settings. Emby has no Quick Connect.
- **Child safety holds for every source**: Ratings fail closed: an unknown or malformed rating is hidden under any limit. A Jellyfin or Emby rating counts only when it is written exactly as a US value, so a lower-case `pg` is unknown there; Plex ratings read as before. A Jellyfin or Emby household's own CustomRating counts, and the engine is the gate (D5, D141, D147).
- **A change of server**: a change of server type or address clears the pinned poster; a change of type also clears the offline cache and the no-repeat history. An upgrade from 2.3.1 is not a switch. The display's token is set aside on a change of server type, and on an imported file that changes the server and brings no token (D142 2, D144 1, D149 2); an address typed in Settings receives the token on Test connection and Save, as in 2.3.
- **Carried tidy-ups, done**: the helper's two-in-a-row rule for a failed read, the newest wake window, the stopped rating re-check, and the Done and Discard preview of the household's controls that do not preview live, and two 2.1.1 tidy-ups: the stale `refreshRating` names in comments, and `tests/tv-power.test.js` restoring `requestAnimationFrame`.
- **Upgrade notice (R-UPG-4)**: a configured display upgraded from 2.3 shows a one-time "What's new in 2.4" toast that names Jellyfin and Emby; **Open settings** opens Settings (behind the PIN when one is set) at the server choice. A new, unconfigured display shows nothing. It replaces the 2.3 notice.
- **Version**: 2.4.0 in `sw.js`, `js/main.js`, `package.json` and `package-lock.json`.
- **Not in 2.4**: the Roadmap's other 2.4 items did not ship and move to a later 2.4.x run (D134 1; see "Suggested order"): multiple servers in poster selection, Play now, the movie-night countdown, birthday and occasion mode, and the Picture frame sources. TMDB stays 2.5.

## ✅ Done in 2.4.1 (run 10, on `main`)

Several servers in one household's poster selection, the 2.4 follow-ups, and the Playwright upgrade (D156; the Playwright upgrade is D159 2). It was merged into `main` on 2026-11-05 from the branch `2.4.1`, with no pull request, tag or GitHub release (D13, D79, D170). It is tested against mock servers only (the mock Plex server, and `scripts/mock-jellyfin.mjs` for Jellyfin and Emby), and nothing has been run on a Raspberry Pi. The multiple-servers rows to run on real servers are in `docs/validation/real-server-extended.md`, section K, all (verify).

- **Multiple servers (R-SRC-4)**: **Add a server** in Settings adds up to two more servers, in any mix of Plex, Jellyfin and Emby (up to three). Plex is added by the plex.tv code, and Jellyfin or Emby by address, user name and password. The library list groups each server's libraries under its name, and **Remove** takes a server out. Every poster from every server passes the household limit. Cached posters, the pin and the no-repeat history carry the id of their server. A household with one server sees no change. The server carried over from 2.4.0 is always the first server, and reordering is not offered.
- **The 2.4 follow-ups**: the security and privacy summary in the spec says where each token goes; the package description names Jellyfin and Emby; `buildUrl` and `timeoutSignal` are shared by the adapters in `js/sources/http.js`; a test refuses every adapter-to-adapter import except Emby from Jellyfin; and the first-run card's scroll style moves from an inline style to the stylesheet. No behaviour change.
- **Playwright 1.64.1 and Node 20**: the e2e harness is pinned exactly at Playwright 1.64.1 (Chromium build 1248), and `engines.node` is `>=20`, which that version needs (D159 2, D166). Three specs were adjusted so that each held request crosses its boundary before its own timeout; no app timeout changed.
- **Upgrade notice (R-UPG-5)**: a configured display upgraded from 2.4 shows a one-time "What's new in 2.4.1: choose posters from more than one server." toast; **Open settings** opens Settings (behind the PIN when one is set) at the server list, with focus on the first control of the server list ("Add a server", or the first Remove button when the list shows). A new, unconfigured display shows nothing. It replaces the 2.4 notice.
- **Version**: 2.4.1 in `sw.js`, `js/main.js`, `package.json` and `package-lock.json`.
- **Not in 2.4.1**: Play now, the movie-night countdown, birthday and occasion mode, and the Picture frame sources wait for a later 2.4.x run or later (D156 1).

## ✅ Done in 2.4.2 (run 11, on `main`)

The 2.4.1 follow-ups (D171). Version 2.4.2 is on `main`, merged on 2026-11-05 from the branch `2.4.2` (D180): no pull request, tag or GitHub release (D13, D79). It is tested against mock servers only, and nothing has been run on a Raspberry Pi. It has no upgrade notice: the marker stays `'2.4.1'` (D171 2).

- **A Save that changes the first server (R-SRC-4)**: while it reads who answers at the new first server, the display keeps the old selection, the old pin and each profile's selection. The limit and every other setting apply at once. An unpin applies at once, except where it would leave the display unconfigured. The first-run card never opens while a Save settles (D172 to D176).
- **One rule for the old sign-in**: one shared rule decides when the old token may go, for Save and for Test connection, with no change in behaviour. Households see nothing new (D165 3, D177, D178).
- **With every server down**: the empty card names each server once, as the Settings line does, with or without a genre (D165 4, D179 1, 3). The same holds when two or more servers fail and the rest return no posters; with one server down and the rest empty, the card keeps that server's own message, as before. In the server list, focus stays on the same server's Remove button when the list redraws, and after a Remove it goes to "Add a server" when that shows (D168 2, D179 2).
- **Still open** at the time of 2.4.2: the status pill names server types while the card names servers; at rotation 90 the first Remove button that Open settings focuses sits behind the sheet's footer (D179 4); `addressOf` is not yet idempotent (D178 2). The first two are dealt with in 2.4.3 (see "Done in 2.4.3"); the third was found already done when 2.5.3 looked at it (see "Done in 2.5.3").
- **Version**: 2.4.2 in `sw.js`, `js/main.js`, `package.json` and `package-lock.json`. The "What's new" notice stays at 2.4.1.

## ✅ Done in 2.4.3 (run 12, on `main`)

Play now on a Plex player, the live preview fix and the 2.4.2 follow-ups (D181). Version 2.4.3 is on `main`, merged on 2026-11-23 from the branch `2.4.3` (D198): no pull request, tag or GitHub release (D13, D79). It is tested against mock servers and a mock plex.tv only: nothing has been run on a real Plex server or player, or on a Raspberry Pi. The rows to run on a real server and player are in `docs/validation/real-server-extended.md`, section L, all (verify).

- **The 2.4.2 follow-ups (D182 to D184)**: the status pill and the limited empty card say the servers' names, joined with "and", when the household's servers have two or more different names; otherwise they keep the 2.4.2 wording, the server types. After the notice's **Open settings**, the focused control is brought into view at every rotation where the section and the control cannot both fit, and the section stays at the top where both fit (the notice itself lands on Allowed devices in 2.4.3, where the sheet's end decides how near the top it gets, D197 1). `js/sources/index.js` and `js/engine.js` did not change for this.
- **The live preview fix (D181 2, D185)**: a live change previews the saved settings plus every live value as the sheet holds it (20 values today, the controls inside the `data-live` sections), and nothing else. An unsaved value that is not live (the limit and its time slots, profiles, poster selection, the pin, kiosk, the settings PIN, the connection, weighting and no repeats, Cross-fade) never reaches the display before Save; Cancel restores the saved settings. A profile that is open changes nothing; an import previews only its live values. This reverses D138 1.
- **Allowed devices (R-PLAY-1; D186 to D190)**: a section in Settings that lists the Plex players on the account (read from plex.tv when the list is opened, for every different Plex sign-in in the household) and lets the owner allow each one for this display. The list opens with a button and asks the settings PIN once; with no PIN set it asks nothing and says that a PIN keeps others from changing the list. It starts empty, so nothing can be played anywhere until a device is allowed. Players are matched by client identifier, so a renamed player stays allowed. A player that is not connected reads "offline"; one that left the account reads "unavailable" and can be removed; when plex.tv cannot be read the stored entries read "not checked" and nothing can be added, with the reason in plain words and a **Try again** button. The list is kept on this display only, is never exported and is never taken from an import. Save stores it and Cancel discards it.
- **Play now on a Plex player (R-PLAY-1, R-CTRL-1; D191 to D195)**: a "Play now" control button, in the row only on a movie or an episode from a Plex server while a device is allowed. Press, then the settings PIN when one is set (every time), then a choice, then the send. One allowed device that is present and no saved position goes straight to it; otherwise one small dialog lists the devices and, with a saved position, offers resume or "Play from the start". The display checks the title against the limit in force and the device against the allowed list again at the moment of sending, and a title the limit does not allow is refused, a pinned one included. The command goes to the poster's own Plex server, which passes it to the player; the display never contacts a player and sends the token only to plex.tv and the poster's own server. Every answer is in plain words, with no status code; when no answer came it says it is not known whether the device started.
- **Upgrade notice (R-UPG-6; D196)**: a configured display with a Plex server upgraded from an earlier release shows a one-time "What's new in 2.4.3: Play now sends the poster on screen to a Plex player you allow." toast; **Open settings** opens Settings (behind the PIN when one is set) at the Allowed devices section, with focus on "Show allowed devices" (or, when the list is already open, on its first visible control). It does not open the list. A new, unconfigured display shows nothing, and neither does a household with no Plex server; both still get the marker. It replaces the 2.4.1 notice.
- **Version**: 2.4.3 in `sw.js`, `js/main.js`, `package.json` and `package-lock.json`.
- **Not in 2.4.3**: "Here" (Play now in the display's own browser), Play now on Jellyfin and Emby, and the double tap and long press entry, which needs Touch gestures (D181 1). The browser evidence of this run is from Chromium build 1243 under Playwright 1.64.1, which names build 1248; the full suite is to be run on the devbox before any merge (D196 4).


## ✅ Done in 2.4.4 (on `main`)

One fix to Allowed devices, made on `main` on 2026-11-23 with no run, pull request, tag or GitHub release (D13, D79).

- **The empty players list explains itself.** When plex.tv answers with no player, the status line still says "plex.tv lists no players on your account.", and a paragraph under it now says why and what to do: Plex lists an app only while it is open and can be controlled from another device (Plex HTPC, Plexamp for music, or an older Plex app on a TV or streaming box with "Advertise as Player" turned on); the current Plex apps on phones, tablets, Apple TV and Android TV, Plex in a browser and Plex for Windows or Mac are not listed; open the Plex app on the device, then close Settings and open the list again. The paragraph is its own element, so the status line stays short enough to be in view when it takes the focus (D197 2).
- **Why**: the owner's account has several Plex devices and the list was empty. The research is in `reports/Plex player discovery sources.md`. It rests on library source code and forum reports, not on a statement from Plex, and nothing was tested on a real server.
- **Then open, done in 2.4.5**: whether the list should also be read from the Plex server's own client list (`GET /clients`).
- **Version**: 2.4.4 in `sw.js`, `js/main.js`, `package.json` and `package-lock.json`. The "What's new" notice stays at 2.4.3.


## ✅ Done in 2.4.5 (on `main`)

The players are also read from each Plex server's own client list (owner ruling D199), made on `main` on 2026-11-24 with no run, pull request, tag or GitHub release (D13, D79).

- **The read (D199 1, 2)**: when Allowed devices is opened or Play now is pressed, each Plex server of the household is asked `GET /clients` at its own address with its own sign-in, beside the plex.tv read. A player a server lists is present whatever plex.tv says, and one plex.tv does not list is added; a client that states what it can do and does not name `playback` is not listed.
- **Only adds (D199 3)**: a server that does not answer, refuses or answers with something else adds nothing and fails nothing. A failed plex.tv read is still a failed read, and the three states and their words are unchanged.
- **Unchanged (D199 4)**: the display never contacts a player, a token goes only to plex.tv and to the server it signs in, and Jellyfin and Emby servers are not asked.
- **Not confirmed (verify)**: the shape of `/clients`, whether a real server answers it to a browser page, and whether a command reaches a player that only one of the two lists names. Tested against the mock server only. A current Plex app that does not offer itself for control is in neither list, and this change does not list it.
- **Version**: 2.4.5 in `sw.js`, `js/main.js`, `package.json` and `package-lock.json`. The "What's new" notice stays at 2.4.3.


## ✅ Done in 2.4.6 (on `main`)

Play now names a play queue (D200), made on `main` on 2026-11-24 with no run, pull request, tag or GitHub release (D13, D79).

- **First real-server evidence**: on the owner's server, Plex HTPC was listed by the server's own client list (2.4.5, D199). The play command was answered without an error and the player played nothing.
- **The fix (D200 1, 2)**: before the command, the display asks the poster's own server for a play queue of the one item (`POST /playQueues`), and the command carries it (`containerKey`) with `type=video`. This is what python-plexapi sends; the earlier form is its "legacy command for older clients".
- **When no queue is made (D200 3)**: a server that does not answer or refuses the sign-in is a failed send; a server that answers with anything else gets the command without a queue, as before.
- **Unchanged**: the target is a query parameter, every request is CORS-simple, and no token for the player is sent.
- **Not confirmed (verify)**: whether Plex HTPC now plays. If it does not, the next candidates are a token for the player in the command and the target as a header.
- **Still open**: the display says "Playing" when the server takes the command; it does not check that the player started.
- **Version**: 2.4.6 in `sw.js`, `js/main.js`, `package.json` and `package-lock.json`. The "What's new" notice stays at 2.4.3.

## ✅ Done in 2.4.7 (on `main`)

Play now is written to Diagnostics and sends the player a short-lived token (D201), made on `main` on 2026-11-25 with no run, pull request, tag or GitHub release (D13, D79).

- **Second real-server report**: with the play queue of 2.4.6, Plex HTPC still played nothing, and Diagnostics showed no trace of the attempt.
- **Diagnostics (D201 1)**: a failed or refused Play now writes its words (a failed send with its kind and HTTP status). An accepted command writes what it carried and what the server answered, and about 8 seconds later what the server shows the player doing.
- **The token for the player (D201 2)**: the display asks the poster's own server for a short-lived token and the command carries it, as the companion description and python-plexapi do. It is not the display's sign-in, which still never goes to a player. A server that gives none gets the command without one.
- **Unchanged**: the target is a query parameter, every request is CORS-simple, and the display says "Playing" when the server accepts the command.
- **Not confirmed (verify)**: whether Plex HTPC now plays. If it does not, the Diagnostics lines say which step failed; the target as a header is the next candidate.
- **Version**: 2.4.7 in `sw.js`, `js/main.js`, `package.json` and `package-lock.json`. The "What's new" notice stays at 2.4.3.

## ✅ Done in 2.4.8 (on `main`)

Play now says "Playing" when the player has started (D202), made on `main` on 2026-11-25 with no run, pull request, tag or GitHub release (D13, D79).

- **Confirmed on the owner's server**: with 2.4.7, Plex HTPC played the title. This is the first Play now confirmed on a real server.
- **What was wrong**: Plex HTPC starts the title and never answers the command, so after 15 seconds the display said the server did not answer and that it was not known whether the player started.
- **The fix (D202 1, 2)**: while the command is out the display reads the server's sessions every 2 seconds. A session of that title on that player is the success. A command that times out gets one last look before the display says it is not known.
- **Confirmed on the owner's server (2026-11-25)**: with 2.4.8, Plex HTPC plays the title and the display says "Playing" (Nathan: "that works great now").
- **Not confirmed (verify)**: any player other than Plex HTPC, and the rows of section L of `docs/validation/real-server-extended.md`, which were not run as written.
- **Version**: 2.4.8 in `sw.js`, `js/main.js`, `package.json` and `package-lock.json`. The "What's new" notice stays at 2.4.3.

## ✅ Done in 2.5 (2.5.0, run 13, on `main`)

TMDB as a source with no media server, Poster art, Title as logo and Production house (D203). Version 2.5.0 is on `main`, merged on 2026-11-27 from the branch `2.5`: no pull request, tag or GitHub release (D13, D79, D228). It was built against mock servers and a mock TMDB (`scripts/mock-tmdb.mjs`). On 2026-11-27 the owner ran it with a real TMDB key and it worked, and `npm run test:tmdb-real` passed every scripted check against the real TMDB (section M records the results). Every request and field the mocks invent is a **(verify)** row, in section M of `docs/validation/real-server-extended.md`.

- **TMDB as a source (R-TMDB-1, R-TMDB-2; D203, D209 to D213)**: a household with no media server picks **TMDB** as the server type, enters its own TMDB key (a v3 key of 32 characters or a read access token) and gets posters from seven lists (Popular, Top rated, Now playing in theatres, Upcoming; TV: Popular, On the air, Airing today) or from Discover for movies or TV, with genres, a rating subset and years. Only the US certification counts and every title's own certification is read before it can be shown; an unknown one is hidden while a limit is set, so the household limit stays a ceiling (D5). There is no now playing. TMDB is not one of several servers. TMDB images and replies older than 180 days are fetched again (D210 6). The first-run card has a link, "No media server? Use TMDB".
- **Poster art (R-ART-1; D217 to D220)**: Settings > Poster art chooses the image a poster with a TMDB id shows: as the source gives it (the default), textless when TMDB has it, in a chosen language, or the largest TMDB poster. It also holds the one TMDB key for every server type (a Plex, Jellyfin or Emby household too), with Show, Clear and Test key. A server's poster carries its TMDB id from Plex's `Guid` list and Jellyfin's `ProviderIds` (D211 4). The art goes through the cache-first path and the cache limit; it never takes more than 4 seconds a poster, and a failure of TMDB's API (the images request) pauses it for 10 minutes while the source's own art shows; a poster file that fails or is slow affects that poster only.
- **Title as logo (R-ART-2; D221 to D223)**: a checkbox in Poster art. The title card shows the title's TMDB logo in place of the title line, for a title with a TMDB id and a logo in the Poster art language or with no language; a logo too dark for the card (under 4.5:1 against black) is text instead. Logos have their own cache and show offline from it while the key is set.
- **Production house (D203 6, D214 to D216)**: Settings > Poster selection lists the studios of the ticked libraries on a Plex, Jellyfin or Emby server, and searches TMDB's companies by name in TMDB mode. The pool keeps only titles from the chosen houses; Discover filters by company, a TMDB list is narrowed to them. It is household-wide: a viewer profile uses the household's houses.
- **TMDB's credit (D203 1)**: its sentence and logo are in Settings and in the README, never on the display.
- **Upgrade notice (R-UPG-7; D224)**: a configured display upgraded from an earlier release, whatever its sources, shows a one-time "What's new in 2.5" toast naming TMDB as a source, Poster art, Title as logo and Production house; **Open settings** opens Settings (behind the PIN when one is set) at the Poster art section, with focus on "Image to show" inside the visible part of the sheet. A fresh install shows nothing (D73). The 2.4.3 notice, and its Plex-only rule, are retired.
- **Version**: 2.5.0 in `sw.js`, `js/main.js`, `package.json` and `package-lock.json`.
- **Not in 2.5**: Kodi as a source (under Ideas); a production house list per viewer profile (under Viewer profiles); TV top rated and Coming Soon for titles not in a library (TMDB mode offers the seven lists above only).
- **Not confirmed (verify)**: everything in section M of `docs/validation/real-server-extended.md`, for the owner with a real key after the release, and the new Plex and Jellyfin fields (Plex `Guid` and `studio`, Jellyfin `ProviderIds` and `Studios`).

## ✅ Done in 2.5.1 (on `main`)

The items carried from 2.5 (D227), made on `main` on 2026-11-27 with no run, pull request, tag or GitHub release (owner's word "direct", D230; D13, D79). No feature is added and the "What's new" notice stays at 2.5.0.

- **Production-house help**: on a TMDB list with a house ticked, the help names the chosen list (`"Popular" is only narrowed to …`), so it is not read as the house rows above it, and says "that house" and "from it" when one house is ticked; the empty card says "from that house" for one house (ux r3 U1, U2).
- **TMDB key field**: the gap between the "TMDB key" label and its field is 4 px, as for the token field, not 10 px (ux r2 N7).
- **Browser case 57 (`clear-logo-title`)**: it waits for the English logo to be drawn again before it lets the late French reply through, so it no longer assumes the redraw wins that race (anchored r4 F1).
- **Docs**: the five Minor drifts the 2.5 close found: the `release-2.5.0` traceability row in `docs/spec.md` no longer lists `tests/e2e/release.spec.mjs`; the validation intro names the TMDB key and the Jellyfin or Emby server of section M; README's "Errors that carry their fix" has a TMDB key row; the `poster-cache.js` layout line names the 180-day age of TMDB data; the Security notes say Diagnostics shows the TMDB key's first 4 characters only.

## ✅ Done in 2.5.2 (on `main`)

The kiosk pointer and two more Gap fill choices (run 14, D231). Version 2.5.2 is on `main`: the branch `2.5.2`, made from `main` f1b49726 on 2026-11-27, was merged on 2026-11-28 with a merge commit, with no pull request, no tag and no GitHub release (D13, D79, D240). Built against the mock servers and the mock TMDB only. The "What's new" notice stays at 2.5.0 (D231 4).

- **Gap fill "Backdrop art" (R-FILL-3; D232, D234, D235)**: the bands show the title's own background art from its server (Plex `art`, Jellyfin and Emby the first `BackdropImageTags` entry, TMDB `backdrop_path`; for an episode the series' art), dimmed to the same 25 % cap as the blur. It asks for a small image (about 256 px wide, never full size), and only while a band shows. Until it loads, for a title with no art, when it fails, and for a poster from the offline cache, the bands show the blurred poster. Art that arrives late fades in over the blur. The art is not stored in the offline cache.
- **Gap fill "Smart crop" (R-FILL-3; D233, D238)**: the poster covers the frame window and is cut about its most detailed part, not its centre; it works at "Fit inside window" and "Fill window (crop edges)". It counts detail and colour (colour only where there is light). **It has no face or title detector**: a face or a title can still be cut off. The focus is worked out once per poster from a sample of at most 64 px; a poster that cannot be read gets the centre.
- **The idle pointer (R-CTRL-4; D236, D237)**: found on the real kiosk (see "What was found" below). With "Hide mouse cursor when idle" on, the pointer now hides 3.5 s after the last mouse or pen activity (a move, a click or a wheel turn) whatever holds the controls, a mouse resting on them included, and comes back at the next such activity. The README names `unclutter` as the kiosk's own layer and says why.
- **What was found (2026-11-28, `docs/validation/kiosk-cursor.md`)**: the page did hide the pointer, but Chromium does not pass that to the X pointer while its window has no focus, and an X session with no window manager gives it no focus until something clicks it. Nothing a page can run changes that. A mouse resting on the controls also held them shown, so the idle state never came: the app fixes that one.
- **Not confirmed (verify)**: backdrop art on real Plex, Jellyfin, Emby and TMDB (section N of `docs/validation/real-server-extended.md`); Smart crop on real posters; and the owner's own look at the kiosk with `unclutter` running (D236 5).
- **Version**: 2.5.2 in `sw.js`, `js/main.js`, `package.json` and `package-lock.json`. The "What's new" notice stays at 2.5.0.

## ✅ Done in 2.5.3 (on the branch `2.5.3`, not yet on `main`)

The loose ends of 2.5.2 and of runs 11 and 12 (run 15, D241, D242). There is no pull request, tag or GitHub release (D13, D79). It is tested against mock servers only. The "What's new" notice stays at 2.5.0.

- **Late fades (R-FILL-3)**: a gap band's fade-out is waited for however late it runs, with no upper limit, so a slow device no longer sees the band snap to black. A missed end is noticed at most 500 ms after the fade ends; when no fade runs (none started, or it was cancelled) the band is handed back at most 500 ms after the app looks, and the first look comes no later than the cross-fade time plus 500 ms after the change. The outgoing poster's image stays until its own fade has ended. Under reduced motion the band still fades.
- **The outgoing poster's fit**: a poster that is fading out keeps its own fit, so "Fit inside window" no longer turns into "cover" during a change. A change of Poster fit or Gap fill during the fade gives each poster the new setting's result for its own shape.
- **Offline posters are drawn evenly** among those that can be drawn; the old draw favoured some.
- **A named server is called by its name** where a failure is told (the status pill, the empty card and its notice), also in a household of one.
- **Every PIN prompt says what it is for** ("Enter PIN to open Settings", and so on).
- **The position tool**: with a saved PIN, Done and Escape ask for it before Settings comes back, and cancelling the prompt goes back to the tool.
- **The first server's stored address** is cleaned on load.
- **Closed because the code already did it**: the `addressOf` entry (idempotent since 2.4.3) and the focus ring entry (the control that Open settings focuses today shows its ring).
- **Tests that failed by chance (two)**: the offline draw behind one was unfair and is fixed (above); the device helper's tests were too strict about time.
- **Version**: 2.5.3 in `sw.js`, `js/main.js`, `package.json` and `package-lock.json`. The "What's new" notice stays at 2.5.0.
- **Not confirmed (verify)**: the fades on a real slow device (row V1-N14 of `docs/validation/real-server-extended.md`).

## ✅ Done in 2.6 (on the branch `2.6.0`, not yet on `main`)

The marquee (run 15, D241, D247 to D260). There is no pull request, tag or GitHub release (D13, D79). It is tested against mock servers only, so every new server field, link form and screen or phone check is a **(verify)** row (section O of `docs/validation/real-server-extended.md`).

- **Frame styles and rotation (R-FRM-5, R-FRM-6)**: five new frames (Art Deco, Modern Minimal, Retro Neon, Drive-In and Gallery Mat, which has large bright areas), and a frame that changes every day or every week among the ones ticked. `assets/frames/LICENSES.md` records who drew the five new frames; for the three marquees the source and licence are "not recorded".
- **Marquee captions (R-CAP-1, D254)**: NOW SHOWING, NOW PLAYING (with the player's name if wanted) or COMING SOON on the frame, and a frame of its own for what is playing or coming soon.
- **Line under the poster (R-CAP-2, D256)**: a tagline, the cast or a score at the foot of the poster window.
- **Poster transitions (R-TRANS-1, D253)**: cross-fade, cut, fade through black, slide, push, zoom or a random mix, with a length, an easing and a direction. The frame never moves.
- **On this day (R-DAY-1, D259)**: titles released on today's date get a turn, and the caption says why.
- **QR code to the title (R-QR-1, D252, D255, D257)**: a small code on the poster that opens the title on a phone. It never holds a token.
- **Seasonal schedules (R-SEAS-1, D258, D260)**: a collection or playlist, a profile or a frame from one day to another, every year. A season can only make the limit stricter.
- **Version**: 2.6.0 in `sw.js`, `js/main.js`, `package.json` and `package-lock.json`. The "What's new" notice moves to 2.6 (R-UPG-8) and is shown once to every configured display.
- **Not confirmed (verify)**: the rows V1-O01 to V1-O15 of `docs/validation/real-server-extended.md`: the new server fields, the links on a phone, a code read from a screen, the transitions on a Pi, the frames on a real screen and a season's first midnight.

## 🧭 Suggested order

Ordered by what each item needs first, not by size (D53). Each entry below also states its own place.

1. **2.1.x:** done (2.1.1), including the `js/main.js` split that the source-adapter work needed first.
2. **2.2:** done: drag-and-nudge positioning, the landscape fill and the gap fill (2.2.0), and the point releases 2.2.1 to 2.2.3 (polish, and the controls on mouse, keyboard and TV remote), all on `main`.
3. **2.3:** done, on `main`: the rating schedule, poster selection (Step 1), weighting and no repeats, and viewer profiles, with the "What's new in 2.3" notice. What the 2.2 plan listed after these ("On this day", the playlist and Find a poster, frame and marquee styles with the captions, poster transitions, touch gestures and theme music) was not part of 2.3. "On this day", the frame and marquee styles, the captions and the poster transitions shipped in 2.6 (see "Done in 2.6"); the playlist and Find a poster, touch gestures and theme music are still ahead, with no release number yet.
4. **2.4:** done, on `main`: the source-adapter refactor with Plex as the first adapter, then Jellyfin and Emby, each mapping its own ratings for the household limit and failing closed. Multiple servers in poster selection did not ship in 2.4; it shipped in 2.4.1 (see "Done in 2.4.1"). Play now, the movie-night countdown, birthday and occasion mode, and the Picture frame sources (Plex Photos first, then a folder and Immich, then museum art) did not ship in 2.4. Play now on a Plex player shipped in 2.4.3 (on `main`; see "Done in 2.4.3"); the movie-night countdown, birthday and occasion mode, the Picture frame sources, and Play now on Jellyfin and Emby are still ahead, for a later 2.4.x run (D134 1).
5. **2.5:** done, on `main`: the no-server mode as a TMDB adapter, with the household limit read from TMDB's US certification and no now-playing, and with Poster art, Title as logo and the filter on any production house (see "Done in 2.5"). Coming Soon for titles not in the library comes in 2.9.0 (see its entry below).
6. **3.0:** Browse first mode (with the Browse button in poster mode), the main-screen choice (Posters, Browse first, Picture frame, Home controls) and Home controls. It is built from Find a poster, the gestures and Play now, so it comes after them.
7. **Later:** the rest of the Ideas. Multiple displays comes last among the large features, lowest risk first (Change together and Mirror, then Chain, then Controller), because Controller opens the largest attack surface. It needs the source adapters' item IDs first (the `js/main.js` split is done in 2.1.1).

## ⏭ Next

2.2.0 to 2.5.2 are on `main` (see the "Done in 2.2", "Done in 2.3", "Done in 2.3.1", "Done in 2.4", "Done in 2.4.1", "Done in 2.4.2", "Done in 2.4.3", "Done in 2.4.4", "Done in 2.4.5", "Done in 2.4.6", "Done in 2.4.7", "Done in 2.4.8", "Done in 2.5", "Done in 2.5.1" and "Done in 2.5.2" sections above). 2.5.3 and 2.6.0 are on their branches, not yet on `main` (see "Done in 2.5.3" and "Done in 2.6"), and run 15 (D241) goes on with later versions. The next feature follows the suggested order:

1. **3.0, Browse first mode** (see the suggested order above), or one of the 2.4.x items listed below as still ahead, whichever the owner picks.

Still ahead: for a later 2.4.x run (D134 1), the movie-night countdown, birthday and occasion mode, the Picture frame sources, and Play now on Jellyfin and Emby and "Here" (D181 1); with no release number, the playlist with Find a poster, touch gestures and theme music; and for 2.9.0, Coming Soon for titles not in the library.

- **Optional:** "Validate on a Raspberry Pi", whenever a Pi is at hand (D79), and the Jellyfin and Emby rows (sections I and J of `docs/validation/real-server-extended.md`), the multiple-servers rows (section K) and the Play now rows (section L) on real servers and players.
- **Not decided:** whether 2.4.1, 2.4.2 or 2.4.3 is tagged or released. All three were merged to `main` (D170, D180, D198), as 2.4.0 was (D155).

### The idle cursor on a real kiosk: what is left (found 2026-11-09, diagnosed 2026-11-28)
The first report from a real kiosk. The display `marquee` is an Orange Pi Zero 2W with DietPi (Debian 13), Chromium 156 under bare X (`startx`, no window manager), a portrait screen rotated by `xrandr`, and a 2.4 GHz wireless mouse receiver. The diagnosis is in `docs/validation/kiosk-cursor.md`; the app's part shipped in 2.5.2 (D236, D237).

- **What was found:** the page did hide the pointer (`idle` on `body`, computed `cursor: none`), but Chromium does not apply that to the X pointer while its window has no focus, and with no window manager the window has no focus until something clicks it. Nothing a page can run changes that. A mouse resting on the controls also held them shown, so `body` never got `idle`.
- **What the app now does:** with `hideCursor` on, the pointer hides 3.5 s after the last mouse or pen activity whatever holds the controls, and comes back at the next one (D236 1, D237 1).
- **What stays with the kiosk:** a window with no focus keeps the pointer drawn until an input event, so `unclutter` (`unclutter --timeout 4 --jitter 2 --ignore-scrolling --start-hidden`) is the kiosk's layer, and the README says so. A window manager in the X session, or one click at session start, would give the window focus so the app's own hiding works; both change the owner's kiosk and are the owner's choice (D236 3).
- **To do (owner):** with `unclutter` running, look at the kiosk after a mouse move: is the pointer hidden after 6 s over the poster and over a control button? It cannot be read from the device (D236 5). The same two rows are in section N of `docs/validation/real-server-extended.md`.

### Gap fill inside the frame: what is left
The Gap fill setting ships with **Off**, **Dimmed blurred poster**, **Colour matte**, **Backdrop art** and **Smart crop** (2.5.2). What D67 specified and is still open:

- **Better-fitting artwork:** pick an alternate poster closer to the window's shape. The TMDB sources and Poster art (2.5) offer textless, a language and the largest poster, but none chooses by the window's shape. TMDB posters are almost all 2:3, so there is little to gain there (D231 3); it stays open.
- **A face and title detector for Smart crop:** Smart crop (2.5.2) cuts about detail and colour only. It does **not** keep the title or faces in view, and it never checks for a title's text. A crop that does needs a detector; how well one runs on a Pi is (verify).
- **Constraints that carry over:** a fill is dimmer than the poster and does not light more of an OLED than the poster would; it moves with pixel shift and changes with the poster's transition.

### Open items from 2.5.2 (D238 5)
Found in run 14 and not changed in it.

- **Smart crop's focus rule:** the focus goes from the centre straight to an edge once the detail is uneven enough. It is fixed per poster, so nothing moves on screen; whether real posters want a gentler rule is open. The 1 % aspect tolerance is measured on the small sample, not the full image, and was not checked on real posters (D238 5).
- **Backdrop art offline and on a Pi:** the art is not kept in the offline cache (a poster from the cache shows the blur). How smooth a real Raspberry Pi runs with Backdrop art and Smart crop is not measured.

## 🔜 Ideas

Each idea states its place in the suggested order above.

### Auto-discover Plex servers on the local network
Find Plex servers on the LAN automatically so first-run setup is "pick your server, approve the code" instead of typing an IP address and port.

- **Why:** today a new display needs either *Sign in with Plex* (which finds servers through your plex.tv account) or a hand-typed `http://<ip>:32400`. Neither shows the servers on your network before you've signed in, and a keyboardless TV makes typing an address painful.
- **How it can work:**
  - **GDM (Plex's own LAN discovery):** Plex servers answer a UDP multicast/broadcast query (`M-SEARCH`, ports 32410–32414) with their name, port and machine id *(verify exact ports and reply format)*. Browsers can't send UDP, so this runs in the local `scripts/serve.mjs` as an opt-in, loopback-only endpoint (e.g. `GET /__discover`) that the app calls when it's served from that server.
  - **Browser-only fallback:** probe `http://localhost:32400/identity` and the page's own host on port 32400. `/identity` answers without a token and returns the server's machine id and version *(verify)*. This covers Plex running on the same machine as the display.
- **In the app:** a "Servers found on your network" list on the first-run screen. Picking one fills the server URL and starts the sign-in code flow; the token still comes from *Sign in with Plex* or manual entry, since discovery finds servers but never grants access.
- **Constraints:** discovery is opt-in, never sends the token anywhere, and works only on the local network segment (multicast doesn't cross VLANs, so an IoT-VLAN setup still needs sign-in or a manual URL). On an https-hosted copy, browsers block `http://` LAN addresses, so discovered servers are matched to their secure `plex.direct` address after sign-in.

### Poster playlist
A user-chosen list of posters shown in a fixed order, instead of the random pool (D51).

- **Why:** the random pool cannot show "this week's picks" or a themed run in a set order, and Favourites (see Touch gestures) is a playlist the user fills by tapping.
- **How:** each entry is stored as source plus item ID, never a Plex-only key, so a playlist keeps working once other sources exist. Settings builds the list (Find a poster is how it gets filled); the display cycles through it in order and loops. Plex's own playlists can be read as a source too.
- **Constraints:** every poster still obeys the household limit and the rating schedule slot in force, so a playlist cannot show a title the limit hides. Order: no release yet, with Find a poster.

### Rating schedule
Shipped in 2.3 (see "Done in 2.3"); what follows is the original idea. A slot can already give a different library or collection by naming a profile; a slot of its own with a library setting is not built.

Time slots, each with its own household limit, for example G from 06:00 when the children get up, PG-13 from 15:00 when the teenagers are home, and no limit from 22:00 (D59).

- **How:** optionally per weekday, set in Settings next to the household limit, and the library or collection allowed can change per slot too. It reuses what 2.1 ships: the schedule helpers that sleep and night dim use (`js/schedule.js`: `inWindow`, `msUntilNext`) and the content filter that already holds random, cached and now-playing posters to one limit.
- **Constraints:** it fails closed, as the 2.1 limit does: when the clock is not plausible (`isPlausibleClock`) it gives the strictest limit the household has set (the base limit and every slot, and, when any slot names a profile, every profile), and an unreadable schedule gives G all day. At a slot change to a stricter limit, a poster above it leaves the screen at once instead of at the next rotation, and the offline cache is filtered by the slot in force. Unrated titles stay hidden in any slot that sets a limit, so "R or above" means a slot with no limit. Changing the schedule asks for the PIN.
- **Order:** first of the 2.3 features (done), since it was small and needed nothing new. Seasonal schedules shipped in 2.6 (see "Done in 2.6"), beside the schedule in Settings > Household.

### Viewer profiles
Shipped in 2.3 with a limit, the now-playing rule, a selection, weighting and a frame (see "Done in 2.3"); what follows is the original idea. Still open: music and captions in a profile, a production house list per profile (2.5 keeps one household-wide list, D214 3), and following the Plex Home user of the session now playing.

Named bundles (Kids, Teens, Adults) of household limit, poster selection, frame style, music and captions (D64).

- **How:** the Rating schedule switches profiles instead of single settings, and a profile can follow the Plex Home user of the session now playing.
- **Constraints:** the household ceiling of a profile can only be changed behind the PIN. Order: after the Rating schedule and Poster selection, because a profile bundles a selection and a limit (done in 2.3).

### Poster selection
Step 1 shipped in 2.3 (libraries, genres, ratings, one collection or playlist; see "Done in 2.3"). Multiple servers shipped in 2.4.1 (see "Done in 2.4.1"). Step 2 is still open.

Choose posters by multi-select servers, libraries, genres and ratings, not just one library and one rating (D60, D63). This merges the earlier ideas "Multiple libraries" (mix movies and TV in the pool) and "Collections & filters" (limit the pool to a collection, genre or decade).

- **How:** the pool is every chosen library on every chosen server, narrowed to titles in any chosen genre (none chosen: all genres) and any chosen rating. Collections and decades stay as further filters.
  - **Step 1 (2.3, done):** choose a Plex **smart collection** or playlist as a source. Plex builds those from any field it filters on (actor, director, writer, studio, country, year, critic or audience rating, resolution, label and more), so "movies with this actor rated 7 or higher" is made once in Plex and the display only reads it.
  - **Step 2 (not in 2.3, D101; later):** an in-app rule builder for the common fields (actor, director, writer, studio, genre, decade, critic and audience rating, label), each rule a field, a comparison and a value, combined with all-of or any-of, and saved per Rating schedule slot. With source adapters each adapter maps the fields it supports and says which it does not.
- **Constraints:** the household limit stays a ceiling and wins: the rating multi-select only picks among ratings at or under the limit in force, and it can never let in an unrated or above-limit title. A multi-library pool samples each library in proportion to its title count, so one large library does not crowd out a small one unless the user says so. The Plex `genre` filter parameter and its multi-value form, and the exact filter parameter for each metadata field, are (verify) items checked on the real server like `contentRating` was. "Movie score from" is read two ways: a critic or audience rating threshold, which Plex stores and filters on; or the score's composer, which Plex does not usually store, so that one depends on the metadata agent and is checked before it is promised. Studio is one value per title (for example "Pixar"); a title's full list of production companies is not in Plex's metadata as usually stored, so filtering on any production house comes with the TMDB source or a TMDB lookup by the title's TMDB ID.
- **Order:** libraries, genres and ratings (done in 2.3) right after the Rating schedule and before Viewer profiles (they share the Settings section and the pool request); multiple servers: done in 2.4.1 (it was listed for 2.4 and did not ship there, D134 1; see "Done in 2.4.1").

### Weighting and no repeats
Shipped in 2.3 (see "Done in 2.3"); what follows is the original idea.

Weight the pool toward unwatched or highly rated titles, and keep a no-repeat window (for example 3 days) remembered across reloads (D64). Order: with Poster selection (same pool request); done in 2.3.

### Coming Soon for titles not in the library
The marquee captions shipped in 2.6 (see "Done in 2.6"): Coming Soon is said of a title with a release date still to come, or one added in the last days. Still open: films that no configured source has yet (D54).

- **How:** from TMDB (or a Radarr or Sonarr calendar), for example one "Coming Soon" poster in every ten beside the main source.
- **Constraints:** it obeys the household content limit like every poster.
- **Order:** 2.9.0.

### "Coming Attractions" artwork
A frame of its own for a title that is not watchable yet (D54). Until it exists the words COMING SOON are drawn as text, and the household can pick any built-in frame for a title coming soon.

- **Why it waits:** the artwork is the owner's to supply.
- **Order:** with Coming Soon for titles not in the library, or whenever the artwork arrives.

### Touch gestures
Swipes and taps on the poster (D56).

- **How:** swipe left or right for the previous or next poster (the previous one comes from a short history of shown posters, shared with Recently shown in Find a poster); swipe up or down to change the frame (the built-in frames and a custom frame, `frameId`); double tap or long press on the poster to add it to a **Favourites** list or to the owner's **Watch later** (Plex's Watchlist on plex.tv). Favourites is a playlist the user fills by tapping, stored the same way (source plus item ID).
- **Constraints:** gestures follow the viewer's rotation like the controls do. In kiosk mode they are off unless the PIN is entered, and the 3 s bottom-right hold that reveals the controls keeps priority over any long press. The first tap that only wakes the controls is kept, so a double tap must not also wake them. A swipe never changes a protective setting. A favourite or watch-later item obeys the household limit. On a display shared with children, adding to Watch later (which writes to the owner's plex.tv account) asks for the PIN. The Plex Watchlist API has to be checked on the real account first (verify).
- **Order:** no release yet, with the playlist. Watch later comes later for Jellyfin, Emby and TMDB with each adapter.

### Theme music
When a poster appears, play part of that title's theme from the server, with Settings for on/off, volume, how long it plays, and fade-in and fade-out lengths (D61). Plex exposes a `theme` on items that have one: TV shows usually do, movies only when a theme was added.

- **Constraints:** off by default. Silent while anything plays on a Plex client (now playing) and while the display sleeps, and never during the sleep schedule or the night-dim window unless the user allows it. A play length longer than the rotation is cut at the poster change with the fade-out. A title with no theme stays silent rather than playing something else. The theme follows the poster, so the household limit and the Rating schedule slot already apply. The browser's autoplay rule blocks sound until a user gesture, so a kiosk needs a Chromium flag (`--autoplay-policy=no-user-gesture-required`). The Plex theme path, the movie-theme coverage and the flag are (verify) items for the real server and a Pi.
- **Order:** no release yet, after Poster selection (done in 2.3). It pairs with "Trailer on demand", which shares the audio controls.

### Find a poster
Easy ways to find particular posters (D66): a search box (type a title, or an actor or director once Poster selection's fields exist) with results as a poster grid, and browse lists for Favourites, playlists, recently added and **Recently shown** (the posters this display has shown, so "that one from a minute ago" is one tap, sharing the swipe history of Touch gestures).

- **How:** from any result, one tap to show it now (2.1's pin), add it to a playlist or Favourites, or Play now. Built for every input the display has: touch, mouse, a keyboard, and a D-pad remote with an on-screen keyboard. Searching uses the server's own search, a (verify) endpoint.
- **Constraints:** results show only titles the household limit and the Rating schedule slot allow, so search cannot reach a hidden title. In kiosk mode search sits behind the controls' reveal hold and, if the owner chooses, the PIN. Searching never sends the token anywhere else.
- **Order:** no release yet, with the playlist and Favourites, since search is how a playlist gets filled.

### Play now
Play the title on screen from a control button, or from the double tap or long press of Touch gestures (which then opens a small menu: Favourites, Watch later, Play now) (D65).

- **How:** play either **here** (in the display's own browser, through the server's transcoder) or **on a chosen device** (a Plex player on the account, such as the living-room TV, picked from a list the display gets from plex.tv), with "resume where I left off" when there is a saved position.
- **Allowed devices:** a per-display list of the players it may start playback on, set in Settings behind the PIN and stored only on that display. It starts empty, so a new display can play nowhere until the owner allows a device; with exactly one allowed device, Play now goes straight to it without a menu. Players are matched by their Plex client identifier, not their name, so renaming a TV does not widen or break the list; a player that has disappeared from the account shows as unavailable. "Here" is its own entry in the list. No other display, the Controller mode of Multiple displays included, can change this list or play on a device it does not allow.
- **Constraints:** asking the TV to play is the display controlling another device, so it is off by default and, on a display shared with children, asks for the PIN each time. Only titles the household limit and the Rating schedule slot allow can be played, and the target list shows only players that advertise remote control. Local playback is opt-in per display, since a Pi may not play every format smoothly (verify on a Pi); it pauses the poster rotation and returns to posters when playback ends. The Plex remote-control (companion) call and the transcoder path are (verify) items for the real server. Nothing sends the token to a player except through plex.tv's own flow.
- **What shipped (2.4.3, on `main`):** the control button, on a Plex player only, with Allowed devices in Settings, resume or "Play from the start", the PIN each time when one is set, and the limit checked again at the moment of sending (see "Done in 2.4.3"; D181, D186, D191). **Not shipped:** "Here", Play now on Jellyfin and Emby, and the double tap and long press entry, which waits for Touch gestures. The remote-control call is a (verify) row on a real server and player (`docs/validation/real-server-extended.md`, section L).
- **Order:** "Here" and the other adapters in a later run (Jellyfin and Emby get it per adapter); the gesture entry after Touch gestures, whose menu it joins.

### Movie-night countdown
A showtime switches the display to that film with a "Feature presentation begins in mm:ss" marquee, plus an optional "Tonight's lineup" board from a playlist (D64). Needs the Poster playlist; the marquee captions shipped in 2.6. Order: a later 2.4.x run (D134 1).

### Poster artwork sources
Poster art from TMDB (textless, a language, the largest) and Title as logo shipped in 2.5 (see "Done in 2.5"). Still open: art from fanart.tv, an alternate poster that fits the frame window's shape (see Gap fill), and a logo in the marquee frame itself rather than in the title card. Downloaded art goes through the same cache-first path and cache limit as 2.1's posters.

### Birthday and occasion mode
On a set date, a poster with a family member's name ("Starring Emma") or their favourite films, and holiday takeovers (D64). Names and dates are personal data: kept only in the display's own settings, never sent anywhere, left out of exports unless chosen, like the token. Builds on the frame styles of 2.6. Order: a later 2.4.x run (D134 1).

### Picture frame mode
A third main-screen choice: personal photos or art shown in picture-frame styles instead of posters in a marquee frame (D70). Each display picks its main screen: **Posters** (today), **Browse first** or **Picture frame**, and Home controls is a fourth choice; the browse screens and Home controls open over any of them the same way.

- **How:** photos in frames (wood, metal, gallery mat; the frame styles of 2.6 gain photo frames, and the marquee and captions are off by default), with the poster transitions plus a slow pan and zoom, the gap fill for photos whose shape does not match, and optional captions (date, place, album, or artist and title for art). Photo sources, each a source adapter: a **Plex Photos library**; a **folder on the display or the network**, read through the local device helper; **Immich** and other self-hosted photo servers; **open-access art collections** from museums that publish public-domain images with an API (for example The Met, the Art Institute of Chicago, the Rijksmuseum), with each work's credit shown as their terms require. **Google Photos and iCloud** are (verify) and unconfirmed: Google limited what its Photos API lets other apps read, and iCloud has no general public photo API, so both are researched before they are promised.
- **Constraints:** personal photos never leave the home network and are never uploaded or sent to another service. Photo location data is shown only if the owner turns it on. Photos follow the image's orientation data. The household content limit does not apply to photos (they have no rating), so a display shared with children shows only albums the owner picks, behind the PIN. All 2.1 protections (sleep, pixel shift, dimming, cache-first downloads, cache limit) apply unchanged.
- **Order:** a later 2.4.x run (D134 1); the source adapters exist since 2.4 (Plex Photos first, since it reuses the Plex adapter, then the folder and Immich, then museum art); the main-screen choice itself ships with Browse first mode (3.0).

### Browse first mode
Make picking and playing the main screen, not displaying posters, like a cinema lobby kiosk (D68). A per-display choice.

- **How:** a poster wall to browse (by library, genre, playlist, Favourites, recently added, and the Poster selection filters), search (Find a poster), a title page with synopsis, cast, trailer (the "Trailer on demand" entry) and Play now to an allowed device or here. The rotating poster display becomes the attract screen it returns to after a set idle time.
- **Browse button:** the browse screens can also be opened from poster mode, from a **Browse button** in the controls, a gesture, or a remote key; the display returns to posters after the idle time. The gesture must not collide with Touch gestures: swipes and the double tap and long press are taken, so the entry proposes a swipe in from the screen's bottom edge (as the viewer sees it, following rotation) or a two-finger tap, chosen in Settings, and the Menu or a long OK press on a D-pad remote. The first tap still only wakes the controls (2.1). In kiosk mode the gesture is off unless the owner allows it, the controls' 3 s reveal hold reaches the Browse button, and the owner can require the PIN.
- **Constraints:** every list and search obeys the household limit and the Rating schedule slot (or the Viewer profile). Playing goes only to the display's Allowed devices. In kiosk mode the browse screens are reachable but Settings stays behind the PIN. The attract screen keeps every 2.1 protection (sleep, pixel shift, dimming), while the browse screens, which are bright and static, time out back to it so they never sit lit for hours. It works by touch, mouse, keyboard and D-pad remote.
- **Order:** after Find a poster (no release yet), the gestures and Play now and the source adapters, since it is built from them. It is large enough to be its own major release (3.0) and comes before Multiple displays, whose Controller mode can reuse its screens on a phone.

### Home controls
A panel of home-automation controls, Home Assistant first (D69, D71). Research done on 2026-10-14 from the official Home Assistant, openHAB and Zigbee2MQTT documentation (recorded as D69 in `docs/decisions.md`) confirmed that Home Assistant's WebSocket API lets a client read states, follow `state_changed` events and call actions with an access token, and its http integration has a cross-origin allow-list; openHAB has a REST API with API tokens and pushed events; Zigbee2MQTT's frontend uses WebSockets with an optional token. Hubitat, Homey, SmartThings and HomeKit could not be confirmed from their docs and stay unconfirmed.

- **How:** a panel opened the way the browse screens are (button, gesture, remote key), showing an owner-chosen allow-list of lights, scenes, scripts, media players and thermostats with live state. The local device helper holds a Home Assistant token for a non-admin user and exposes only the allow-list to the page, so no home-automation token sits in the shared display's browser and cross-origin and mixed-content limits do not apply; a direct WebSocket from the page is the fallback for a display with no helper.
- **As a main screen (D71):** Home controls is the fourth main-screen choice, so the panel can stay on all day. On an always-on display it dims after an idle time and, if the owner picks one, falls back to posters or the picture frame as a **screen saver**, waking on a touch; the panel's layout shifts slightly from time to time like pixel shift; and sleep and night dim apply.
- **Constraints:** off by default. The allow-list and token are set behind the PIN. In kiosk mode or on a display shared with children each control can require the PIN. As an overlay, the panel times out back to posters like the browse screens. Unconfirmed systems (Hubitat, Homey, SmartThings, HomeKit) are added only after their APIs are checked on a real install.
- **To verify first on a real Home Assistant:** a non-admin token can open the WebSocket and call `light.turn_on` and `scene.turn_on`; whether it can be limited to chosen entities; the CORS entry from the app's origin; the default X-Frame-Options (for the iframe alternative); and re-authentication after a dropped connection.
- **Order:** after the browse screens (3.0), which it reuses, and after the Home Assistant / MQTT hooks entry, which builds the helper's Home Assistant link.

### Sources other than Plex
Show posters from other media servers (Jellyfin first, Emby close behind), and make the app work with no media server at all, using The Movie Database (TMDB) (D51).

- **Why:** many self-hosters run Jellyfin or Emby instead of Plex, some people have no media server and just want a poster wall, and a "Coming Soon" caption is better with films that aren't in the library yet.
- **How:** shipped in 2.4 for Jellyfin and Emby (see "Done in 2.4"); what follows is the original idea. Plex became the first *source adapter* (`js/sources/plex.js`). Each adapter provides a random pool, what's playing now, poster images and a content rating, in the shape `toPoster` already produces. Two Plex leaks need cleaning up first: the engine imports `pickNowPlaying` from `plex.js`, and some settings and UI text say "Plex". Then add Jellyfin with its own mock server and real-server checklist rows, then Emby. The **no-server mode** is its own adapter: posters from TMDB, which has a free API (a key the user supplies, stored like the Plex token) and requires attribution under its terms. IMDb offers no free public API, so it would only work through a licensed data source and is not promised. TMDB and Radarr/Sonarr calendars can also mix in as extras (for example, one "Coming Soon" poster in every ten) beside a main source. Radarr/Sonarr are self-hosted, so they probably go through the device helper. The TMDB adapter (2.5) has no now-playing and maps TMDB's US certification to the household limit.
- **Constraints:** every adapter maps its own ratings for the household limit and fails closed (unknown is hidden while a limit is set), with its own adversarial review like `content-rating-filter` had. Jellyfin may need cross-origin requests allowed on the server. TMDB's terms are met in 2.5 by its credit in Settings and the README, with the household's own key and personal, non-commercial use (D203 1, 2). Streaming services are out: no public APIs, and scraping breaks their terms.
- **Order:** the adapter refactor, Jellyfin and Emby are done in 2.4; the TMDB no-server mode is done in 2.5 (on `main`). Still open: TMDB and Radarr/Sonarr calendars as "Coming Soon" extras beside a main source.

### Kodi as a source
Show posters from a Kodi library, and what Kodi is playing now, as a fifth source adapter beside Plex, Jellyfin, Emby and TMDB (owner request, 2026-11-25).

- **Why:** some households keep their library in Kodi with no media server, and Kodi is often the player in the same room as the display.
- **How:** Kodi's JSON-RPC API over HTTP (Settings → Services → Control → "Allow remote control via HTTP"), signed in with Kodi's web-server user name and password. `VideoLibrary.GetMovies` and `VideoLibrary.GetTVShows` give the random pool with `art`, `genre` and `mpaa`; `Player.GetActivePlayers` and `Player.GetItem` give now playing; posters come through Kodi's `/image/` route from the `image://` art paths *(verify all of it on a real Kodi)*. The poster's `tmdbId` can come from `uniqueid.tmdb`, so Poster art and Title as logo work for Kodi too.
- **Constraints:** Kodi's web server sends no CORS headers *(verify)*, so a browser display probably reaches it through the device helper, which also keeps the password off other hosts. Kodi's `mpaa` field is free text that scrapers fill in different forms (`Rated PG-13`, `PG-13`, a country's own ratings), so the adapter maps it to the US ladder and fails closed like every other adapter, with its own adversarial review. Play now could later use `Player.Open`. A mock Kodi server and real-server checklist rows come with it, as for Jellyfin.
- **Order:** later, after 2.5; not in the 2.5 run.

### Multiple displays
Displays that know about each other, in four modes (D57). This merges the earlier ideas "Synchronised displays", "Remote control" and "Shared settings for several displays" and keeps their names here.

- **Modes:** **Mirror** (every display in a group shows the same poster at the same moment); **Change together** (each shows its own poster but all change at once); **Chain** (a poster passes from one display to the next along an ordered row); and **Controller** (a phone or computer running the app steers one display or a group; formerly Remote control, "Change poster or settings from a phone on the same network", deferred from 2.1 (D1, D7)). The old Synchronised displays idea was two frames flanking a screen changing together or showing a matching pair (poster and backdrop); Shared settings for several displays was one `config.json` read by several frames, each with its own rotation and position.
- **How it can work:** browsers cannot find each other, so one coordinator on the LAN does it, an opt-in mode of `serve.mjs` (like `--helper`, and the earlier `serve.mjs --remote` design), and displays join a named group with a pairing code (a rotating one; a QR code would carry the pairing code and never the Plex token). Displays agree on time through the coordinator so a change lands within a frame or two. A display that loses the coordinator keeps rotating on its own. Controller uses an allowlist of non-secret settings.
- **Why Controller waits:** it is the largest new attack surface for the smallest gain. It opens a listener on the home network, which conflicts with the settings PIN, with a display shared with children, and with putting the display on an isolated VLAN. It also cannot solve first-run setup, which the code on the empty screen already solves.
- **Constraints (D7):** the pairing code and QR code appear only inside PIN-locked settings, and no protective setting (sleep, dimming, the content limit, kiosk mode, the PIN) can be changed from another device. Every display applies its own household content limit to any poster it is sent and skips one above it. Nothing ever sends a Plex token between devices.
- **Order:** last among the large features, and inside it lowest risk first: Change together and Mirror (displays only exchange "show item X at time T"), then Chain, then Controller, which opens the largest attack surface. It needs the source adapters' item IDs (source plus item ID) first (the `js/main.js` split is done in 2.1.1).

### Multi-poster landscape layout
Show two or three posters side by side on a landscape screen.

- **Why it waits (D1):** it is a refactor of `js/display.js`, which assumes a single stage, and it lights more of an OLED panel. The 2.2 landscape fill (blurred backdrop or info panel) already covers most of the need.

### Animated frame bulbs
Animate the marquee frame's bulbs.

- **Why it waits (D1):** a moving overlay does not rest the pixels underneath it, which is what burn-in protection needs, and an endless animation keeps a Pi compositing around the clock.

### Trailer on demand
Hold OK to play the current title's trailer when Plex has one. It must respect kiosk mode, the PIN and the household content limit.

### Health beacon
An optional status line, served by the device helper, with the time the last poster was shown, the wake lock state and the CPU temperature. Home Assistant or Uptime Kuma can then warn you before you notice a wall display has quietly stopped.

### Home Assistant / MQTT hooks
Sleep and wake the frame from home automations ("lights off → frame sleeps") and publish what's playing. This belongs in the device helper, not the page.

### Ambient light sync
Send the poster's dominant colour to Hue or WLED lights through Home Assistant (D64). It runs from the device helper (the Home Assistant / MQTT hooks entry), never from the page; off by default, rate-limited, and dimmed with night dim. Order: after the Home Assistant hooks.

### Presence-based sleep
Wake on motion and sleep when nobody is around, using a PIR sensor on a Pi GPIO pin read by the device helper. It protects the panel better than a fixed schedule.

### Update channel
Diagnostics shows "update available", applies it in one tap, and rolls back if the new version fails its startup check.

### Panel-aware protection presets
Separate "OLED", "LCD" and "e-ink" choices that set pixel shift, dimming and sleep to suit the panel, extending the recommended-protection preset.

### Burn-in report
Track how many hours a day the frame art stays lit and suggest stronger protection when the number is high.

## 🛠 Engineering backlog

### Validate on a Raspberry Pi
Optional, whenever a Pi is at hand; 2.1 was closed without it (D79). The real-server validation is done (2026-10-14; `docs/validation/real-server-core.md` and `docs/validation/real-server-extended.md`). Unrun are the 12 extended rows that need a Pi (V1-E11 to V1-E22: Chromium package names and flags, the DevTools policy, autostart, the RAM disk cache, the wake lock under labwc, HDMI-CEC and the helper's screen commands). Run them on a real Pi, then take the matching "(verify)" tags off the README. Also unverified: the country-prefixed rating values (V1-E04: the test server stores none), a managed user's token, and which plex.tv route revoked the old token (V1-E10). Also to check on a real screen, where headless screenshots cannot: whether native `<select>` popups and tooltips render unrotated on a rotated UI (an open unknown from the touch-and-labels phase).

### Open follow-ups

Left open by runs 11, 12 and 15; none changes the limit in force.

- **Allowed devices and Play now:** a check with a real screen reader (D188 5).
- **Browser specs near the runner's limit:** `play-now` and `jellyfin` take about 180 s or more on a loaded devbox (D244); split the ones that take more than 120 s on a quiet host.
- **The card after several failures:** When several servers fail in different ways, the card's buttons follow the order of the chosen libraries and its sentences the order of the server list.
- **A poster that is fading out:** the selection is not asked again for it, only the limit (D250 10).
- **A Save that moves to another server:** a picture of the old server still loading is stored in the offline cache with its title (D252).
- **Browser specs that depend on load:** `gap-fill` case 15 reads a pixel in mid-fade in real time; `qr` case 6a at rotation 90 measures the code's place once; `marquee-core` case 16 waits 15 s for a poster to change. Each failed once on a loaded devbox and passed alone.
- **Poster transitions:** after a blocked screen a cut can become a fade when a resize falls in the same frame; a throw inside `show()` during a cut leaves the cut flag set; a new frame of another shape moves the stage in the task of a change; a directly loaded poster address is fetched twice during a transition.
- **Marquee captions:** the session drawn is not cleared after a draw that throws or a title that is rated again; a Save whose waits cross a slot boundary; the diagnostics line that names the account.
- **The one-colour caption plate** shows faintly as a rectangle on the three marquees' gradient.
- **QR code:** Plex tells its own posters by picture path, so a picture of the old server still loading during a Save can get the new server's identifier (no address is shown); a poster box much narrower than the frame window gets no code, even where one with smaller modules would fit (the module size comes from the window's width), and the logged line says the window is too small; a pinned poster's cache entry gets no identifier from the retry; a server reinstalled at the same address keeps its old identifier until a reload; no test fails if a playing Jellyfin or Emby title loses its client's mark.
- **Line under the poster:** it is rebuilt at each poll inside a live region, so a screen reader may repeat it; the Settings help does not say that a Plex episode shows no line.
- **Settings help text:** "Production houses are the household's in 2.5, not the profile's" names a version; drop "in 2.5" when that text is next touched.
- **On this day:** a title whose image always fails is never recorded as shown, so in a library of about ten titles the ordinary draw can pick it every time; a clock set back within the day holds today's turn until it catches up; no test pins that only the very poster object handed out counts as a turn.
- **Seasons:** a season's collection is kept after the server's type changes (on TMDB no new poster can be drawn on its days until it ends; the limit holds); the empty card's advice does not name the season; a playlist title with no recorded library can stay until the next rotation when a playlist selection ends; the footer's "A season needs your attention" can stay after a refused Save followed by Export or Import; no unit test fails when the seasons term leaves `holdsScopedId`; a season kept because its date could not be read shows as an ordinary 01-01 to 12-31 row, and its profile's selection holds all year; "In force now" also marks a season whose profile changes nothing.
