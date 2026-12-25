# Set up Neon: database and file storage

**This is done** for the project `Musicly` in Singapore, on 25 December 2026. Keep this page to repeat it elsewhere.

You type every value yourself, into two files in `backend` that Git ignores. Never paste them into a chat, an issue or a commit.

| File | Database | Bucket | Used by |
|---|---|---|---|
| `.env` | Neon, branch `test` | `lowtide-test` | Everything, unless you say otherwise |
| `.env.production` | Neon, branch `production` | `lowtide-production` | Only commands with `ENV_FILE=.env.production` |

## 1. Create the files
In `backend`, in PowerShell:

    Copy-Item .env.example .env
    Copy-Item .env.example .env.production
    git check-ignore .env .env.production      # must print both names

Create a secret for logins, **once for each file**, and put it after `AUTH_SECRET=`:

    uv run python -c "import secrets; print(secrets.token_urlsafe(48))"

In `.env` only, change `ALLOW_TEST_DATA` to `true`. The app refuses this with a bucket that has no "test" in its name.

## 2. Neon (PostgreSQL)
1. Sign in at https://console.neon.tech and create a project named `lowtide`. Choose the region **AWS Asia Pacific
   (Singapore)**: Neon has none in India, and a region cannot be changed later.
2. Open **Branches**. The default branch, `production`, is for real data.
3. Select **New branch**. Name it `test`, with `production` as its parent, and turn **"Automatically delete branch after" off**.
   Otherwise Neon deletes it after a day. Do this before there are real songs: a branch starts as a copy of its parent.
4. Select **Connect**, choose the branch and copy its connection strings:

| Branch | Connection pooling | File | Line |
|---|---|---|---|
| `test` | on (the host contains `-pooler`) | `.env` | `DATABASE_URL=` |
| `test` | off | `.env` | `DATABASE_DIRECT_URL=` |
| `production` | on | `.env.production` | `DATABASE_URL=` |
| `production` | off | `.env.production` | `DATABASE_DIRECT_URL=` |

5. The automated tests erase their database, so they need their own. On the branch `test`, open **Roles & Databases**, add a
   database named `pytest`, and copy its string, pooling off, into `TEST_DATABASE_URL=` in `.env`. Leave it empty in `.env.production`.

Neon pauses after about 5 idle minutes. The first request after that takes a moment longer; the app retries by itself.
Do not point an uptime monitor at `/ready`, because it queries the database and keeps it awake. Use `/health`.

## 3. Neon Object Storage (audio and artwork)
Storage belongs to a branch, like the database. A key of `test` cannot open `production`, but a key of `production` also
opens its child branches. Create `test` before `production` has files, or it starts with a copy of them.

    npm i -g neon@latest
    neon login
    neon buckets create lowtide-test --project-id PROJECT --branch test
    neon buckets create lowtide-production --project-id PROJECT --branch production
    neon credentials create --project-id PROJECT --branch test --name lowtide-app --scope storage:read --scope storage:write
    neon credentials create --project-id PROJECT --branch production --name lowtide-app --scope storage:read --scope storage:write

Buckets are private unless you ask for something else: leave it that way. The last two commands show secrets, so run them
only in your own terminal.

| Line | Value |
|---|---|
| `S3_ENDPOINT_URL`, `S3_REGION` | `AWS_ENDPOINT_URL_S3` and `AWS_REGION` from `neon env pull`, for that branch |
| `S3_BUCKET` | `lowtide-test` or `lowtide-production` |
| `S3_ACCESS_KEY` | `token_id` |
| `S3_SECRET_KEY` | `s3_secret_access_key` |

**Which websites may use the bucket.** Neon lets every website in at first. This allows only `APP_URL` and `CORS_ORIGINS`:

    uv run python -m app.storage.prepare

Run it for each settings file, and again when the address of the app changes.

**Space.** `STORAGE_LIMIT_GB` stops uploads before the storage is full. Look up the limits of your plan at
https://neon.com/pricing. Storage and downloads of all branches count together.
Neon does not carry out rules that delete old files. An upload that was broken off can leave a file under `uploads/`.

Any other S3 storage, such as Cloudflare R2, works too: only these lines change.

## 4. FFmpeg
Install it with `winget install Gyan.FFmpeg` and open a **new** terminal, so that Windows finds it.
If it is still not found, put the full paths in `FFMPEG_PATH` and `FFPROBE_PATH`.

## 5. Check and create the tables
In `backend`, first for the test settings:

    uv sync
    uv run python -m app.cli check              # every line should say ok
    uv run python -m alembic upgrade head       # create the tables
    uv run python -m app.cli contents           # count the rows and files: all 0, except 4 home_sections

Then for production, in a **separate** PowerShell window that you close afterwards:

    $env:ENV_FILE = ".env.production"
    uv run python -m app.cli check
    uv run python -m alembic upgrade head
    uv run python -m app.cli create-owner       # asks for email, name and password
    uv run python -m app.cli contents           # 1 user, no songs, no files

Every `app.cli` command starts by saying which file and bucket it uses.

## 6. Start the app
In `backend`, and in a second window in `frontend`:

    uv run python -m uvicorn app.main:create_app --factory --port 8000
    npm run dev

Open http://localhost:5173. The admin area is at `/admin`, or under Profile. With `$env:ENV_FILE = ".env.production"` set first
in the `backend` window, you work with the real database and bucket.

## 7. Tests

    uv run pytest                               # needs TEST_DATABASE_URL and FFmpeg
    uv run pytest -m "not integration"          # needs neither

They use a storage server in memory and never touch your bucket. They stop if `TEST_DATABASE_URL` is the database of the
app, or contains tables that the tests did not create. The browser tests in `frontend/tests/browser` need
`ALLOW_TEST_DATA=true`; `uv run python -m tests.demo` fills the test database for them.

## If a check fails
- **DATABASE_URL could not connect:** copy the string again, including the password, and check the branch.
- **CORS may not upload:** the address in `APP_URL` must match `AllowedOrigins` exactly, without a final `/`.
- **Signed upload HTTP 403:** the key belongs to another bucket or is read-only, or the secret was cut off.

## Password reset emails
With `SMTP_HOST` empty, reset links and team invitations are written to the API's log. Production refuses to start without SMTP.
