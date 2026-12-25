import { Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Volume1, Volume2, VolumeX } from '@/components/ui/icons';
import { IconButton } from '@/components/ui/icon-button';
import { Slider } from '@/components/ui/slider';
import { formatTime, spokenTime } from '@/lib/format';
import { player } from './player-engine';
import { usePlayerStore } from './player-store';

/** The only parts that follow the position, so progress never re-renders a page. */
export function SeekBar({ inline = false }: { inline?: boolean }) {
  const positionMs = usePlayerStore((state) => state.positionMs);
  const durationMs = usePlayerStore((state) => state.durationMs);
  const position = <span>{formatTime(positionMs)}</span>;
  const duration = <span>{formatTime(durationMs)}</span>;
  const slider = (
    <Slider
      label="Position"
      value={Math.round(positionMs)}
      max={Math.max(1, Math.round(durationMs))}
      step={1000}
      valueText={`${spokenTime(positionMs)} of ${spokenTime(durationMs)}`}
      disabled={durationMs === 0}
      onValueChange={player.seek}
      className="flex-1"
    />
  );
  if (inline) {
    return (
      <div className="flex items-center gap-3 text-label-sm text-muted tabular-nums">
        {position}
        {slider}
        {duration}
      </div>
    );
  }
  return (
    <div className="flex flex-col text-body-sm text-muted tabular-nums">
      {/* The slider is 44px high to touch, but takes the 24px of the design. */}
      <span className="-my-2.5 flex">{slider}</span>
      <div className="mt-1 flex justify-between">
        {position}
        {duration}
      </div>
    </div>
  );
}

export function ProgressLine() {
  const percent = usePlayerStore((state) =>
    state.durationMs > 0 ? (state.positionMs / state.durationMs) * 100 : 0,
  );
  return (
    <div aria-hidden="true" className="h-0.75 w-full bg-highest">
      <div className="h-full bg-accent" style={{ width: `${String(percent)}%` }} />
    </div>
  );
}

export function PlayPauseButton({ size = 'md', plain = false }: { size?: 'md' | 'lg'; plain?: boolean }) {
  const status = usePlayerStore((state) => state.status);
  const active = status === 'playing' || status === 'loading';
  return (
    <IconButton
      icon={active ? Pause : Play}
      filled={!plain}
      label={active ? 'Pause' : 'Play'}
      shortcut="Space"
      variant={plain ? 'plain' : size === 'lg' ? 'player' : 'primary'}
      size={size}
      onClick={player.toggle}
    />
  );
}

export function NextButton() {
  const disabled = usePlayerStore(
    (state) => state.index + 1 >= state.queue.length && state.repeat === 'off',
  );
  return (
    <IconButton
      icon={SkipForward}
      variant="plain"
      label="Next"
      onClick={player.next}
      disabled={disabled}
    />
  );
}

const repeatLabels = { off: 'Repeat: off', all: 'Repeat: queue', one: 'Repeat: this song' };

export function TransportControls({ compact = false }: { compact?: boolean }) {
  const shuffle = usePlayerStore((state) => state.shuffle);
  const repeat = usePlayerStore((state) => state.repeat);
  return (
    <div className={compact ? 'flex items-center justify-center gap-2' : 'flex items-center justify-between'}>
      <IconButton icon={Shuffle} label="Shuffle" pressed={shuffle} onClick={player.toggleShuffle} />
      <IconButton icon={SkipBack} variant="plain" label="Previous" onClick={player.previous} />
      <PlayPauseButton size={compact ? 'md' : 'lg'} />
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
