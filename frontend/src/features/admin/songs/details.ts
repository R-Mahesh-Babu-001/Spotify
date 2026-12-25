import type { SongInput } from '../upload/send';
import type { Tags } from '../upload/files';
import type { Schemas } from '../use-admin';
import { fromLocalInput, toLocalInput } from '@/lib/dates';

export const moodNames = ['Nocturnal', 'Energetic', 'Chill', 'Focus', 'Atmospheric'];

export type PublishMode = 'now' | 'schedule' | 'draft' | 'hidden';

/** The form for one song. Text fields are never null, so that inputs can show them. */
export type Details = {
  title: string;
  artist: string;
  /** The slug */
  genre: string;
  album: string;
  language: string;
  featured: string;
  moods: string[];
  releaseDate: string;
  lyrics: string;
  credits: string;
  explicit: boolean;
  featureOnHome: boolean;
  allowDownload: boolean;
  mode: PublishMode;
  /** As in a datetime-local field, in India time */
  publishAt: string;
};

export const emptyDetails: Details = {
  title: '',
  artist: '',
  genre: '',
  album: '',
  language: '',
  featured: '',
  moods: [],
  releaseDate: '',
  lyrics: '',
  credits: '',
  explicit: false,
  featureOnHome: false,
  allowDownload: true,
  mode: 'now',
  publishAt: '',
};

export type Genre = { id: string; slug: string; name: string };

export function findGenre(genres: readonly Genre[], name: string | undefined): string {
  const wanted = name?.trim().toLowerCase();
  return genres.find((genre) => genre.name.toLowerCase() === wanted || genre.slug === wanted)?.slug ?? '';
}

export function fromSong(song: Schemas['AdminSongOut'], genres: readonly Genre[]): Details {
  const modes = {
    published: 'now',
    scheduled: 'schedule',
    draft: 'draft',
    hidden: 'hidden',
  } as const;
  return {
    title: song.title,
    artist: song.artist.name,
    genre: genres.find(({ id }) => id === song.genre?.id)?.slug ?? '',
    album: song.album?.name ?? '',
    language: song.language ?? '',
    featured: song.featured_artists ?? '',
    moods: song.moods,
    releaseDate: song.release_date ?? '',
    lyrics: song.lyrics ?? '',
    credits: song.credits ?? '',
    explicit: song.explicit,
    featureOnHome: song.feature_on_home,
    allowDownload: song.allow_download,
    mode: modes[song.publish_status],
    publishAt: song.publish_at ? toLocalInput(song.publish_at) : '',
  };
}

/** Fills only what is still empty: what somebody typed is worth more than a tag. */
export function withTags(details: Details, tags: Tags, fallbackTitle: string, genres: readonly Genre[]): Details {
  return {
    ...details,
    title: details.title || tags.title || fallbackTitle,
    artist: details.artist || (tags.artist ?? ''),
    album: details.album || (tags.album ?? ''),
    genre: details.genre || findGenre(genres, tags.genre),
    language: details.language || (tags.language ?? ''),
    releaseDate: details.releaseDate || (tags.releaseDate ?? ''),
    lyrics: details.lyrics || (tags.lyrics ?? ''),
  };
}

export type Problems = Partial<Record<'audio' | 'title' | 'artist' | 'genre' | 'publishAt', string>>;

export function check(details: Details, now = Date.now()): Problems {
  const problems: Problems = {};
  if (!details.title.trim()) problems.title = 'Enter the title.';
  if (!details.artist.trim()) problems.artist = 'Enter the artist.';
  if (!details.genre) problems.genre = 'Choose a genre.';
  if (details.mode === 'schedule') {
    if (!details.publishAt) problems.publishAt = 'Choose a date and time.';
    else if (Date.parse(fromLocalInput(details.publishAt)) <= now) problems.publishAt = 'Choose a time in the future.';
  }
  return problems;
}

/** For the API, where empty fields are null. Used for new songs and for changes. */
export function toInput(details: Details): SongInput {
  const text = (value: string) => value.trim() || null;
  const statuses = {
    now: 'published',
    schedule: 'scheduled',
    draft: 'draft',
    hidden: 'hidden',
  } as const;
  return {
    title: details.title.trim(),
    artist: details.artist.trim(),
    genre: details.genre || null,
    album: text(details.album),
    language: text(details.language),
    featured_artists: text(details.featured),
    moods: details.moods,
    release_date: details.releaseDate || null,
    lyrics: text(details.lyrics),
    credits: text(details.credits),
    explicit: details.explicit,
    feature_on_home: details.featureOnHome,
    allow_download: details.allowDownload,
    publish_status: statuses[details.mode],
    publish_at: details.mode === 'schedule' ? fromLocalInput(details.publishAt) : null,
  };
}
