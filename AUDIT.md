# Lowtide audit

25 December 2026, commit `08c7762`. Review only: nothing was fixed, changed, committed or deployed.
Everything ran on the Neon branch `test` and the bucket `lowtide-test`. Production was not contacted.

## Result

| Severity | Findings | Confirmed | Suspected |
|---|---|---|---|
| Critical | 0 | 0 | 0 |
| High | 2 | 2 | 0 |
| Medium | 15 | 15 | 0 |
| Low | 20 | 18 | 2 |

**Not ready for a public launch.** Fine for the owner and a few testers. Before launch: batches 1 and 2 below, and the
checks under "Could not check", above all real phones, the Docker image and GitHub Actions.

"Confirmed" means reproduced in a browser or a test, or, where it says "code", certain from reading the exact path.
"Suspected" means the path looks wrong but was not reproduced.

## High

### A-01 Leaving the upload page silently deletes the song
- **Fixed** in `578631d` and `023becb`: the page asks before a song that is still uploading is given up. A song that has arrived is prepared in the background and appears in Songs. The waiting list of a bulk upload is emptied.
- **Where:** `frontend/src/features/admin/upload/use-transfer.ts:14-22`, `send.ts:204-210`, `bulk-upload.tsx:78-86` and `:177-179`
- **Wrong:** when the page closes, the transfer is stopped and the new song is deleted from the server. The browser's own
  "leave page?" question covers only closing the tab, not links inside the app. This also happens when the file has already
  arrived and shows "Preparing…", or after a failure. In bulk upload the waiting list is not emptied, so the active songs are
  deleted while the rest go on uploading out of sight.
- **Reproduce:** upload a song, and when it says "Preparing…" click Songs. In the browser test the song was in the list as
  "processing" and gone 2.5 seconds later, with no question and no message.
- **Effect:** the admin believes the song is uploaded, but it does not exist.
- **Fix:** ask before leaving while something is being sent. After the file has arrived, let the server finish and do not
  delete. Empty the bulk list when the page closes. Better still, keep uploads outside the page, like the player.
- **Effort:** medium. **Confirmed** (browser for a single song; code for the bulk list)

### A-02 A lost answer on a weak connection logs the listener out and stops the music
- **Fixed** in `451d7c2`: the previous token is accepted until the new one has been used; older ones still end the session. The app gives up on a refresh after 20 seconds, tabs renew one after the other, and only our own server can end a login.
- **Where:** `backend/app/services/auth.py:133-162`, `REFRESH_GRACE` at `:26`; `frontend/src/lib/api/session.ts:43-61`
- **Wrong:** the login token changes about every 10 minutes. If the answer gets lost, the phone still has the old token. Used
  again more than 10 seconds later, it is treated as stolen: the session is ended. The app then empties the player.
- **Reproduce:** refresh, throw the answer away, wait 11 seconds, refresh with the same cookie: 401, reason `token_reuse`.
- **Effect:** listeners on trains or weak mobile internet are logged out for no visible reason, sometimes during a song.
- **Fix:** accept the previous token until the new one has been used once, and only then treat it as stolen. Keep the check
  for older tokens. `test_refresh_token_changes_and_reuse_ends_the_session` has to change with it.
- **Effort:** medium. **Confirmed** (server; the lost answer was simulated)

## Medium

### A-03 The next person in the same tab sees the earlier person's data
- **Fixed** in `eb487ca`: loaded data, the queue, recent searches, open dialogs and messages are cleared at every end or change of login. What is saved on the device is deleted when somebody else logs in, and a request is never repeated with another person's login. The same person still gets the queue, searches and downloads back after an expired login.
- **Where:** `frontend/src/features/account/profile-page.tsx:73` is the only place that clears loaded data; missing in
  `features/player/connect.ts:43-69` and `lib/api/session.ts:31-41`; `features/library/likes.ts:12`
- **Wrong:** loaded data is cleared only by the Log out button. When a login ends any other way (blocked, password reset,
  expired) and somebody else logs in without reloading, the old data is still there. Likes never refresh by themselves.
