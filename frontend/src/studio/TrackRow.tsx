import { MAX_VOLUME, MIN_VOLUME, type Track } from '../domain/project'

type Props = {
  track: Track
  currentStep: number | null
  onToggleStep: (step: number) => void
  onToggleMute: () => void
  onVolume: (volume: number) => void
}

export function TrackRow({ track, currentStep, onToggleStep, onToggleMute, onVolume }: Props) {
  const volumeText = track.volume <= MIN_VOLUME ? 'Off' : `${track.volume} dB`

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
          aria-valuetext={volumeText}
          min={MIN_VOLUME}
          max={MAX_VOLUME}
          step={1}
          value={track.volume}
          onChange={(event) => onVolume(event.target.valueAsNumber)}
        />
        <span className="volume">{volumeText}</span>
      </div>
      <div className="steps">
        {track.steps.map((on, step) => (
          <button
            key={step}
            className="step"
            aria-label={`${track.name} step ${step + 1}`}
            aria-pressed={on}
            data-track={track.id}
            data-step={step}
            data-current={step === currentStep}
            onClick={() => onToggleStep(step)}
          />
        ))}
      </div>
    </div>
  )
}
