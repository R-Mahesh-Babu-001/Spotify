import { Check, CircleAlert, Download } from 'lucide-react';
import type { ComponentProps } from 'react';
import { cx } from '@/lib/cx';
import { Tooltip } from '../ui/tooltip';
import type { DownloadStatus } from './types';

type DownloadButtonProps = Omit<ComponentProps<'button'>, 'children' | 'aria-label'> & {
  status: DownloadStatus;
  /** What is being downloaded, for screen readers. */
  itemName: string;
};

const RADIUS = 13;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function describe(status: DownloadStatus): string {
  switch (status.state) {
    case 'none':
      return 'Download';
    case 'queued':
      return 'Waiting to download. Cancel';
    case 'downloading':
      return `Downloading, ${String(Math.round(status.percent))}%. Cancel`;
    case 'downloaded':
      return 'Downloaded. Remove';
    case 'failed':
      return 'Download failed. Try again';
  }
}

export function DownloadButton({ status, itemName, className, ...props }: DownloadButtonProps) {
  const label = describe(status);
  const active = status.state === 'queued' || status.state === 'downloading';
  const percent = status.state === 'downloading' ? status.percent : 0;

  return (
    <Tooltip label={label}>
      <button
        type="button"
        aria-label={`${label}: ${itemName}`}
        className={cx(
          'relative inline-flex size-touch shrink-0 items-center justify-center rounded-panel transition over:bg-raised disabled:opacity-45 dense:size-9',
          status.state === 'failed' ? 'text-error' : 'text-ink',
          className,
        )}
        {...props}
      >
        {active ? (
          <>
            <svg
              aria-hidden="true"
              viewBox="0 0 32 32"
              fill="none"
              strokeWidth="2.5"
              className={cx('size-7 -rotate-90', status.state === 'queued' && 'animate-pulse')}
            >
              <circle cx="16" cy="16" r={RADIUS} className="stroke-control/50" />
              <circle
                cx="16"
                cy="16"
                r={RADIUS}
                strokeLinecap="round"
                strokeDasharray={CIRCUMFERENCE}
                strokeDashoffset={CIRCUMFERENCE * (1 - percent / 100)}
                className={cx('stroke-ink transition-all', percent === 0 && 'opacity-0')}
              />
            </svg>
            <span aria-hidden="true" className="absolute size-2 rounded-[2px] bg-current" />
          </>
        ) : status.state === 'downloaded' ? (
          <span aria-hidden="true" className="grid size-5 place-items-center rounded-full bg-ink text-canvas">
            <Check className="size-3.5" strokeWidth={3} />
          </span>
        ) : status.state === 'failed' ? (
          <CircleAlert aria-hidden="true" className="size-5" />
        ) : (
          <Download aria-hidden="true" className="size-5" />
        )}
      </button>
    </Tooltip>
  );
}
