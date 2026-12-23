import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { Waveform } from './waveform';
import { resamplePeaks } from './waveform-path';

function setup(props: Partial<Parameters<typeof Waveform>[0]> = {}) {
  const onSeek = vi.fn();
  render(<Waveform peaks={[0.2, 1]} durationMs={200_000} positionMs={60_000} onSeek={onSeek} {...props} />);
  const slider = screen.getByRole('slider', { name: 'Playback position' });
  vi.spyOn(slider, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 56));
  return { onSeek, slider };
}

it('describes the position in words', () => {
  expect(setup().slider).toHaveAttribute('aria-valuetext', '1 minute of 3 minutes 20 seconds');
});

it.each([
  ['{ArrowRight}', 65_000],
  ['{ArrowLeft}', 55_000],
  ['{PageUp}', 90_000],
  ['{Home}', 0],
  ['{End}', 200_000],
])('seeks with %s', async (key, expected) => {
  const { onSeek } = setup();
  await userEvent.tab();
  await userEvent.keyboard(key);
  expect(onSeek).toHaveBeenCalledExactlyOnceWith(expected);
});

it('seeks once, when a drag ends', () => {
  const { onSeek, slider } = setup();
  fireEvent.pointerDown(slider, { clientX: 100, button: 0 });
  fireEvent.pointerMove(slider, { clientX: 200 });
  expect(onSeek).not.toHaveBeenCalled();
  expect(slider).toHaveAttribute('aria-valuenow', '100');
  fireEvent.pointerUp(slider, { clientX: 300 });
  expect(onSeek).toHaveBeenCalledExactlyOnceWith(150_000);
});

it('drops a drag that the browser cancels, for example to scroll', () => {
  const { onSeek, slider } = setup();
  fireEvent.pointerDown(slider, { clientX: 100, button: 0 });
  fireEvent.pointerCancel(slider);
  expect(onSeek).not.toHaveBeenCalled();
  expect(slider).toHaveAttribute('aria-valuenow', '60');
});

it('cannot be used before a track is loaded', () => {
  const { onSeek, slider } = setup({ durationMs: 0, positionMs: 0 });
  fireEvent.pointerDown(slider, { clientX: 100, button: 0 });
  fireEvent.pointerUp(slider, { clientX: 100 });
  expect(onSeek).not.toHaveBeenCalled();
  expect(slider).toHaveAttribute('tabindex', '-1');
});

it('resamples peaks in both directions', () => {
  expect(resamplePeaks([0.1, 0.9, 0.3, 0.4], 2)).toEqual([0.9, 0.4]);
  expect(resamplePeaks([0.5, 1], 4)).toEqual([0.5, 0.5, 1, 1]);
});
