# Plan: music streaming PWA

Approved on 2026-12-23. Later choices are recorded in `DECISIONS.md`.

## Needed from the project owner
- **App name:** the brief still says `[APP NAME]`. I'll use the working name "Lowtide" unless you give me another.
- **Docker Desktop:** Docker and WSL are not installed on this PC. Phase 1 can't be verified without them. Please install both before I start.
- **Storage:** approve replacing MinIO with SeaweedFS (reason below).

## Changes from the brief
- **MinIO → SeaweedFS.** The MinIO repo is archived and no longer ships images. SeaweedFS is active, Apache-2.0, and documents signed URLs, CORS and Range. The code only uses the S3 API, so production can use any provider.
- **TypeScript 5.9, not 7.** `openapi-typescript` requires 5.x and `typescript-eslint` requires below 6.1.
- **ARQ stays, with a caveat.** It is in maintenance-only mode and requires redis-py below 6. Jobs sit behind a small interface so it can be swapped.
- **`@dnd-kit/core` 6**, because its successor `@dnd-kit/react` is still 0.x.
- Otherwise latest stable: React 19, Vite 8, Tailwind 4, React Router 8, Zod 4, FastAPI, SQLAlchemy 2.1.

## Architecture
- Compose services: `web`, `api`, `worker`, `postgres`, `redis`, `storage`, `mailpit` (catches reset emails locally).
- `web` serves the PWA and proxies `/api`, so the browser sees one origin and the refresh cookie can be `SameSite=Strict`.
- Audio goes straight from storage to the browser through signed URLs. The API never proxies playback.
- FFmpeg runs only in containers, so you don't need it on Windows.
- Backend layers: routers → services → repositories → models. API types are generated from OpenAPI, and CI fails if they are stale.

## Database schema
UUID keys and timestamps throughout. Foreign keys are indexed.
- `users`: email (unique, case-insensitive), password_hash, display_name, avatar_key, role, is_active
- `refresh_tokens`: user_id, family_id, token_hash (unique), expires_at, used_at, revoked_at
- `artists`: name, slug (unique), bio, image_key
- `albums`: artist_id, title, slug, type, release_date, cover_key, cover_colors, published_at
- `tracks`: album_id, title, disc_no, track_no, duration_ms, peaks, lyrics_lrc, explicit, play_count, status, error, attempts, published_at; unique (album, disc, track number)
- `track_artists`: track_id, artist_id, role, position
- `track_files`: track_id, kind (original, aac_128, aac_256), storage_key, bytes, checksum; unique (track, kind)
- `genres`: name, slug (unique), color
- `playlists`: owner_id, title, description, cover_key, is_public, version
- `playlist_tracks`: playlist_id, track_id, position (fractional key, so a reorder updates one row), added_at
- `liked_tracks`, `saved_albums`, `followed_artists`: composite primary keys plus created_at
- `play_events`: user_id, track_id, client_event_id (unique per user), played_ms, source, played_at
- Two additions: `track_genres`, needed for genre overlap, and `track_similarities`, rebuilt nightly from plays.
- Search uses generated `tsvector` columns with GIN indexes, plus trigram indexes on names and titles.
- Password reset tokens live hashed in Redis: single use, 30-minute expiry.

## API (`/api/v1`)
- **Auth:** POST `/auth/signup`, `/login`, `/refresh`, `/logout`, `/password/forgot`, `/password/reset`
- **Me:** GET/PATCH `/me`; POST `/me/avatar`; GET `/me/history`
- **Library:** GET `/me/likes`, `/me/albums`, `/me/artists`, `/me/playlists`; PUT/DELETE on each item except playlists
- **Discovery:** GET `/home`, `/search?q=&type=`, `/genres`, `/genres/{slug}`
- **Catalog:** GET `/artists/{id}`, `/albums/{id}`, `/tracks/{id}`, `/tracks/{id}/lyrics`
- **Playback:** POST `/tracks/{id}/stream?quality=` returns a signed URL and expiry; POST `/plays` accepts a batch
- **Playlists:** POST `/playlists`; GET/PATCH/DELETE `/playlists/{id}`; POST `/{id}/tracks`; PATCH/DELETE `/{id}/tracks/{itemId}`
- **Admin:** CRUD for artists, albums, tracks, genres; POST `/admin/uploads`; GET `/admin/jobs`; POST `/admin/jobs/{id}/retry`; POST `/admin/tracks/{id}/publish`; GET `/admin/stats`
- **Ops, outside `/api/v1`:** `/health`, `/ready`
- Lists use cursors. Errors use one `problem+json` shape with a code and request ID.

