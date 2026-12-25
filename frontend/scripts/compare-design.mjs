/*
 * Compares Home with the saved Stitch design, both filled with the same seeded content, and
 * saves "design | Lowtide | difference" images in screenshots/. Also checks other widths for
 * broken layouts. Needs the API (seeded) and `npm run dev`, plus a listener on that database:
 *
 *   COMPARE_EMAIL=... COMPARE_PASSWORD=... npm run compare
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { AxeBuilder } from '@axe-core/playwright';
import { chromium } from '@playwright/test';

const base = process.env.BASE_URL ?? 'http://localhost:5173';
const { COMPARE_EMAIL: email, COMPARE_PASSWORD: password } = process.env;
if (!email || !password) throw new Error('Set COMPARE_EMAIL and COMPARE_PASSWORD');

const EVENING = new Date().setHours(20, 0, 0, 0);
const PLAYED = 0.42; // as drawn in Stitch
const CHANNEL_TOLERANCE = 24;

await mkdir('screenshots', { recursive: true });
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'msedge' });

const signIn = await browser.newContext();
const login = await signIn.request.post(`${base}/api/v1/auth/login`, { data: { email, password } });
if (!login.ok()) throw new Error(`Login failed: ${login.status()}`);
const session = await login.json();
const home = await (
  await signIn.request.get(`${base}/api/v1/home`, { headers: { Authorization: `Bearer ${session.access_token}` } })
).json();
await signIn.close();

const content = {};
for (const section of home) {
  for (const song of section.songs ?? []) {
    content[song.title] = { subtitle: song.artist.name, image: song.artwork };
  }
  for (const list of section.playlists ?? []) {
    content[list.title] = { subtitle: list.subtitle, image: list.artwork };
  }
}

async function openApp(width, height) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  context.setDefaultTimeout(10_000);
  // One login for all widths: logins are rate limited, and a refresh token works only once.
  await context.route('**/api/v1/auth/refresh', (route) => route.fulfill({ json: session }));
  const page = await context.newPage();
  const problems = [];
  page.on('console', (message) => {
    if (['error', 'warning'].includes(message.type())) problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(String(error)));
  await page.clock.setFixedTime(EVENING);
  await page.addInitScript(() => {
    // The song really loads, but stands still, so that every picture is the same.
    const NativeAudio = window.Audio;
    window.Audio = function Audio() {
      const audio = new NativeAudio();
      audio.play = async () => {
        audio.dispatchEvent(new Event('playing'));
      };
      window.testAudio = audio;
      return audio;
    };
  });
  await page.goto(base);
  await page.getByRole('button', { name: 'Play Midnight Echoes', exact: true }).first().click();
  await page.waitForFunction(() => window.testAudio.readyState >= 1);
  await page.evaluate((played) => {
    const audio = window.testAudio;
    audio.currentTime = audio.duration * played;
  }, PLAYED);
  await page.waitForFunction(() => !window.testAudio.seeking);
  await page.evaluate(() => {
    window.testAudio.dispatchEvent(new Event('timeupdate'));
    document.activeElement?.blur();
  });
  await page.mouse.move(0, 0);
  await page.evaluate(async () => {
    await document.fonts.ready;
    for (const image of document.images) image.loading = 'eager';
    await Promise.all([...document.images].map((image) => image.decode().catch(() => undefined)));
  });
  return { page, context, problems };
}

async function openDesign(width, height) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.setContent(await readFile('design/stitch/home-mobile.html', 'utf8'), { waitUntil: 'networkidle' });
  await page.evaluate(async (songs) => {
    for (const element of document.querySelectorAll('span, p')) {
      const text = element.textContent.trim();
      if (text === 'Music') element.textContent = 'Lowtide';
      const song = songs[text];
      if (!song) continue;
      const card = element.closest('.rounded-xl');
      const image = card?.querySelector('img');
      // The file the browser would choose for this size.
      if (image && song.image) image.src = image.clientWidth <= 128 ? song.image.small : song.image.medium;
      if (element.tagName === 'P' && element.nextElementSibling) {
        element.nextElementSibling.textContent = song.subtitle;
      }
    }
    await document.fonts.ready;
    await Promise.all([...document.images].map((image) => image.decode().catch(() => undefined)));
  }, content);
  return { page, context };
}

/** Text and icons, where two font files may draw edges a little differently. */
const textBoxes = (page) =>
  page.evaluate(() => {
    const boxes = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      if (!walker.currentNode.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(walker.currentNode);
      for (const { x, y, width, height } of range.getClientRects()) boxes.push([x, y, width, height]);
    }
    return boxes;
  });

