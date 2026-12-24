import { Link } from 'react-router';
import type { Genre } from '@/lib/catalog';

/** A different rhythm for each genre, worked out from its name. */
function rhythm(slug: string): number[] {
  let seed = Array.from(slug).reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9973, 7);
  return Array.from({ length: 22 }, (_, i) => {
    seed = (seed * 137 + 71) % 9973;
    return 14 + (seed % 46) + 26 * Math.abs(Math.sin(i * (0.3 + (slug.length % 5) * 0.14)));
  });
}

export function GenreTile({ genre }: { genre: Genre }) {
  return (
    <Link
      to={`/genre/${genre.slug}`}
      style={{ backgroundColor: genre.color }}
      className="relative flex h-28 items-start overflow-hidden rounded-panel p-4 text-on-accent transition-transform over:-translate-y-0.5"
    >
      <span className="relative font-display text-lg leading-tight font-bold">{genre.name}</span>
      <svg
        aria-hidden="true"
        viewBox="0 0 220 100"
        preserveAspectRatio="none"
        className="absolute inset-x-0 bottom-0 h-3/5 w-full opacity-25"
        fill="currentColor"
      >
        {rhythm(genre.slug).map((height, index) => (
          <rect key={index} x={index * 10 + 1} y={100 - height} width="6" height={height} />
        ))}
      </svg>
    </Link>
  );
}
