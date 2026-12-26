import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'

import { createWebAudioEngine } from '../audio/webAudioEngine'
import type { SavedProject, StorageError } from '../storage/projectRepository'
import { Studio } from '../studio/Studio'
import { useStorage } from './Workspace'

export function ProjectPage() {
  const id = Number(useParams().projectId)
  // The key starts from scratch for another project.
  return (
    <>
      <p className="back">
        <Link to="/">All projects</Link>
      </p>
      <OpenProject key={id} id={id} />
    </>
  )
}

function OpenProject({ id }: { id: number }) {
  const storage = useStorage()
  const { repository, drafts, onSignedOut } = storage
  const navigate = useNavigate()
  const [saved, setSaved] = useState<SavedProject | null>(null)
  const [error, setError] = useState<StorageError | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let left = false
    repository.open(id).then(
      (project) => {
        if (!left) setSaved(project)
      },
      (err: StorageError) => {
        if (left) return
        if (err.problem === 'signed-out') onSignedOut()
        else setError(err)
      },
    )
    return () => {
      left = true
    }
  }, [repository, onSignedOut, id, attempt])

  const goTo = (projectId: number) => void navigate(`/projects/${projectId}`, { replace: true })

  if (saved) {
    return <Studio createEngine={createWebAudioEngine} saved={saved} onMoved={goTo} {...storage} />
  }
  if (!error) return <p>Loading…</p>

  const draft = error.problem === 'missing' ? drafts.read(id) : null

  async function saveDraftAsNew() {
    if (!draft) return
    try {
      const created = await repository.create(draft.name, draft.project)
      drafts.remove(id)
      goTo(created.id)
    } catch (err) {
      const failure = err as StorageError
      if (failure.problem === 'signed-out') onSignedOut()
      else setError(failure)
    }
  }

  return (
    <div className="message" role="alert">
      <p className="error">
        {error.problem === 'missing'
          ? 'This project does not exist, or was deleted.'
          : error.message}
      </p>
      {draft && (
        <button onClick={saveDraftAsNew}>Save your unsaved changes as a new project</button>
      )}
      {error.problem === 'other' && (
        <button
          onClick={() => {
            setError(null)
            setAttempt((n) => n + 1)
          }}
        >
          Try again
        </button>
      )}
    </div>
  )
}
