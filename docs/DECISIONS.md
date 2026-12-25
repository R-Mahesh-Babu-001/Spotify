# Decisions

Choices made where the brief was open, or where it had to change. Newest phase last.

## Phase 1
- **Name:** "Lowtide" is a working name. No trademark search has been done.
- **SeaweedFS instead of MinIO:** the MinIO repository is archived and ships no images. The code uses only the S3 API.
- **TypeScript 5.9:** `openapi-typescript` needs 5.x and `typescript-eslint` needs below 6.1.
- **ESLint 9:** `eslint-plugin-jsx-a11y` does not support ESLint 10 yet.
- **ARQ:** in maintenance-only mode and pins redis-py below 6. Kept because the brief asks for it.
- **One origin:** the web container proxies `/api` and `/ready`, so no CORS entry is needed for our own frontend.
- **Local credentials:** `backend/.env.example` holds working local values so `docker compose up` needs no setup. The API refuses to start in production with them.
- **Schema file:** `backend/openapi.json` is committed. The frontend generates its types from it, and a backend test fails if it is stale.
- **Tables arrive with their phase:** the first migration only enables the `citext` and `pg_trgm` extensions.
- **Start page:** shows live service status until Home replaces it in phase 5.
- **Dependencies arrive with their phase:** for example dnd-kit in phase 6 and vite-plugin-pwa in phase 7.

## Interface: tokens and components
- **Radix UI** provides behavior for menus, dialogs, sheets, tabs and tooltips (focus, typeahead, collisions).
  Styling is ours. Sliders use the native range input.
- **Extra colors** the brief left open: coral is `#ff9382` (dark) and `#ae3524` (light); `control` is a
  blue-gray for field outlines, because the given surfaces are too close to each other for a 3:1 outline.
- **Marigold on white** has too little contrast to mark a position alone, so the waveform has an ink playhead,
  and the current track is a marigold tile with a dark symbol.
- **Shuffle, repeat, likes and volume** use ink, since marigold is reserved.
- **Artist tiles are portrait** and **playlist covers are four vertical slices**, so the types look different.
- **On phones** a track is liked from its menu; the heart shows only on liked tracks, to leave room for titles.

## Interface: shell, player and first screens
- **One seam for the backend:** screens read music only through the `Catalog` interface in `lib/catalog.ts`.
  The API client will implement it.
- **Cover tint** is mixed into the theme's surface at a fixed strength, so text contrast does not depend on the cover.
- **Artist pages** do not exist yet, so "Go to artist" searches for the artist.
- **Not built yet:** saving the queue across a refresh, preloading, sleep timer, quality, downloads, adding to
  playlists. They are left out of the interface instead of being shown as dead buttons.

## Stitch design (2026-12-24)
- **Stitch project "1" replaces "the listening desk".** The old look is on the branch `design/listening-desk`.
- **Accessibility:** smallest possible fix, each listed in `frontend/design/DESIGN.md`.
- **Development data:** a separate R2 test bucket and Neon branch, never production.
- **No Docker locally.** The backend runs with Python; images are built and tested in GitHub Actions.
- **Layers:** `repositories` moves into `services` in the backend phase.
- **Name:** Lowtide, whatever Stitch shows.

## Backend foundation
- **No Redis, ARQ or worker:** songs are processed inside the API, one at a time. PostgreSQL holds the state, so a
  restart continues unfinished songs. Rate limits are in PostgreSQL too.
- **Table names** follow the latest brief: `songs`, `likes`, `sessions`, `requests`. Three supporting tables were added:
  `password_reset_tokens`, `rate_limits` and `storage_deletions`.
- **One artist per song**, plus a text field for featured artists, as on the Stitch upload screen.
- **Roles build on each other:** user < viewer < editor < owner. The role is read from the database on every request,
  so changes, blocking and logout work immediately.
- **Refresh tokens:** the previous token is accepted until the new one has been used, because on weak internet the answer
  with the new one can get lost. Any older token ends the whole session. In the first 10 seconds the previous token gets
  no new cookie, because two open tabs can refresh at the same moment. The app only treats a login as ended when our own
  server says so, not when a proxy or a Wi-Fi login page answers 401 or 403.
