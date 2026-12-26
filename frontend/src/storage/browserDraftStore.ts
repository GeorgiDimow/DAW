import type { Draft, DraftStore } from './draftStore'

/** Some browsers refuse storage, or throw when it is full. */
function attempt<T>(action: () => T): T | null {
  try {
    return action()
  } catch {
    return null
  }
}

/** Drafts belong to a user, so that people who share a browser do not see each other's. */
export function createBrowserDraftStore(userId: number): DraftStore {
  const key = (projectId: number) => `daw.draft.${userId}.${projectId}`

  return {
    read(projectId) {
      const draft = attempt(() => JSON.parse(localStorage.getItem(key(projectId))!) as Draft | null)
      return draft?.project?.schemaVersion === 1 ? draft : null
    },
    write(projectId, draft) {
      attempt(() => localStorage.setItem(key(projectId), JSON.stringify(draft)))
    },
    remove(projectId) {
      attempt(() => localStorage.removeItem(key(projectId)))
    },
  }
}
