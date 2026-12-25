# Plan: Lowtide with the Stitch design

**Status: approved.** Built: backend foundation (phase 2 and the core of 3 and 4), the frontend foundation with Home (phase 1), listening: the player, all listener pages and tracking (phases 3 and 5), and the admin area with bulk upload (phases 4 and 6). Replaces `docs/PLAN.md`; the Neon, R2 and bulk upload plan is merged in.
The design is in `frontend/design/DESIGN.md`. Earlier choices are in `docs/DECISIONS.md`.
The previous look is kept on the git branch `design/listening-desk`.

## What we keep
- **Frontend:** player engine and store, queue, shortcuts, search, `Catalog` interface, toasts, menus, dialogs, sheets, demo data, API client, all tests
- **Backend:** app setup, settings, logging, error format, request IDs, health checks, migrations, storage client, tests
- **Replaced:** colors, fonts, spacing, icons (Lucide → Material Symbols Outlined as SVG), layout, waveform seek bar → Stitch's plain one
- **Moved later:** `repositories` code goes into `services` in phase 2

## Screens and routes
**Designed in Stitch, mobile only**
- `/` home · `/search` search · `/library` library · `/playlist/:id` playlist · Now Playing opens over any page
- `/admin` dashboard · `/admin/songs` · `/admin/upload` · `/admin/users` · `/admin/users/:id` · `/admin/more`
- `/admin/analytics` · `/admin/home` home manager · `/admin/notifications` · `/admin/catalog/:tab` artists, albums, genres
- `/admin/playlists` · `/admin/requests` · `/admin/roles` · `/admin/settings`

**Missing from Stitch**
- **All 19 desktop layouts**
- **Account:** `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/profile` (it is in the bottom navigation), `/settings`
- **Listener:** `/album/:id`, `/artist/:id`, `/genre/:slug`, `/history`, `/downloads`, `/notifications`, `/requests/new`, typed search results
- **Player:** lyrics, queue, sleep timer, quality, the ⋮ menus, add to playlist, create and edit playlist
- **Admin:** bulk upload tab, albums and genres tabs, edit forms, merge duplicates, reported songs, feedback, request review, invite, crop, and the
  Sessions, Top songs and Playlists tabs in User Details
- **States:** loading, empty, error, offline, no permission, not found, maintenance, install and update prompts

## Components
- **Base (restyled):** Button, IconButton, Input, SearchField, Select, Tabs, Menu, Dialog, BottomSheet, Toast, Tooltip, Skeleton, EmptyState, ErrorState
- **New base:** Icon, Chip, SegmentedControl, Switch, Checkbox, RadioCard, Badge, Card, ProgressBar, FileDrop, PageHeader, SectionHeader
- **Music:** Artwork, SongRow, LibraryRow, CoverCard, ShortcutTile, GenreTile, MiniPlayer, NowPlaying, SeekBar, QueueList, LyricsView
- **Admin:** AdminShell, StatCard, LineChart, BarChart, HeatMap, ShareBar, RankedList, SortableList, UserRow, RequestCard, ActivityLog, PhonePreview
- **Shell:** one responsive shell. Bottom navigation below 1024px, sidebar and full-width player bar above it

## Database
The foundation tables are built, some under other names (see `docs/DECISIONS.md`). The rest arrive with their phase.
PostgreSQL on Neon. UUID keys and timestamps. Only metadata and object keys are stored.
- **Accounts:** `users` (role, status, last_seen_at), `refresh_tokens`, `password_reset_tokens`, `admin_invites`, `role_permissions`
- **Catalog:** `artists`, `albums`, `tracks` (status: processing, failed, draft, scheduled, published, hidden; publish_at, language, credits, lyrics,
  explicit, allow_download, source_sha256 unique), `track_artists`, `track_files`, `genres`, `track_genres`, `moods`, `track_moods`
- **Storage:** `media_objects` (key, kind, bytes, state), `uploads` (file name, size, hash, status, tags read), `jobs` (type, status, attempts, run_after)
- **Library:** `playlists` (is_official, is_public), `playlist_tracks`, `liked_tracks`, `saved_albums`, `followed_artists`
- **Listening:** `play_events` (played_ms, completed, skipped, source, device type), `listening_sessions`, `track_similarities`, `daily_stats`
- **Admin:** `home_sections`, `home_features`, `app_settings`, `song_requests`, `track_reports`, `feedback`, `search_misses`, `audit_log`
- **Notifications:** `notifications`, `notification_recipients`, `push_subscriptions`
- Search uses full-text search and `pg_trgm`

