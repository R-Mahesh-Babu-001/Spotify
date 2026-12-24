# Lowtide

Music streaming PWA. Read `docs/PLAN.md` for scope and `docs/DECISIONS.md` for choices already made.
Build one phase at a time; at the end run every check, commit, summarize, and wait for "continue".

## Commands
Backend (in `backend/`):
- `uv run ruff check . && uv run ruff format --check . && uv run mypy`
- `uv run pytest -m "not integration"`; `uv run --env-file .env.example pytest -m integration` needs services
- `uv run python -m app.export_openapi` after any API change, then `npm run api:types` in `frontend/`
- `uv run --env-file .env.example alembic revision --autogenerate -m "..."`

Frontend (in `frontend/`): `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run dev`
- `npm run screenshots -- dev/ui` captures 360, 768, 1280 and 1600px in both themes and checks accessibility.
  Needs `npm run dev`. Look at the images in `frontend/screenshots/` too.

Everything: `docker compose up --build`. The app is on :8080.

## Structure
- `backend/app`: `api/v1` routers → `services` → `repositories` → `models`; Pydantic bodies in `schemas`;
  `core` (config, logging, errors, middleware), `storage` (S3), `worker` (ARQ)
- `frontend/src`: `features/<name>`, shared `components/ui`, `hooks`, `lib`; routes in `routes.tsx`

## Conventions
- No business logic in routers. Services raise `AppError` subclasses; never build error responses by hand.
- All errors use the `Problem` schema. Never echo input or internal reasons to the client.
- Every new setting goes in `backend/.env.example` with a comment; a test enforces it.
- Playback goes through `player` in `features/player/player-engine.ts`; only it writes to the player store.
  Read the store with selectors, and read `positionMs` only in small components such as `PlayerWaveform`.
- Screens get music from `useCatalog()`. In development that is the demo catalog in `src/dev`.
- No `any`. API types come from `lib/api/schema.d.ts`, which is generated: never edit it.
- Style only with tokens from `styles/index.css`. New colors need a contrast test in `tokens.test.ts`.
- Marigold (`accent`) only for the main action, playback progress and the current track; never as text.
- Shared controls are in `components/ui`, music components in `components/music`. They take props and never
  fetch. Show every state of a new one in `src/dev/dev-ui-page.tsx` (`/dev/ui`, development only).
- Use the `over:` (hover), `row-over:` and `dense:` (mouse on desktop) variants from `styles/index.css`.
- Do not pass position or display classes to a shared component. Wrap it instead.
- Every screen has loading, empty and error states. Controls are at least `min-h-touch` and labelled.
- Only audio we own the rights to. Never fetch music from other services.
