import { Badge } from '@/components/ui/badge';
import { formatMoment } from '@/lib/dates';
import type { Schemas } from '../use-admin';

type Song = Schemas['AdminSongOut'];

const published = {
  published: { label: 'Published', tone: 'accent' },
  scheduled: { label: 'Scheduled', tone: 'info' },
  draft: { label: 'Draft', tone: 'neutral' },
  hidden: { label: 'Hidden', tone: 'danger' },
} as const;

export const isWorking = (song: Song) => song.processing_status === 'queued' || song.processing_status === 'processing';

/** Whether listeners see the song, and whether its file is ready. */
export function SongStatus({ song }: { song: Song }) {
  const { label, tone } = published[song.publish_status];
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <Badge tone={tone} dot>
        {label}
      </Badge>
      {song.publish_status === 'scheduled' && song.publish_at && (
        <span className="text-label-sm text-muted">{formatMoment(song.publish_at)}</span>
      )}
      {isWorking(song) && <Badge tone="info">Preparing</Badge>}
      {/* A song that plays keeps its audio, whatever happens to the file that should replace it. */}
      {song.processing_status === 'failed' && (
        <Badge tone="danger">{song.is_playable ? 'New audio failed' : 'Audio failed'}</Badge>
      )}
      {song.processing_status === 'awaiting_upload' && !song.is_playable && (
        <Badge tone="neutral">No audio yet</Badge>
      )}
    </span>
  );
}
