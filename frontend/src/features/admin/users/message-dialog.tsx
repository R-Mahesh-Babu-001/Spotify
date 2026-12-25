import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { TextArea, TextField } from '@/components/ui/field';
import { api, unwrap } from '@/lib/api/client';
import { problemText, type Schemas, useAction } from '../use-admin';

export function MessageDialog({ user, onClose }: { user: Schemas['UserRow']; onClose: () => void }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [checked, setChecked] = useState(false);
  const send = useAction(
    () =>
      unwrap(
        api.POST('/api/v1/admin/users/{user_id}/message', {
          params: { path: { user_id: user.id } },
          body: { title, body },
        }),
      ),
    {
      success: `Message sent to ${user.display_name}`,
      onSuccess: onClose,
      quiet: true,
    },
  );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Send message"
      description={`${user.display_name} sees it under the bell in the app.`}
      actions={
        <>
          <Button variant="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="send-message" loading={send.isPending}>
            Send
          </Button>
        </>
      }
    >
      <form
        id="send-message"
        noValidate
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          setChecked(true);
          if (title.trim() && body.trim()) send.mutate();
        }}
      >
        {send.isError && (
          <p role="alert" className="text-body-md text-error">
            {problemText(send.error)}
          </p>
        )}
        <TextField
          label="Title"
          required
          maxLength={120}
          background="bar"
          value={title}
          error={checked && !title.trim() ? 'Write a title.' : undefined}
          onChange={(event) => {
            setTitle(event.target.value);
          }}
        />
        <TextArea
          label="Message"
          required
          rows={4}
          maxLength={1000}
          background="bar"
          value={body}
          error={checked && !body.trim() ? 'Write a message.' : undefined}
          onChange={(event) => {
            setBody(event.target.value);
          }}
        />
      </form>
    </Dialog>
  );
}