- **Reproduce:** like a song as A, block A, log in as B in the same tab, search for the song: the heart is filled.
- **Effect:** a privacy problem on shared devices, and wrong hearts. Nothing can be changed in the other account.
- **Fix:** clear all loaded data whenever the user changes. **Effort:** small. **Confirmed** (browser)

### A-04 Liking a song before the likes have loaded empties all other hearts
- **Fixed** in `22721b7`: without the list, the new like is saved first and the list is loaded again.
- **Where:** `frontend/src/features/library/likes.ts:32-37`
- **Wrong:** the tap cancels loading the list and stores a list with only the new song, which is then kept until a reload.
- **Reproduce:** tap a heart within the first moments on a slow connection, or after the list failed to load.
- **Effect:** liked songs look not liked, and tapping one likes it again instead of removing it. The server's data stays right.
- **Fix:** load the list again after saving when it was not there. **Effort:** small. **Confirmed** (test)

### A-05 Without internet, creating a playlist hangs and likes can get lost
- **Fixed** in `a9905f2`: changes fail at once with a message, and what was shown is put back. Likes made offline are not kept for later; that would be the larger option in the fix above.
- **Where:** `frontend/src/lib/query-client.ts:6`: `networkMode: 'always'` is set for reading, not for changes
- **Wrong:** changes wait without end for the connection. No error appears, and what waits exists only while the app is open.
- **Reproduce:** go offline and create a playlist: after 1.5 seconds neither saved nor failed, only "paused".
- **Effect:** the button spins for ever. A like made offline looks saved and is lost if the app closes. The first brief asked
  for likes to be kept and sent later.
- **Fix:** fail at once with a message, and later store likes on the device. **Effort:** small, or medium with storing. **Confirmed** (test)

### A-06 Two open tabs play at the same time and count time twice
- **Where:** `frontend/src/features/player/player-engine.ts`, `tracking/tracker.ts:171-202`, `player/session.ts:4`
- **Wrong:** tabs do not know about each other. Both play, both count time, and both save the queue under one name.
- **Reproduce:** play in two tabs: both kept playing. Ten minutes in two tabs were stored as 20 minutes and 2 plays.
- **Effect:** two songs at once, too much "time in app", and the queue of the last tab wins after a reload.
- **Fix:** when one tab starts playing, pause the others (`BroadcastChannel`), and let only one count time. **Effort:** medium. **Confirmed** (browser and API)

### A-07 A short database problem can leave a song on "Preparing" for good
- **Fixed** in `c6a685a`: every step is tried again for about a minute. After a longer break the server looks for such songs by itself, first after a minute, until none is left. A finished song is no longer marked as failed when only the clean-up after it fails.
- **Where:** `backend/app/services/processing.py:124-128` and `:291-304`; only tried again at `:97-106`
- **Wrong:** taking the job and writing down a failure are outside the error handling. Unfinished songs are looked for only at
  start and once 31 minutes later.
- **Reproduce:** make the database fail at that moment. The song stays queued and "Retry" is refused (409).
- **Effect:** the song never appears until the server restarts. Neon waking up makes such moments more likely.
- **Fix:** repeat these steps a few times, and look for stuck songs regularly while there is work. **Effort:** small. **Confirmed** (failure simulated)

### A-08 Replacing audio overwrites the old file too early
- **Fixed** in `dd5d658`: a replacement has its own file names, and the song switches to them only in the step that saves everything. In the admin area such a song says "New audio failed", because the old audio still plays.
- **Where:** `backend/app/services/processing.py:204-207`, before the database is updated at `:255-279`
- **Wrong:** the new audio takes the address of the old one before everything else has worked.
- **Reproduce:** let the last database step fail. The page says "failed" and shows the old length, but listeners get the new file.
- **Effect:** "The old version stays if it fails" is not always true, and someone listening at that moment can get mixed audio.
- **Fix:** give every version its own file name and switch in the database. **Effort:** medium. **Confirmed** (failure simulated)

