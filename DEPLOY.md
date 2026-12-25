# Deploy Mahesh Music

Nothing is deployed yet. These steps put Mahesh Music on the internet for the first time, then explain updates, backups and
going back. They were written from the services' documentation and **have not been tried on real accounts**.

| Part | Where | Why |
|---|---|---|
| Web app and API, one Docker image | [Render](https://render.com), Singapore | One address for both, so login cookies also work on iPhone |
| Database | Neon, branch `production` | Pauses when nobody uses it |
| Audio and artwork | Neon Object Storage, a private bucket | The same account as the database. Downloads count towards your plan |
| Email | Any SMTP service | Password resets and team invitations |

Render's web service, a domain and possibly email cost money. Check current prices before you start. Another host works
too, if it runs a Docker image, ends HTTPS and can run a command before each release.

**Never paste a password or key into a chat, an issue or a commit.** They go only into Render's dashboard.

## 1. Put the code on GitHub and let it be tested
1. Create a **private** repository on GitHub, without a README.
2. In the project folder: `git remote add origin ADDRESS`, then `git push -u origin main`.
3. Open **Actions** and wait until every job of **CI** is green. This is the first time that the Docker image and mypy
   run at all, because neither works on the development PC. If a job fails, stop here and fix it first.
4. Recommended: in **Settings > Branches**, require these checks before anything reaches `main`.

## 2. Neon
1. Use the default branch for production. `test` stays separate.
2. Copy two strings: with **Connection pooling on** for `DATABASE_URL`, and **off** for `DATABASE_DIRECT_URL`.
3. In the project's settings, look at how far back Neon can restore. Set it as high as your plan allows.

## 3. Storage
The bucket `lowtide-production` and its key exist: see [docs/SETUP.md](docs/SETUP.md). When you know the final address, put it in
`APP_URL` in `backend/.env.production` and run this once in `backend`, so that only your website may use the bucket:

    $env:ENV_FILE = ".env.production"
    uv run python -m app.storage.prepare

## 4. Email
Create an SMTP account for your domain, and add the DNS records that the service asks for (SPF and DKIM), or messages land in spam.
The app refuses to start in production without `SMTP_HOST`.

## 5. Render
1. Select **New > Blueprint** and connect the repository. Render reads `render.yaml`.
2. Fill in what it asks for:

| Setting | Value |
|---|---|
| `APP_URL` | The final address, such as `https://music.example.com`. No `/` at the end |
| `DATABASE_URL`, `DATABASE_DIRECT_URL` | From step 2 |
| `S3_ENDPOINT_URL`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | From `backend/.env.production` |
| `SMTP_HOST`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM` | From step 4 |

   `AUTH_SECRET` is made by Render. `STORAGE_LIMIT_GB` is 3.5 in `render.yaml`: uploads stop there. Look up what your Neon
   plan includes before you raise it. Everything else has a safe default; `backend/.env.example` explains each one.
3. **Selecting Apply deploys the app.** Render builds the image, runs the migrations, then starts it.
4. In the service's **Settings > Custom Domains**, add your domain and the DNS record that Render shows.
   Without a domain, use the `onrender.com` address in `APP_URL` and in the CORS policy.
5. In the service's **Shell**, run:

       python -m app.cli check           # every line should say ok
       python -m app.cli create-owner    # asks for email, name and password

   If you made your owner account during setup, skip `create-owner`: there can be only one first owner.

## 6. Check it, before you tell anybody
- [ ] `https://YOUR-ADDRESS/health` answers, and `http://` changes to `https://`.
- [ ] As the owner, upload a song, publish it, and play it on another device. Jump to the middle of it.
- [ ] Ask for a password reset. The email arrives, and its link works.
- [ ] **On a real iPhone, in Safari:** log in, close Safari, open it again. You are still logged in.
- [ ] iPhone: Share > Add to Home Screen. Open it, log in, play a song, lock the phone. Sound and controls keep working.
- [ ] iPhone and Android: download a song, turn on airplane mode, open the app, play the song.
- [ ] Rate limits see visitors, not Render: enter a wrong password until you are told to wait. On a phone with mobile data,
      logging in must still work. Then repeat the wrong password on the PC, in Git Bash, with
      `curl -X POST https://YOUR-ADDRESS/api/v1/auth/login -H "Content-Type: application/json" -H "CF-Connecting-IP: 1.2.3.4" -d '{"email":"x@example.com","password":"wrong"}'`.
      It must still be refused with 429 or an error of the web host. If not, tell your developer: `CLIENT_IP_HEADER` is wrong
      for this host.
- [ ] While a long song is being converted, watch the memory in Render's **Metrics**. If it is near 512 MB, choose a larger plan.
- [ ] Point an uptime monitor at `/health`. Not at `/ready`: that wakes the database each time.

## Updates
Push to `main`. When CI is green, Render builds, migrates and switches over. Listeners get "A new version of the app is
ready", and never while music plays.

Migrations run while the old version still works. So a migration may add things, but should remove or rename them only
one release later, when nothing uses them any more.

## Go back
In Render, open **Deploys**, choose the last good one and select **Rollback**. The database stays as it is. If data was
damaged, restore it as below.

## Backups
Neon can go back in time by itself, within the limit of your plan. Also keep your own copies, elsewhere:

1. Once, install PostgreSQL's tools on your PC, version 18 or whatever version your Neon project has. If they are not on
   PATH, set `PG_DUMP_PATH` and `PG_RESTORE_PATH`.
2. In a terminal in `backend`, set the production address only for this window, and make the backup:

       $env:DATABASE_DIRECT_URL = Read-Host "Production address, pooling off"
       uv run python -m app.cli backup --to D:\mahesh-music-backups
       Remove-Item Env:DATABASE_DIRECT_URL

Do it every week, and before each update with a migration. The file holds names, email addresses and listening history:
keep it encrypted, and don't share it. Logins, reset links and rate limits are left out on purpose.

**Songs and artwork are not in this backup.** Keep your original audio files. The storage has no undelete.

### Restore
Practise this once, before you need it.

1. In Neon create a new, empty database, for example `restored`. The command refuses one that already has tables.
2. Run:

       $env:RESTORE_DATABASE_URL = Read-Host "Address of the EMPTY database, pooling off"
       uv run python -m app.cli restore D:\mahesh-music-backups\FILE.dump
       Remove-Item Env:RESTORE_DATABASE_URL

3. Put the addresses of the new database into `DATABASE_URL` and `DATABASE_DIRECT_URL` in Render, and save.
4. Everybody has to log in again. Songs that were deleted after the backup are listed, but their files are gone.

## If a key leaks
- **Storage key:** create a new one with `neon credentials create` (see docs/SETUP.md), change it in Render, then delete the old one in Neon.
- **Database password:** reset it in Neon, then change both addresses in Render.
- **`AUTH_SECRET`:** put a new random value in Render. Access tokens stop working at once and are renewed by themselves.

## Limits on iPhone
- Downloads belong to the browser or the installed app, not to both. Safari may delete the data of a site that is not
  installed and not used for a week. Installing the app helps, but iOS can still delete data when space runs out.
- The volume is set with the buttons of the phone. Web apps can't change it.
- iOS may stop an app in the background that is silent, so a paused song may need the app to be opened again.
