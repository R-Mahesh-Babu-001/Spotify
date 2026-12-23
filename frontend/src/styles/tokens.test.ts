import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/styles/index.css', 'utf8');

function palette(selector: string): Record<string, string> {
  const start = css.indexOf(`\n${selector} {`);
  const block = css.slice(start, css.indexOf('}', start));
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1] ?? '', m[2] ?? '']),
  );
}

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

const dark = palette(':root');
const light = { ...dark, ...palette(":root[data-theme='light']") };

describe.each([
  ['dark', dark],
  ['light', light],
])('%s theme contrast (WCAG AA)', (_, colors) => {
  const backgrounds = ['canvas', 'surface', 'raised'];

  it.each(['ink', 'muted', 'error'])('%s is readable as text', (name) => {
    for (const background of backgrounds) {
      expect(contrast(colors[name], colors[background]), background).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('control outlines are visible', () => {
    for (const background of backgrounds) {
      expect(contrast(colors.control, colors[background]), background).toBeGreaterThanOrEqual(3);
    }
  });

  it('content on marigold is readable', () => {
    expect(contrast(colors['on-accent'], colors.accent)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors['on-accent'], colors['accent-strong'])).toBeGreaterThanOrEqual(4.5);
  });
});

it('marigold is never used as a text color', () => {
  const sources = import.meta.glob<string>('/src/**/*.tsx', {
    query: '?raw',
    import: 'default',
    eager: true,
  });
  expect(Object.keys(sources).length).toBeGreaterThan(5);
  for (const [file, source] of Object.entries(sources)) {
    expect(source, file).not.toMatch(/\btext-accent\b/);
  }
});