## API (`/api/v1`)
- **Auth:** POST `/auth/signup`, `/login`, `/refresh`, `/logout`, `/password/forgot`, `/password/reset`
- **Me:** GET/PATCH/DELETE `/me`; `/me/history`, `/me/likes`, `/me/albums`, `/me/artists`, `/me/playlists`, `/me/notifications`; POST `/me/push-subscriptions`
- **Discovery:** GET `/home`, `/search`, `/genres`, `/genres/{slug}`, `/artists/{id}`, `/albums/{id}`, `/tracks/{id}`, `/tracks/{id}/lyrics`, `/app-config`
- **Playback:** POST `/tracks/{id}/stream` (signed URL), POST `/plays` (batch), POST `/sessions/ping`
- **Playlists:** POST `/playlists`; GET/PATCH/DELETE `/playlists/{id}`; POST/PATCH/DELETE on its tracks
- **Feedback:** POST `/song-requests`, `/tracks/{id}/reports`, `/feedback`
- **Admin, all checked on the server** (`/admin/...`):
  - `dashboard`, `analytics`, `analytics/export.csv`, `activity`
  - `tracks` CRUD and `tracks/bulk` (publish, hide, delete); `artists`, `albums`, `genres` CRUD; `artists/merge`
  - `uploads` (check hash, signed PUT, complete), `jobs`, `jobs/{id}/retry`
  - `users`, `users/{id}`, its history and sessions; block, reset password, message, delete
  - `playlists`, `home-sections`, `home-features`, `notifications`, `requests`, `reports`, `feedback`
  - `roles`, `team`, `invites`, `audit-log`, `settings`, `storage`
- **Ops:** `/health` (never touches the database), `/ready`

## Key decisions
**Neon**
- `DATABASE_URL` is pooled, for the app. `DATABASE_DIRECT_URL` is for Alembic only.
- Verified SSL; prepared statement caches off and unique statement names, because the pooler works per transaction
- 10-second connect timeout, 3 tries with backoff for connecting only. No background polling, so Neon can sleep.
- Separate branches for development and tests. Startup and tests refuse to run if the branch is marked production.

**Storage** (Cloudflare R2 in the plan; Neon Object Storage since 25 December 2026)
- One storage class, configured only through `S3_*`. Private buckets, signed GET and PUT, CORS with Range support.
- Development and tests use their own test bucket. Tests write under a `test/` prefix and clean up only that prefix.
- Keys: `tracks/{track_id}/128.m4a`, `covers/{album_id}/{size}.webp`, `uploads/{upload_id}`

**Audio and storage**
- AAC 128k by default. `AUDIO_ENABLE_256K` and `AUDIO_KEEP_ORIGINALS` are off. Without originals, 256k later means uploading again.
- The original is deleted only after the output is confirmed. Exact duplicates are found by SHA-256.
- Warn at 80%, block at 9.5 GB. Track deletion queues file deletion in the same transaction. A command lists orphans.
- Bulk upload in the admin and a repeatable `import-folder` command use the same pipeline.

**No Docker on this PC**
- API and FFmpeg run directly on Windows. GitHub Actions builds and tests the Docker images.
- Redis and ARQ are removed. Song state and rate limits are in PostgreSQL, and an upload starts its own processing.

**Security**
- 10-minute access token in memory; rotating refresh token in an httpOnly cookie, with reuse detection
- Roles are listener, viewer, editor and owner. The server checks a permission on each admin endpoint, and a test calls every one without it.
- The last owner cannot be removed or demoted. Admin actions go to the audit log.

**Offline:** downloads are stored by track ID, and the service worker answers Range requests. Tracks with downloads turned off cannot be saved.

## Phases
Each ends with the app running, tests passing, proof shown (test output and screenshots next to Stitch's), a commit, and your "continue".
1. **Design base:** theme, fonts, icons, all components on `/dev/ui`, mobile and desktop shells, layouts for you to approve
2. **Backend base:** Neon, R2 test bucket, `repositories` → `services`, Redis removal, GitHub Actions
3. **Accounts:** sign up, log in, reset, profile, roles, invites
4. **Catalog and upload:** songs, artists, albums, genres, upload, bulk upload, folder import, storage limits, demo seed
5. **Listening:** home, search, library, playlist, album, artist, genre, Now Playing, queue, lyrics, streaming, history
6. **Admin:** dashboard, users, analytics, home manager, official playlists, requests, settings
7. **PWA:** install, downloads, offline sync, update prompt, notifications
8. **Release:** accessibility, speed, security review, end-to-end tests, Docker images in Actions, deployment guide

## Conflicts found
- **Storage:** Stitch shows 100 GB; your limit is 9.5 GB. The real limit is shown.
- **Quality claims:** Stitch mentions "Lossless" and "Hi-Res". We store 128k, so those words are left out.
- **Billing and revenue:** mentioned in Roles, but there are no payments. Left out.
- **Real artists and songs:** Home and Requests show some (Bonobo, The Weeknd). Demo data uses fictional names and our own artwork.
- **Song requests:** listeners had no screen to send one. Profile, the song menu and an empty search now open a small form.
- **Languages:** Plus Jakarta Sans has no Indian scripts. Noto Sans stays as the fallback for those characters only.
- **Live activity:** constant updates would keep Neon awake. It refreshes when opened and every minute while visible.
- Differences between Stitch screens are listed in `DESIGN.md`.

## Risks
- **Smart App Control** blocks mypy here, and may block FFmpeg. mypy then runs only in GitHub Actions; if FFmpeg is blocked, so does audio processing.
- **iPhone:** background playback can stop between songs when locked, Safari may delete downloads, and push works only after installing the app.
- **Neon and R2 free limits:** passing Neon's compute or transfer limit pauses the database; extra R2 use is billed.
