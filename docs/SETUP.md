# Set up Neon and Cloudflare R2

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

## 3. Cloudflare R2 (audio and artwork)
Do this twice: for `lowtide-test`, and for `lowtide-production`.

**Bucket**
1. In the Cloudflare dashboard open **R2 object storage**. The first time, Cloudflare asks you to activate R2 and add a
   payment method, even for the free 10 GB.
2. Select **Create bucket**. Enter the name, and choose **Asia-Pacific** as the location. It is a wish, not a promise, and
   counts only the first time a name is used. Leave public access off.

**CORS**, so the browser may upload and play
1. Open the bucket, then **Settings**, then **CORS Policy**, then **Add CORS policy**.
2. On the **JSON** tab paste this and select **Save**:

       [
         {
           "AllowedOrigins": ["http://localhost:5173"],
           "AllowedMethods": ["GET", "HEAD", "PUT"],
           "AllowedHeaders": ["Range", "Content-Type"],
           "ExposeHeaders": ["Accept-Ranges", "Content-Length", "Content-Range", "ETag"],
           "MaxAgeSeconds": 3600
         }
       ]

   `uv run python -m app.cli cors` prints the same policy for the addresses in your `.env`.
   For the production bucket, localhost is only needed while you upload from your own computer. At the first deployment, replace
   it with the real address.

**Clean-up rule**, recommended
1. In the same **Settings**, under **Object lifecycle rules**, add a rule that deletes objects with the prefix `uploads/`
   after 2 days. The app removes these files itself; the rule catches what an interrupted upload leaves behind.

**Key**
1. Go back to **R2 object storage**. Under **Account Details**, next to **API Tokens**, select **Manage**.
2. Select **Create Account API token**, permission **Object Read & Write**, and limit it to this one bucket.
3. Copy the values immediately. The secret is shown only once.

| Line | Value |
|---|---|
| `S3_ENDPOINT_URL` | `https://ACCOUNT_ID.r2.cloudflarestorage.com`, shown with the token |
| `S3_BUCKET` | `lowtide-test` or `lowtide-production` |
| `S3_ACCESS_KEY` | Access Key ID |
| `S3_SECRET_KEY` | Secret Access Key |

The values of `lowtide-test` go into `.env`, those of `lowtide-production` into `.env.production`. `S3_REGION` stays `auto`.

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
