import { useId, useRef } from 'react';
import { useWidth } from '@/hooks/use-width';
import { cx } from '@/lib/cx';
import { dayLabel } from '@/lib/dates';
import { formatHours, formatNumber } from '@/lib/format';
import type { Schemas } from '../use-admin';
import { niceStep, threeHourBlocks } from './scale';

type Days = readonly Schemas['DayCount'][];

/** The same numbers for people who can't see the chart. */
function DaysTable({ caption, days, format }: { caption: string; days: Days; format: (value: number) => string }) {
  return (
    <div className="sr-only">
      <table>
        <caption>{caption}</caption>
        <tbody>
          {days.map(({ day, value }) => (
            <tr key={day}>
              <th scope="row">{day}</th>
              <td>{format(value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* Coordinates of the Stitch drawing. Only the width grows on larger screens. */
const HEIGHT = 130;
const LINES = [15, 45, 75, 105];
const BASE = 105;
const TOP = 15;

export function LineChart({ days }: { days: Days }) {
  const box = useRef<HTMLDivElement>(null);
  const width = Math.max(320, Math.round(useWidth(box) * (HEIGHT / 160)));
  const gradient = useId();
  const step = niceStep(Math.max(0, ...days.map(({ value }) => value)), LINES.length - 1);
  const top = step * (LINES.length - 1);
  const points = days.map(({ day, value }, index) => ({
    day,
    x: 32 + (index * (width - 44)) / Math.max(1, days.length - 1),
    y: BASE - (value / top) * (BASE - TOP),
  }));
  const last = points.at(-1);
  const line = points.map(({ x, y }, index) => `${index === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const many = days.length > 7;
  const every = many ? Math.ceil(days.length / (width > 600 ? 15 : 6)) : 1;

  return (
    <div ref={box} className="relative h-40 w-full">
      <svg viewBox={`0 0 ${String(width)} ${String(HEIGHT)}`} aria-hidden="true" className="size-full overflow-visible">
        <defs>
          <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopOpacity="0.28" className="[stop-color:var(--color-accent)]" />
            <stop offset="100%" stopOpacity="0" className="[stop-color:var(--color-accent)]" />
          </linearGradient>
        </defs>
        {LINES.map((y, index) => (
          <g key={y}>
            <line x1="28" x2={width - 8} y1={y} y2={y} strokeWidth="1" className="stroke-raised" />
            <text x="0" y={y + 4} fontSize="10" className="fill-outline">
              {formatNumber(top - index * step, 1000)}
            </text>
          </g>
        ))}
        {last && (
          <path
            d={`${line} L ${last.x.toFixed(1)} ${String(BASE)} L 32 ${String(BASE)} Z`}
            fill={`url(#${gradient})`}
          />
        )}
        <path
          d={line}
          fill="none"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="stroke-accent"
        />
        {points.map(({ day, x, y }, index) => {
          const isLast = index === points.length - 1;
          return (
            <g key={day}>
              {(!many || isLast) && (
                <circle
                  cx={x}
                  cy={y}
                  r={isLast ? 4 : 3}
                  strokeWidth={isLast ? 1.5 : 0}
                  className="fill-accent stroke-stage"
                />
              )}
              {(points.length - 1 - index) % every === 0 && (
                <text
                  x={x}
                  y="124"
                  fontSize="10"
                  textAnchor="middle"
                  fontWeight={isLast ? 600 : 400}
                  className={isLast ? 'fill-ink' : 'fill-outline'}
                >
                  {dayLabel(day, many)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <DaysTable caption="Plays per day" days={days} format={(value) => formatNumber(value)} />
    </div>
  );
}

const MINUTE = 60_000;

/** Values are milliseconds. */
export function BarChart({ days, caption }: { days: Days; caption: string }) {
  const minutes = days.map(({ day, value }) => ({
    day,
    value: value / MINUTE,
  }));
  const half = niceStep(Math.max(0, ...minutes.map(({ value }) => value)), 2);
  const many = days.length > 7;
  return (
    <div className="relative pt-2">
      <div aria-hidden="true">
        <div className="flex">
          <div className="flex h-32 flex-col justify-between pr-2 text-right text-label-sm text-outline">
            {[2 * half, half, 0].map((value) => (
              <span key={value}>{value}m</span>
            ))}
          </div>
          <div className="relative flex h-32 flex-1 items-end justify-between border-b border-l border-raised px-2 pt-2">
            <div className="absolute inset-x-0 top-0 border-t border-raised/60" />
            <div className="absolute inset-x-0 top-1/2 border-t border-raised/60" />
            {minutes.map(({ day, value }) => (
              <div key={day} className={cx('relative flex h-full items-end justify-center', !many && 'w-6')}>
                <div
                  title={`${String(Math.round(value))}m`}
                  className={cx('rounded-t-check bg-accent', many ? 'w-1.5' : 'w-3.5')}
                  style={{ height: `${String((value / (2 * half)) * 100)}%` }}
                />
              </div>
            ))}
          </div>
        </div>
        <div className="mt-2 flex justify-between pr-2 pl-8 text-label-sm text-outline">
          {days.map(({ day }) => (
            <span key={day} className="w-6 text-center">
              {dayLabel(day, many)}
            </span>
          ))}
        </div>
      </div>
      <DaysTable caption={caption} days={days} format={formatHours} />
    </div>
  );
}

const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const row = 'grid grid-cols-[28px_repeat(8,1fr)] items-center gap-1';

function shade(value: number, max: number): string {
  if (value === 0 || max === 0) return 'bg-raised';
  const share = value / max;
  if (share > 0.8) return 'bg-accent';
  if (share > 0.6) return 'bg-accent/75';
  if (share > 0.4) return 'bg-accent/55';
  return share > 0.2 ? 'bg-accent/40' : 'bg-accent/25';
}

const hourName = (hour: number) => `${String(hour % 24).padStart(2, '0')}:00`;

export function Heatmap({ days }: { days: readonly (readonly number[])[] }) {
  const blocks = days.map(threeHourBlocks);
  const max = Math.max(0, ...blocks.flat());
  return (
    <div className="relative">
      <div aria-hidden="true">
        <div className="space-y-1.5">
          {blocks.map((values, day) => (
            <div key={weekdays[day]} className={row}>
              <span className="text-label-sm text-muted">{weekdays[day]}</span>
              {values.map((value, block) => (
                <div
                  key={block}
                  title={`${weekdays[day] ?? ''} ${hourName(block * 3)} – ${hourName(block * 3 + 3)}: ${formatNumber(value)} plays`}
                  className={cx('h-5 rounded-check', shade(value, max))}
                />
              ))}
            </div>
          ))}
        </div>
        {/* Each label stands under the column where that hour starts. */}
        <div className="mt-2 grid grid-cols-[28px_repeat(4,1fr)] gap-1 text-label-sm text-muted">
          <span />
          {[0, 6, 12, 18].map((hour) => (
            <span key={hour}>{hourName(hour)}</span>
          ))}
        </div>
      </div>
      <div className="sr-only">
        <table>
          <caption>Plays by weekday and hour</caption>
          <thead>
            <tr>
              <th scope="col">Day</th>
              {Array.from({ length: 8 }, (_, block) => (
                <th key={block} scope="col">{`${hourName(block * 3)} to ${hourName(block * 3 + 3)}`}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {blocks.map((values, day) => (
              <tr key={weekdays[day]}>
                <th scope="row">{weekdays[day]}</th>
                {values.map((value, block) => (
                  <td key={block}>{value}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function HeatmapKey() {
  return (
    <div aria-hidden="true" className="flex items-center gap-1 text-label-sm text-muted">
      <span className="mr-1">Less</span>
      {['bg-raised', 'bg-accent/25', 'bg-accent/55', 'bg-accent'].map((color) => (
        <span key={color} className={cx('size-2.5 rounded-check', color)} />
      ))}
      <span className="ml-1">More</span>
    </div>
  );
}
