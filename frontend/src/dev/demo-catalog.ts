/*
 * A fictional music library, so the listener screens can be used before the real API exists.
 * Development only: the production build does not contain this file.
 */
import type { ArtworkSource, TrackSummary } from '@/components/music/types';
import type { Catalog, Collection, Genre, TrackDetails } from '@/lib/catalog';
import { composeTrack } from './demo-audio';
import { art } from './demo-covers';

type AlbumSeed = [
  id: string,
  title: string,
  artist: string,
  year: number,
  cover: ArtworkSource,
  genre: string,
  songs: [title: string, seconds: number][],
];

const genres: Genre[] = [
  { slug: 'coastal-folk', name: 'Coastal folk', color: '#f2a65e' },
  { slug: 'space-pop', name: 'Space pop', color: '#8fb0ff' },
  { slug: 'night-drive', name: 'Night drive', color: '#ff86ab' },
  { slug: 'garden-soul', name: 'Garden soul', color: '#9ecb7b' },
  { slug: 'monsoon', name: 'Monsoon', color: '#6cc8d8' },
  { slug: 'tape-hiss', name: 'Tape hiss', color: '#f1c84b' },
];

const albumSeeds: AlbumSeed[] = [
  ['harbor-lights', 'Harbor Lights', 'Mira Oakhaven', 2026, art.harbor, 'coastal-folk', [
    ['Lanterns at Low Water', 222], ['Salt on the Radio', 198], ['Ferry Song', 241], ['The Long Pier', 176], ['Home by Morning', 263],
  ]],
  ['small-machines', 'Small Machines', 'The Paper Satellites', 2026, art.orbit, 'space-pop', [
    ['Halfway to Orbit', 187], ['Tin Astronaut', 204], ['Soft Landing', 233], ['Gravity, Please', 195],
  ]],
  ['night-signals', 'Night Signals', 'Neon Parish', 2025, art.signal, 'night-drive', [
    ['Static and Honey', 201], ['Exit 19', 218], ['Glass Highway', 244], ['Neon Prayer', 189],
  ]],
  ['green-hours', 'Green Hours', 'Odell Finch', 2025, art.terraces, 'garden-soul', [
    ['Terrace Song', 254], ['Slow Tomatoes', 212], ['Rain Barrel', 229], ['Honeysuckle Phone', 193],
  ]],
  ['male-haadu', 'ಮಳೆಯ ಹಾಡು', 'ನಿಲಾ ರಾವ್', 2026, art.rain, 'monsoon', [
    ['ಮೊದಲ ಹನಿ', 218], ['ಹಸಿರು ದಾರಿ', 236], ['ಕೊಡೆಯ ಕೆಳಗೆ', 201],
  ]],
  ['vennela', 'వెన్నెల రాత్రి', 'సిరి వర్మ', 2024, art.moon, 'monsoon', [
    ['తొలి వెలుగు', 231], ['నక్షత్రాల వీధి', 247], ['నిశ్శబ్దం', 208],
  ]],
  ['kadal', 'கடல் ஓசை', 'இளவேனில் குழு', 2025, art.sea, 'coastal-folk', [
    ['அலைகள்', 266], ['நீல இரவு', 224], ['கரை', 197],
  ]],
  ['copper-bloom', 'Copper Bloom', 'आरव मेहरा', 2024, art.clay, 'garden-soul', [
    ['धीमी बारिश', 243], ['खुली खिड़की', 215], ['शाम का रंग', 232],
  ]],
  ['loose-tapes', 'Loose Tapes', 'Odell Finch', 2023, art.tape, 'tape-hiss', [
    ['Untitled Rehearsal', 95], ['Kitchen Demo', 142], ['Second Try, Better', 168],
  ]],
];

const tracks = new Map<string, TrackSummary>();
const genreTracks = new Map<string, string[]>();

const albums: Collection[] = albumSeeds.map(([id, title, artist, year, cover, genre, songs]) => {
  const trackIds = songs.map(([song, seconds], index) => {
    const trackId = `${id}-${String(index + 1)}`;
    tracks.set(trackId, {
      id: trackId,
      title: song,
      artists: [{ id: artist, name: artist }],
      album: { id, name: title },
      durationMs: seconds * 1000,
      explicit: song === 'Exit 19',
      available: true,
      artwork: cover,
    });
    return trackId;
  });
  genreTracks.set(genre, [...(genreTracks.get(genre) ?? []), ...trackIds]);
  return { id, kind: 'album', title, subtitle: artist, year, covers: [cover], tint: cover.tint ?? null, trackIds };
});

function find(ids: readonly string[]): TrackSummary[] {
  return ids.flatMap((id) => tracks.get(id) ?? []);
}

