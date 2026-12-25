/*
 * Proves the way of a song: an owner uploads and publishes it, a listener plays it, and the admin
 * area shows that play and its listening time. Then walks through the other admin tools. Uses the
 * real API and creates its own songs and listener (local only, never production):
 *
 *   COMPARE_ADMIN_EMAIL=... COMPARE_ADMIN_PASSWORD=... npm run e2e:admin
 */
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const base = process.env.BASE_URL ?? 'http://localhost:5173';
if (!/^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(base)) throw new Error('Only for a local app.');
const { COMPARE_ADMIN_EMAIL: email, COMPARE_ADMIN_PASSWORD: password } = process.env;
if (!email || !password) throw new Error('Set COMPARE_ADMIN_EMAIL and COMPARE_ADMIN_PASSWORD');

const run = Date.now().toString(36);
const listener = {
  name: `Proof ${run}`,
  email: `e2e-${run}@example.com`,
  password: 'a-long-test-password',
};
const SECONDS = 24;
const title = `Harbor Lights ${run}`;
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

const browser = await chromium.launch({
  channel: process.env.PW_CHANNEL ?? 'msedge',
});
const open = async (options) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
    ...options,
  });
  context.setDefaultTimeout(15_000);
  const page = await context.newPage();
  const problems = [];
  page.on('console', (message) => message.type() === 'error' && problems.push(`${message.text()} ${message.location().url}`));
  page.on('pageerror', (error) => problems.push(String(error)));
  return {
    context,
    page,
    problems,
    button: (name, exact = true) => page.getByRole('button', { name, exact }),
  };
};

const admin = await open();
const { page, button } = admin;
const link = (name) => page.getByRole('link', { name, exact: true });

// A cover, drawn by the browser.
const art = await admin.context.newPage();
await art.setViewportSize({ width: 1400, height: 1400 });
await art.setContent(
  '<body style="margin:0;background:linear-gradient(160deg,#0f2b3a,#ff6b00 60%,#1b1b1b)"><div style="position:absolute;inset:460px;border-radius:50%;border:28px solid #ffe2cf"></div>',
);
const cover = {
  name: 'cover.png',
  mimeType: 'image/png',
  buffer: await art.screenshot(),
};
await art.close();

await page.goto(`${base}/admin`);
await page.getByLabel('Email').fill(email);
await page.getByLabel('Password', { exact: true }).fill(password);
await button('Log in').click();
await page.getByText('Songs played').first().waitFor();
const playsNow = async () => {
  const data = page.waitForResponse((response) => response.url().includes('/admin/dashboard') && response.ok());
  await page.goto(`${base}/admin`);
  const body = await (await data).json();
  return { plays: body.songs_played.value, listening: body.listening_ms.value };
};
const before = await playsNow();
step(`dashboard before: ${before.plays} plays, ${Math.round(before.listening / 1000)} seconds`);

// The first try fails half way, as with a bad connection.
await link('Upload').click();
await page
  .getByRole('region', { name: 'Audio file' })
  .locator('input[type=file]')
  .setInputFiles({
    name: 'harbor.wav',
    mimeType: 'audio/wav',
    buffer: tone(220 + (Date.now() % 100)),
  });
