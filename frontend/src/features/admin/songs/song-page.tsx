import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Artwork } from '@/components/music/artwork';
import { Button } from '@/components/ui/button';
import { AudioFile, Image, LoaderCircle, RotateCw } from '@/components/ui/icons';
import { useGenres } from '@/features/search/use-search';
import { api, unwrap } from '@/lib/api/client';
import { toArtwork } from '@/lib/api/mappers';
import { cx } from '@/lib/cx';
import { formatMoment } from '@/lib/dates';
import { formatBytes, formatTime } from '@/lib/format';
import { Loaded, PageBody, panel, SubHeader } from '../admin-page';
import { Footer, footerButton } from '../upload/footer';
import { type Schemas, useAction } from '../use-admin';
import { check, type Details, fromSong, type Genre, type Problems, toInput } from './details';
import { ChangeArtwork, ReplaceAudio } from './replace-dialogs';
import { PublishOptions, SongFields, SongSwitches } from './song-fields';
import { isWorking, SongStatus } from './song-status';

export function SongPage() {
  const { id = '' } = useParams();
  const genres = useGenres();
  const song = useQuery({
    queryKey: ['admin', 'song', id],
    refetchInterval: ({ state }) => (state.data && isWorking(state.data) ? 3000 : false),
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/admin/songs/{song_id}', {
          params: { path: { song_id: id } },
        }),
      ),
  });
  return (
    <>
      <SubHeader title="Edit Song" back="/admin/songs" tag keepBack />
      <PageBody gap="lg">
        <Loaded query={song} what="this song" rowClass="h-28">
          {(data) => genres.data && <Edit key={data.id} song={data} genres={genres.data} />}
        </Loaded>
      </PageBody>
    </>
  );
}

function Edit({ song, genres }: { song: Schemas['AdminSongOut']; genres: readonly Genre[] }) {
  const navigate = useNavigate();
  const [details, setDetails] = useState<Details>(() => fromSong(song, genres));
  const [problems, setProblems] = useState<Problems>({});
  const [open, setOpen] = useState<'audio' | 'artwork' | null>(null);
  const path = { song_id: song.id };

  const save = useAction(
    () => {
      const { publish_status, publish_at, ...rest } = toInput(details);
      return unwrap(
        api.PATCH('/api/v1/admin/songs/{song_id}', {
          params: { path },
          body: {
            ...rest,
            publish_status: publish_status ?? null,
            publish_at: publish_at ?? null,
          },
        }),
      );
    },
    {
      success: `${details.title} is saved`,
      onSuccess: () => void navigate('/admin/songs'),
    },
  );
  const retry = useAction(() => unwrap(api.POST('/api/v1/admin/songs/{song_id}/retry', { params: { path } })), {
    success: 'Trying again',
  });

  const change = (next: Partial<Details>) => {
    setDetails({ ...details, ...next });
    setProblems(Object.fromEntries(Object.entries(problems).filter(([field]) => !(field in next))));
  };
  const close = () => {
    setOpen(null);
  };

  return (
    <div className="grid items-start gap-6 desk:grid-cols-2">
      <section aria-label="Song" className={cx(panel, 'space-y-4 p-4')}>
        <div className="flex items-center gap-4">
          <Artwork artwork={toArtwork(song.artwork)} sizes="112px" priority className="size-28" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="truncate text-title-md">{song.title}</p>
            <p className="text-label-sm text-muted">
              {[
                song.duration_ms ? formatTime(song.duration_ms) : null,
                song.stored_bytes > 0 ? formatBytes(song.stored_bytes) : null,
                `added ${formatMoment(song.created_at)}`,
              ]
                .filter(Boolean)
                .join(' • ')}
            </p>
            <SongStatus song={song} />
          </div>
        </div>
        {song.processing_status === 'failed' && <p className="text-body-sm text-error">{song.failure_detail}</p>}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            pill
            onClick={() => {
              setOpen('audio');
            }}
          >
            <AudioFile className="size-5" />
            Replace audio
          </Button>
          <Button
            variant="secondary"
            pill
            onClick={() => {
              setOpen('artwork');
            }}
          >
            <Image className="size-5" />
            Change artwork
          </Button>
          {song.can_retry && (
            <Button
              variant="secondary"
              pill
              loading={retry.isPending}
              onClick={() => {
                retry.mutate();
              }}
            >
              <RotateCw className="size-5" />
              Prepare again
            </Button>
          )}
        </div>
      </section>
      <div className="space-y-6 desk:col-start-2 desk:row-span-2 desk:row-start-1">
        <SongFields value={details} onChange={change} problems={problems} />
      </div>
      <div className="space-y-6">
        <SongSwitches value={details} onChange={change} />
        <PublishOptions exists value={details} onChange={change} problem={problems.publishAt} />
      </div>
      <Footer>
        <div className="flex items-center gap-3">
          <button
            type="button"
            className={cx(footerButton, 'border border-highest bg-raised over:bg-highest')}
            onClick={() => void navigate('/admin/songs')}
          >
            Cancel
          </button>
          <button
            type="button"
            aria-busy={save.isPending}
            className={cx(
              footerButton,
              'flex items-center justify-center gap-2 bg-accent font-bold text-on-accent over:opacity-90',
            )}
            onClick={() => {
              const found = check(details);
              setProblems(found);
              if (Object.keys(found).length === 0 && !save.isPending) save.mutate();
            }}
          >
            {save.isPending && <LoaderCircle className="size-5 animate-spin" />}
            Save changes
          </button>
        </div>
      </Footer>
      {open === 'audio' && <ReplaceAudio song={song} onClose={close} />}
      {open === 'artwork' && <ChangeArtwork song={song} onClose={close} />}
    </div>
  );
}
