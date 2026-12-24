import type { CSSProperties } from 'react';

/** Sets the cover color for `bg-tint` and `bg-tint-fade`, which mix it with the theme. */
export function tintStyle(tint: string | null | undefined): CSSProperties | undefined {
  return tint ? ({ '--tint': tint } as CSSProperties) : undefined;
}
