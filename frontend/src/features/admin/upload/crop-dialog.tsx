import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Slider } from '@/components/ui/slider';
import { showToast } from '@/components/ui/toast-store';
import { useObjectUrl } from '@/hooks/use-object-url';
import { type Crop, cropArea, cropImage } from './crop';

type CropDialogProps = {
  source: File;
  onCrop: (file: File) => void;
  onClose: () => void;
};

/** Choose the square: drag the picture, or use the sliders. */
export function CropDialog({ source, onCrop, onClose }: CropDialogProps) {
  const url = useObjectUrl(source);
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; from: Crop } | null>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [crop, setCrop] = useState<Crop>({ zoom: 1, x: 0.5, y: 0.5 });
  const [saving, setSaving] = useState(false);

  const area = size && cropArea(size.width, size.height, crop);
  const clamp = (value: number) => Math.min(1, Math.max(0, value));

  async function save() {
    setSaving(true);
    try {
      onCrop(await cropImage(source, crop));
      onClose();
    } catch {
      setSaving(false);
      showToast({
        tone: 'error',
        message: 'This picture couldn’t be cropped. Try another one.',
      });
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Crop artwork"
      actions={
        <>
          <Button variant="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={saving} disabled={!size} onClick={() => void save()}>
            Use this part
          </Button>
        </>
      }
    >
      <div
        ref={frame}
        className="relative mx-auto aspect-square w-full max-w-72 cursor-grab touch-none overflow-hidden rounded-panel bg-raised active:cursor-grabbing"
        onPointerDown={(event) => {
          drag.current = { x: event.clientX, y: event.clientY, from: crop };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const from = drag.current;
          const width = frame.current?.clientWidth;
          if (!from || !size || !area || !width) return;
          const scale = area.side / width;
          const freeX = size.width - area.side;
          const freeY = size.height - area.side;
          setCrop({
            ...crop,
            x: freeX > 0 ? clamp(from.from.x - ((event.clientX - from.x) * scale) / freeX) : 0.5,
            y: freeY > 0 ? clamp(from.from.y - ((event.clientY - from.y) * scale) / freeY) : 0.5,
          });
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
      >
        {url && (
          <img
            src={url}
            alt="The part that will be used"
            draggable={false}
            onLoad={(event) => {
              setSize({
                width: event.currentTarget.naturalWidth,
                height: event.currentTarget.naturalHeight,
              });
            }}
            className="absolute max-w-none"
            style={
              size && area
                ? {
                    width: `${String((size.width / area.side) * 100)}%`,
                    left: `${String((-area.left / area.side) * 100)}%`,
                    top: `${String((-area.top / area.side) * 100)}%`,
                  }
                : { opacity: 0 }
            }
          />
        )}
      </div>
      <div className="grid grid-cols-[auto_1fr] items-center gap-x-4">
        {(
          [
            ['Zoom', 'zoom', 1, 4],
            ['Left to right', 'x', 0, 1],
            ['Top to bottom', 'y', 0, 1],
          ] as const
        ).map(([label, key, min, max]) => (
          <div key={key} className="contents">
            <span aria-hidden="true" className="text-label-md text-muted">
              {label}
            </span>
            <Slider
              label={label}
              min={min}
              max={max}
              step={0.01}
              value={crop[key]}
              valueText={
                key === 'zoom'
                  ? `${String(Math.round(crop.zoom * 100))} percent`
                  : `${String(Math.round(crop[key] * 100))} percent`
              }
              onValueChange={(value) => {
                setCrop({ ...crop, [key]: value });
              }}
            />
          </div>
        ))}
      </div>
    </Dialog>
  );
}