- **Signup says when an email is taken.** Login and password reset do not reveal it.
- **Replaced audio gets its own file names** (`tracks/SONG/UPLOAD/128.m4a`). The song switches to them in the same step
  that saves the new length, and only then are the old files deleted.
- **Artwork links stay the same for an hour**, so browsers can cache pictures. Audio links are always new.
- **Artwork uploaded with a song** becomes the album cover if the album has none.
- **Search is not rate limited.** The brief asks for login, signup and upload.
- **Demo data:** Stitch credits some songs to real musicians. Their titles and artwork are used, with fictional artists.
- **Tests** use PostgreSQL and an S3 server in memory, never the R2 bucket.
- **Not built yet:** folder import and the orphaned files command (phase 4).

## Frontend foundation
- **Dark only.** Stitch has no light theme, so the theme switch and the light colors are gone.
- **The demo catalog is gone.** The app always uses the API.
- **Icons are SVG paths** from Google's Material Symbols, not the icon font: no 3 MB font and no flash of icon names.
- **No desktop design exists in Stitch.** From 1024px the app uses Stitch's colors, type and cards with a 240px sidebar,
  a 104px player bar, three shortcuts per row and 176px cards. This layout is a proposal until the owner approves it.
- **Waveform, the Desk and cover tints** belonged to the old design and are removed. They are on `design/listening-desk`.
- **"See all"** opens a page for the section. **Settings** opens Profile, until there are settings.
- **Not reachable is not logged out:** if the server does not answer, the app offers to try again and keeps the login.

## Listening
- **Audio links** are fetched ahead: for the next song, and a spare one before the current one expires. The audio
  element gets the spare only when the old link fails, so there is no gap.
- **Bad connections:** four attempts over about 12 seconds, then a message with "Try again". While offline the player
  waits and continues by itself. A song that is gone is skipped; after three in a row the player stops.
- **The queue** (up to 500 songs), position and volume are saved in the browser for each user. It comes back paused,
  because browsers do not allow sound before a tap.
- **Tracking:** the browser makes a UUID for each listen and each visit and saves unsent events. It sends totals, not
  additions, and the server keeps the highest, so a retry changes nothing. The server decides what counts as a play,
  corrects wrong device clocks, and never accepts more time than has passed.
- **The heartbeat keeps Neon awake** while somebody uses the app. It stops when the app is hidden and silent.
- **Library:** the chips filter the list. Stitch shows everything under "Playlists". Albums and artists are those of
  liked songs, because there is no way to save or follow them yet.
- **Now Playing** is a page (`/now-playing`). On wide screens it stays inside the layout, with queue and lyrics beside it.
- **Album, artist, genre, liked songs and recently played** have no design. They use the Playlist page.
- **Playlist cards on Home** open the playlist. Songs play.

## Admin
- **Roles are fixed.** Viewer: catalog and numbers, read only. Editor: also songs, Home, playlists, notifications, requests,
  and users (see, message, password reset). Owner: also block, delete, roles, invites, activity log and settings. The
  switches on Admins & Roles only show this; they can't be changed. A row for "Help listeners" was added.
- **Days are days in Asia/Kolkata**, also in charts, scheduling and the CSV file.
- **Active users** opened the app in the period. **Returning** ones came on more than one day; its change is in
  percentage points. **Songs played** counts plays, by the 30 second rule.
- **Deleting a song deletes its plays** from the statistics too. Hiding keeps them.
- **Live activity** refreshes each minute while visible, so that Neon can sleep. Viewers don't see it: it names people.
- **Notifications** arrive under the bell in the app. There is no push to a locked phone, and the page says so.
- **Scheduled songs and notifications** need no timer: they appear when their time has passed and somebody looks.
- **Bulk upload:** up to 25 files, two at a time. Tags are read in the browser, details can come from a CSV file. The
  server finds duplicates by the hash of the file.
- **Replaced audio** goes live when it is ready. Until then, and if it fails, listeners hear the old version.
- **Home Manager:** pinned songs come first in Trending and New Releases. Recently Played and Made for You can't have pins.
  "Feature on Home" pins in New Releases. The banner is on Home only while one is set.
- **Merging** suggests names that look alike; a person chooses which one stays. Artists with songs can't be deleted.
- **App name and logo** in Settings change the app, but not the name of an installed app. No SVG logos: they can contain code.
- **Invites** are emailed links that work for 3 days.
- **Listeners** can request a song, report a problem and send feedback from Profile, the song menu and an empty search. Stitch
  has no screen for it. Searches that find nothing are counted without a name.
