import type { StorageError } from '../storage/projectRepository'

type Props = {
  problem: StorageError | null
  /** Unsaved work from an earlier visit is on the screen. */
  restored: boolean
  onOverwrite: () => void
  onOpenSaved: () => void
  onSaveAsNew: () => void
}

/** Says what is wrong with saving, and offers the ways out. */
export function SaveMessage({ problem, restored, onOverwrite, onOpenSaved, onSaveAsNew }: Props) {
  if (problem) {
    return (
      <div className="message" role="alert">
        <p className="error">{problem.message}</p>
        {problem.problem === 'conflict' && (
          <>
            <button onClick={onOverwrite}>Keep my version</button>
            <button className="secondary" onClick={onOpenSaved}>
              Open the other version
            </button>
          </>
        )}
        {problem.problem === 'missing' && (
          <button onClick={onSaveAsNew}>Save as a new project</button>
        )}
      </div>
    )
  }
  if (restored) {
    return (
      <div className="message">
        <p>These are your unsaved changes from last time.</p>
        <button className="secondary" onClick={onOpenSaved}>
          Return to the saved version
        </button>
      </div>
    )
  }
  return null
}
