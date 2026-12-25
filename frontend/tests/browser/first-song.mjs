/*
 * The first song of an empty app, on real storage: an owner creates a genre, an artist and an album in
 * the upload form, uploads and publishes; a listener plays and seeks; the files are private; deleting
 * removes everything again. Needs an owner: COMPARE_ADMIN_EMAIL, COMPARE_ADMIN_PASSWORD.
 *
 *   npm run e2e:first
 */
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { onlyTestData } from './guard.mjs';

const base = process.env.BASE_URL ?? 'http://localhost:5173';
await onlyTestData();
const { COMPARE_ADMIN_EMAIL: email, COMPARE_ADMIN_PASSWORD: password } = process.env;
const run = Date.now().toString(36);
const names = { song: `First ${run}`, artist: `Artist ${run}`, album: `Album ${run}`, genre: `Genre ${run}` };
const listener = { email: `first-${run}@example.com`, password: 'a-long-test-password', display_name: `Listener ${run}` };
const SECONDS = 40;
const step = (text) => console.log(`ok  ${text}`);
await mkdir('screenshots', { recursive: true });

/** A soft tone made here, so the rights are ours. Other pitches make other files. */
function tone(pitch, seconds = SECONDS) {
  const rate = 22_050;
  const samples = rate * seconds;
  const data = Buffer.alloc(44 + samples * 2);
  data.write('RIFF', 0);
  data.writeUInt32LE(36 + samples * 2, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(rate, 24);
  data.writeUInt32LE(rate * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) {
    const swell = 0.6 + 0.4 * Math.sin((2 * Math.PI * i) / (rate * 4));
    data.writeInt16LE(Math.round(9_000 * swell * Math.sin((2 * Math.PI * pitch * i) / rate)), 44 + i * 2);
  }
  return data;
}

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'msedge' });
const problems = [];
async function open(login) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  context.setDefaultTimeout(30_000);
  const send = (method, path, data, token) =>
    context.request.fetch(`${base}/api/v1/${path}`, {
      method,
      ...(data && { data }),
      headers: { Origin: base, ...(token && { Authorization: `Bearer ${token}` }) },
    });
  const answer = await send('POST', login.display_name ? 'auth/signup' : 'auth/login', login);
  assert.ok(answer.ok(), `login: ${answer.status()}`);
  const { access_token: token, user } = await answer.json();
  const page = await context.newPage();
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  return { page, user, api: (method, path, data) => send(method, path, data, token) };
}
const read = async (answer) => {
  assert.ok(answer.ok(), `${answer.url().split('?')[0]}: ${answer.status()}`);
  return answer.json();
};

const admin = await open({ email, password });
const { page } = admin;
await page.goto(`${base}/admin/songs`);
await page.getByText('Upload your first song').waitFor();
await page.getByRole('link', { name: 'Upload song' }).click();
await page.getByRole('region', { name: 'Audio file' }).locator('input[type=file]')
  .setInputFiles({ name: 'first.wav', mimeType: 'audio/wav', buffer: tone(200 + (Date.now() % 100)) });
const art = await (await browser.newContext({ viewport: { width: 1400, height: 1400 } })).newPage();
await art.setContent('<body style="margin:0;background:linear-gradient(160deg,#12303d,#ff6b00)">');
await page.getByLabel('Choose artwork').setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: await art.screenshot() });
await art.context().close();
await page.getByRole('textbox', { name: 'Song title' }).fill(names.song);
await page.getByRole('combobox', { name: 'Artist', exact: true }).fill(names.artist);
await page.getByText('New artist, added with this song').waitFor();
await page.getByRole('textbox', { name: 'New genre' }).fill(names.genre);
await page.getByRole('button', { name: 'Add', exact: true }).click();
await page.getByText(`${names.genre} is ready to use`).waitFor();
await page.getByRole('combobox', { name: 'Album' }).fill(names.album);
await page.getByText('New album, added with this song').waitFor();
await page.screenshot({ path: 'screenshots/first-1-form.png', fullPage: true });
step('a genre, an artist and an album are made in the form');
await page.getByRole('button', { name: 'Publish song' }).click();
await page.getByText('is published. Listeners can play it now.').waitFor({ timeout: 90_000 });
const song = (await read(await admin.api('GET', 'admin/songs'))).items[0];
assert.equal(song.title, names.song);
step('uploaded straight to storage, converted and published');

