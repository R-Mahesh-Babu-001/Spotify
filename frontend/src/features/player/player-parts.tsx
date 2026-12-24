import { Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Volume1, Volume2, VolumeX } from 'lucide-react';
import { Waveform } from '@/components/music/waveform';
import { IconButton } from '@/components/ui/icon-button';
import { Slider } from '@/components/ui/slider';
import { player } from './player-engine';
import { usePlayerStore } from './player-store';

/** The only parts that follow the position, so progress never re-renders a page. */
export function PlayerWaveform({ showTimes = true }: { showTimes?: boolean }) {
  const positionMs = usePlayerStore((state) => state.positionMs);
  const durationMs = usePlayerStore((state) => state.durationMs);
  const peaks = usePlayerStore((state) => state.details?.peaks ?? null);
  return (
    <Waveform
      peaks={peaks}
      durationMs={durationMs}
      positionMs={positionMs}
      onSeek={player.seek}
      showTimes={showTimes}
    />
  );
}

export function ProgressLine() {
  const percent = usePlayerStore((state) =>
    state.durationMs > 0 ? (state.positionMs / state.durationMs) * 100 : 0,
  );
  return (
    <div aria-hidden="true" className="h-0.75 bg-control/40">
      <div className="h-full bg-accent" style={{ width: `${String(percent)}%` }} />
    </div>
  );
}

export function PlayPauseButton({ size = 'md' }: { size?: 'md' | 'lg' }) {
  const status = usePlayerStore((state) => state.status);
  const active = status === 'playing' || status === 'loading';
  return (
    <IconButton
      icon={active ? Pause : Play}
      filled
      label={active ? 'Pause' : 'Play'}
      shortcut="Space"
      variant="primary"
      size={size}
      onClick={player.toggle}
    />
  );
}

export function NextButton() {
  const disabled = usePlayerStore(
    (state) => state.index + 1 >= state.queue.length && state.repeat === 'off',
  );
  return <IconButton icon={SkipForward} filled label="Next" onClick={player.next} disabled={disabled} />;
}

const repeatLabels = { off: 'Repeat: off', all: 'Repeat: queue', one: 'Repeat: this song' };

export function TransportControls() {
  const shuffle = usePlayerStore((state) => state.shuffle);
  const repeat = usePlayerStore((state) => state.repeat);
  return (
    <div className="flex items-center justify-between">
      <IconButton icon={Shuffle} label="Shuffle" pressed={shuffle} onClick={player.toggleShuffle} />
      <IconButton icon={SkipBack} filled label="Previous" onClick={player.previous} />
      <PlayPauseButton size="lg" />
      <NextButton />
      <IconButton
        icon={repeat === 'one' ? Repeat1 : Repeat}
        label={repeatLabels[repeat]}
        pressed={repeat !== 'off'}
        onClick={player.cycleRepeat}
      />
    </div>
  );
}

/** Hidden on touch screens, which use the device's own volume keys. */
export function VolumeControl() {
  const volume = usePlayerStore((state) => state.volume);
  const muted = usePlayerStore((state) => state.muted);
  const level = muted ? 0 : Math.round(volume * 100);
  return (
    <div className="hidden items-center gap-2 pointer-fine:flex">
      <IconButton
        icon={level === 0 ? VolumeX : level < 50 ? Volume1 : Volume2}
        label={muted ? 'Unmute' : 'Mute'}
        shortcut="M"
        onClick={player.toggleMute}
      />
      <Slider
        label="Volume"
        value={level}
        valueText={`${String(level)} percent`}
        onValueChange={(value) => {
          player.setVolume(value / 100);
        }}
        className="flex-1"
      />
    </div>
  );
}
