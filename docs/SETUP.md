# Set up Neon and Cloudflare R2

About 15 minutes. You fill in one file, `backend/.env`. Never paste its values into a chat, an issue or a commit.
These are your **development** and **test** settings. Production gets its own branch, bucket and keys; see [DEPLOY.md](../DEPLOY.md).

## 1. Create `.env`
In `backend`, run:

    cp .env.example .env

Create the secret that signs logins, and paste it after `AUTH_SECRET=`:

    uv run python -c "import secrets; print(secrets.token_urlsafe(48))"

## 2. Neon (PostgreSQL)
1. Sign in at https://console.neon.tech and select **New project**. Name it `lowtide` and choose the region nearest to you.
2. Open **Branches**. The default branch is for production: leave it alone.
3. Select **New branch**, name it `development`, and create it.
4. Select **New branch** again and name it `test`. The tests erase everything in this one.
5. Select **Connect**, choose the branch `development`, turn **Connection pooling on**, and copy the string into `DATABASE_URL=`.
   Its host contains `-pooler`.
6. In the same window turn **Connection pooling off** and copy the string into `DATABASE_DIRECT_URL=`.
7. Choose the branch `test`, keep pooling **off**, and copy the string into `TEST_DATABASE_URL=`.

Neon pauses after about 5 idle minutes. The first request after that takes a moment longer; the app retries by itself.
Do not point an uptime monitor at `/ready`, because it queries the database and keeps it awake. Use `/health`.

## 3. Cloudflare R2 (audio and artwork)
**Bucket**
1. In the Cloudflare dashboard open **R2 object storage**. The first time, Cloudflare asks you to activate R2 and add a
   payment method, even for the free 10 GB.
2. Select **Create bucket** and name it `lowtide-test`. Leave public access off.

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
   The production bucket needs your real domain instead of localhost.

**Clean-up rule**, recommended
1. In the same **Settings**, under **Object lifecycle rules**, add a rule that deletes objects with the prefix `uploads/`
   after 2 days. The app removes these files itself; the rule catches what an interrupted upload leaves behind.

**Key**
1. Go back to **R2 object storage**. Under **Account Details**, next to **API Tokens**, select **Manage**.
2. Select **Create Account API token**, permission **Object Read & Write**, and limit it to the bucket `lowtide-test`.
3. Copy the values immediately. The secret is shown only once.

| `.env` | Value |
|---|---|
| `S3_ENDPOINT_URL` | `https://ACCOUNT_ID.r2.cloudflarestorage.com`, shown with the token |
| `S3_BUCKET` | `lowtide-test` |
| `S3_ACCESS_KEY` | Access Key ID |
| `S3_SECRET_KEY` | Secret Access Key |

`S3_REGION` stays `auto`. If you gave the bucket a jurisdiction, use its endpoint, such as `...eu.r2.cloudflarestorage.com`.

## 4. FFmpeg
Install it with `winget install Gyan.FFmpeg` and open a **new** terminal, so that Windows finds it.
If it is still not found, put the full paths in `FFMPEG_PATH` and `FFPROBE_PATH`.

## 5. Check, migrate, seed
In `backend`:

    uv sync
    uv run python -m app.cli check              # every line should say ok
    uv run python -m alembic upgrade head       # create the tables
    uv run python -m app.cli create-owner       # asks for email, name and password
    uv run python -m app.cli seed               # 24 demo songs, a few minutes

Seeding again is safe: it skips songs that exist. To also fill "Recently played" for your account, add
`--history-for you@example.com`.

The admin area is at `/admin`, or under Profile. Invite the rest of the team there, in More > Admins & Roles.

Start the API:

    uv run python -m uvicorn app.main:create_app --factory --port 8000

Run the tests:

    uv run pytest                               # needs TEST_DATABASE_URL and FFmpeg
    uv run pytest -m "not integration"          # needs neither

The tests use a storage server in memory and never touch your bucket. They stop if `TEST_DATABASE_URL` is the
development database, or contains tables that the tests did not create.

## If a check fails
- **DATABASE_URL could not connect:** copy the string again, including the password, and check the branch.
- **CORS may not upload:** the address in `APP_URL` must match `AllowedOrigins` exactly, without a final `/`.
- **Signed upload HTTP 403:** the key belongs to another bucket or is read-only, or the secret was cut off.

## Password reset emails
With `SMTP_HOST` empty, reset links and team invitations are written to the API's log. Production refuses to start without SMTP.
