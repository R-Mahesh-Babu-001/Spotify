import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { FileDrop } from '@/components/ui/file-drop';
import { IconButton } from '@/components/ui/icon-button';
import { Add, CircleAlert, Pause, Play, X } from '@/components/ui/icons';
import { player } from '@/features/player/player-engine';
import { useObjectUrl } from '@/hooks/use-object-url';
import { api, unwrap } from '@/lib/api/client';
import { cx } from '@/lib/cx';
import { formatBytes, formatTime, spokenTime } from '@/lib/format';
import { panel } from '../admin-page';
import { AUDIO_ACCEPT, audioProblem, readPeaks } from './files';

export function useStorage() {
  return useQuery({
    queryKey: ['admin', 'storage'],
    queryFn: () => unwrap(api.GET('/api/v1/admin/storage')),
  });
}

type AudioFieldProps = {
  file: File | null;
  onFile: (file: File | null) => void;
  error?: string | undefined;
  required?: boolean;
  disabled?: boolean;
};

export function AudioField({ file, onFile, error, required = false, disabled = false }: AudioFieldProps) {
  const maxMb = useStorage().data?.upload_max_mb;
  const [problem, setProblem] = useState<string | null>(null);
  const message = problem ?? error;
  return (
    <section aria-label="Audio file" className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-title-sm">
          Audio File
          {required && (
            <span aria-hidden="true" className="text-accent">
              {' *'}
            </span>
          )}
        </h2>
        {maxMb && <span className="text-label-sm text-muted">Max {maxMb} MB</span>}
      </div>
      <FileDrop
        label={file ? 'Choose another audio file' : 'Choose an audio file'}
        accept={AUDIO_ACCEPT}
        disabled={disabled}
        className="p-6"
        onFiles={([chosen]) => {
          if (!chosen) return;
          const found = audioProblem(chosen, maxMb);
          setProblem(found);
          if (!found) onFile(chosen);
        }}
      >
        <span className="mb-3 grid size-12 place-items-center rounded-full bg-raised">
          <Add className="size-6 text-accent" />
        </span>
        <span className="text-title-sm">{file ? 'Tap to choose another file' : 'Tap to add audio'}</span>
        <span className="mt-1 text-body-sm text-muted">MP3, WAV, FLAC or M4A</span>
      </FileDrop>
      {message && (
        <p role="alert" className="flex items-start gap-1.5 text-body-sm text-error">
          <CircleAlert className="size-4 shrink-0" />
          {message}
        </p>
      )}
      {file && (
        <AudioPreview
          key={`${file.name}-${String(file.size)}-${String(file.lastModified)}`}
          file={file}
          disabled={disabled}
          onRemove={() => {
            onFile(null);
          }}
        />
      )}
    </section>
  );
}

const BARS = 20;
const flat: number[] = Array.from({ length: BARS }, () => 0.3);

/** Plays the file from this device, before it is sent anywhere. */
export function AudioPreview({ file, onRemove, disabled }: { file: File; onRemove: () => void; disabled?: boolean }) {
  const audio = useRef<HTMLAudioElement>(null);
  const url = useObjectUrl(file);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [length, setLength] = useState<number | null>(null);
  const [peaks, setPeaks] = useState<number[] | null>(null);

  useEffect(() => {
    let current = true;
    void readPeaks(file, BARS).then((found) => {
      if (current) setPeaks(found);
    });
    return () => {
      current = false;
    };
  }, [file]);

  const share = length ? position / length : 0;
  return (
    <div className={cx(panel, 'space-y-3 p-3.5')}>
      {/* A preview for the person who uploads the song: they know what is in it. */}
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <audio
        ref={audio}
        src={url ?? undefined}
        preload="metadata"
        onLoadedMetadata={(event) => {
          if (Number.isFinite(event.currentTarget.duration)) setLength(event.currentTarget.duration);
        }}
        onTimeUpdate={(event) => {
          setPosition(event.currentTarget.currentTime);
        }}
        onPlay={() => {
          setPlaying(true);
        }}
        onPause={() => {
          setPlaying(false);
        }}
      />
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label={playing ? 'Pause preview' : 'Play preview'}
          onClick={() => {
            const element = audio.current;
            if (!element) return;
            if (playing) element.pause();
            else {
              player.pause();
              void element.play().catch(() => undefined);
            }
          }}
          className="grid size-touch shrink-0 place-items-center rounded-full bg-accent text-on-accent transition active:scale-95 over:opacity-90"
        >
          {playing ? <Pause filled /> : <Play filled />}
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-title-sm">{file.name}</p>
          <p className="mt-0.5 flex items-center gap-2 text-label-sm text-muted">
            <span>{formatBytes(file.size)}</span>
            {length !== null && (
              <>
                <span aria-hidden="true">•</span>
                <span>{formatTime(length * 1000)}</span>
              </>
            )}
          </p>
        </div>
        <IconButton icon={X} label="Remove audio" className="-mr-2" disabled={disabled} onClick={onRemove} />
      </div>
      <div className="relative space-y-3 rounded-art has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus">
        <div aria-hidden="true" className="flex h-8 items-center gap-1 px-1">
          {(peaks ?? flat).map((level, bar) => (
            <span
              key={bar}
              className={cx('flex-1 rounded-full', (bar + 0.5) / BARS <= share ? 'bg-accent' : 'bg-highest')}
              style={{ height: `${String(Math.max(12, level * 100))}%` }}
            />
          ))}
        </div>
        <div aria-hidden="true" className="h-1 w-full overflow-hidden rounded-full bg-raised">
          <div className="h-full rounded-full bg-accent" style={{ width: `${String(share * 100)}%` }} />
        </div>
        <input
          type="range"
          aria-label="Preview position"
          aria-valuetext={spokenTime(position * 1000)}
          min={0}
          max={length ?? 1}
          step={0.1}
          value={position}
          onChange={(event) => {
            const at = event.target.valueAsNumber;
            setPosition(at);
            if (audio.current) audio.current.currentTime = at;
          }}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
        />
      </div>
    </div>
  );
}
