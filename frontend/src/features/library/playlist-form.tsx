import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useAppConfig } from '@/features/shell/app-config';
import { ApiError } from '@/lib/api/client';
import type { PlaylistDetails } from './playlists';

type PlaylistFormProps = {
  heading: string;
  initial?: PlaylistDetails;
  submitLabel: string;
  /** Closes the form when it succeeds, and shows the reason when it fails. */
  onSubmit: (details: PlaylistDetails) => Promise<void>;
  onClose: () => void;
};

const EMPTY: PlaylistDetails = { title: '', description: '', is_public: false };

/** Render it only while it is open, so that it always starts fresh. */
export function PlaylistForm({ heading, initial = EMPTY, submitLabel, onSubmit, onClose }: PlaylistFormProps) {
  const formId = useId();
  const { name } = useAppConfig();
  const [details, setDetails] = useState(initial);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function submit() {
    const title = details.title.trim();
    if (!title) {
      setError('Enter a name.');
      return;
    }
    setSaving(true);
    try {
      await onSubmit({ ...details, title, description: details.description.trim() });
      onClose();
    } catch (problem) {
      setSaving(false);
      setError(problem instanceof ApiError ? problem.message : 'Couldn’t save it. Check your connection.');
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={heading}
      actions={
        <>
          <Button variant="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={saving}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          // React also sends events of dialogs to the elements that opened them.
          event.stopPropagation();
          void submit();
        }}
        className="flex flex-col gap-4"
      >
        <Input
          label="Name"
          maxLength={200}
          value={details.title}
          error={error}
          onChange={(event) => {
            setError(undefined);
            setDetails({ ...details, title: event.target.value });
          }}
        />
        <Input
          label="Description"
          maxLength={1000}
          value={details.description}
          onChange={(event) => {
            setDetails({ ...details, description: event.target.value });
          }}
        />
        <Switch
          label="Public"
          hint={`Everybody on ${name} who has the link can listen.`}
          checked={details.is_public}
          onChange={(isPublic) => {
            setDetails({ ...details, is_public: isPublic });
          }}
        />
      </form>
    </Dialog>
  );
}
