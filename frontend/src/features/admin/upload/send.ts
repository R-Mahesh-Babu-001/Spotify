import { api, ApiError, unwrap } from '@/lib/api/client';
import type { Schemas } from '../use-admin';
import { audioType, imageType } from './files';

type AdminSong = Schemas['AdminSongOut'];
type Target = Schemas['SignedUpload'];

export type Progress =
  /** `percent` of all files together. */
  | { step: 'sending'; percent: number }
  /** `arrived`: the server knows that it has the whole file. */
  | { step: 'processing'; arrived: boolean };

export class UploadError extends Error {
  /** False when the same file would fail again, for example because it is damaged. */
  readonly canRetry: boolean;

  constructor(message: string, canRetry = true) {
    super(message);
    this.canRetry = canRetry;
  }
}

/** Sends a file straight to storage. XMLHttpRequest, because fetch can't report progress. */
function putFile(
  target: Target,
  file: Blob,
  onProgress: (sent: number) => void,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    const abort = () => {
      request.abort();
    };
    const finish = (problem?: Error) => {
      signal.removeEventListener('abort', abort);
      if (problem) reject(problem);
      else resolve();
    };
    if (signal.aborted) {
      reject(new DOMException('Cancelled', 'AbortError'));
      return;
    }
    signal.addEventListener('abort', abort);
    request.open('PUT', target.url);
    for (const [name, value] of Object.entries(target.headers)) request.setRequestHeader(name, value);
    request.upload.onprogress = (event) => {
      onProgress(event.loaded);
    };
    request.onload = () => {
      finish(request.status < 300 ? undefined : new UploadError('The storage refused the file. Try again.'));
    };
    request.onerror = () => {
      finish(new UploadError('The file could not reach the music storage. Check your connection, then try again.'));
    };
    request.onabort = () => {
      finish(new DOMException('Cancelled', 'AbortError'));
    };
    request.send(file);
  });
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(new DOMException('Cancelled', 'AbortError'));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop);
      resolve();
    }, ms);
    signal.addEventListener('abort', stop, { once: true });
  });
}

const songPath = (id: string) => ({ params: { path: { song_id: id } } });

/** The song starts only with this request, so a lost connection must not end it. Repeating it does no harm. */
async function reportArrival(id: string, signal: AbortSignal): Promise<void> {
  for (const pause of [1000, 3000, 9000]) {
    try {
      await unwrap(api.POST('/api/v1/admin/songs/{song_id}/complete', { ...songPath(id), signal }));
      return;
    } catch (error) {
      if (isCancelled(error) || (error instanceof ApiError && error.status < 500)) throw error;
      await wait(pause, signal);
    }
  }
  await unwrap(api.POST('/api/v1/admin/songs/{song_id}/complete', { ...songPath(id), signal }));
}

/** Looks again until the server is done with the file, less and less often. */
async function untilReady(id: string, signal: AbortSignal): Promise<AdminSong> {
  for (let pause = 1000; ; pause = Math.min(5000, pause * 1.3)) {
    await wait(pause, signal);
    const song = await unwrap(api.GET('/api/v1/admin/songs/{song_id}', { ...songPath(id), signal }));
    if (song.processing_status === 'ready') return song;
    if (song.processing_status === 'failed') {
      throw new UploadError(song.failure_detail ?? 'The file could not be processed.', song.can_retry);
    }
  }
}

interface Started {
  id: string;
  targets: { target: Target; file: Blob; sent: boolean }[];
  until: number;
}

export type SongInput = Omit<Schemas['SongUpload'], 'file_name' | 'content_type' | 'size_bytes' | 'artwork'>;

/**
 * One audio file on its way: a new song, or new audio for a song that exists. After a problem, `run`
 * goes on where it stopped. Links expire, so files that take too long start again.
 */
export class Transfer {
  private started: Started | null = null;
  private starting: Promise<Started> | null = null;
  private completed = false;
  private failed = false;
  private readonly start: () => Promise<{ data: Schemas['SongUploadStarted']; files: Blob[] }>;
  private readonly isNew: boolean;

  private constructor(start: Transfer['start'], isNew: boolean) {
    this.start = start;
    this.isNew = isNew;
  }

