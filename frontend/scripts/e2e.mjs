/*
 * Walks through the main flows in a real browser with the real API. Creates its own test account.
 * Needs the API (seeded, never production) and `npm run dev`:   npm run e2e
 */
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';

const base = process.env.BASE_URL ?? 'http://localhost:5173';
if (!/^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(base)) throw new Error('Only for a local app.');
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'msedge' });
const account = { email: `e2e-${Date.now()}@example.com`, password: 'a-long-test-password' };
const AUDIO = /\/tracks\/[^/]+\/\d+\.m4a/;

async function newPage(options) {
  const context = await browser.newContext({ reducedMotion: 'reduce', ...options });
  context.setDefaultTimeout(10_000);
  const page = await context.newPage();
  const problems = [];
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  page.on('pageerror', (error) => problems.push(String(error)));
  // The app keeps its audio element out of the page, so catch it when it is made.
  await page.addInitScript(() => {
    const Native = window.Audio;
    window.Audio = function Audio() {
      return (window.testAudio = new Native());
    };
  });
  const button = (name, exact = true) => page.getByRole('button', { name, exact });
  const time = () => page.evaluate(() => window.testAudio.currentTime);
  const playing = () => page.waitForFunction(() => !window.testAudio.paused && window.testAudio.currentTime > 0.2);
  return { context, page, problems, button, time, playing };
}

const titles = (list) => list.getByRole('listitem').locator('.text-title-md').allTextContents();
const step = (text) => console.log(`ok  ${text}`);

