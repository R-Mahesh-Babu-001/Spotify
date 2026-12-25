/*
 * Makes the icons of the installed app in public/icons from the bars of public/icon.svg:
 *   node scripts/app-icons.mjs
 */
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const bars = /<g[\s\S]*<\/g>/.exec(await readFile('public/icon.svg', 'utf8'))[0];
const BACKGROUND = '#1c1b1b';
/* `scale` leaves room around the bars. Android may cut a maskable icon down to its middle 80%. */
const icons = [
  { name: 'icon-192', size: 192, round: true, scale: 1 },
  { name: 'icon-512', size: 512, round: true, scale: 1 },
  { name: 'maskable-192', size: 192, round: false, scale: 0.78 },
  { name: 'maskable-512', size: 512, round: false, scale: 0.78 },
  { name: 'apple-touch-icon', size: 180, round: false, scale: 0.9 },
  { name: 'favicon-48', size: 48, round: true, scale: 1 },
];

await mkdir('public/icons', { recursive: true });
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'msedge' });
const page = await browser.newPage();
for (const { name, size, round, scale } of icons) {
  const move = (64 * (1 - scale)) / 2;
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>body{margin:0;background:transparent}svg{display:block}</style>
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}">
      <rect width="64" height="64" rx="${round ? 12 : 0}" fill="${BACKGROUND}"/>
      <g transform="translate(${move} ${move}) scale(${scale})">${bars}</g>
    </svg>`);
  await page.screenshot({ path: `public/icons/${name}.png`, omitBackground: round });
}
await browser.close();