  static song(details: SongInput, audio: File, artwork: Blob | null): Transfer {
    return new Transfer(async () => {
      const type = artwork && imageType(artwork);
      const data = await unwrap(
        api.POST('/api/v1/admin/songs', {
          body: {
            ...details,
            ...describe(audio),
            ...(type && {
              artwork: { content_type: type, size_bytes: artwork.size },
            }),
          },
        }),
      );
      return {
        data,
        files: artwork && data.artwork ? [audio, artwork] : [audio],
      };
    }, true);
  }

  static replacement(songId: string, audio: File): Transfer {
    return new Transfer(async () => {
      const data = await unwrap(
        api.POST('/api/v1/admin/songs/{song_id}/audio', {
          ...songPath(songId),
          body: describe(audio),
        }),
      );
      return { data, files: [audio] };
    }, false);
  }

  /** Leaving now would lose the song: its file is not completely in the storage. */
  get unsent(): boolean {
    return !this.completed && this.started !== null;
  }

  /** All files are in the storage, so the rest needs no page. */
  get sent(): boolean {
    return this.completed || (this.started?.targets.every(({ sent }) => sent) ?? false);
  }

  /** Not stopped by a signal: without the answer, nobody could remove the song that the server made. */
  private async begin(): Promise<Started> {
    const { data, files } = await this.start();
    const targets = [data.audio, data.artwork].flatMap((target, index) => {
      const file = files[index];
      return target && file ? [{ target, file, sent: false }] : [];
    });
    this.started = { id: data.song.id, targets, until: Date.now() + data.expires_in * 1000 };
    return this.started;
  }

  async run(onProgress: (progress: Progress) => void, signal: AbortSignal): Promise<AdminSong> {
    if (this.started && !this.completed && Date.now() > this.started.until) await this.discard();
    let started = this.started;
    if (!started) {
      onProgress({ step: 'sending', percent: 0 });
      this.starting = this.begin();
      started = await this.starting;
    }
    const { id, targets } = started;
    if (!this.completed) {
      const total = targets.reduce((sum, { file }) => sum + file.size, 0);
      let done = 0;
      for (const item of targets) {
        if (!item.sent) {
          const before = done;
          await putFile(
            item.target,
            item.file,
            (sent) => {
              onProgress({
                step: 'sending',
                percent: Math.min(100, ((before + sent) / total) * 100),
              });
            },
            signal,
          );
          item.sent = true;
        }
        done += item.file.size;
      }
      onProgress({ step: 'processing', arrived: false });
      await reportArrival(id, signal);
      this.completed = true;
    } else if (this.failed) {
      onProgress({ step: 'processing', arrived: true });
      await unwrap(
        api.POST('/api/v1/admin/songs/{song_id}/retry', {
          ...songPath(id),
          signal,
        }),
      );
      this.failed = false;
    }
    onProgress({ step: 'processing', arrived: true });
    try {
      return await untilReady(id, signal);
    } catch (error) {
      this.failed = error instanceof UploadError;
      throw error;
    }
  }

  /** Removes a song that never got its file. A song that already existed stays as it was. */
  async discard(): Promise<void> {
    await this.starting?.catch(() => undefined);
    const id = this.started?.id;
    this.started = null;
    this.completed = this.failed = false;
    if (id && this.isNew)
      await unwrap(api.DELETE('/api/v1/admin/songs/{song_id}', songPath(id))).catch(() => undefined);
  }
}

function describe(audio: File): Schemas['AudioUpload'] {
  const type = audioType(audio.name);
  if (!type) throw new UploadError('Choose an MP3, WAV, FLAC or M4A file.');
  return { file_name: audio.name, content_type: type, size_bytes: audio.size };
}

/** Sends a picture and returns the id with which it can be used. */
export async function sendImage(file: Blob): Promise<string> {
  const type = imageType(file);
  if (!type) throw new UploadError('Choose a JPEG, PNG or WebP picture.');
  const { id, upload } = await unwrap(
    api.POST('/api/v1/admin/images', {
      body: { content_type: type, size_bytes: file.size },
    }),
  );
  await putFile(upload, file, () => undefined, new AbortController().signal);
  return id;
}

export const isCancelled = (error: unknown) => error instanceof DOMException && error.name === 'AbortError';
