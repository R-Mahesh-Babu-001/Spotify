/*
 * Screenshots a page at every review width in both themes, and fails on accessibility
 * violations, sideways scrolling or console errors. Needs `npm run dev` running.
 *
 *   npm run screenshots -- dev/ui
 *
 * Uses installed Microsoft Edge by default. Set PW_CHANNEL=chrome to use Chrome.
 */
import { mkdir } from 'node:fs/promises';
import { AxeBuilder } from '@axe-core/playwright';
import { chromium } from '@playwright/test';

// Without the leading slash, because Git Bash turns /dev/ui into a Windows path.
const path = `/${(process.argv[2] ?? '').replace(/^\//, '')}`;
const base = process.env.BASE_URL ?? 'http://localhost:5173';
const name = path.replaceAll(/[^\w-]+/g, '-').replace(/^-/, '') || 'home';
const widths = [360, 768, 1280, 1600];

await mkdir('screenshots', { recursive: true });
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'msedge' });
let failed = false;

async function capture(theme, width) {
  const touch = width < 1200;
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    hasTouch: touch,
    isMobile: touch,
    reducedMotion: 'reduce',
  });
  await context.addInitScript((value) => {
    localStorage.setItem('lowtide-theme', value);
  }, theme);
  const page = await context.newPage();
  const problems = [];
  page.on('console', (message) => {
    if (['error', 'warning'].includes(message.type())) problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(String(error)));
  await page.goto(base + path);
  await page.locator('h1').waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
    // Lazy images load only once they come into view.
    for (let y = 0; y < document.body.scrollHeight; y += innerHeight) {
      scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
    scrollTo(0, 0);
  });

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflow > 0) problems.push(`scrolls sideways by ${overflow}px`);
  if (touch) {
    const small = await page.evaluate(() =>
      [...document.querySelectorAll('button, input, a[href], [role=slider], [role=tab]')]
        .filter((element) => element.checkVisibility() && !element.closest('[aria-hidden=true]'))
        .map((element) => ({ box: element.getBoundingClientRect(), element }))
        // A 1px box is a skip link, which is hidden until it gets focus.
        .filter(({ box }) => box.height > 1 && box.height < 44)
        .map(({ box, element }) => `${element.getAttribute('aria-label') ?? element.textContent} (${Math.round(box.height)}px)`),
    );
    if (small.length > 0) problems.push(`targets under 44px high: ${[...new Set(small)].join('; ')}`);
  }
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  for (const { id, nodes } of violations) {
    problems.push(`${id}: ${nodes.map((node) => node.target.join(' ')).slice(0, 4).join(' | ')}`);
  }
  await page.screenshot({ path: `screenshots/${name}-${theme}-${width}.png`, fullPage: true });
  await context.close();
  if (problems.length > 0) failed = true;
  console.log(`${theme} ${width}: ${problems.length > 0 ? `\n  ${problems.join('\n  ')}` : 'ok'}`);
}

for (const theme of ['dark', 'light']) {
  // Two at a time keeps this quick without overloading a small laptop.
  for (let i = 0; i < widths.length; i += 2) {
    await Promise.all(widths.slice(i, i + 2).map((width) => capture(theme, width)));
  }
}
await browser.close();
process.exitCode = failed ? 1 : 0;
