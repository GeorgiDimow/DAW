import type { Project } from '../domain/project'

export type ProjectSummary = { id: number; name: string; updatedAt: string }

export type SavedProject = {
  id: number
  name: string
  project: Project
  /** Goes up with every save. A save must name the revision it started from. */
  revision: number
}

/** Fails with a StorageError. */
export interface ProjectRepository {
  /** The last saved one first */
  list(): Promise<ProjectSummary[]>
  create(name: string, project: Project): Promise<SavedProject>
  open(id: number): Promise<SavedProject>
  /** Refused as a conflict if the project was saved since `revision`. */
  save(project: SavedProject): Promise<SavedProject>
  remove(id: number): Promise<void>
}

export type StorageProblem =
  | 'signed-out'
  /** Deleted, or it never existed */
  | 'missing'
  /** Saved somewhere else in the meantime */
  | 'conflict'
  /** Made by a newer version of the app */
  | 'newer'
  | 'other'

export class StorageError extends Error {
  problem: StorageProblem

  constructor(problem: StorageProblem, message: string) {
    super(message)
    this.problem = problem
  }
}