const user = await open(listener);
await user.page.addInitScript(() => {
  const Native = window.Audio;
  window.Audio = function Audio() {
    return (window.testAudio = new Native());
  };
});
await user.page.goto(`${base}/`);
await user.page.getByRole('button', { name: 'Play', exact: true }).first().or(user.page.getByRole('button', { name: `Play ${names.song}` })).first().click();
await user.page.waitForFunction(() => !window.testAudio.paused && window.testAudio.currentTime > 1);
await user.page.evaluate(() => (window.testAudio.currentTime = 30));
await user.page.waitForFunction(() => window.testAudio.currentTime > 31 && !window.testAudio.seeking);
await user.page.screenshot({ path: 'screenshots/first-2-listener.png' });
step('a listener plays it and jumps to second 30');

const { url } = await read(await user.api('POST', `songs/${song.id}/stream`));
const part = await fetch(url, { headers: { Range: 'bytes=1000-1999' } });
assert.equal(part.status, 206);
assert.equal((await part.arrayBuffer()).byteLength, 1000);
assert.match(part.headers.get('content-range'), /^bytes 1000-1999\/\d+$/);
step(`storage sends only the part that was asked for (${part.headers.get('content-range')})`);

const open_ = new URL(url);
open_.search = '';
const wrong = new URL(url);
wrong.searchParams.set('X-Amz-Signature', '0'.repeat(64));
const other = new URL(url);
other.pathname = other.pathname.replace('128.m4a', '256.m4a');
for (const [what, address] of [['without a signature', open_], ['with a wrong signature', wrong], ['for another file', other]]) {
  const { status } = await fetch(address);
  assert.ok([400, 401, 403].includes(status), `${what}: ${status}`);
}
const stranger = await fetch(`${base}/api/v1/songs/${song.id}/stream`, { method: 'POST', headers: { Origin: base } });
assert.equal(stranger.status, 401);
assert.equal((await user.api('GET', 'admin/songs')).status(), 403);
assert.equal((await user.api('DELETE', `admin/songs/${song.id}`)).status(), 403);
step('private: no signature, a wrong one, another file, no login and a listener as admin are all refused');

await user.page.evaluate(() => (window.testAudio.currentTime = 5));
await user.page.waitForFunction(() => window.testAudio.currentTime > 26, null, { timeout: 60_000 });
await user.page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
await user.page.waitForTimeout(2_000);
const board = await read(await admin.api('GET', 'admin/dashboard'));
assert.equal(board.songs_played.value, 1);
await page.goto(`${base}/admin`);
await page.getByText('Songs played').first().waitFor();
await page.screenshot({ path: 'screenshots/first-3-dashboard.png', fullPage: true });
step(`the admin area shows 1 play and ${Math.round(board.listening_ms.value / 1000)} seconds`);

await page.goto(`${base}/admin/songs`);
await page.getByRole('checkbox', { name: 'Select all' }).check();
await page.getByRole('region', { name: 'Change several songs' }).getByRole('button', { name: 'Delete' }).click();
await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
await page.getByText('Upload your first song').waitFor();
let gone;
for (let i = 0; i < 20 && gone !== 404; i++) {
  gone = (await fetch(url)).status;
  await page.waitForTimeout(500);
}
assert.equal(gone, 404);
step('deleted: even the link that worked before finds nothing');

for (const kind of ['albums', 'artists', 'genres'])
  for (const { id } of (await read(await admin.api('GET', `admin/catalog/${kind}`))).items)
    assert.ok((await admin.api('DELETE', `admin/catalog/${kind}/${id}`)).ok(), kind);
assert.ok((await admin.api('DELETE', `admin/users/${user.user.id}`)).ok());
await page.goto(`${base}/`);
await page.getByText('Check back soon.').waitFor();
step('album, artist, genre and listener removed. Home is empty again');
await browser.close();
assert.deepEqual(problems.filter((text) => !/40[134]/.test(text)), []);
