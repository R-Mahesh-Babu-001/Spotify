import { describe, expect, it } from 'vitest';
import { check, emptyDetails, toInput, withTags } from '../songs/details';
import { cropArea } from './crop';
import { csvTemplate, fromCsvRow, parseCsv } from './csv';
import { audioProblem, titleFromName } from './files';

const genres = [{ id: '1', slug: 'electronic', name: 'Electronic' }];

describe('details from files', () => {
  it('makes a title from a file name', () => {
    expect(titleFromName('03 - Midnight Pulse.flac')).toBe('Midnight Pulse');
    expect(titleFromName('paper_satellites.mp3')).toBe('paper satellites');
    expect(titleFromName('1984.wav')).toBe('1984');
  });

  it('refuses files that are not audio, empty or too large', () => {
    const file = (name: string, size: number) => Object.defineProperty(new File([], name), 'size', { value: size });
    expect(audioProblem(file('a.exe', 5), 200)).toMatch(/Choose an MP3/);
    expect(audioProblem(file('a.mp3', 0), 200)).toMatch(/empty/);
    expect(audioProblem(file('a.mp3', 201_000_000), 200)).toMatch(/200 MB/);
    expect(audioProblem(file('A.FLAC', 5), 200)).toBeNull();
  });

  it('keeps what was typed when tags arrive', () => {
    const typed = { ...emptyDetails, title: 'Mine' };
    const tags = { title: 'Tag', artist: 'Aura Echo', genre: 'electronic' };
    expect(withTags(typed, tags, 'File', genres)).toMatchObject({
      title: 'Mine',
      artist: 'Aura Echo',
      genre: 'electronic',
    });
  });
});

describe('CSV', () => {
  it('reads quotes, line breaks and semicolons', () => {
    expect(parseCsv('\uFEFFFile;Title\r\na.mp3;"Say ""hi""; now\nagain"\r\n\r\n')).toEqual([
      { file: 'a.mp3', title: 'Say "hi"; now\nagain' },
    ]);
  });

  it('has a template with every column, and no example that could be uploaded by mistake', () => {
    expect(parseCsv(csvTemplate)).toEqual([]);
    const line = 'my-song.flac,Low Tide,Nadia Vance,Electronic,,English,,"Nocturnal, Chill",2026-12-25,no,,';
    const [row] = parseCsv(csvTemplate + line);
    expect(row && fromCsvRow(row, genres)).toEqual({
      title: 'Low Tide',
      artist: 'Nadia Vance',
      genre: 'electronic',
      language: 'English',
      moods: ['Nocturnal', 'Chill'],
      releaseDate: '2026-12-25',
      explicit: false,
    });
  });
});

describe('before sending', () => {
  const complete = { ...emptyDetails, title: ' Low Tide ', artist: 'Nadia Vance', genre: 'electronic' };

  it('asks for the required details and a time in the future', () => {
    expect(Object.keys(check(emptyDetails))).toEqual(['title', 'artist', 'genre']);
    const now = Date.parse('2026-12-25T04:00:00Z'); // 9:30 in India
    const at = (publishAt: string) => check({ ...complete, mode: 'schedule', publishAt }, now).publishAt;
    expect([at(''), at('2026-12-25T09:30'), at('2026-12-25T09:31')]).toEqual([
      'Choose a date and time.',
      'Choose a time in the future.',
      undefined,
    ]);
  });

  it('sends India time as UTC, and empty fields as null', () => {
    const input = toInput({ ...complete, mode: 'schedule', publishAt: '2026-12-25T09:30' });
    expect(input).toMatchObject({
      title: 'Low Tide',
      album: null,
      publish_status: 'scheduled',
      publish_at: '2026-12-25T04:00:00.000Z',
    });
  });

  it('crops the chosen square', () => {
    expect(cropArea(300, 200, { zoom: 2, x: 1, y: 0.5 })).toEqual({ side: 100, left: 200, top: 50 });
  });
});
