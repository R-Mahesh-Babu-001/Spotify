import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { showToast } from '@/components/ui/toast-store';
import { api, unwrap } from '@/lib/api/client';
import { toArtwork } from '@/lib/api/mappers';
import { ArtworkField } from '../upload/artwork-field';
import { AudioField } from '../upload/audio-field';
import { TransferStatus } from '../upload/footer';
import { sendImage, Transfer, UploadError } from '../upload/send';
import { isAtRisk, useTransfer } from '../upload/use-transfer';
import { LeaveWarning } from '../leave-warning';
import { problemText, type Schemas, useAction } from '../use-admin';

type Props = { song: Schemas['AdminSongOut']; onClose: () => void };

export function ReplaceAudio({ song, onClose }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const transfer = useTransfer(() => {
    showToast({ message: `${song.title} has new audio` });
    onClose();
  });
  const idle = transfer.state.step === 'idle';
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        // Escape should not lose an upload by accident.
        if (!open && !transfer.busy) onClose();
      }}
      title="Replace audio"
      description={`Listeners hear the old version of ${song.title} until the new one is ready.`}
      actions={
        idle && (
          <>
            <Button variant="quiet" onClick={onClose}>
              Cancel
            </Button>
            <Button
              disabled={!file}
              onClick={() => {
                if (file) transfer.start(Transfer.replacement(song.id, file));
              }}
            >
              Replace audio
            </Button>
          </>
        )
      }
    >
      <LeaveWarning
        when={isAtRisk(transfer.state)}
        description="The new audio is still uploading and will not be used. The song keeps the audio it has."
      />
      <AudioField file={file} onFile={setFile} disabled={!idle} />
      {transfer.state.step !== 'idle' && (
        <TransferStatus
          state={transfer.state}
          name={file?.name ?? song.title}
          onRetry={transfer.retry}
          onCancel={transfer.cancel}
          cancelLabel="Choose another"
        />
      )}
    </Dialog>
  );
}

export function ChangeArtwork({ song, onClose }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const save = useAction(
    async (picture: File) => {
      const image_id = await sendImage(picture);
      return unwrap(
        api.PATCH('/api/v1/admin/songs/{song_id}', {
          params: { path: { song_id: song.id } },
          body: { image_id },
        }),
      );
    },
    {
      success: `${song.title} has new artwork`,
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
      title="Change artwork"
      description={song.title}
      actions={
        <>
          <Button variant="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!file}
            loading={save.isPending}
            onClick={() => {
              if (file) save.mutate(file);
            }}
          >
            Save
          </Button>
        </>
      }
    >
      <ArtworkField file={file} current={toArtwork(song.artwork)} onFile={setFile} disabled={save.isPending} />
      {save.isError && (
        <p role="alert" className="text-body-md text-error">
          {save.error instanceof UploadError ? save.error.message : problemText(save.error)}
        </p>
      )}
    </Dialog>
  );
}
