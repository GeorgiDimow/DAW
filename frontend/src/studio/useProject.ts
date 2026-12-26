import { useEffect, useReducer, useRef, useState } from 'react'

import { projectName, type Project } from '../domain/project'
import type { DraftStore } from '../storage/draftStore'
import {
  StorageError,
  type ProjectRepository,
  type SavedProject,
} from '../storage/projectRepository'

/** What the user is working on, saved or not */
type Work = { name: string; project: Project }

export type ProjectStorage = {
  repository: ProjectRepository
  drafts: DraftStore
  /** The login has expired. */
  onSignedOut: () => void
}

type Options = ProjectStorage & {
  saved: SavedProject
  /** The work is now in another project, because the original one was deleted. */
  onMoved: (projectId: number) => void
}

const differs = (work: Work, saved: SavedProject) =>
  work.name !== saved.name || work.project !== saved.project

function keepDraft(drafts: DraftStore, work: Work, base: SavedProject) {
  if (differs(work, base)) {
    const { name, project } = work
    drafts.write(base.id, { name, project, revision: base.revision })
  } else {
    drafts.remove(base.id)
  }
}

/** Holds the project being edited, saves it, and keeps unsaved work as a draft. */
export function useProject({ saved, repository, drafts, onSignedOut, onMoved }: Options) {
  const [draft] = useState(() => drafts.read(saved.id))
  // The version the work started from. For a draft that can be older than what is saved now, and
  // it has to stay that way: it is what stops a save from overwriting the newer version.
  const [base, setBase] = useState(draft ? { ...saved, revision: draft.revision } : saved)
  const [work, change] = useReducer(
    (current: Work, update: (work: Work) => Work) => update(current),
    draft ? { name: draft.name, project: draft.project } : saved,
  )
  const [restored, setRestored] = useState(draft !== null)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<StorageError | null>(() =>
    draft && draft.revision !== saved.revision
      ? new StorageError(
          'conflict',
          'This project was saved somewhere else after you made these changes.',
        )
      : null,
  )
  const unsaved = differs(work, base)

  const latestWork = useRef(work)
  useEffect(() => {
    latestWork.current = work
    keepDraft(drafts, work, base)
  }, [drafts, work, base])

  /** One request at a time. Editing goes on in the meantime. */
  async function run(action: () => Promise<void>) {
    if (saving) return
    setSaving(true)
    setProblem(null)
    try {
      await action()
    } catch (error) {
      const known =
        error instanceof StorageError
          ? error
          : new StorageError('other', 'Something went wrong. Try again.')
      if (known.problem === 'signed-out') onSignedOut()
      else setProblem(known)
    } finally {
      setSaving(false)
    }
  }

  /** `store` saves the work and returns the saved version. */
  async function saveWith(store: (name: string, project: Project) => Promise<SavedProject>) {
    const sent = work
    const result = await store(projectName(sent.name), sent.project)
    // The project that was sent, so that comparing finds only the edits made since then.
    const next = { ...result, project: sent.project }
    const withSavedName = (work: Work) =>
      work.name === sent.name ? { ...work, name: result.name } : work
    change(withSavedName)
    setBase(next)
    setRestored(false)
    // Also here, because the user may have left the studio while the request was on its way.
    keepDraft(drafts, withSavedName(latestWork.current), next)
    return next
  }

  return {
    name: work.name,
    project: work.project,
    unsaved,
    saving,
    restored: restored && unsaved,
    problem,
    rename: (name: string) => change((current) => ({ ...current, name })),
    edit: (update: (project: Project) => Project) =>
      change((current) => {
        const project = update(current.project)
        return project === current.project ? current : { ...current, project }
      }),
    save: () =>
      unsaved &&
      run(async () => {
        await saveWith((name, project) =>
          repository.save({ id: base.id, name, project, revision: base.revision }),
        )
      }),
    /** Replaces the version that was saved somewhere else. */
    overwrite: () =>
      run(async () => {
        const { revision } = await repository.open(base.id)
        await saveWith((name, project) => repository.save({ id: base.id, name, project, revision }))
      }),
    /** Gives up the unsaved work. */
    openSaved: () =>
      run(async () => {
        const current = await repository.open(base.id)
        setBase(current)
        change(() => current)
        setRestored(false)
      }),
    saveAsNew: () =>
      run(async () => {
        const created = await saveWith((name, project) => repository.create(name, project))
        drafts.remove(base.id)
        onMoved(created.id)
      }),
  }
}
