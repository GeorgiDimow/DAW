import { vi } from 'vitest'

import type { Draft, DraftStore } from '../storage/draftStore'
import type { ProjectRepository, SavedProject } from '../storage/projectRepository'

/** Accepts every save. Tests replace single functions to make them fail. */
export function fakeRepository() {
  return {
    list: vi.fn<ProjectRepository['list']>(async () => []),
    create: vi.fn<ProjectRepository['create']>(async (name, project) => ({
      id: 2,
      name,
      project: structuredClone(project),
      revision: 1,
    })),
    open: vi.fn<ProjectRepository['open']>(async () => {
      throw new Error('not expected to open a project')
    }),
    save: vi.fn<ProjectRepository['save']>(async (saved: SavedProject) => ({
      // A copy, as a server would send.
      ...structuredClone(saved),
      revision: saved.revision + 1,
    })),
    remove: vi.fn<ProjectRepository['remove']>(async () => {}),
  }
}

export function fakeDrafts(initial: Record<number, Draft> = {}) {
  const drafts = new Map(Object.entries(initial).map(([id, draft]) => [Number(id), draft]))
  return {
    read: (id) => drafts.get(id) ?? null,
    write: (id, draft) => void drafts.set(id, draft),
    remove: (id) => void drafts.delete(id),
  } satisfies DraftStore
}
