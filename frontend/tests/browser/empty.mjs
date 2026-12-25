/*
 * Opens every page of an app without content, on a phone and a desktop. Saves screenshots and fails on
 * accessibility violations, sideways scrolling, console errors or a visible player.
 * Needs a listener and an owner: COMPARE_EMAIL, COMPARE_PASSWORD, COMPARE_ADMIN_EMAIL, COMPARE_ADMIN_PASSWORD.
 */
import { mkdir } from 'node:fs/promises';
import { AxeBuilder } from '@axe-core/playwright';
import { chromium } from '@playwright/test';
import { onlyTestData } from './guard.mjs';

const base = process.env.BASE_URL ?? 'http://localhost:5173';
await onlyTestData();
const env = process.env;
const pages = {
  guest: ['login', 'signup', 'forgot-password', 'reset-password', 'privacy'],
  listener: ['', 'search', 'library', 'library?show=songs', 'library?show=albums', 'library?show=artists', 'liked', 'recent',
    'downloads', 'now-playing', 'notifications', 'profile'],
  owner: ['', '/analytics', '/songs', '/upload', '/catalog', '/catalog/albums', '/catalog/genres', '/playlists',
    '/home', '/users', '/notifications', '/requests', '/roles', '/settings', '/more'].map((path) => `admin${path}`),
};
const logins = {
  listener: { email: env.COMPARE_EMAIL, password: env.COMPARE_PASSWORD },
  owner: { email: env.COMPARE_ADMIN_EMAIL, password: env.COMPARE_ADMIN_PASSWORD },
};
await mkdir('screenshots', { recursive: true });
const browser = await chromium.launch({ channel: env.PW_CHANNEL ?? 'msedge' });
let failed = false;

for (const [who, paths] of Object.entries(pages)) {
  const context = await browser.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block' });
  if (logins[who]) {
    const answer = await context.request.post(`${base}/api/v1/auth/login`, { data: logins[who], headers: { Origin: base } });
    if (!answer.ok()) throw new Error(`${who} cannot log in: ${answer.status()}`);
  }
  const page = await context.newPage();
  let problems = [];
  page.on('console', (message) => {
    // Without a login the first refresh is refused, which is how the app finds out.
    if (message.type() === 'error' && !(who === 'guest' && message.text().includes('401'))) problems.push(message.text());
  });
  for (const path of paths) {
    problems = [];
    for (const [size, width, height] of [['mobile', 390, 844], ['desktop', 1440, 900]]) {
      await page.setViewportSize({ width, height });
      if (size === 'mobile') await page.goto(`${base}/${path}`);
      await page.waitForLoadState('networkidle');
      await page.locator('[role=status][aria-label^=Loading]').waitFor({ state: 'detached' });
      const name = `empty-${path.replaceAll(/\W+/g, '-') || 'home'}-${size}`;
      await page.screenshot({ path: `screenshots/${name}.png` });
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) problems.push(`${size}: scrolls sideways`);
      if (await page.getByRole('region', { name: 'Now playing' }).isVisible()) problems.push(`${size}: shows a player`);
    }
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    problems.push(...violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html.slice(0, 120)}`));
    console.log(problems.length ? 'FAILED' : 'ok', `/${path}`, ...problems);
    failed ||= problems.length > 0;
  }
  await context.close();
}
await browser.close();
process.exitCode = failed ? 1 : 0;
