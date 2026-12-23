import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ToastRegion } from './toast';
import { showToast, useToastStore } from './toast-store';

beforeEach(() => {
  vi.useFakeTimers();
  render(<ToastRegion />);
});

afterEach(() => {
  act(() => {
    useToastStore.setState({ toasts: [] });
  });
  vi.useRealTimers();
});

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

it('runs Undo once and closes', () => {
  const undo = vi.fn();
  act(() => {
    showToast({ message: 'Removed', action: { label: 'Undo', onClick: undo } });
  });
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(undo).toHaveBeenCalledOnce();
  expect(screen.queryByText('Removed')).not.toBeInTheDocument();
});

it('closes by itself, but not while it is hovered', () => {
  act(() => {
    showToast({ message: 'Saved' });
  });
  const message = screen.getByText('Saved');
  fireEvent.pointerEnter(message);
  advance(60_000);
  expect(message).toBeInTheDocument();
  fireEvent.pointerLeave(message);
  advance(5_000);
  expect(message).not.toBeInTheDocument();
});

it('announces errors at once', () => {
  act(() => {
    showToast({ message: 'Not saved', tone: 'error' });
  });
  expect(screen.getByRole('alert')).toHaveTextContent('Not saved');
});
