import { useState } from 'react';
import { cx } from '@/lib/cx';
import type { ArtworkSource } from './types';

type ArtworkProps = {
  artwork: ArtworkSource | null;
  /** Leave empty when the title is written next to the image. */
  alt?: string;
  /** Displayed width, as in the `sizes` attribute, so the browser picks the right file. */
  sizes?: string;
  /** Load at once, for the main image of a screen. */
  priority?: boolean;
  shape?: 'square' | 'portrait';
  className?: string;
};

/** Keeps its space while loading, and shows a quiet mark if there is no image. */
export function Artwork({
  artwork,
  alt = '',
  sizes,
  priority = false,
  shape = 'square',
  className,
}: ArtworkProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = artwork !== null && failedSrc !== artwork.src;

  return (
    <div
      className={cx(
        'relative shrink-0 overflow-hidden rounded-art bg-raised',
        shape === 'square' ? 'aspect-square' : 'aspect-4/5',
        className,
      )}
    >
      {showImage ? (
        <img
          src={artwork.src}
          srcSet={artwork.srcSet}
          sizes={sizes}
          alt={alt}
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : 'auto'}
          decoding="async"
          draggable={false}
          onError={() => {
            setFailedSrc(artwork.src);
          }}
          className="absolute inset-0 size-full object-cover"
        />
      ) : (
        <svg
          viewBox="0 0 64 64"
          role={alt ? 'img' : undefined}
          aria-label={alt || undefined}
          aria-hidden={alt ? undefined : true}
          className="absolute inset-0 m-auto w-1/2 text-control"
          fill="currentColor"
        >
          <rect x="6" y="26" width="6" height="12" rx="2" />
          <rect x="18" y="12" width="6" height="40" rx="2" />
          <rect x="30" y="20" width="6" height="24" rx="2" />
          <rect x="42" y="28" width="16" height="8" rx="2" />
        </svg>
      )}
    </div>
  );
}
