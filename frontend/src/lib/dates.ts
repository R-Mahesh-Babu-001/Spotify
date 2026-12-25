/** The admin area counts days in India, so it also shows times there, wherever the reader is. */
const timeZone = 'Asia/Kolkata';

const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone });
const clock = new Intl.DateTimeFormat('en-US', {
  timeZone,
  hour: 'numeric',
  minute: '2-digit',
});
const shortDay = new Intl.DateTimeFormat('en-US', {
  timeZone,
  month: 'short',
  day: 'numeric',
});
const longDay = new Intl.DateTimeFormat('en-US', {
  timeZone,
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** "Today, 2:15 PM", "Yesterday, 9:14 PM", "May 12, 9:14 PM" */
export function formatMoment(iso: string, now = Date.now()): string {
  const at = new Date(iso);
  const day = dayKey.format(at);
  const name =
    day === dayKey.format(now) ? 'Today' : day === dayKey.format(now - DAY) ? 'Yesterday' : shortDay.format(at);
  return `${name}, ${clock.format(at)}`;
}

/** "Jan 14, 2025" */
export function formatDate(iso: string): string {
  return longDay.format(new Date(iso));
}

/** "Just now", "12m ago", "3h ago", "Yesterday", "5d ago", then the date. */
export function formatAgo(
  iso: string,
  { now = Date.now(), long = false }: { now?: number; long?: boolean } = {},
): string {
  const age = Math.max(0, now - new Date(iso).getTime());
  const minutes = Math.floor(age / MINUTE);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${String(minutes)}${long ? ' min' : 'm'} ago`;
  if (age < DAY) return `${String(Math.floor(minutes / 60))}h ago`;
  const days = Math.floor(age / DAY);
  if (days === 1) return 'Yesterday';
  return days < 30 ? `${String(days)}d ago` : formatDate(iso);
}

/** The label of a chart: "2026-12-25" → "Fri", or "25" when there are many days. */
export function dayLabel(day: string, many = false): string {
  const at = new Date(`${day}T00:00:00Z`);
  return at.toLocaleDateString(
    'en-US',
    many ? { timeZone: 'UTC', day: 'numeric' } : { timeZone: 'UTC', weekday: 'short' },
  );
}

/* India has no daylight saving time, so the difference is always the same. */
const OFFSET = '+05:30';

/** The value of a datetime-local field, read as India time. */
export function fromLocalInput(value: string): string {
  return new Date(`${value}:00${OFFSET}`).toISOString();
}

/** The earliest choice for something that has to be in the future. */
export function nowInput(): string {
  return toLocalInput(Date.now());
}

export function isFuture(iso: string): boolean {
  return Date.parse(iso) > Date.now();
}

export function toLocalInput(at: string | number): string {
  return new Date(new Date(at).getTime() + 5.5 * 60 * MINUTE).toISOString().slice(0, 16);
}
