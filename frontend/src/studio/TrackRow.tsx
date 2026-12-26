import type { Track } from '../domain/project'

type Props = {
  track: Track
  currentStep: number | null
  onToggleStep: (step: number) => void
  onToggleMute: () => void
  onVolume: (volume: number) => void
}

export function TrackRow({ track, currentStep, onToggleStep, onToggleMute, onVolume }: Props) {
  return (
    <div className="track" role="group" aria-label={track.name}>
      <div className="track-controls">
        <span className="track-name">{track.name}</span>
        <button
          className="mute"
          aria-label={`Mute ${track.name}`}
          aria-pressed={track.muted}
          onClick={onToggleMute}
        >
          M
        </button>
        <input
          type="range"
          aria-label={`${track.name} volume`}
          min={0}
          max={1}
          step={0.01}
          value={track.volume}
          onChange={(event) => onVolume(event.target.valueAsNumber)}
        />
      </div>
      <div className="steps">
        {track.steps.map((on, step) => (
          <button
            key={step}
            className="step"
            aria-label={`${track.name} step ${step + 1}`}
            aria-pressed={on}
            data-current={step === currentStep}
            onClick={() => onToggleStep(step)}
          />
        ))}
      </div>
    </div>
  )
}
