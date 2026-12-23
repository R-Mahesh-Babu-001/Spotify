# Lowtide

A music streaming PWA: React frontend, FastAPI backend, background audio worker.
Built in phases; see [docs/PLAN.md](docs/PLAN.md). Phase 1 (foundation) is in place.

## Run it
You need Docker with Compose 2.24 or newer.

    docker compose up --build

- App: http://localhost:8080 (currently a service status page)
- API docs: http://localhost:8000/docs
- Caught emails: http://localhost:8025

It works without configuration. To change a setting, copy `backend/.env.example` to `backend/.env`.

## Develop
Run the backend in Docker and the frontend with hot reload (Node 24+):

    docker compose up -d --build api worker
    cd frontend
    npm ci
    npm run dev        # http://localhost:5173

To run the backend natively, install [uv](https://docs.astral.sh/uv/) and Python 3.14:

    docker compose up -d postgres redis storage
    cd backend
    uv sync
    uv run --env-file .env.example alembic upgrade head
    uv run --env-file .env.example python -m app.storage.prepare
    uv run --env-file .env.example uvicorn app.main:create_app --factory --reload

Windows Smart App Control can block compiled Python packages such as asyncpg and mypy.
If it does, use the containers instead:

    docker compose up -d --wait postgres redis storage
    docker build --target dev -t lowtide-dev backend
    docker run --rm --network lowtide_default --env-file backend/.env.example -e POSTGRES_HOST=postgres -e REDIS_URL=redis://redis:6379/0 -e S3_ENDPOINT_URL=http://storage:8333 lowtide-dev pytest

## Test
- Backend: `uv run pytest -m "not integration"`, `uv run ruff check .`, `uv run mypy`
- Backend with services running: `uv run --env-file .env.example pytest -m integration`
- Frontend: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`

## Architecture
The `web` container serves the app and proxies the API, so the browser sees one origin. The `api`
and `worker` containers share an image. `setup` applies migrations and prepares storage before they
start. Audio will be read directly from storage through short-lived signed URLs.

Deployment is documented in phase 8.
