/*
 * Makes the icons of the installed app in public/icons from the sign in public/icon.svg, and the startup
 * images of iPhones from the splash screen in index.html:
 *   node scripts/app-icons.mjs
 */
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { startupImages } from '../manifest.ts';
import { APP_NAME, CREDIT } from '../src/lib/app-name.ts';

const sign = /<g[\s\S]*<\/g>/.exec(await readFile('public/icon.svg', 'utf8'))[0];
const ORANGE = '#ff6b00';
const DARK = '#0a0a0a';
/*
 * `scale` leaves room around the sign. Android may cut a maskable icon down to its middle 80%.
 * It also shows that icon while the installed app starts, so it has the colors of the splash screen.
 */
const icons = [
  { name: 'icon-192', size: 192, round: true, scale: 1 },
  { name: 'icon-512', size: 512, round: true, scale: 1 },
  { name: 'maskable-192', size: 192, round: false, scale: 0.78, dark: true },
  { name: 'maskable-512', size: 512, round: false, scale: 0.78, dark: true },
  { name: 'apple-touch-icon', size: 180, round: false, scale: 0.9 },
  { name: 'favicon-48', size: 48, round: true, scale: 1 },
];

await mkdir('public/icons', { recursive: true });
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'msedge' });
const page = await browser.newPage();
for (const { name, size, round, scale, dark } of icons) {
  const move = (64 * (1 - scale)) / 2;
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>body{margin:0;background:transparent}svg{display:block}</style>
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}">
      <rect width="64" height="64" rx="${round ? 14 : 0}" fill="${dark ? DARK : ORANGE}"/>
      <g transform="translate(${move} ${move}) scale(${scale})">${dark ? sign.replace(/fill="[^"]*"/, `fill="${ORANGE}"`) : sign}</g>
    </svg>`);
  await page.screenshot({ path: `public/icons/${name}.png`, omitBackground: round });
}

const html = await readFile('index.html', 'utf8');
const font = await readFile('node_modules/@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2');
const style = /<style>[\s\S]*<\/style>/.exec(html)[0];
const splash = /<div id="splash"[\s\S]*?(?=<!-- stylesheets)/.exec(html)[0];
const still = `<style>*{animation:none!important}</style>`;
for (const { width, height, ratio, file } of startupImages) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: ratio });
  const phone = await context.newPage();
  // iPhones without a Home button keep 34 points free at the bottom.
  const safe = `<style>:root{--splash-safe-area:${height / width > 2 ? 34 : 0}px}</style>`;
  await phone.setContent(
    `${style.replace(/url\([^)]*\)/, `url(data:font/woff2;base64,${font.toString('base64')})`)}${still}${safe}${splash}`
      .replaceAll('%APP_NAME%', APP_NAME)
      .replaceAll('%CREDIT%', CREDIT),
  );
  await phone.evaluate(() => document.fonts.ready);
  await phone.screenshot({ path: `public${file}` });
  await context.close();
}
await browser.close();