function playlist(id: string, title: string, subtitle: string, trackIds: string[]): Collection {
  const covers = [...new Set(find(trackIds).map((track) => track.artwork))].slice(0, 4);
  return { id, kind: 'playlist', title, subtitle, year: null, covers, tint: covers[0]?.tint ?? null, trackIds };
}

const playlists: Collection[] = [
  playlist('slow-sunday', 'Slow Sunday', 'Nothing in a hurry', ['green-hours-2', 'harbor-lights-3', 'copper-bloom-1', 'kadal-2', 'vennela-3', 'loose-tapes-2']),
  playlist('after-the-rain', 'After the rain', 'Wet streets, warm lamps', ['male-haadu-1', 'copper-bloom-2', 'green-hours-3', 'vennela-1', 'harbor-lights-5']),
  playlist('windows-down', 'Windows down', 'For the long way home', ['night-signals-3', 'small-machines-1', 'kadal-1', 'night-signals-2', 'small-machines-4']),
  playlist('first-light', 'First light', 'Quiet starts and strong coffee', ['harbor-lights-1', 'vennela-1', 'small-machines-3', 'green-hours-1']),
];

const lanternLyrics = [
  [0, ''], [18, 'Boats come in on borrowed light'], [25, 'Ropes go slack along the pier'],
  [32, 'Every lantern leans a little'], [39, 'When the tide forgets we’re here'], [47, ''],
  [58, 'Count the windows, count the stairs'], [65, 'Leave the kettle, leave the door'],
  [72, 'Someone’s humming down the harbor'], [79, 'Something I have heard before'], [88, ''],
  [104, 'Low water, low water'], [111, 'Hold the lanterns steady now'], [118, 'Low water, low water'],
  [125, 'We’ll get everybody home somehow'], [136, ''], [160, 'Boats go out on morning light'],
  [167, 'Leave the lanterns on the pier'],
] as const;

function byId(list: readonly Collection[], ...ids: string[]): Collection[] {
  return ids.flatMap((id) => list.find((item) => item.id === id) ?? []);
}

let lastUrl: string | null = null;

function details(trackId: string): TrackDetails {
  const track = tracks.get(trackId);
  if (!track) throw new Error(`Unknown demo track ${trackId}`);
  const seed = [...tracks.keys()].indexOf(trackId);
  // Only the current track is kept, because each one is several megabytes.
  if (lastUrl) URL.revokeObjectURL(lastUrl);
  const { url, peaks } = composeTrack(seed, track.durationMs);
  lastUrl = url;
  const lyrics =
    trackId === 'harbor-lights-1'
      ? lanternLyrics.map(([seconds, text]) => ({ timeMs: seconds * 1000, text }))
      : [];
  return { url, peaks, lyrics };
}

export const demoCatalog: Catalog = {
  home: () => {
    const [resume] = byId(albums, 'harbor-lights');
    return Promise.resolve({
      resume: resume ? { collection: resume, tracks: find(resume.trackIds), index: 0, positionMs: 84_000 } : null,
      recent: [
        ...byId(playlists, 'slow-sunday'), ...byId(albums, 'night-signals', 'harbor-lights', 'loose-tapes'),
        ...byId(playlists, 'windows-down'), ...byId(albums, 'green-hours'),
      ],
      releases: byId(albums, 'small-machines', 'male-haadu', 'vennela', 'copper-bloom', 'kadal'),
      mixes: playlists,
      genres,
    });
  },
  collection: (kind, id) => {
    const collection = (kind === 'album' ? albums : playlists).find((item) => item.id === id);
    return Promise.resolve(collection ? { collection, tracks: find(collection.trackIds) } : null);
  },
  search: (query) => {
    const text = query.trim().toLocaleLowerCase();
    const matches = (...fields: string[]) => fields.some((field) => field.toLocaleLowerCase().includes(text));
    return Promise.resolve({
      tracks: [...tracks.values()].filter((track) =>
        matches(track.title, track.album?.name ?? '', ...track.artists.map((artist) => artist.name)),
      ),
      albums: albums.filter((album) => matches(album.title, album.subtitle)),
      playlists: playlists.filter((item) => matches(item.title, item.subtitle)),
    });
  },
  genre: (slug) => {
    const genre = genres.find((item) => item.slug === slug);
    return Promise.resolve(genre ? { genre, tracks: find(genreTracks.get(slug) ?? []) } : null);
  },
  genres: () => Promise.resolve(genres),
  library: () =>
    Promise.resolve({
      albums: byId(albums, 'harbor-lights', 'night-signals', 'kadal', 'green-hours', 'loose-tapes', 'vennela'),
      playlists,
      tracks: [...tracks.values()],
    }),
  trackDetails: async (trackId) => {
    // Lets the loading state paint before the audio is computed.
    await new Promise((resolve) => setTimeout(resolve, 30));
    return details(trackId);
  },
};