## Key behaviours
- **Sessions:** 10-minute access token in memory. Refresh tokens rotate, and reuse revokes the whole family. Tabs share a lock so they don't trigger false reuse. A replay within 10 seconds is refused without revoking.
- **Uploads:** streamed to storage in chunks, 200 MB limit, file signature checked first, then `ffprobe` in the worker. Output keys are deterministic, so retries overwrite safely.
- **Loudness:** two-pass normalization to -14 LUFS.
- **Plays:** the server checks the 30-second or half-track rule and rejects duplicates and implausibly close repeats.
- **Player:** one audio element in an engine class. The next track is fetched as a blob near the end of the current one, which should also help iOS. That is skipped in data-saver mode.
- **Expired URLs:** on a media error, get a new URL, seek back and resume, with limited retries.
- **Downloads:** blobs in IndexedDB keyed by track ID. The service worker serves `/offline/audio/{id}` with proper 206 responses.
- **Offline start:** opens in offline mode with the cached profile instead of redirecting to login.
- **Recommendations:** history, genre overlap and similarities, with trending and new releases for new users.

## Screens
- **Auth:** sign up, log in, forgot password, reset password
- **Listener:** home, search, artist, album, playlist, genre, history, profile and settings
- **Library:** liked songs, albums, artists, playlists, downloads
- **Player:** mini player, desktop bar, full screen, queue, lyrics, sleep timer
- **Admin:** overview, upload and metadata review, jobs, artists, albums, tracks, genres
- **System:** not found, offline, install and update prompts
- Everything except the auth screens needs sign-in. A shared playlist link returns you to the playlist after login.

## Design direction
- Record sleeve and liner notes: warm ink-black dark theme, paper-toned light theme, one vermilion accent, small radii.
- Signature element: the seek bar is the track's real waveform.
- Cover colors are extracted by the worker, then adjusted to meet AA contrast before tinting the player.

## Phases
Each ends with the app running, all checks passing, a commit, a summary, and a wait for "continue".
1. **Foundation:** repos, Compose, database, migrations, CI, health checks, design tokens
2. **Auth:** backend, screens, protected routes, roles
3. **Catalog:** models, admin upload, worker, seed script
4. **Player:** streaming, engine, queue, player views, Media Session
5. **Discovery:** home, search, artist, album and genre pages
6. **Library:** likes, follows, playlists, history, recommendations, lyrics
7. **PWA:** install, downloads, sync, update prompt
8. **Polish:** accessibility, performance, security review, end-to-end tests, production builds, docs

## Risks
- **iOS lock screen:** WebKit bug reports describe installed apps failing to advance tracks while locked. I can reduce this but not guarantee it. It needs a test on a real iPhone, over HTTPS.
- **iOS storage:** Safari can evict data under storage pressure. We request persistent storage, but it may be refused.
- **CI:** I'll write a GitHub Actions workflow, but it only runs once you push to GitHub.

## Sources
- [MinIO repo](https://github.com/minio/minio), [SeaweedFS S3 API](https://github.com/seaweedfs/seaweedfs/wiki/Amazon-S3-API), [ARQ repo](https://github.com/python-arq/arq)
- [WebKit storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/), [WebKit bug 198277](https://bugs.webkit.org/show_bug.cgi?id=198277), [WebKit bug 261858](https://bugs.webkit.org/show_bug.cgi?id=261858)
