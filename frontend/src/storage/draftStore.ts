import type { Project } from '../domain/project'

/** Work that is not saved yet. */
export type Draft = {
  name: string
  project: Project
  /** The saved version it started from */
  revision: number
}

/** Keeps one draft for each project. It never fails: without storage there are just no drafts. */
export interface DraftStore {
  read(projectId: number): Draft | null
  write(projectId: number, draft: Draft): void
  remove(projectId: number): void
}
