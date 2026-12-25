# Mahesh Music

Music streaming PWA. Read `PLAN.md` for scope and phases, `frontend/design/DESIGN.md` for the design, and
`docs/DECISIONS.md` for choices already made. The name is always "Mahesh Music", whatever Stitch shows.
It is written only in `frontend/src/lib/app-name.ts` and `backend/app/core/config.py`; screens use `useAppConfig`, because an owner can change it.
Internal names keep "lowtide" on purpose (`docs/DECISIONS.md`): never rename cookies, storage keys, caches, buckets or databases.

## Design
- The Stitch design is the source of truth. Do not redesign, simplify or "improve" it.
- Compare each screen with `frontend/design/stitch/NAME-mobile.html` and its image before calling it done.
- Accessibility: make the smallest possible fix and list it in `DESIGN.md` with the original and new value.
- Build clean reusable components with values from the Tailwind theme. No hard-coded values in screens.
- One responsive app, not separate mobile and desktop apps.
- `DESIGN.md` values are measured. Never guess one; measure the HTML.

## Frontend (`frontend/`)
- React with Vite, strict TypeScript, Tailwind, PWA. No `any`.
- TanStack Query for server data, Zustand for player state.
- API types come from `lib/api/schema.d.ts`, generated from FastAPI's OpenAPI schema. Never edit it.
- `src/features/<name>`, shared `components/ui`, `components/music`, `hooks`, `lib`; routes in `routes.tsx`.
- Playback goes through `player` in `features/player/player-engine.ts`; only it writes to the player store.
  Read the store with selectors, and read `positionMs` only in small components.
- `features/player/session.ts` saves the queue, `features/tracking` measures listening and app time. Events carry a UUID and
  totals, so sending them again is safe. Update `privacy-page.tsx` whenever something new is recorded or stored.
- Albums, artists, genres, liked songs and history use `CollectionPage`. Changes to a playlist go through `useChangeSongs`.
- Screens get data from the real API: `unwrap(api.GET(...))` inside TanStack Query hooks, mapped in `lib/api/mappers.ts`.
  `lib/api/session.ts` holds the login. The access token stays in memory; never put it in storage.
  Whatever is kept in memory for a person must be cleared with its `onUserChange`.
- Pages inside `RequireLogin` in `routes.tsx` need a login. Below 1024px the shell has bottom navigation and a mini
  player, from 1024px (`desk:`) a sidebar and a player bar.
- `features/admin`: pages use `SubHeader`, `PageBody`, `Loaded` and `usePages`; changes go through `useAction`. `RequireRole` in
  `routes.tsx` and `useCan` hide what a role may not do. Times there use `lib/dates.ts` (India time).
- `features/downloads` keeps songs offline and `src/sw.ts` keeps the app itself. The service worker must never store API
  answers or storage files. Whatever is stored for a user must be deleted at logout; `npm run e2e:pwa` checks both.
- `features/pwa`: installing and updates. An update never interrupts music. `npm run icons:app` makes the icons from `public/icon.svg`
  and the iPhone startup images from the splash screen in `index.html`. Run it when the name or either file changes.
- Icons come from `components/ui/icons.tsx`. Never edit it: add a line to `scripts/icons.mjs` and run `npm run icons`.
- Shared components take props and never fetch.
- The app starts empty. No demo or sample content outside `frontend/tests` and `backend/tests`; every screen has its own empty message.
- When data saved in browsers must be dropped, raise `VERSION` in `lib/old-data.ts`.
- Do not pass position or display classes to a shared component. Wrap it instead.
- Use the `over:`, `row-over:` and `dense:` variants from `styles/index.css`. New colors need a test in `tokens.test.ts`.
- Every screen has loading, empty and error states. Controls are labelled and have a 44px hit area.

