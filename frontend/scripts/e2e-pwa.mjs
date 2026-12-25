/*
 * Tests the built app: installing, offline songs, updates and logging out. Needs a seeded API that
 * serves `dist` (WEB_DIR=../frontend/dist), never production:   npm run e2e:pwa
 */
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { chromium } from '@playwright/test';

const target = new URL(process.env.BASE_URL ?? 'http://localhost:8000');
if (!['localhost', '127.0.0.1'].includes(target.hostname)) throw new Error('Only for a local app.');
const account = { email: `pwa-${Date.now()}@example.com`, password: 'a-long-test-password' };
const step = (text) => console.log(`ok  ${text}`);

/* Between the browser and the API, so that the server can disappear or have a new version. */
let version = '';
let down = false;
const proxy = createServer((incoming, answer) => {
  if (down) {
    incoming.socket.destroy();
    return;
  }
  const isWorker = incoming.url === '/sw.js';
  const headers = { ...incoming.headers, host: target.host };
  if (isWorker) for (const name of ['accept-encoding', 'if-none-match']) delete headers[name];
  const onward = request(new URL(incoming.url, target), { method: incoming.method, headers }, (reply) => {
    if (isWorker) for (const name of ['content-length', 'etag']) delete reply.headers[name];
    answer.writeHead(reply.statusCode, reply.headers);
    if (isWorker) reply.on('end', () => answer.end(version)).pipe(answer, { end: false });
    else reply.pipe(answer);
  });
  onward.on('error', () => incoming.socket.destroy());
  incoming.pipe(onward);
}).listen(4180, '127.0.0.1');
const base = 'http://127.0.0.1:4180'.replace('127.0.0.1', 'localhost');

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'msedge' });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });
context.setDefaultTimeout(12_000);
const page = await context.newPage();
const problems = [];
page.on('pageerror', (error) => problems.push(String(error)));
page.on('console', (message) => {
  // Failed requests are expected while the server is gone. Anything about the policy is not.
  if (message.type() === 'error' && !/Failed to load resource|ERR_/.test(message.text())) problems.push(message.text());
});
await page.addInitScript(() => {
  const Native = window.Audio;
  window.Audio = function Audio() {
    return (window.testAudio = new Native());
  };
});
const button = (name) => page.getByRole('button', { name, exact: true });
const notice = page.getByText(/You’re offline\.|isn’t answering\./);
const playing = () => page.waitForFunction(() => !window.testAudio.paused && window.testAudio.currentTime > 0.2);
const goOffline = async (value) => {
  down = value;
  await context.setOffline(value);
};

async function installing() {
  await page.goto(`${base}/signup`);
  await page.getByRole('textbox', { name: 'Name' }).fill('Offline Listener');
  await page.getByLabel('Email').fill(account.email);
  await page.getByLabel('Password', { exact: true }).fill(account.password);
  await button('Sign up').click();
  await page.getByRole('heading', { name: 'Made for you' }).waitFor();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const devtools = await context.newCDPSession(page);
  const { installabilityErrors } = await devtools.send('Page.getInstallabilityErrors');
  // Private windows, which tests use, can never install apps.
  assert.deepEqual(installabilityErrors.map(({ errorId }) => errorId).filter((id) => id !== 'in-incognito'), []);
  const manifest = await (await page.request.get(`${base}/manifest.webmanifest`)).json();
  for (const { src, sizes } of [...manifest.icons, ...manifest.screenshots]) {
    const real = await page.evaluate(async (address) => {
      const image = await createImageBitmap(await (await fetch(address)).blob());
      return `${image.width}x${image.height}`;
    }, src);
    assert.equal(real, sizes, src);
  }
  await page.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    event.prompt = () => {
      window.asked = true;
      return Promise.resolve({ outcome: 'accepted' });
    };
    window.dispatchEvent(event);
  });
  await button('Install').click();
  assert.equal(await page.evaluate(() => window.asked), true);
  step('the browser accepts the app as installable, every icon has its size, and the install button works');
}

async function saving() {
  await page.getByRole('region', { name: 'Made for you' }).getByRole('link').nth(1).click();
  await page.waitForURL(/\/playlist/);
  const title = await page.getByRole('heading', { level: 1 }).textContent();
  await button(`Download ${title}`).click();
  await button(`Remove downloads of ${title}`).waitFor({ timeout: 30_000 });
  await page.goto(`${base}/downloads`);
  const songs = page.getByRole('list', { name: 'Downloaded songs' }).getByRole('listitem');
  await songs.first().waitFor();
  const saved = await songs.count();
  assert.ok(saved >= 3);
  step(`download a playlist with ${saved} songs`);
  return { songs, saved };
}

