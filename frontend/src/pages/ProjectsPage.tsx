import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'

import { createProject, DEFAULT_NAME } from '../domain/project'
import { StorageError, type ProjectSummary } from '../storage/projectRepository'
import { useStorage } from './Workspace'

const savedAt = (date: string) =>
  new Date(date).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

export function ProjectsPage() {
  const { repository, drafts, onSignedOut } = useStorage()
  const navigate = useNavigate()
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let left = false
    repository.list().then(
      (list) => {
        if (!left) setProjects(list)
      },
      (err: StorageError) => {
        if (left) return
        if (err.problem === 'signed-out') onSignedOut()
        else setError(err.message)
      },
    )
    return () => {
      left = true
    }
  }, [repository, onSignedOut, attempt])

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (err) {
      if (err instanceof StorageError && err.problem === 'signed-out') onSignedOut()
      else setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const create = () =>
    run(async () => {
      const { id } = await repository.create(DEFAULT_NAME, createProject())
      await navigate(`/projects/${id}`)
    })

  function remove({ id, name }: ProjectSummary) {
    if (!window.confirm(`Delete "${name}"? This cannot be undone.`)) return
    void run(async () => {
      try {
        await repository.remove(id)
      } catch (err) {
        // Already deleted somewhere else, which is what the user wants.
        if (!(err instanceof StorageError && err.problem === 'missing')) throw err
      }
      drafts.remove(id)
      setProjects((list) => list && list.filter((project) => project.id !== id))
    })
  }

  return (
    <section className="projects" aria-label="Projects">
      <div className="projects-header">
        <h2>Your projects</h2>
        <button onClick={create} disabled={busy}>
          New project
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!projects && !error && <p>Loading…</p>}
      {!projects && error && (
        <button
          className="secondary"
          onClick={() => {
            setError(null)
            setAttempt((n) => n + 1)
          }}
        >
          Try again
        </button>
      )}
      {projects?.length === 0 && <p>You have no projects yet.</p>}
      {projects && projects.length > 0 && (
        <ul>
          {projects.map((project) => (
            <li key={project.id}>
              <Link to={`/projects/${project.id}`}>{project.name}</Link>
              <span className="hint">Saved {savedAt(project.updatedAt)}</span>
              <button
                className="secondary"
                aria-label={`Delete ${project.name}`}
                onClick={() => remove(project)}
                disabled={busy}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