### A-09 "Try again" cannot work after a duplicate or damaged file
- **Fixed** in `ce60164`: for a duplicate or damaged file the page shows only "Choose another file", and keeps the details that were typed.
- **Where:** `frontend/src/features/admin/upload/send.ts:184-192`; `backend/app/services/uploads.py:192-193`
- **Wrong:** the upload was deleted, so the server refuses every retry, but the page still offers the button.
- **Reproduce:** upload the same file twice, then press "Try again" on the second.
- **Effect:** a confusing second error instead of "choose another file".
- **Fix:** use `can_retry` from the server and offer "Choose another file". **Effort:** small. **Confirmed** (code)

### A-10 Giving an album to another artist can fail with a server error
- **Fixed** in `cc47f97`: the name is checked before the songs are moved, so the answer is "This name already exists" instead of a server error.
- **Where:** `backend/app/services/catalog.py:126-132`
- **Wrong:** if the new artist already has an album with that title, the database refuses it outside the place that explains such errors.
- **Reproduce:** "Shore" by One and "Shore" by Two, then change the second to One: 500 instead of "name taken" (409).
- **Effect:** the admin sees "something went wrong". Nothing is damaged. **Fix:** check first. **Effort:** small. **Confirmed** (test)

### A-11 Files are left behind and the storage number is wrong
- **Fixed** in `601ecae`: covers of a deleted artist's albums, unfinished replacements and covers of an album deleted meanwhile are removed, and a cover stays counted after its audio is replaced. Files left behind earlier are not found by this; that needs A-17.
- **Where:** `catalog.py:146`, `processing.py:266`, `processing.py:333-337`
- **Wrong:** (a) deleting an artist deletes their albums but not the album covers; (b) after replacing audio the song's cover
  is no longer counted; (c) a replacement that is never finished leaves its uploaded file for ever.
- **Reproduce:** (a) 3 cover files and 1 row stayed, 1,196 bytes still counted; (b) reported 47,577 bytes, really 48,773; (c) 1 file
  left, nothing queued for deletion.
- **Effect:** storage slowly fills with files nobody can see or remove. **Fix:** queue these files, and keep cover and audio
  size apart. **Effort:** small. **Confirmed** (test)

### A-12 Cleaning up happens only when the server starts
- **Fixed** in `6f38ad0`: every upload also cleans up what was abandoned more than a day ago, at most once an hour. An idle server still lets the database sleep.
- **Where:** `backend/app/services/processing.py:97-106`, `:321-346`
- **Wrong:** abandoned uploads, unused pictures and old login counters are removed at start and once 31 minutes later.
- **Effect:** on a server that runs for weeks, uploads that never arrived keep counting towards the limit (`uploads.py:47`) and can block new ones.
- **Fix:** also clean up after each processed song, which needs no timer. **Effort:** small. **Confirmed** (code)

### A-13 On Render the storage limit would be 9.5 GB, not 3.5 GB
- **Fixed** in `f117cb6`: `render.yaml` sets 3.5 GB and DEPLOY.md explains it. What your Neon plan includes is still to be looked up.
- **Where:** `render.yaml` (no `STORAGE_LIMIT_GB`), `DEPLOY.md` (not mentioned), default in `backend/.env.example:73`
- **Effect:** uploads would go on past what the Neon plan may include. The limit of your plan itself could not be verified.
- **Fix:** add the setting and mention it in the guide. **Effort:** small. **Confirmed** (code)

### A-14 Time spent offline can get lost
- **Where:** `frontend/src/features/tracking/tracker.ts:204-210`, `:306-323`
- **Wrong:** only one visit is remembered. A new visit starts after a pause and replaces an unsent one. Other tabs' visits are never sent.
- **Reproduce:** listen 10 minutes offline, pause 45 minutes, come back online: the play arrived, its 10 minutes of app time did not.
- **Effect:** "time in app" and sessions are too low for people who listen offline. Plays and listening time are right.
- **Fix:** keep a list of unsent visits. **Effort:** medium. **Confirmed** (test)

### A-15 Two browser tests cannot run on Neon storage, and none runs automatically
- **Where:** `frontend/tests/browser/e2e-admin.mjs:126`, `e2e-pwa.mjs:34`, `.github/workflows/ci.yml`
- **Wrong:** one expects the old storage on port 5555, the other uses an address the bucket refuses. GitHub Actions runs no browser test.
- **Effect:** uploads, admin and offline use can break unnoticed. Adapted copies outside the project passed.
- **Fix:** read the storage address from the API and use port 5173. **Effort:** small, or medium with GitHub Actions. **Confirmed**

