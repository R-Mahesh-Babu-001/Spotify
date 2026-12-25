# Lowtide

A music streaming PWA: React frontend, FastAPI backend.
Built in phases; see [PLAN.md](PLAN.md).

## Set up
You need Node 24+, Python 3.14, [uv](https://docs.astral.sh/uv/) and FFmpeg, plus free Neon and Cloudflare accounts.
Follow [docs/SETUP.md](docs/SETUP.md) once.

## Run it
In `backend`:

    uv run python -m uvicorn app.main:create_app --factory --port 8000

In `frontend`:

    npm ci
    npm run dev        # http://localhost:5173

API docs: http://localhost:8000/docs

## Test
- Backend: `uv run pytest`, `uv run ruff check .`, `uv run mypy`
- Frontend: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`
- Whole app in a browser, with the API and `npm run dev` running: `npm run e2e`, `npm run e2e:admin` and `npm run compare` (see the scripts)
- The built app, offline too: `npm run build`, start the API with `WEB_DIR=../frontend/dist`, then `npm run e2e:pwa`

Windows Smart App Control can block mypy. GitHub Actions runs it as well.

## Architecture
- The browser talks to the API through the web app's own address, so the login cookie stays on one site.
- Audio and artwork go directly between the browser and storage, through signed links that expire.
- The API converts uploads with FFmpeg and keeps only metadata and file names in PostgreSQL.

`docker compose up --build` runs everything in containers, at http://localhost:8080. GitHub Actions uses it to test the image.
The image holds the API, FFmpeg and the built web app, which the API serves. To put it on the internet, follow [DEPLOY.md](DEPLOY.md).