await page.getByLabel('Choose artwork').setInputFiles(cover);
await page.getByRole('textbox', { name: 'Song title' }).fill(title);
await page.getByRole('combobox', { name: 'Artist', exact: true }).fill('Aura Echo');
await page.getByRole('combobox', { name: 'Genre' }).selectOption({ label: 'Ambient' });
await button('Nocturnal').click();
await page.screenshot({
  path: 'screenshots/proof-1-upload.png',
  fullPage: true,
});
let broken = true;
await admin.context.route(/:5555\//, (route) => {
  if (broken && route.request().method() === 'PUT') {
    broken = false;
    return route.abort('connectionreset');
  }
  return route.continue();
});
await button('Publish song').click();
await button('Try again').click();
await page.getByText('is published. Listeners can play it now.').waitFor({ timeout: 60_000 });
await admin.context.unroute(/:5555\//);
admin.problems.length = 0;
await page.screenshot({ path: 'screenshots/proof-2-published.png' });
step('upload with artwork and details, retry after a lost connection, and publish');

const user = await open({ hasTouch: true });
await user.page.addInitScript(() => {
  const Native = window.Audio;
  window.Audio = function Audio() {
    return (window.testAudio = new Native());
  };
});
await user.page.goto(`${base}/signup?next=/search`);
await user.page.getByRole('textbox', { name: 'Name' }).fill(listener.name);
await user.page.getByLabel('Email').fill(listener.email);
await user.page.getByLabel('Password', { exact: true }).fill(listener.password);
await user.button('Sign up').click();
await user.page.getByRole('navigation').getByRole('link', { name: 'Search' }).click();
await user.page.getByRole('searchbox').fill(title);
await user.button(`Play ${title}`, false).first().click();
await user.page.waitForFunction(() => !window.testAudio.paused && window.testAudio.currentTime > 2);
await user.page.screenshot({ path: 'screenshots/proof-3-listener.png' });
await user.page.goto(`${base}/admin`);
await user.page.getByRole('heading', { name: 'You can’t open this page' }).waitFor();
await user.page.goto(`${base}/`);
await user.button('Play', true).first().click();
await user.page.waitForFunction((end) => window.testAudio.ended || window.testAudio.currentTime > end, SECONDS - 0.4, {
  timeout: 45_000,
});
await user.page.waitForTimeout(1_500);
await user.page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
await user.page.waitForTimeout(1_000);
step('a new listener finds it, plays it to the end, and cannot open the admin area');

const after = await playsNow();
assert.equal(after.plays, before.plays + 1);
const heard = (after.listening - before.listening) / 1000;
assert.ok(heard > SECONDS - 5 && heard < SECONDS + 3, `${heard} seconds`);
await page.screenshot({
  path: 'screenshots/proof-4-dashboard.png',
  fullPage: true,
});
await page.getByRole('link', { name: 'Users', exact: true }).click();
await page.getByRole('searchbox').fill(listener.email);
await page.getByRole('link', { name: new RegExp(listener.name) }).click();
await page.getByText('Completed').waitFor();
const totals = page.getByRole('region', { name: 'Totals' });
const shown = (await totals.innerText()).replaceAll(/\s+/g, ' ');
assert.match(shown, /Songs played 1 /i);
await page.screenshot({ path: 'screenshots/proof-5-user.png', fullPage: true });
await button('Sessions').click();
await page.getByText('Web browser').waitFor();
await page.getByText('Logged in on').waitFor();
step(`admin shows it: +1 play, +${heard.toFixed(1)} seconds. User details: ${shown}`);

// Community: the listener writes, the team answers.
await user.page.goto(`${base}/profile`);
await user.button('Request a song').click();
await user.page.getByRole('textbox', { name: /Song title/ }).fill(`Wish ${run}`);
await user.button('Send').click();
await user.page.getByText('The team will look for it.').waitFor();
await page.goto(`${base}/admin/requests`);
await page.getByRole('button', { name: new RegExp(`Review: Wish ${run}`) }).click();
await page.getByRole('dialog').getByRole('button', { name: 'Resolved' }).click();
await button('Save').click();
await page.getByText('Moved to Resolved').waitFor();
await page.goto(`${base}/admin/notifications`);
await page.getByRole('textbox', { name: 'Title' }).fill(`News ${run}`);
await page.getByRole('textbox', { name: 'Message' }).fill('New songs are here.');
await button('Send Notification').click();
await page.getByText(/^Sent to \d+/).waitFor();
await user.page.goto(`${base}/`);
await user.page.getByRole('link', { name: /Notifications, \d+ new/ }).click();
await user.page.getByRole('heading', { name: `News ${run}` }).waitFor();
step('a song request reaches the team, and a notification reaches the listener');

// Bulk upload, drafts, scheduling, hiding and deleting.
await page.goto(`${base}/admin/upload`);
await button('Bulk upload').click();
await page.locator('input[type=file][multiple]').setInputFiles(
  [1, 2].map((n) => ({
    name: `bulk ${run} ${n}.wav`,
    mimeType: 'audio/wav',
    buffer: tone(300 + n * 40 + (Date.now() % 30), 5),
  })),
);
await page.locator('input[type=file][accept*="csv"]').setInputFiles({
  name: 'songs.csv',
  mimeType: 'text/csv',
  buffer: Buffer.from(
    `file,title,artist,genre\n${[1, 2].map((n) => `bulk ${run} ${n}.wav,Bulk ${run} ${n},Aura Echo,Ambient`).join('\n')}\n`,
  ),
});
await page.getByText('Details added to 2 songs').waitFor();
await page.locator('label:visible', { hasText: 'Save as draft' }).click();
await page.screenshot({ path: 'screenshots/proof-6-bulk.png', fullPage: true });
await button('Upload 2 songs').click();
await page.getByText('2 of 2 ready').waitFor({ timeout: 60_000 });
await page.goto(`${base}/admin/songs?q=${encodeURIComponent(`Bulk ${run}`)}`);
await page.getByText('Draft', { exact: true }).nth(1).waitFor();
step('bulk upload of two drafts, with details from a CSV file');

await page.getByRole('link', { name: `Bulk ${run} 1` }).click();
await page.locator('label:visible', { hasText: 'Set date' }).click();
await page.getByLabel(/Date and time|Publish on|Publish at/).fill('2030-01-01T09:30');
await button(/^Save/).click();
await page.goto(`${base}/admin/songs?q=${encodeURIComponent(`Bulk ${run}`)}`);
await page.getByText('Scheduled', { exact: true }).last().waitFor();
await page.getByText('Select all').click();
await page.getByRole('region', { name: 'Change several songs' }).getByRole('button', { name: 'Publish' }).click();
await page.getByText('2 songs published').waitFor();
await page.getByText('Select all').click();
await page.getByRole('region', { name: 'Change several songs' }).getByRole('button', { name: 'Hide' }).click();
await page.getByText('2 songs hidden').waitFor();
await page.getByText('Select all').click();
await page.getByRole('region', { name: 'Change several songs' }).getByRole('button', { name: 'Delete' }).click();
await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
await page.getByText('2 songs deleted').waitFor();
step('schedule a draft, then publish, hide and delete several songs at once');

await page.goto(`${base}/admin/analytics`);
const download = page.waitForEvent('download');
await button('Export CSV').click();
const csv = await readFile(await (await download).path(), 'utf8');
assert.ok(csv.includes('Songs played'));
step('analytics as a CSV file');

await page.goto(`${base}/admin/users?q=${encodeURIComponent(listener.email)}`);
await page.getByRole('link', { name: new RegExp(listener.name) }).click();
await button('Reset password').click();
await page.getByText('A link to choose a new password').waitFor();
await button('Block user').click();
await page.getByText('is blocked and logged out everywhere').waitFor();
await user.page.goto(`${base}/library`);
await user.page.getByRole('heading', { name: 'Log in' }).waitFor();
await button('Unblock user').first().click();
await page.getByText('can log in again').waitFor();
step('send a password reset, block (logged out at once) and unblock');

// Home, playlists and the catalog.
await page.goto(`${base}/admin/playlists`);
await page.getByLabel('Choose a cover').setInputFiles(cover);
await page.getByRole('textbox', { name: 'Title' }).fill(`Set ${run}`);
await button('Add songs').click();
await page.getByRole('dialog').getByRole('searchbox').fill(title);
await button(`Add ${title}`).click();
await button('Done').click();
await page.getByRole('switch', { name: 'Visible to listeners' }).click();
await button('Save Playlist').click();
await page.getByText(`Set ${run} is published`).waitFor({ timeout: 30_000 });
await page.goto(`${base}/admin/home`);
const sections = page.getByRole('list', { name: 'Sections in order' });
const names = () => sections.getByRole('switch').evaluateAll((all) => all.map((item) => item.labels[0].textContent));
await sections.getByRole('switch').nth(3).waitFor();
const order = await names();
const move = async (key) => {
  const saved = page.waitForResponse((response) => response.url().endsWith('/home/order') && response.ok());
  await sections.getByRole('button', { name: /^Move/ }).nth(key === 'ArrowDown' ? 0 : 1).focus();
  for (const press of ['Space', key, 'Space']) {
    await page.keyboard.press(press);
    await page.waitForTimeout(300);
  }
  await saved;
};
await move('ArrowDown');
assert.deepEqual(await names(), [order[1], order[0], ...order.slice(2)]);
await move('ArrowUp');
assert.deepEqual(await names(), order);
await button('Add Banner').click();
await page.getByLabel('Choose a picture').setInputFiles(cover);
await page.getByRole('textbox', { name: 'Title' }).fill(`Premiere ${run}`);
await page.getByRole('combobox', { name: 'Opens' }).selectOption({ label: `Set ${run}` });
await button('Save').click();
await page.getByText('The banner is on Home').waitFor({ timeout: 30_000 });
await page.screenshot({ path: 'screenshots/proof-8-home-manager.png', fullPage: true });
await page.goto(`${base}/`);
await page.getByRole('link', { name: new RegExp(`Premiere ${run}`) }).click();
await page.getByRole('heading', { name: `Set ${run}` }).waitFor();
step('an official playlist and a banner appear on Home, and sections can be reordered');

await page.goto(`${base}/admin/home`);
await button('Change Banner').click();
await button('Remove').click();
await page.getByText('The banner is gone').waitFor();
await page.goto(`${base}/admin/playlists`);
await button(`Edit Set ${run}`).click();
await button(`Delete Set ${run}`).click();
await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
await page.getByText(`Set ${run} deleted`).waitFor();
await page.goto(`${base}/admin/catalog/genres`);
for (const name of [`Dub ${run}`, `Dubb ${run}`]) {
  await button('Add genre').click();
  await page.getByRole('textbox', { name: 'Name' }).fill(name);
  await button('Save').click();
  await page.getByText(`${name} is saved`).waitFor();
}
await button('Merge duplicates').click();
const group = page.getByRole('dialog').locator('fieldset', { hasText: `Dubb ${run}` });
await group.getByRole('button', { name: /^Merge/ }).click();
await page.getByText(/^Merged into Dub/).waitFor();
await button('Done').click();
await page.getByRole('searchbox').fill(run);
await page.getByText('1 genre found').waitFor();
await button(/^Delete Dub/).click();
await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
await page.getByText(/ deleted$/).waitFor();
step('genres: add, merge duplicates, delete');

// Settings that change the app for everybody. Always set back.
await page.goto(`${base}/admin/settings`);
const guest = await open();
const setSwitch = async (name) => {
  await page.getByRole('switch', { name }).click();
  const saved = page.waitForResponse((response) => response.url().endsWith('/admin/settings') && response.request().method() === 'PATCH');
  await button('Save Changes').click();
  assert.ok((await saved).ok());
};
await setSwitch('Allow new signups');
await setSwitch('Maintenance mode');
try {
  await guest.page.goto(`${base}/signup`);
  await guest.page.getByRole('heading', { name: 'Sign up is closed' }).waitFor();
  await guest.page.goto(`${base}/login`);
  await guest.page.getByLabel('Email').fill(listener.email);
  await guest.page.getByLabel('Password', { exact: true }).fill(listener.password);
  await guest.button('Log in').click();
  await guest.page.getByRole('alert').waitFor();
  assert.doesNotMatch(guest.page.url(), /library/);
} finally {
  await setSwitch('Allow new signups');
  await setSwitch('Maintenance mode');
}
await guest.context.close();
step('closed signups and maintenance mode keep listeners out, not the team');

await page.goto(`${base}/admin/roles`);
await button('+ Invite').click();
await page.getByRole('textbox', { name: 'Email' }).fill(`team-${run}@example.com`);
await page.getByRole('combobox', { name: 'Role' }).selectOption('editor');
await button('Send invitation').click();
await page.getByText('An invitation is on its way').waitFor();
await page.reload();
const log = page.getByRole('region', { name: 'Activity Log' });
await log.getByText('invited').first().waitFor();
await log.getByRole('button', { name: 'Show more' }).click();
await log.getByText('unblocked').first().waitFor();
const lines = (await log.innerText()).replaceAll(/\s*\n\s*/g, ' ');
for (const words of ['blocked', 'sent a password reset to', 'deleted', 'hid ', 'published', 'sent News'])
  assert.ok(lines.includes(words), words);
await page.screenshot({
  path: 'screenshots/proof-7-audit-log.png',
  fullPage: true,
});
step('every change is in the activity log');

// Leaves nothing behind but the listener and the log.
await page.goto(`${base}/admin/songs?q=${encodeURIComponent(title)}`);
await button(`Actions for ${title}`).click();
await page.getByRole('menuitem', { name: 'Delete' }).click();
await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
await page.getByText('1 song deleted').waitFor();

assert.deepEqual(admin.problems, []);
await browser.close();
