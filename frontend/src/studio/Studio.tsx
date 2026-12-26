import type { AudioEngine } from '../audio/engine'
import {
  clearSteps,
  setTempo,
  setVolume,
  toggleMute,
  toggleStep,
  turnOnStep,
} from '../domain/project'
import { TempoField } from './TempoField'
import { TrackRow } from './TrackRow'
import { useDrawSteps } from './useDrawSteps'
import { useSpaceBar } from './useSpaceBar'
import { useStudio } from './useStudio'

export function Studio({ createEngine }: { createEngine: () => AudioEngine }) {
  const { project, edit, playing, currentStep, error, play, pause, stop } = useStudio(createEngine)
  const playOrPause = playing ? pause : play

  useSpaceBar(playOrPause)
  useDrawSteps((trackId, step) => edit((current) => turnOnStep(current, trackId, step)))

  return (
    <section className="studio" aria-label="Studio">
      <div className="transport">
        <button className="play" onClick={playOrPause}>
          {playing ? 'Pause' : 'Play'}
        </button>
        <button className="secondary" onClick={stop}>
          Stop
        </button>
        <TempoField
          tempo={project.tempo}
          onChange={(tempo) => edit((current) => setTempo(current, tempo))}
        />
        <button className="secondary" onClick={() => edit(clearSteps)}>
          Clear
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="tracks">
        {project.tracks.map((track) => (
          <TrackRow
            key={track.id}
            track={track}
            currentStep={currentStep}
            onToggleStep={(step) => edit((current) => toggleStep(current, track.id, step))}
            onToggleMute={() => edit((current) => toggleMute(current, track.id))}
            onVolume={(volume) => edit((current) => setVolume(current, track.id, volume))}
          />
        ))}
      </div>
      <p className="hint">
        Saving is not built yet. Reloading the page or logging out loses your beat.
      </p>
    </section>
  )
}
