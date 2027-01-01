# One image: the API with FFmpeg, and the built web app, which the API serves.
# Build it from the project folder:   docker build -f backend/Dockerfile -t lowtide .
FROM ghcr.io/astral-sh/uv:0.14.0 AS uv

FROM node:24-trixie-slim AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend .
RUN npm run build

FROM python:3.15-slim-trixie AS base
WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never \
    PATH="/app/.venv/bin:$PATH"
COPY --from=uv /uv /uvx /usr/local/bin/
COPY backend/pyproject.toml backend/uv.lock ./

# Used by CI: adds FFmpeg, PostgreSQL 18's backup tools and the test, lint and type-check tools.
FROM base AS dev
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg ca-certificates postgresql-common \
    && /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y \
    && apt-get install -y --no-install-recommends postgresql-client-18 \
    && rm -rf /var/lib/apt/lists/*
RUN uv sync --locked
COPY backend .

FROM base AS build
RUN uv sync --locked --no-dev

FROM python:3.15-slim-trixie AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 10001 --no-create-home lowtide
WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PATH="/app/.venv/bin:$PATH" WEB_DIR=/app/web
COPY --from=build /app/.venv ./.venv
COPY backend/alembic.ini ./
COPY backend/migrations ./migrations
COPY backend/app ./app
COPY --from=web /web/dist ./web
USER lowtide
EXPOSE 8000
CMD ["uvicorn", "app.main:create_app", "--factory", "--host", "0.0.0.0", "--port", "8000", "--no-access-log"]
