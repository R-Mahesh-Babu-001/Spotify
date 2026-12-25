import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { create } from 'zustand';
import type { TrackSummary } from '@/components/music/types';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { TextArea, TextField } from '@/components/ui/field';
import { showToast } from '@/components/ui/toast-store';
import { api, ApiError, unwrap } from '@/lib/api/client';
import { onUserChange } from '@/lib/api/session';

type Topic = { kind: 'song'; title: string } | { kind: 'report'; song: TrackSummary } | { kind: 'feedback' };

const useStore = create<{ topic: Topic | null }>()(() => ({ topic: null }));

/** Opens the form to ask for a song, report one, or send feedback. */
export function tellTeam(topic: Topic): void {
  useStore.setState({ topic });
}

const close = () => {
  useStore.setState({ topic: null });
};

onUserChange(close);

/** Render once, in the shell. */
export function TellTeam() {
  const topic = useStore((state) => state.topic);
  return topic && <Form topic={topic} />;
}

const texts = {
  song: {
    title: 'Request a song',
    message: 'Anything else? (optional)',
    thanks: 'Thanks. The team will look for it.',
  },
  report: {
    title: 'Report a problem',
    message: 'What is wrong?',
    thanks: 'Thanks. The team will check the song.',
  },
  feedback: {
    title: 'Send feedback',
    message: 'Your message',
    thanks: 'Thanks. The team will read it.',
  },
};

function Form({ topic }: { topic: Topic }) {
  const [title, setTitle] = useState(topic.kind === 'song' ? topic.title : '');
  const [artist, setArtist] = useState('');
  const [message, setMessage] = useState('');
  const [checked, setChecked] = useState(false);
  const text = texts[topic.kind];
  const missingTitle = topic.kind === 'song' && !title.trim();
  const missingMessage = topic.kind !== 'song' && !message.trim();

  const send = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST('/api/v1/requests', {
          body: {
            kind: topic.kind,
            message: message.trim() || null,
            ...(topic.kind === 'song' && {
              song_title: title,
              artist_name: artist.trim() || null,
            }),
            ...(topic.kind === 'report' && { song_id: topic.song.id }),
          },
        }),
      ),
    onSuccess: () => {
      showToast({ message: text.thanks });
      close();
    },
  });

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={text.title}
      {...(topic.kind === 'report' && { description: topic.song.title })}
      actions={
        <>
          <Button variant="quiet" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" form="tell-team" loading={send.isPending}>
            Send
          </Button>
        </>
      }
    >
      <form
        id="tell-team"
        noValidate
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          setChecked(true);
          if (!missingTitle && !missingMessage && !send.isPending) send.mutate();
        }}
      >
        {send.isError && (
          <p role="alert" className="text-body-md text-error">
            {send.error instanceof ApiError ? send.error.message : 'Couldn’t send it. Check your connection.'}
          </p>
        )}
        {topic.kind === 'song' && (
          <>
            <TextField
              label="Song title"
              required
              background="bar"
              maxLength={200}
              value={title}
              error={checked && missingTitle ? 'Enter the title.' : undefined}
              onChange={(event) => {
                setTitle(event.target.value);
              }}
            />
            <TextField
              label="Artist"
              background="bar"
              maxLength={200}
              value={artist}
              onChange={(event) => {
                setArtist(event.target.value);
              }}
            />
          </>
        )}
        <TextArea
          label={text.message}
          required={topic.kind !== 'song'}
          background="bar"
          rows={4}
          maxLength={1000}
          value={message}
          error={checked && missingMessage ? 'Write a few words.' : undefined}
          onChange={(event) => {
            setMessage(event.target.value);
          }}
        />
        <p className="text-body-sm text-muted">The team sees it together with your name.</p>
      </form>
    </Dialog>
  );
}