### A-16 Users cannot change their password while logged in or delete their account
- **Where:** no endpoint in `backend/app/api/v1`; admitted in `frontend/src/features/account/privacy-page.tsx`
- **Effect:** changing a password needs the email link. Deletion needs the owner, which privacy laws and users may expect to be possible directly.
- **Fix:** add both to Profile. **Effort:** medium. **Confirmed**

### A-17 Two requested commands were never built
- **Where:** `PLAN.md:80-81` describes them; `backend/app/cli.py` does not have them
- **Missing:** importing a local folder of songs, and finding files nobody uses any more.
- **Effect:** many songs can only be added in the browser, and the leftovers of A-11 stay unseen. **Effort:** medium. **Confirmed**

## Low

| ID | Where | What is wrong, and how to see it | Effect | Fix | Effort | Status |
|---|---|---|---|---|---|---|
| A-18 | `home-manager-page.tsx:71-84` | Move two sections quickly on a slow connection: the answer to the first puts the old order back for a moment | Flicker. The saved order was right | Cancel the running load first | small | Confirmed (browser) |
| A-19 | `home_manager.py:121` | The API accepts a private playlist for the banner, and unpublishing a linked playlist leaves the link (opens 404) | Dead banner | Allow only public official ones, drop the link otherwise | small | Confirmed (test) |
| A-20 | `users.py:87-99` | Block somebody, then make them owner: they cannot be unblocked. Blocked owners count as "another owner", so the last working one could step down (API only) | Owners could lock themselves out; `create-owner` helps | Count only active owners, refuse blocked people | small | Confirmed (test). **Fixed** in `a33f972`: blocked owners no longer count as another owner, and a blocked account can't be made owner. |
| A-21 | `reports.py:160`, `:417` | The CSV for 90 days or "all" has only 7 lines "Plays per day" (49 of 411 plays) | Misleading export | Export every day, or name the lines "last 7 days" | small | Confirmed (test) |
| A-22 | `reports.py:186`, `:226`; `users.py:235` | A visit belongs to the day it started in India. Past midnight, Dashboard said 0 active today and the Users filter 1 | Small differences between pages | Use one rule for both | small | Confirmed (test) |
| A-23 | `users.py:212-219` and `:238-243` | Someone who never listened is marked "Inactive" after 7 days, but the Inactive filter shows them after 30 | Label and filter disagree | Use one rule | small | Confirmed (code) |
| A-24 | `song-page.tsx:39` | If genres fail to load, Edit Song stays empty | No message, no retry | Show the error | small | Confirmed (code) |
| A-25 | `add-to-playlist.tsx:100-102` | "Playlist is full" becomes "Try again". A song that is already there says "Added" | Confusing | Show the server's reason | small | Confirmed (code) |
| A-26 | tables `sessions`, `password_reset_tokens` | Ended logins and used links are never deleted | Slow growth, more personal data than needed | Delete after 30 days | small | Confirmed (code) |
| A-27 | `use-readiness.ts:17`, `routes.tsx:236` | The public page `/status` asks the database every 15 seconds | One forgotten tab keeps Neon awake and uses the plan | Check once, with a button | small | Confirmed (code). **Fixed** in `3d77411`: the page checks once, and again with a button. |
| A-28 | `auth-form.tsx:65`, `playlist-form.tsx:92`, `collection-page.tsx:305`, `downloads-page.tsx:103`, `privacy-page.tsx:17`, `use-admin.ts:10`, `mail.py:20-32`, `users.py:96`, `banner-card.tsx:7` | **Fixed** in `3fae8e5`, except the text "FEATURED PREMIERE", which is part of the design. "Lowtide" is fixed although Settings can change the name. Every banner says "FEATURED PREMIERE" | Two names after a change | Use the setting | small | Confirmed |
| A-29 | `README.md:7`, `DEPLOY.md:103,119`, `docker-compose.yml:1`, `cli.py:200`, `tests/conftest.py:95`, `PLAN.md`, `DESIGN.md` | **Fixed** in `91adeac`. Cloudflare R2 is still named. PLAN.md lists tables, endpoints and push that do not exist. DESIGN.md says Upload Song differs 5.8% (now 7.6%, since "New genre") | Wrong instructions | Update | small | Confirmed |
| A-30 | `GET /me`, `GET /songs`, `GET /songs/{id}`; `home.py:73`; icons `Compass`, `Equalizer`; empty folder `backend/app/repositories` | **Fixed** in `0947509`, with the folder. The endpoints and playlist sections were kept, because tests need them or the owner decided so. Never used by the app | Clutter | Remove | small | Confirmed |
| A-31 | `api/v1/songs.py:52-101` | Database queries and logic in routers, against the project's own rule. Large files: `compare-design.mjs` 767 lines, `player-engine.ts` 692, `home-manager-page.tsx` 535, `schemas/admin.py` 531 | Harder to maintain | Move and split when touched | medium | Confirmed |
| A-32 | `connect.ts:30`, `player-engine.ts:211-216`, `session.ts:8,31` | In a queue of over 500 songs, those after 500 are marked unavailable after 45 minutes and no longer loaded ahead. Such queues are not restored after a reload | Small gaps between songs | Ask in groups of 500 | small | Confirmed (test) |
| A-33 | `profile-page.tsx:66-76` | Log out while offline: unsent plays are deleted, then the logout fails | Those plays are lost | Delete only after success | small | Confirmed (test) |
| A-34 | `connect.ts:63-68`, login page | After being blocked or logged out, the login page gives no reason | Users are puzzled | One sentence | small | Confirmed (browser) |
| A-35 | `downloads/manager.ts:97-119` | Downloaded songs keep their old title, cover and audio after a change. The comment says they are updated | Old details offline | Save the new details | small | Confirmed (code) |
| A-36 | `library/playlists.ts:74-95` | Pressing Undo before the removal is saved may do nothing on the server | The song could disappear | Put both in one queue | small | Suspected |
| A-37 | `uploads.py`, `_sign` | An upload link still works for up to 15 minutes after the upload is finished | A forgotten file at worst; needs an admin | Covered by the orphan command (A-17) | small | Suspected |
| A-38 | `upload/bulk-upload.tsx:124,142` | Found while fixing. When songs or a CSV are chosen before the list of genres has loaded, their genres stay empty | Only on slow internet. The form asks for them, nothing is lost | Match again when the list arrives | Small | Confirmed |

