export type Crop = {
  /** 1 shows as much as fits in a square. */
  zoom: number;
  /** Where the square is, from 0 (left, top) to 1 (right, bottom). */
  x: number;
  y: number;
};

const MAX_SIDE = 2000;

/** The part of the picture inside the square, in its own pixels. */
export function cropArea(width: number, height: number, { zoom, x, y }: Crop) {
  const side = Math.min(width, height) / zoom;
  return { side, left: (width - side) * x, top: (height - side) * y };
}

export async function cropImage(source: Blob, crop: Crop): Promise<File> {
  const picture = await createImageBitmap(source);
  const { side, left, top } = cropArea(picture.width, picture.height, crop);
  const size = Math.round(Math.min(side, MAX_SIDE));
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  canvas.getContext('2d')?.drawImage(picture, left, top, side, side, 0, 0, size, size);
  picture.close();
  const result = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/jpeg', 0.92);
  });
  if (!result) throw new Error('The picture could not be cropped.');
  return new File([result], 'cover.jpg', { type: 'image/jpeg' });
}
