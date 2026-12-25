import type { ReactNode } from 'react';
import { type Action, Press } from '@/components/ui/press';
import { Artwork } from './artwork';
import type { ArtworkSource } from './types';

type LibraryRowProps = {
  title: string;
  detail: string;
  artwork: ArtworkSource | null;
  action: Action;
  menu?: ReactNode;
};

const areaClass = 'relative flex min-w-0 flex-1 items-center gap-3 rounded-art text-left';

export function LibraryRow({ title, detail, artwork, action, menu }: LibraryRowProps) {
  const content = (
    <>
      <Artwork artwork={artwork} sizes="56px" className="size-14" />
      <span className="min-w-0 flex-1">
        {typeof action !== 'string' && <span className="sr-only">Play </span>}
        <span className="block truncate text-body-lg font-semibold text-bright">{title}</span>
        <span className="block truncate text-body-sm leading-normal text-neutral">{detail}</span>
      </span>
    </>
  );
  return (
    <div className="flex min-h-18 items-center gap-3 rounded-panel border border-line bg-card p-2 transition-colors over:bg-card-hover">
      <Press action={action} className={areaClass}>
        {content}
      </Press>
      {menu}
    </div>
  );
}