## Results of the checks

| Check | Result |
|---|---|
| Backend tests, on Neon | 153 of 153 passed |
| Frontend tests | 121 of 121 passed |
| Ruff, ESLint, TypeScript | No problems |
| Pyright, instead of mypy | 2 known harmless messages in `tests/conftest.py:108, 137` |
| Production build | Works, 86 files kept offline (906 KB) |
| Known weaknesses | None in npm packages (`npm audit`) or 109 Python packages (asked at osv.dev) |
| Outdated packages | ESLint 9 → 10, TypeScript 5.9 → 7.1, Vite patch update. Not urgent |
| Circular imports, frontend | None in 184 files |
| Models and migrations | Match, forwards and backwards |
| API calls | All 88 calls have a matching endpoint; types are generated |
| Secrets | None in code, build or git history. Both `.env` files are ignored |
| Empty app | 32 pages at 390 and 1440px: no layout, console or accessibility problem |
| App with content | 30 pages at 360, 768, 1024 and 1440px: all passed |
| First song, on Neon | Passed: upload, seek, private access, delete |
| Listener flow | 13 of 13 steps |
| Admin flow | Original stops at step 2 (A-15). Adapted copy: all 13 steps |
| Offline, update, logout | Original stops at step 2 (A-15). Adapted copy: all 8 steps, first time on Neon |

**Admin numbers:** 500 random plays and 200 visits of 13 users were counted again from the raw rows for today, 7, 30 and 90 days
and "all": users, active users, plays, listening time, average, signups, days, top songs, genres, devices, hours and each
user's totals. **No difference.** Days follow India time.

