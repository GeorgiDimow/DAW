import type { AudioEngine } from '../audio/engine'
import {
  clearSteps,
  MAX_NAME_LENGTH,
  setStep,
  setTempo,
  setVolume,
  toggleMute,
  toggleStep,
} from '../domain/project'
import type { SavedProject } from '../storage/projectRepository'
import { SaveMessage } from './SaveMessage'
import { TempoField } from './TempoField'
import { TrackRow } from './TrackRow'
import { useDrawSteps } from './useDrawSteps'
import { usePlayback } from './usePlayback'
import { useProject, type ProjectStorage } from './useProject'
import { useSaveShortcut } from './useSaveShortcut'
import { useSpaceBar } from './useSpaceBar'

type Props = ProjectStorage & {
  createEngine: () => AudioEngine
  saved: SavedProject
  onMoved: (projectId: number) => void
}

export function Studio({ createEngine, ...storage }: Props) {
  const { name, project, unsaved, saving, restored, problem, rename, edit, ...saves } =
    useProject(storage)
  const { playing, currentStep, error, play, pause, stop } = usePlayback(createEngine, project)
  const playOrPause = playing ? pause : play

  useSpaceBar(playOrPause)
  useSaveShortcut(saves.save)
  useDrawSteps((trackId, step, on) => edit((current) => setStep(current, trackId, step, on)))

  return (
    <section className="studio" aria-label="Studio">
      <div className="save-bar">
        <input
          type="text"
          aria-label="Project name"
          maxLength={MAX_NAME_LENGTH}
          value={name}
          onChange={(event) => rename(event.target.value)}
        />
        {/* Never disabled: a disabled button that has the focus swallows the space bar. */}
        <button onClick={saves.save}>Save</button>
        <span className="hint" role="status">
          {saving ? 'Saving…' : unsaved ? 'Unsaved changes' : 'Saved'}
        </span>
      </div>
      <SaveMessage
        problem={problem}
        restored={restored}
        onOverwrite={saves.overwrite}
        onOpenSaved={saves.openSaved}
        onSaveAsNew={saves.saveAsNew}
      />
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
    </section>
  )
}