async function mainFlow() {
  const { context, page, problems, button, time, playing } = await newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const events = [];
  page.on('request', (request) => request.url().endsWith('/events') && events.push(request.postDataJSON()));

  await page.goto(`${base}/library`);
  await page.getByRole('link', { name: 'Create an account' }).click();
  await page.getByRole('link', { name: 'Read what is recorded' }).click();
  await page.getByRole('heading', { name: 'Privacy' }).waitFor();
  await button('Go back').click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Test Listener');
  await page.getByLabel('Email').fill(account.email);
  await page.getByLabel('Password', { exact: true }).fill(account.password);
  await button('Sign up').click();
  await page.getByText('No playlists yet').waitFor();
  step('sign up, with the privacy page, then on to the page that was asked for');

  await page.getByRole('link', { name: 'Search' }).click();
  await page.getByRole('searchbox').fill('midnigt ech');
  await button(/^Play Midnight Echoes/).click();
  await playing();
  step('search with a typing mistake, and play');

  await button('Like Midnight Echoes').click();
  await button('More options for Midnight Echoes').click();
  await page.getByRole('menuitem', { name: 'Add to playlist' }).click();
  await button('New playlist').click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Slow Sunday');
  await button('Create').click();
  await page.getByText('Added to Slow Sunday').waitFor();
  for (const title of ['Paper Satellites', 'Low Tide']) {
    await page.getByRole('searchbox').fill(title);
    await button(`More options for ${title}`).click();
    await page.getByRole('menuitem', { name: 'Add to playlist' }).click();
    await button(/Slow Sunday/).click();
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
  }
  step('like, and make a playlist with three songs');

  const before = await time();
  await page.getByRole('link', { name: 'Library' }).click();
  await page.getByRole('link', { name: /Liked Songs/ }).waitFor();
  await page.getByRole('link', { name: /Slow Sunday/ }).click();
  const songs = page.getByRole('list', { name: 'Songs' });
  await songs.waitFor();
  assert.ok((await time()) > before, 'music goes on while pages change');
  assert.deepEqual(await titles(songs), ['Midnight Echoes', 'Paper Satellites', 'Low Tide']);

  await button('Options for Slow Sunday').click();
  await page.getByRole('menuitem', { name: 'Edit songs' }).click();
  await button('Move Low Tide').focus();
  const saved = page.waitForResponse((response) => response.url().endsWith('/order') && response.ok());
  for (const key of ['Space', 'ArrowUp', 'ArrowUp', 'Space']) {
    await page.keyboard.press(key);
    await page.waitForTimeout(300);
  }
  await saved;
  await button('Remove Paper Satellites').click();
  await button('Undo').click();
  await button('Remove Paper Satellites').waitFor();
  await button('Done').click();
  await button('Options for Slow Sunday').click();
  await page.getByRole('menuitem', { name: 'Edit details' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Slow Monday');
  await button('Save').click();
  await page.getByRole('heading', { name: 'Slow Monday' }).waitFor();
  await page.reload();
  await songs.waitFor();
  assert.deepEqual(await titles(songs), ['Low Tide', 'Midnight Echoes', 'Paper Satellites']);
  step('reorder, remove, undo and rename the playlist, and find it unchanged after a refresh');

  await button('Play Slow Monday').click();
  await playing();
  await page.getByRole('link', { name: /Open player/ }).click();
  await page.getByText('Playing from playlist').waitFor();
  await button('Next').click();
  await page.getByRole('heading', { name: 'Midnight Echoes' }).waitFor();
  await playing();
  await button('Lyrics').click();
  await button('Something only midnights know').click();
  await page.waitForFunction(() => window.testAudio.currentTime > 18 && window.testAudio.currentTime < 24);
  await button('Close').click();
  await button('Queue').click();
  await button('Remove Paper Satellites from queue').click();
  await button('Undo').click();
  await button('Remove Paper Satellites from queue').waitFor();
  await button('Close').click();
  step('full player: next, lyrics that jump to their line, and an editable queue');

  await button('Pause').click();
  const paused = await time();
  await page.reload();
  await page.getByRole('heading', { name: 'Midnight Echoes' }).waitFor();
  await button('Play').click();
  await playing();
  const resumed = await time();
  assert.ok(Math.abs(resumed - paused) < 3, `continued at ${resumed}, was ${paused}`);
  await button('Queue').click();
  await button('Remove Paper Satellites from queue').waitFor();
  await button('Close').click();
  const session = await page.evaluate(() => {
    const { metadata, playbackState } = navigator.mediaSession;
    return { title: metadata?.title, artist: metadata?.artist, image: metadata?.artwork.length, playbackState };
  });
  assert.deepEqual({ ...session, artist: Boolean(session.artist) }, { title: 'Midnight Echoes', artist: true, image: 1, playbackState: 'playing' });
  step('after a refresh: same song, position and queue, with details for the lock screen');

  // Until half of the 43 second song was heard, across the refresh. Seeking did not count.
  for (let i = 0; i < 120 && !events.some((body) => body.plays.some((play) => play.played_ms >= 21_600)); i++) {
    await page.waitForTimeout(250);
  }
  await button('Close player').click();
  await page.getByRole('link', { name: 'Profile' }).click();
  await page.getByRole('link', { name: 'Recently played' }).click();
  await page.getByRole('list', { name: 'Songs' }).waitFor();
  assert.ok((await titles(page.getByRole('list', { name: 'Songs' }))).includes('Midnight Echoes'));
  const sent = events.flatMap((body) => body.plays);
  assert.ok(sent.length > 0 && events.every((body) => body.app_session));
  assert.equal(new Set(events.map((body) => body.app_session.id)).size, 1, 'one visit, also across refreshes');
  for (const id of new Set(sent.map((play) => play.id))) {
    const values = sent.filter((play) => play.id === id).map((play) => play.played_ms);
    assert.deepEqual(values, values.toSorted((a, b) => a - b), 'a listen only grows');
  }
  step('recently played, and tracking with one ID for each listen');

  await page.getByRole('link', { name: 'Profile' }).click();
  await button('Edit name').click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Renamed Listener');
  await button('Save').click();
  await page.getByText('Renamed Listener').waitFor();
  await button('Log out').click();
  await page.getByRole('heading', { name: 'Log in' }).waitFor();
  const left = await page.evaluate(() => Object.entries(localStorage).filter(([, value]) => value !== '[]').map(([key]) => key));
  assert.deepEqual(left.filter((key) => key !== 'lowtide-volume'), []);
  await page.goto(`${base}/library`);
  await page.getByRole('heading', { name: 'Log in' }).waitFor();
  step('change the name and log out, with nothing left on the device');

  const real = problems.filter((text) => !text.includes('401'));
  assert.deepEqual(real, []);
  await context.close();
}

async function badConnection() {
  const { context, page, button, time, playing } = await newPage({ viewport: { width: 1280, height: 800 } });
  const { COMPARE_EMAIL: email, COMPARE_PASSWORD: password } = process.env;
  if (!email || !password) throw new Error('Set COMPARE_EMAIL and COMPARE_PASSWORD');
  await page.goto(base);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);

  let refused = 0;
  await context.route(AUDIO, (route) => (refused++ === 0 ? route.fulfill({ status: 403 }) : route.continue()));
  await button('Log in').click();
  const loaded = page.waitForResponse(/\/playlists\/[^/]+$/);
  await page.getByRole('link', { name: /Late Night Drive|Deep Focus/ }).first().click();
  const songs = page.getByRole('list', { name: 'Songs' });
  const { songs: listed } = await (await loaded).json();
  await songs.waitFor();
  await page.getByRole('main').getByRole('button', { name: /^Play / }).first().click();
  await playing();
  assert.ok(refused > 1);
  step('a refused audio address is replaced');

  // A link that ran out during a pause.
  await context.unroute(AUDIO);
  await page.route('**/stream', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), expires_at: new Date(Date.now() + 1500).toISOString() } });
  });
  const bar = page.getByRole('region', { name: 'Now playing' });
  await bar.getByRole('button', { name: 'Next' }).click();
  await playing();
  await page.waitForTimeout(1200);
  await bar.getByRole('button', { name: 'Pause' }).click();
  const paused = await time();
  await page.waitForTimeout(1500);
  const again = page.waitForRequest('**/stream');
  await bar.getByRole('button', { name: 'Play' }).click();
  await again;
  await playing();
  assert.ok(Math.abs((await time()) - paused) < 1.5);
  await page.unroute('**/stream');
  step('an expired address is replaced at the same position');

  await songs.getByRole('button', { name: `Play ${listed[0].title}` }).click();
  await playing();
  await page.route(`**/songs/${listed[1].id}/stream`, (route) =>
    route.fulfill({ status: 404, json: { code: 'not_found', detail: 'Gone.' } }),
  );
  await bar.getByRole('button', { name: 'Next' }).click();
  await page.getByText(`${listed[1].title} can’t be played. Skipping to the next song.`).waitFor();
  await playing();
  await bar.getByRole('link', { name: new RegExp(listed[2].title) }).waitFor();
  step('a song that is gone is skipped with a message');

  await bar.getByRole('button', { name: /Repeat/ }).click();
  await context.setOffline(true);
  await bar.getByRole('button', { name: 'Next' }).click();
  await bar.getByText(/You’re offline/).waitFor();
  await context.setOffline(false);
  await playing();
  step('offline is explained, and music continues when the connection is back');

  const volume = bar.getByRole('slider', { name: 'Volume' });
  await volume.focus();
  await page.keyboard.press('ArrowLeft');
  await bar.getByRole('button', { name: 'Mute' }).click();
  assert.equal(await page.evaluate(() => window.testAudio.muted), true);
  await bar.getByRole('button', { name: 'Shuffle' }).click();
  await page.reload();
  await bar.getByRole('button', { name: 'Shuffle', pressed: true }).waitFor();
  await bar.getByRole('button', { name: 'Repeat: queue' }).waitFor();
  step('volume, mute, repeat and shuffle, remembered after a refresh');
  await context.close();
}

const results = await Promise.allSettled([mainFlow(), badConnection()]);
await browser.close();
for (const { reason } of results) if (reason) console.error(`\nFAILED: ${reason.stack}`);
process.exitCode = results.some((result) => result.reason) ? 1 : 0;