async function offline({ songs, saved }) {
  await goOffline(true);
  await page.goto(`${base}/library`);
  // Browsers in tests do not always tell the page that the network is gone.
  await notice.waitFor();
  assert.equal(new URL(page.url()).pathname, '/downloads');
  assert.equal(await songs.count(), saved);
  await songs.first().getByRole('button', { name: /Play/ }).click();
  await playing();
  await page.evaluate(() => {
    window.testAudio.currentTime = 20;
  });
  await page.waitForFunction(() => window.testAudio.currentTime > 20.2 && !window.testAudio.paused);
  assert.match(await page.evaluate(() => window.testAudio.src), /^blob:/);
  await page.getByRole('link', { name: /Open player/ }).click();
  await button('Next').click();
  await playing();
  const covers = await page.locator('main img').evaluateAll((all) => all.map((image) => image.naturalWidth));
  assert.ok(covers.length > 0 && covers.every((width) => width > 0));
  await page.screenshot({ path: 'screenshots/proof-offline-player.png' });
  step('without internet the app opens, and downloads play, seek and skip, with their covers');

  await goOffline(false);
  if (await button('Try again').isVisible()) await button('Try again').click();
  await notice.waitFor({ state: 'hidden' });
  await playing();
  await page.goto(`${base}/library`);
  await page.getByRole('heading', { name: 'Your Library' }).waitFor();
  step('back online it logs in again by itself, and the music never stopped');
}

async function removing({ songs, saved }) {
  await page.goto(`${base}/downloads`);
  await page.screenshot({ path: 'screenshots/proof-downloads.png' });
  await songs.first().getByRole('button', { name: /^More options/ }).click();
  await page.getByRole('menuitem', { name: 'Remove download' }).click();
  await page.waitForFunction((n) => document.querySelectorAll('[aria-label="Downloaded songs"] > li').length === n, saved - 1);
  await button('Undo').click();
  await page.waitForFunction((n) => document.querySelectorAll('[aria-label="Downloaded songs"] > li').length === n, saved);
  step('remove a download, and undo');
}

async function caches() {
  const kept = await page.evaluate(async () => {
    const names = await window.caches.keys();
    const all = await Promise.all(names.map(async (name) => (await window.caches.open(name)).keys()));
    return all.flat().map(({ url }) => url);
  });
  assert.ok(kept.length > 30);
  assert.deepEqual(kept.filter((url) => !url.startsWith(base) || /\/(api|ready|health)/.test(url)), []);
  step(`the service worker kept ${kept.length} files of the app, and no answer of the API or file from storage`);
}

async function updating({ songs }) {
  await songs.first().getByRole('button', { name: /Play/ }).click();
  await playing();
  version = '\n// A new version.';
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
  await page.waitForFunction(async () => Boolean((await navigator.serviceWorker.getRegistration()).waiting));
  await page.waitForTimeout(500);
  assert.equal(await button('Update').count(), 0);
  await button('Pause').first().click();
  await page.getByText('A new version of the app is ready.').waitFor();
  await page.screenshot({ path: 'screenshots/proof-update.png' });
  await Promise.all([page.waitForEvent('load'), button('Update').click()]);
  assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).waiting), null);
  step('an update waits until the music stops, and is installed when asked');
}

async function leaving() {
  await page.goto(`${base}/profile`);
  await button('Log out').click();
  await page.waitForURL(/\/login/);
  const left = await page.evaluate(async () => {
    const open = indexedDB.open('lowtide-downloads');
    const db = await new Promise((resolve) => {
      open.onsuccess = () => resolve(open.result);
    });
    const count = (store) =>
      new Promise((resolve) => {
        const asked = db.transaction(store).objectStore(store).count();
        asked.onsuccess = () => resolve(asked.result);
      });
    return { songs: await count('songs'), audio: await count('audio'), keys: Object.keys(localStorage) };
  });
  assert.deepEqual([left.songs, left.audio], [0, 0]);
  assert.deepEqual(left.keys.filter((key) => !['lowtide-volume', 'lowtide-install-hidden'].includes(key)), []);
  await goOffline(true);
  await page.goto(`${base}/`);
  await page.getByRole('heading', { name: /You’re offline|isn’t answering/ }).waitFor();
  await page.screenshot({ path: 'screenshots/proof-offline-page.png' });
  await goOffline(false);
  step('logging out deletes downloads, queue, searches and events. Offline there is only an explanation');
}

try {
  await installing();
  const list = await saving();
  await offline(list);
  await removing(list);
  await caches();
  await updating(list);
  await leaving();
  assert.deepEqual(problems, []);
} catch (error) {
  await page.screenshot({ path: 'screenshots/e2e-pwa-failed.png' });
  console.error('Problems on the page:', problems);
  throw error;
} finally {
  await browser.close();
  proxy.close();
  proxy.closeAllConnections();
}