**Compared with Stitch at 390px**, pixels that differ: Home 0.2%, Search 0.4%, Library 0.2%, Playlist 0.6%, Now Playing 0.4%.
Admin: Home Manager 0.3%, Requests 0.4%, More 0.7%, Catalog 1.1%, Dashboard 1.1%, Notifications 1.2%, Songs 1.4%, User 1.5%,
Roles 1.8%, Users 1.9%, Analytics 2.2%, Playlists 2.4%, Settings 4.0%, Upload Song 7.6%. What differs is mostly the clearer outlines for
accessibility and "New genre". Stitch has no desktop design, so the desktop layout cannot be compared.

## What works well
- Every admin endpoint checks the role, and a test proves listeners get 403. Other people's playlists, plays and visits cannot be read or changed.
- Passwords use Argon2, the login cookie is protected, and the access token is never stored in the browser.
- Files are private, links expire, and FFmpeg accepts only expected formats. Errors never repeat input or internal details.
- The player keeps playing across pages, replaces expired links at the same position, and skips broken songs with a message.
- Sending events twice never counts twice. Database pages need 2 to 11 queries, with no repeated query per row.
- Database settings suit Neon's pooler, and connections are checked after it wakes up.
- Downloads, updates and clearing data at logout work. The offline cache holds no private answers.
- Loading, empty and error messages nearly everywhere, visible keyboard focus, and colors only from the theme.

## Tests that are missing or prove little
- No test for A-01 to A-14. A-02 is even written into a test as intended behavior.
- Backend tests use storage in memory, which checks neither the size of uploads nor which websites may use the bucket.
- The visual check leaves out pictures and controls that Stitch does not have, so it cannot notice mistakes there.
- `e2e-pwa` picks the second playlist on Home and fails when another one stands there.

## Could not check
- **Production:** not contacted, as asked. Its settings were not opened.
- **iPhone, Android, Safari:** login, installing, sound with the screen locked, storage limits. Only Edge on this PC was used.
- **Docker image and GitHub Actions:** neither has ever run. The Render plan name in `render.yaml` is not verified either.
- **mypy, pip-audit, vulture, knip:** Windows blocks them on this PC. Pyright, osv.dev and own searches replaced them, so a few unused parts may be missed.
- **Email:** no mail server is set up, so reset and invitation emails were never really sent.
- **Many users, long files:** memory while converting long songs, and speed with thousands of songs.
- **Neon's limits:** what your plan includes for storage, downloads and hours.

## Suggested order

1. **Uploads and logins** (A-01, A-02, A-03): the problems people would notice first
2. **Safe catalog** (A-07, A-08, A-09, A-10, A-11, A-12, A-13): no stuck songs, no leftover files, the right limit
3. **Everyday listening** (A-04, A-05, A-06, A-14, A-33): hearts, offline changes, two tabs, time
4. **Tests** (A-15): browser tests on Neon, then a first run on GitHub
5. **Missing features** (A-16, A-17): password, account deletion, folder import, unused files
6. **Small admin fixes** (A-18 to A-25)
7. **Tidying up** (A-26 to A-32, A-34 to A-37)

Each batch should come with tests that fail before the fix and pass after it.

## Files reviewed
- **Documents and settings:** CLAUDE.md, PLAN.md, README.md, DEPLOY.md, docs/, DESIGN.md, both `.env.example`, render.yaml, docker-compose.yml, Dockerfile, ci.yml, package and build settings
- **Backend, read in full:** `api`, `core`, `db`, `models`, `schemas`, `services`, `storage`, `media`, `main.py`, `web.py`, `cli.py`, `backup.py`, `export_openapi.py`, migration 0005
- **Backend, read in part:** migrations 0001 to 0004 (also covered by the test that compares them with the models), `tests/`
- **Frontend, read in full:** routes, service worker, `lib`, `components/music`, and features account, auth, collection, downloads, home, library, player, pwa, search, shell, status, tracking, and the admin pages
- **Frontend, read in part:** `components/ui`, smaller admin helpers (cropping, song picker, status labels), manifest, scripts, `tests/browser`
