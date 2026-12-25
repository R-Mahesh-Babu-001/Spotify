import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/styles/index.css', 'utf8');

const colors: Record<string, string> = Object.fromEntries(
  [...css.matchAll(/--color-([\w-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1] ?? '', m[2] ?? '']),
);

function luminance(hex: string): number {
  const channel = (offset: number): number => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(a = '', b = ''): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
}

describe('contrast (WCAG AA)', () => {
  const backgrounds = ['canvas', 'header', 'surface', 'bar', 'raised'];

  it.each(['ink', 'muted', 'error', 'accent'])('%s is readable as text', (name) => {
    for (const background of backgrounds) {
      expect(contrast(colors[name], colors[background]), background).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(['info', 'outline'])('%s is readable in the admin area', (name) => {
    for (const background of ['stage', 'surface', 'bar']) {
      expect(contrast(colors[name], colors[background]), background).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('badges are readable on their own tint', () => {
    const mix = (top = '', base = '', share: number) =>
      `#${[1, 3, 5]
        .map((at) => parseInt(top.slice(at, at + 2), 16) * share + parseInt(base.slice(at, at + 2), 16) * (1 - share))
        .map((value) => Math.round(value).toString(16).padStart(2, '0'))
        .join('')}`;
    const badges: [string, string, number][] = [
      ['accent', 'accent', 0.15],
      ['info', 'info', 0.15],
      ['info', 'info-fill', 0.2],
      ['error', 'error-fill', 0.4],
    ];
    for (const [text, fill, share] of badges) {
      expect(contrast(colors[text], mix(colors[fill], colors.surface, share)), text).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(['control', 'focus'])('%s outlines are visible', (name) => {
    // Fields are never placed on raised surfaces.
    for (const background of backgrounds.filter((item) => item !== 'raised')) {
      expect(contrast(colors[name], colors[background]), background).toBeGreaterThanOrEqual(3);
    }
  });

  it.each(['bright', 'neutral'])('%s is readable in Library', (name) => {
    for (const background of ['canvas', 'card', 'card-hover']) {
      expect(contrast(colors[name], colors[background]), background).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(['ink', 'muted'])('%s is readable on the full player', (name) => {
    expect(contrast(colors[name], colors.stage)).toBeGreaterThanOrEqual(4.5);
  });

  it('dark text on orange and white is readable', () => {
    for (const background of ['accent', 'bright']) {
      expect(contrast(colors.canvas, colors[background]), background).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('text on orange is readable', () => {
    expect(contrast(colors['on-accent'], colors.accent)).toBeGreaterThanOrEqual(4.5);
  });
});

it('uses the exact colors of the Stitch theme', () => {
  const html = readFileSync('design/stitch/home-mobile.html', 'utf8');
  const stitch = (name: string) => new RegExp(`"${name}": "(#[0-9a-fA-F]{6})"`).exec(html)?.[1]?.toLowerCase();
  const pairs = {
    header: 'surface',
    surface: 'surface-container-low',
    bar: 'surface-container',
    raised: 'surface-container-high',
    highest: 'surface-container-highest',
    ink: 'on-surface',
    muted: 'on-surface-variant',
    accent: 'primary-container',
    'on-accent': 'on-primary-fixed',
    focus: 'primary',
    error: 'error',
    'error-fill': 'error-container',
    info: 'tertiary',
    'info-fill': 'tertiary-container',
    outline: 'outline',
  };
  for (const [ours, theirs] of Object.entries(pairs)) expect(colors[ours], ours).toBe(stitch(theirs));
});

it('uses the exact colors that Library and Now Playing write out', () => {
  const library = readFileSync('design/stitch/library-mobile.html', 'utf8').toLowerCase();
  for (const name of ['card', 'card-hover', 'line', 'neutral'])
    expect(library, name).toContain(`[${colors[name] ?? '?'}]`);
  const nowPlaying = readFileSync('design/stitch/now-playing-mobile.html', 'utf8').toLowerCase();
  expect(nowPlaying).toContain(colors.stage);
});
