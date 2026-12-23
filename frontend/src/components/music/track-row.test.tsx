import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { type TrackActions, TrackRow } from './track-row';
import type { TrackSummary } from './types';

const track: TrackSummary = {
  id: '1',
  title: 'Lanterns',
  artists: [{ id: 'a', name: 'Mira' }],
  album: { id: 'b', name: 'Harbor' },
  durationMs: 65_000,
  explicit: true,
  available: true,
  artwork: null,
};

function setup(props: Partial<Parameters<typeof TrackRow>[0]> = {}) {
  const actions = {
    onTogglePlay: vi.fn(),
    onToggleLike: vi.fn(),
    onPlayNext: vi.fn(),
    onAddToQueue: vi.fn(),
    onAddToPlaylist: vi.fn(),
    onToggleDownload: vi.fn(),
    onGoToArtist: vi.fn(),
    onGoToAlbum: vi.fn(),
    onShare: vi.fn(),
  } satisfies TrackActions;
  const onSelect = vi.fn();
  render(<TrackRow track={track} actions={actions} onSelect={onSelect} {...props} />);
  return { actions, onSelect, title: screen.getByText('Lanterns') };
}

it('selects on click and plays on double-click with a mouse', () => {
  const { actions, onSelect, title } = setup();
  fireEvent.pointerDown(title, { pointerType: 'mouse' });
  fireEvent.click(title);
  expect(onSelect).toHaveBeenCalledOnce();
  expect(actions.onTogglePlay).not.toHaveBeenCalled();
  fireEvent.doubleClick(title);
  expect(actions.onTogglePlay).toHaveBeenCalledOnce();
});

it('plays with one tap on a touch screen', () => {
  const { actions, onSelect, title } = setup();
  fireEvent.pointerDown(title, { pointerType: 'touch' });
  fireEvent.click(title);
  expect(actions.onTogglePlay).toHaveBeenCalledOnce();
  expect(onSelect).not.toHaveBeenCalled();
});

it('names the play button for its next action', () => {
  setup({ status: 'playing' });
  expect(screen.getByRole('button', { name: 'Pause Lanterns by Mira' })).toBeEnabled();
});

it('cannot play an unavailable track', () => {
  const { actions, title } = setup({ track: { ...track, available: false } });
  fireEvent.pointerDown(title, { pointerType: 'touch' });
  fireEvent.click(title);
  expect(actions.onTogglePlay).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: /^Play/ })).toBeDisabled();
  expect(screen.getByText(/^Unavailable/)).toBeInTheDocument();
});

it('offers every action in the menu, without also playing or selecting', async () => {
  const { actions, onSelect } = setup();
  await userEvent.click(screen.getByRole('button', { name: 'More for Lanterns' }));
  expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
    'Play next',
    'Add to queue',
    'Add to playlist',
    'Like',
    'Download',
    'Go to artist',
    'Go to album',
    'Share',
  ]);
  await userEvent.click(screen.getByRole('menuitem', { name: 'Add to queue' }));
  expect(actions.onAddToQueue).toHaveBeenCalledOnce();
  expect(onSelect).not.toHaveBeenCalled();
  expect(actions.onTogglePlay).not.toHaveBeenCalled();
});
