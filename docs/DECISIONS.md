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