async function makeComparison(design, mine, boxes, name) {
  const page = await browser.newPage();
  const result = await page.evaluate(
    async ({ sources, boxes, tolerance }) => {
      const [a, b] = await Promise.all(
        sources.map(async (source) => createImageBitmap(await (await fetch(source)).blob())),
      );
      const { width, height } = a;
      const gap = 24;
      const canvas = document.createElement('canvas');
      canvas.width = width * 3 + gap * 2;
      canvas.height = height + 40;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = '#000000';
      context.font = '600 18px sans-serif';
      ['Stitch design', 'Lowtide', 'Difference'].forEach((label, i) => {
        context.fillText(label, i * (width + gap) + 8, 26);
      });
      context.drawImage(a, 0, 40);
      context.drawImage(b, width + gap, 40);
      const left = context.getImageData(0, 40, width, height).data;
      const right = context.getImageData(width + gap, 40, width, height).data;
      const inText = new Uint8Array(width * height);
      for (const [x, y, w, h] of boxes) {
        for (let row = Math.max(0, Math.floor(y)); row < Math.min(height, y + h); row++) {
          inText.fill(1, row * width + Math.max(0, Math.floor(x)), row * width + Math.min(width, Math.ceil(x + w)));
        }
      }
      const output = context.createImageData(width, height);
      let changed = 0;
      let outside = 0;
      let bounds = null;
      for (let i = 0; i < width * height; i++) {
        const p = i * 4;
        const delta = Math.max(...[0, 1, 2].map((c) => Math.abs(left[p + c] - right[p + c])));
        const differs = delta > tolerance;
        const grey = (left[p] + left[p + 1] + left[p + 2]) / 12;
        output.data.set(differs ? (inText[i] ? [255, 200, 0, 255] : [255, 0, 60, 255]) : [grey, grey, grey, 255], p);
        if (!differs) continue;
        changed++;
        if (inText[i]) continue;
        outside++;
        const [x, y] = [i % width, Math.floor(i / width)];
        bounds = bounds
          ? [Math.min(bounds[0], x), Math.min(bounds[1], y), Math.max(bounds[2], x), Math.max(bounds[3], y)]
          : [x, y, x, y];
      }
      context.putImageData(output, (width + gap) * 2, 40);
      const percent = (count) => Number(((count / (width * height)) * 100).toFixed(3));
      return { image: canvas.toDataURL('image/png'), all: percent(changed), outside: percent(outside), bounds };
    },
    {
      sources: [design, mine].map((image) => `data:image/png;base64,${image.toString('base64')}`),
      boxes,
      tolerance: CHANNEL_TOLERANCE,
    },
  );
  await page.close();
  await writeFile(`screenshots/${name}`, Buffer.from(result.image.split(',')[1], 'base64'));
  console.log(
    `${name}: ${result.all}% of pixels differ, ${result.outside}% outside text` +
      (result.bounds ? ` (between x,y ${result.bounds.join(' ')})` : ''),
  );
}

let failed = false;

async function compare(width, height) {
  const design = await openDesign(width, height);
  const full = await design.page.evaluate(() => document.documentElement.scrollHeight);
  // Tall enough to show the whole page at once, including what the player would cover.
  const tall = Math.max(height, full);
  await design.page.setViewportSize({ width, height: tall });
  const app = await openApp(width, tall);
  const boxes = await textBoxes(design.page);
  const images = await Promise.all([design.page.screenshot(), app.page.screenshot()]);
  await makeComparison(...images, boxes, `compare-home-${width}.png`);
  await design.context.close();
  await app.context.close();
}

async function check(width, height) {
  const { page, context, problems } = await openApp(width, height);
  const layout = await page.evaluate(() => {
    const viewport = document.documentElement.clientWidth;
    const inRow = (element) => element.closest('.overflow-x-auto');
    const cut = [...document.querySelectorAll('button, a, h1, h2, img')].filter((element) => {
      const box = element.getBoundingClientRect();
      return box.width > 1 && !inRow(element) && (box.left < 0 || box.right > viewport + 0.5);
    });
    const small = [...document.querySelectorAll('button, a, input')].filter((element) => {
      const box = element.getBoundingClientRect();
      return box.height > 1 && element.checkVisibility() && (box.height < 44 || box.width < 24);
    });
    return {
      sideways: document.documentElement.scrollWidth - viewport,
      cut: cut.map((element) => element.textContent),
      small: small.map((element) => element.getAttribute('aria-label') ?? element.textContent),
    };
  });
  if (layout.sideways > 0) problems.push(`scrolls sideways by ${layout.sideways}px`);
  if (layout.cut.length > 0) problems.push(`cut off: ${layout.cut.join(', ')}`);
  if (layout.small.length > 0) problems.push(`under 44px: ${layout.small.join(', ')}`);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  for (const { id, nodes } of violations) problems.push(`${id}: ${nodes.map((node) => node.target.join(' ')).join(' | ')}`);
  await page.screenshot({ path: `screenshots/home-${width}.png` });
  await context.close();
  if (problems.length > 0) failed = true;
  console.log(`home at ${width}: ${problems.length > 0 ? `\n  ${problems.join('\n  ')}` : 'ok'}`);
}

// Two at a time keeps this quick without overloading a small laptop.
await Promise.all([compare(390, 844), check(390, 844)]);
await Promise.all([compare(1440, 900), check(1440, 900)]);
await Promise.all([check(768, 1024), check(1024, 768)]);
await Promise.all([check(360, 740), check(1600, 900)]);
await browser.close();
process.exitCode = failed ? 1 : 0;
