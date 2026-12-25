import { useState } from 'react';
import { Artwork } from '@/components/music/artwork';
import type { ArtworkSource } from '@/components/music/types';
import { FileButton, FileInput } from '@/components/ui/file-drop';
import { Add, CircleAlert, Crop, Sync } from '@/components/ui/icons';
import { useObjectUrl } from '@/hooks/use-object-url';
import { cx } from '@/lib/cx';
import { CropDialog } from './crop-dialog';
import { IMAGE_ACCEPT, imageProblem } from './files';

const small =
  'relative min-h-10.5 gap-1.5 rounded-full border border-raised bg-bar px-3.5 py-2 text-label-md transition active:scale-95 disabled:opacity-45 over:bg-raised';

type ArtworkFieldProps = {
  title?: string;
  file: File | null;
  /** What the song shows now, while no new picture is chosen. */
  current?: ArtworkSource | null;
  onFile: (file: File) => void;
  disabled?: boolean;
};

export function ArtworkField({
  title = 'Album Artwork',
  file,
  current = null,
  onFile,
  disabled = false,
}: ArtworkFieldProps) {
  const url = useObjectUrl(file);
  // Cropping always starts from the chosen picture, so that it can be done again.
  const [original, setOriginal] = useState<File | null>(null);
  const [cropping, setCropping] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const source = original ?? file;

  const choose = ([chosen]: File[]) => {
    if (!chosen) return;
    const found = imageProblem(chosen);
    setProblem(found);
    if (found) return;
    setOriginal(chosen);
    onFile(chosen);
  };

  return (
    <section aria-label={title} className="space-y-3">
      <h2 className="text-title-sm">{title}</h2>
      <div className="flex items-start gap-4">
        <div className="relative size-28 shrink-0 overflow-hidden rounded-panel border border-raised bg-surface has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus">
          {url || current ? (
            <Artwork artwork={url ? { src: url, srcSet: '' } : current} sizes="112px" priority className="size-full" />
          ) : (
            <span className="grid size-full place-items-center">
              <Add className="size-6 text-accent" />
            </span>
          )}
          <FileInput label="Choose artwork" accept={IMAGE_ACCEPT} onFiles={choose} disabled={disabled} />
        </div>
        <div className="flex-1 space-y-2.5">
          <p className="text-body-sm text-muted">Square 1:1 ratio recommended, at least 1400×1400px.</p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={disabled || !source}
              onClick={() => {
                setCropping(true);
              }}
              className={cx(small, 'inline-flex items-center before:absolute before:inset-x-0 before:-inset-y-1.5')}
            >
              <Crop className="size-4" />
              Crop
            </button>
            <FileButton
              pill
              label={url || current ? 'Replace artwork' : 'Choose an artwork file'}
              accept={IMAGE_ACCEPT}
              onFiles={choose}
              disabled={disabled}
              className={small}
            >
              <Sync className="size-4" />
              {url || current ? 'Replace' : 'Choose'}
            </FileButton>
          </div>
        </div>
      </div>
      {problem && (
        <p role="alert" className="flex items-start gap-1.5 text-body-sm text-error">
          <CircleAlert className="size-4 shrink-0" />
          {problem}
        </p>
      )}
      {cropping && source && (
        <CropDialog
          source={source}
          onCrop={onFile}
          onClose={() => {
            setCropping(false);
          }}
        />
      )}
    </section>
  );
}