## Backend (`backend/`)
- FastAPI, Pydantic, async SQLAlchemy, Alembic migrations, PostgreSQL on Neon.
- Neon Object Storage (S3) for audio and images, one private bucket per branch. Never store files in the database, only object keys.
- Layers: routers, services, models, schemas. No business logic in routers.
- Services raise `AppError` subclasses. All errors use the `Problem` schema; never echo input or internal reasons.
- Endpoints get services, the database and the user from `api/deps.py`. Admin endpoints take `Viewer`, `Editor` or `Owner`.
- Every admin change is written with `audit.record` in the same transaction. A test checks that listeners get 403 from every admin endpoint.
- Listener queries use `is_listenable()`, so drafts and unprocessed songs never leak. Lists use `fetch_page`.
- Files are uploaded with signed links and processed by `SongProcessor` inside the API. There is no Redis and no worker.
- To stop using a file, queue it with `queue_deletions` in the same transaction.
- FFmpeg runs only through `media/ffmpeg.py`, which forces the input format. Call it with `asyncio.to_thread`.
- The app uses the pooled Neon URL, Alembic the direct one. `/health` never queries the database. No polling.
- `app/web.py` serves the built app (`WEB_DIR`), `app/core/protection.py` sets the security headers. A new outside address
  must be added to the policy there, or browsers block it.
- Every new setting goes in `backend/.env.example` with a comment; a test enforces it.

## Safety
- Never print, commit or read real secrets. Do not open `.env` files. Provide `.env.example`; the owner fills in `.env`.
- Never use the production bucket or database for development or tests. Use the Neon branch `test` and its bucket.
- Every admin endpoint checks the role on the server, with a test.
- Only audio we own the rights to. Never fetch music from other services. Demo artists are fictional.

## Working
- One phase at a time. A phase is finished only when it runs, tests pass, and proof has been shown.
  Then commit, summarize, and wait for "continue".
- Docker does not work on this PC. Run the backend with Python; images are built and tested in GitHub Actions.

## Commands
Backend (in `backend/`):
- `uv run ruff check . && uv run ruff format --check . && uv run mypy` (Smart App Control blocks mypy on this PC)
- `uv run pytest` (needs `TEST_DATABASE_URL` and FFmpeg), or `uv run pytest -m "not integration"`
- `uv run python -m uvicorn app.main:create_app --factory --port 8000` (reads `.env`)
- `uv run python -m alembic upgrade head`; new migration: `uv run python -m alembic revision --autogenerate --rev-id 0004 -m "..."`
- `uv run python -m app.cli check | cors | contents | create-owner | backup | restore` ; `uv run python -m app.storage.prepare` limits the bucket to `APP_URL` (setup: `docs/SETUP.md`, production: `DEPLOY.md`)
- `uv run python -m app.export_openapi` after any API change, then `npm run api:types` in `frontend/`
- `.env` holds the test database and bucket, `.env.production` the real ones, used only with `ENV_FILE=.env.production`. Claude uses it only when the owner asks.
- Avoid `uv run --env-file`: it strips quotes from list settings and the app fails to start.

Frontend (in `frontend/`): `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run dev`
- `npm run compare` compares the designed pages with Stitch and checks all pages at four widths; `-- search` runs one. It needs `npm run dev`, the seeded API, and
  `COMPARE_EMAIL` and `COMPARE_PASSWORD` of a listener, `COMPARE_ADMIN_EMAIL` and `COMPARE_ADMIN_PASSWORD` of an owner of the test database.
- `uv run python -m tests.demo --history-for EMAIL [--owner EMAIL]` in `backend` fills the test database for the browser tests. All of them, in `frontend/tests/browser`, stop unless
  the API says `ALLOW_TEST_DATA=true`. `npm run e2e:empty` checks every page without content.
- `npm run e2e:first` uploads, plays and deletes the first song of an empty test app, on real storage. Needs an owner.
- `npm run e2e` walks through the main flows in Edge. Same needs as `compare`; it creates a test account each time.
- `npm run e2e:pwa` tests the built app offline: `npm run build`, API with `WEB_DIR=../frontend/dist`, then set `BASE_URL`.
- `npm run e2e:admin` uploads a song, plays it and finds the play in the admin area. Needs the same owner.
- `npm run screenshots -- login` captures 360, 768, 1280 and 1600px and checks accessibility. Needs `npm run dev`.
  Look at the images in `frontend/screenshots/` too.