- **No bottom player in the admin area**, as in Stitch. Music continues.

## Offline and installing
- **Downloads** are kept in IndexedDB by user and song ID, never by their signed link. The server checks "Allow downloads"
  for each one. The limit is 1 GB, or what the listener chooses. Songs that are deleted, hidden or no longer allowed are
  removed the next time the app is online.
- **Offline there is only the Downloads page and the player.** Playlists and Library need a connection.
- **The service worker** keeps only files of the app itself: never answers of the API, never files from storage.
- **Logging out** deletes downloads, queue, searches and unsent events. Only the volume stays, and that the install
  suggestion was closed. The ID of the last user is remembered while logged in, to find downloads without a connection.
- **Updates** are offered only when no music plays, and installed only when the listener agrees.
- **The first visit** starts the service worker a few seconds late, because saving the app slowed down the first page.

## Production
- **One image and one service.** The API serves the web app, so there is one address, which login cookies on iPhone need,
  and one place for the security headers. This replaced nginx.
- **Security policy:** scripts, styles and fonts only from our own address; audio and pictures also from storage. Inline
  styles are allowed, because covers and progress bars need them.
- **`POST /auth/refresh` answers 204** when nobody is logged in, because every new visitor asks.
- **`glob` is pinned newer** than `workbox-build` asks for, because the older ones have known weaknesses. Only used to build.
- **Backups** leave out logins, reset links and rate limits. Restoring works only into an empty database.

## Starting empty
- **No demo content.** The songs and artwork of the Stitch design are test data in `backend/tests/demo`. They can only be
  loaded where `ALLOW_TEST_DATA` is on, which needs a bucket with "test" in its name.
- **The four Home sections** come from migration 0004. Sections without songs are not shown.
- **Artists and albums** are created from the name typed in the upload form, which says when a name is new. A genre has its
  own small field there, because a typing mistake would show up in Search for everybody.
- **Old browser data** is removed once, by the version number in `lib/old-data.ts`. Volume, download limit and a closed
  install suggestion stay. Listeners stay logged in if their account still exists.
- **Install pictures** in the manifest are gone, because they showed demo artwork. Browsers show a simpler install window.
- **The player** is hidden until a song is played or a queue is restored.
- **Two settings files:** `.env` for tests, `.env.production` for real data, so that nothing uses real data by accident.

## Logo
- **Our own sign** replaces the stock equalizer icon of Stitch, as the owner asked: half a record setting over the water, with
  its reflection as sound bars. It is drawn in `public/icon.svg` and `features/shell/brand.tsx`; `npm run icons:app` makes the rest.
- **The name stays Lowtide.** Names and logos of existing music services are trademarks and are not used.

## Neon for everything
- **Neon Object Storage replaces Cloudflare R2**, as the owner asked. The code uses only standard S3 calls, so going back
  means changing settings. Unlike R2, downloads count towards the plan, so the number of listeners matters.
- **Storage limit** is 3.5 GB for production and 1 GB for test, because the free plan is said to include 5 GB together.
- **Production runs on this PC with `ENVIRONMENT=development`** until it is deployed: the strict mode asks for HTTPS and
  an email server. Password resets are then written to the API's log.

## Name, clean-up and splash screen (2026-12-25)
- **The app is called Mahesh Music**, as the owner decided. Earlier entries keep the old name, Lowtide.
- **"lowtide" stays in internal names:** the login cookie, the audience of tokens, storage keys, the downloads database, caches,
  buckets, databases, packages, containers and temporary folders. Another name would log people out or lose their downloads.
- **The saved name wins.** Pages, the browser tab, emails and the install manifest use Admin > Settings. The name is kept on the
  device only when it differs from the standard one. Fixed in the build: the splash screen until the app has started, and
  the startup images of iPhones. An app that is already installed keeps its name until the phone updates it.
- **The splash screen is part of `index.html`**, with its own styles, so that nothing has to load first. It stays 1.2 seconds, and
  at most 4 while the first page loads. Loading a page again skips the wait.
- **Unused, but kept:** `GET /me`, `GET /songs` and `GET /songs/{id}` (tests use them), playlist sections on Home, five fields of answers and the
  command `cors`.
