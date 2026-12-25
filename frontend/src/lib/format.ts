/** 65000 → "1:05", 3725000 → "1:02:05" */
export function formatTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, '0');
  return hours > 0
    ? `${String(hours)}:${String(minutes).padStart(2, '0')}:${seconds}`
    : `${String(minutes)}:${seconds}`;
}

/** 65000 → "1 minute 5 seconds", for screen readers */
export function spokenTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const units: [number, string][] = [
    [Math.floor(total / 3600), 'hour'],
    [Math.floor((total % 3600) / 60), 'minute'],
    [total % 60, 'second'],
  ];
  const spoken = units
    .filter(([amount]) => amount > 0)
    .map(([amount, unit]) => `${String(amount)} ${unit}${amount === 1 ? '' : 's'}`);
  return spoken.join(' ') || '0 seconds';
}

/** 1 → "1 song", 2 → "2 songs" */
export function count(amount: number, unit: string): string {
  return `${String(amount)} ${unit}${amount === 1 ? '' : 's'}`;
}

/** 3840000 → "1 hr 4 min", 192000 → "3 min" */
export function formatLength(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours > 0 && `${String(hours)} hr`, rest > 0 && `${String(rest)} min`].filter(Boolean).join(' ');
}

/** 142800 → "142.8K", 24180 → "24,180": short only from the given size on. */
export function formatNumber(value: number, shortFrom = 100_000): string {
  if (value < shortFrom) return value.toLocaleString('en-US');
  return new Intl.NumberFormat('en-US', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value);
}

/** 87300000 → "24h 15m", 1920000 → "32m", 20000 → "20s" */
export function formatHours(ms: number): string {
  if (ms > 0 && ms < 60_000) return `${String(Math.max(1, Math.round(ms / 1000)))}s`;
  const minutes = Math.round(ms / 60_000);
  const hours = Math.floor(minutes / 60);
  if (hours >= 1000) return `${hours.toLocaleString('en-US')} hrs`;
  return hours > 0 ? `${String(hours)}h ${String(minutes % 60)}m` : `${String(minutes)}m`;
}

/** 228000 → "3m 48s" */
export function formatPlayed(ms: number): string {
  const seconds = Math.round(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  return minutes > 0 ? `${String(minutes)}m ${String(seconds % 60).padStart(2, '0')}s` : `${String(seconds)}s`;
}

/** 12.4 → "+12.4%", -3 → "−3%" */
export function formatChange(change: number): string {
  const amount = Math.abs(change).toLocaleString('en-US', {
    maximumFractionDigits: 1,
  });
  return `${change < 0 ? '−' : '+'}${amount}%`;
}

export function formatPercent(value: number): string {
  return `${value.toLocaleString('en-US', { maximumFractionDigits: 1 })}%`;
}

/** 42800000 → "42.8 MB" */
export function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit++;
  }
  return `${value.toLocaleString('en-US', { maximumFractionDigits: unit < 2 ? 0 : 1 })} ${units[unit] ?? ''}`;
}
