import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Artwork } from '@/components/music/artwork';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { IconButton } from '@/components/ui/icon-button';
import { AddCircle, CircleCheck } from '@/components/ui/icons';
import { SearchField } from '@/components/ui/search-field';
import { useDebounced } from '@/features/search/use-search';
import { api, unwrap } from '@/lib/api/client';
import { toArtwork } from '@/lib/api/mappers';
import { Loaded, Nothing } from '../admin-page';
import type { Schemas } from '../use-admin';

export type PickedSong = Schemas['SongOut'];

type SongPickerProps = {
  title: string;
  chosen: readonly PickedSong[];
  max: number;
  onAdd: (song: PickedSong) => void;
  onClose: () => void;
};

/** Finds published songs and adds them one by one. */
export function SongPicker({ title, chosen, max, onAdd, onClose }: SongPickerProps) {
  const [text, setText] = useState('');
  const q = useDebounced(text.trim().slice(0, 100), 250);
  const songs = useQuery({
    queryKey: ['admin', 'songs', 'pick', q],
    placeholderData: (previous) => previous,
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/admin/songs', {
          params: {
            query: {
              publish_status: 'published',
              sort: q ? 'title' : 'newest',
              limit: 20,
              ...(q && { q }),
            },
          },
        }),
      ),
  });
  const full = chosen.length >= max;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={title}
      {...(full && { description: `${String(max)} songs is the most.` })}
      actions={<Button onClick={onClose}>Done</Button>}
    >
      <SearchField
        label="Search songs"
        placeholder="Title or artist"
        look="compact"
        value={text}
        onValueChange={setText}
      />
      <div className="h-80 overflow-y-auto">
        <Loaded query={songs} what="the songs" rowClass="h-14">
          {({ items }) =>
            items.length === 0 ? (
              <Nothing>No published song matches.</Nothing>
            ) : (
              <ul aria-label="Published songs">
                {items.map((song) => {
                  const added = chosen.some(({ id }) => id === song.id);
                  return (
                    <li key={song.id} className="flex min-h-14 items-center gap-3 py-1">
                      <Artwork artwork={toArtwork(song.artwork)} sizes="40px" className="size-10" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-title-sm">{song.title}</span>
                        <span className="block truncate text-body-sm text-muted">{song.artist.name}</span>
                      </span>
                      {added ? (
                        <span className="grid size-touch place-items-center text-accent">
                          <CircleCheck />
                          <span className="sr-only">Added</span>
                        </span>
                      ) : (
                        <IconButton
                          icon={AddCircle}
                          label={`Add ${song.title}`}
                          disabled={full}
                          onClick={() => {
                            onAdd(song);
                          }}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            )
          }
        </Loaded>
      </div>
    </Dialog>
  );
}
