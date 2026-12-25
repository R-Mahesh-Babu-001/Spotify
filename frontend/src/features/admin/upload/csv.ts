import { type Details, findGenre, type Genre } from '../songs/details';

/** Reads CSV as spreadsheets write it: quotes, line breaks inside quotes, commas or semicolons. */
export function parseCsv(text: string): Record<string, string>[] {
  const source = text.replace(/^\uFEFF/, '');
  const firstLine = source.split(/\r?\n/, 1)[0] ?? '';
  const separator = firstLine.split(';').length > firstLine.split(',').length ? ';' : ',';
  const rows: string[][] = [[]];
  let field = '';
  let quoted = false;
  const endField = () => {
    rows.at(-1)?.push(field);
    field = '';
  };
  for (let at = 0; at < source.length; at++) {
    const char = source[at] ?? '';
    if (quoted) {
      if (char !== '"') field += char;
      else if (source[at + 1] === '"') {
        field += '"';
        at++;
      } else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === separator) endField();
    else if (char === '\n') {
      endField();
      rows.push([]);
    } else if (char !== '\r') field += char;
  }
  endField();
  const [names = [], ...lines] = rows.filter((row) => row.some((value) => value.trim()));
  const keys = names.map((name) => name.trim().toLowerCase().replaceAll(' ', '_'));
  return lines.map((line) => Object.fromEntries(keys.map((key, index) => [key, line[index]?.trim() ?? ''])));
}

const columns = [
  ...['file', 'title', 'artist', 'genre', 'album', 'language', 'featured_artists', 'moods'],
  ...['release_date', 'explicit', 'credits', 'lyrics'],
];

export const csvTemplate = `\uFEFF${columns.join(',')}\r\nmy-song.flac,Midnight Pulse,Kaelen Vance,Electronic,,English,,"Nocturnal, Chill",2026-12-25,no,,\r\n`;

const yes = (value: string) => /^(yes|true|1|y)$/i.test(value);

/** What a line of the file says about a song. Empty cells change nothing. */
export function fromCsvRow(row: Record<string, string>, genres: readonly Genre[]): Partial<Details> {
  const releaseDate = row.release_date ?? '';
  const genre = findGenre(genres, row.genre);
  const moods = (row.moods ?? '')
    .split(/[,;|]/)
    .map((mood) => mood.trim())
    .filter(Boolean);
  return {
    ...(row.title && { title: row.title }),
    ...(row.artist && { artist: row.artist }),
    ...(genre && { genre }),
    ...(row.album && { album: row.album }),
    ...(row.language && { language: row.language }),
    ...(row.featured_artists && { featured: row.featured_artists }),
    ...(moods.length > 0 && { moods: moods.slice(0, 10) }),
    ...(/^\d{4}-\d{2}-\d{2}$/.test(releaseDate) && { releaseDate }),
    ...(row.explicit && { explicit: yes(row.explicit) }),
    ...(row.credits && { credits: row.credits }),
    ...(row.lyrics && { lyrics: row.lyrics }),
  };
}
