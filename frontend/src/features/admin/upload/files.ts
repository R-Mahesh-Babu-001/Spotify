import type { Schemas } from '../use-admin';

type AudioType = Schemas['AudioUpload']['content_type'];
export type ImageType = Schemas['ImageUpload']['content_type'];

/* By file name: browsers do not agree on the types of audio files. The server looks at the content. */
const audioTypes: Record<string, AudioType> = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  flac: 'audio/flac',
  m4a: 'audio/mp4',
};
export const AUDIO_ACCEPT = '.mp3,.wav,.flac,.m4a';
export const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp';
export const MAX_IMAGE_BYTES = 15_000_000;

const imageTypes: readonly string[] = IMAGE_ACCEPT.split(',');
const isImageType = (type: string): type is ImageType => imageTypes.includes(type);

export function audioType(name: string): AudioType | null {
  return audioTypes[name.split('.').at(-1)?.toLowerCase() ?? ''] ?? null;
}

export function imageType(file: Blob): ImageType | null {
  return isImageType(file.type) ? file.type : null;
}

/** What is wrong with a chosen audio file, or null. */
export function audioProblem(file: File, maxMb: number | undefined): string | null {
  if (!audioType(file.name)) return 'Choose an MP3, WAV, FLAC or M4A file.';
  if (file.size === 0) return 'This file is empty.';
  if (maxMb && file.size > maxMb * 1_000_000) return `This file is larger than ${String(maxMb)} MB.`;
  return null;
}

export function imageProblem(file: File, maxBytes = MAX_IMAGE_BYTES): string | null {
  if (!imageType(file)) return 'Choose a JPEG, PNG or WebP picture.';
  return file.size > maxBytes ? `This picture is larger than ${String(maxBytes / 1_000_000)} MB.` : null;
}

/** "03 - Midnight Pulse.flac" → "Midnight Pulse", for files without tags. */
export function titleFromName(name: string): string {
  const base = name.replace(/\.[^.]+$/, '');
  return (
    base
      .replace(/^\d{1,3}(?:\s*[-._)]\s*|\s+)/, '')
      .replaceAll('_', ' ')
      .trim() || base
  );
}

export type Tags = {
  title?: string;
  artist?: string;
  album?: string;
  genre?: string;
  language?: string;
  releaseDate?: string;
  lyrics?: string;
  picture?: File;
};

/** Reads what the file says about itself. A file without tags, or with broken ones, gives nothing. */
export async function readTags(file: File): Promise<Tags> {
  const { parseBlob } = await import('music-metadata');
  const found = await parseBlob(file).catch(() => null);
  if (!found) return {};
  const { title, artist, album, genres, language, date, year, lyrics, picture } = found.common;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(date ?? '') ? date : year ? `${String(year)}-01-01` : undefined;
  const words = lyrics?.[0]?.text;
  const [cover] = picture ?? [];
  const type = cover?.format === 'image/jpg' ? 'image/jpeg' : cover?.format;
  return {
    ...(title && { title }),
    ...(artist && { artist }),
    ...(album && { album }),
    ...(genres?.[0] && { genre: genres[0] }),
    ...(language && { language }),
    ...(day && { releaseDate: day }),
    ...(words && { lyrics: words }),
    ...(cover &&
      type &&
      isImageType(type) && {
        picture: new File([new Uint8Array(cover.data)], 'cover', { type }),
      }),
  };
}

/* Decoding needs about ten times the size of the file in memory. */
const MAX_DECODED_BYTES = 40_000_000;

/** The loudness of each part of the song from 0 to 1, or null when it can't be drawn. */
export async function readPeaks(file: Blob, bars: number): Promise<number[] | null> {
  if (file.size > MAX_DECODED_BYTES || typeof OfflineAudioContext === 'undefined') return null;
  try {
    // A low sample rate is enough to draw 20 bars.
    const context = new OfflineAudioContext(1, 1, 8000);
    const samples = (await context.decodeAudioData(await file.arrayBuffer())).getChannelData(0);
    const size = Math.max(1, Math.floor(samples.length / bars));
    const levels = Array.from({ length: bars }, (_, bar) => {
      let sum = 0;
      for (let at = bar * size; at < (bar + 1) * size; at++) sum += (samples[at] ?? 0) ** 2;
      return Math.sqrt(sum / size);
    });
    const loudest = Math.max(...levels) || 1;
    return levels.map((level) => level / loudest);
  } catch {
    return null;
  }
}
