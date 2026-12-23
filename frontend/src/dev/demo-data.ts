/*
 * Fictional artists and generated artwork for /dev/ui. Development only: this file is
 * not part of the production build. Colors here are picture content, not interface styles.
 */
import type { LyricLine } from '@/components/music/lyrics-view';
import type { ArtworkSource, TrackSummary } from '@/components/music/types';

function svg(body: string): ArtworkSource {
  const markup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">${body}</svg>`;
  return { src: `data:image/svg+xml,${encodeURIComponent(markup)}` };
}

function rings(background: string, ink: string, second: string): ArtworkSource {
  const circles = Array.from(
    { length: 7 },
    (_, i) =>
      `<circle cx="${String(120 + i * 14)}" cy="${String(270 - i * 12)}" r="${String(230 - i * 30)}" fill="${i % 2 ? background : i % 3 ? ink : second}"/>`,
  ).join('');
  return svg(`<rect width="400" height="400" fill="${background}"/>${circles}`);
}

function hills(sky: string, sun: string, layers: readonly string[]): ArtworkSource {
  const land = layers
    .map((color, i) => {
      const y = 190 + i * 55;
      return `<path d="M0 ${String(y)}Q90 ${String(y - 80 + i * 20)} 200 ${String(y)}T400 ${String(y - 20)}V400H0z" fill="${color}"/>`;
    })
    .join('');
  return svg(
    `<rect width="400" height="400" fill="${sky}"/><circle cx="275" cy="120" r="58" fill="${sun}"/>${land}`,
  );
}

function blocks(background: string, colors: readonly string[]): ArtworkSource {
  const shapes = colors
    .map((color, i) => {
      const height = 90 + ((i * 137) % 230);
      return `<rect x="${String(20 + i * 62)}" y="${String(400 - height)}" width="50" height="${String(height)}" fill="${color}"/>`;
    })
    .join('');
  return svg(`<rect width="400" height="400" fill="${background}"/>${shapes}`);
}

export const covers = {
  harbor: hills('#e9cfa8', '#d9553b', ['#7f9c96', '#3f6b70', '#1d3b45']),
  orbit: rings('#20304f', '#e5dcc5', '#c8644a'),
  terraces: blocks('#dfe5d3', ['#2f5d50', '#e2a03f', '#b7472a', '#6c8f6b', '#223a38', '#d9c48f']),
  night: hills('#1b2140', '#efe3b8', ['#39406b', '#272c50', '#11142a']),
  clay: rings('#c9785a', '#f3e2cc', '#5b2a26'),
  signal: blocks('#26262b', ['#8fb8c9', '#e8e2d0', '#d2694c', '#8fb8c9', '#e8e2d0', '#4a6b78']),
};

function track(
  id: string,
  title: string,
  artist: string,
  album: string,
  seconds: number,
  artwork: ArtworkSource | null,
  extra: Partial<TrackSummary> = {},
): TrackSummary {
  return {
    id,
    title,
    artists: [{ id: `artist-${id}`, name: artist }],
    album: { id: `album-${id}`, name: album },
    durationMs: seconds * 1000,
    explicit: false,
    available: true,
    artwork,
    ...extra,
  };
}

export const tracks = {
  lanterns: track('1', 'Lanterns at Low Water', 'Mira Oakhaven', 'Harbor Lights', 222, covers.harbor),
  halfway: track('2', 'Halfway to Orbit', 'The Paper Satellites', 'Small Machines', 187, covers.orbit),
  terrace: track('3', 'Terrace Song', 'Odell Finch', 'Green Hours', 254, covers.terraces),
  static: track('4', 'Static and Honey', 'Neon Parish', 'Night Signals', 201, covers.signal, {
    explicit: true,
  }),
  long: track(
    '5',
    'The Extremely Long and Winding Title of a Song That Someone Insisted on Naming After an Entire Paragraph',
    'The Greater Northern Valley Community Wind Ensemble and Friends',
    'Collected Recordings from the Old Town Hall, Volume Seven',
    3725,
    covers.clay,
  ),
  missing: track('6', 'Untitled Rehearsal', 'Odell Finch', 'Loose Tapes', 95, null),
  hindi: track('7', 'धीमी बारिश', 'आरव मेहरा', 'खुली खिड़की', 243, covers.night),
  kannada: track('8', 'ಮಳೆಯ ಹಾಡು', 'ನಿಲಾ ರಾವ್', 'ಹಸಿರು ದಾರಿ', 218, covers.terraces),
  tamil: track('9', 'கடல் ஓசை', 'இளவேனில் குழு', 'நீல இரவு', 266, covers.harbor),
  telugu: track('10', 'వెన్నెల రాత్రి', 'సిరి వర్మ', 'తొలి వెలుగు', 231, covers.clay),
};

/** Shaped like a song: a quiet start, two louder sections and a fade. */
export const peaks: number[] = Array.from({ length: 400 }, (_, i) => {
  const t = i / 400;
  const section = t < 0.08 ? 0.3 : t < 0.35 ? 0.6 : t < 0.5 ? 0.95 : t < 0.62 ? 0.5 : t < 0.9 ? 1 : 0.4;
  const beat = 0.55 + 0.45 * Math.abs(Math.sin(i * 0.9) * Math.cos(i * 0.37));
  return section * beat;
});

export const lyrics: LyricLine[] = [
  { timeMs: 0, text: '' },
  { timeMs: 6_000, text: 'Boats come in on borrowed light' },
  { timeMs: 11_000, text: 'Ropes go slack along the pier' },
  { timeMs: 16_000, text: 'Every lantern leans a little' },
  { timeMs: 21_000, text: 'When the tide forgets we’re here' },
  { timeMs: 26_000, text: '' },
  { timeMs: 31_000, text: 'Count the windows, count the stairs' },
  { timeMs: 36_000, text: 'Leave the kettle, leave the door' },
  { timeMs: 41_000, text: 'Someone’s humming down the harbor' },
  { timeMs: 46_000, text: 'Something I have heard before' },
];
