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
- **Demo catalog:** `npm run dev` opens the listener app on a fictional library with music generated in the
  browser (`src/dev/demo-*.ts`). Production builds leave it out and still open the status page.
- **One seam for the backend:** screens read music only through the `Catalog` interface in `lib/catalog.ts`.
  The API client will implement it, and `src/dev/demo-app.tsx` shows how it is connected.
- **Cover tint** is mixed into the theme's surface at a fixed strength, so text contrast does not depend on the cover.
- **Artist pages** do not exist yet, so "Go to artist" searches for the artist.
- **Not built yet:** saving the queue across a refresh, preloading, sleep timer, quality, downloads, adding to
  playlists. They are left out of the interface instead of being shown as dead buttons.
