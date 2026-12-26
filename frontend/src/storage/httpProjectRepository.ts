import { ApiError, request } from '../api'
import type { Project } from '../domain/project'
import {
  StorageError,
  type ProjectRepository,
  type SavedProject,
  type StorageProblem,
} from './projectRepository'

type ProjectBody = { id: number; name: string; document: Project; revision: number }
type SummaryBody = { id: number; name: string; updated_at: string }

/** `problems` says what a status means for this request. Losing the login is the same for all. */
async function call<T>(
  token: string,
  method: string,
  path = '',
  body?: unknown,
  problems: Record<number, StorageProblem> = {},
): Promise<T> {
  try {
    return await request<T>(`/api/projects${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    const problem = error.status === 401 ? 'signed-out' : (problems[error.status] ?? 'other')
    throw new StorageError(problem, error.message)
  }
}

function read({ id, name, document, revision }: ProjectBody): SavedProject {
  if (document.schemaVersion !== 1) {
    throw new StorageError(
      'newer',
      'This project was made with a newer version of the app. Reload the page to open it.',
    )
  }
  return { id, name, project: document, revision }
}

export function createHttpProjectRepository(token: string): ProjectRepository {
  return {
    async list() {
      const projects = await call<SummaryBody[]>(token, 'GET')
      return projects.map(({ id, name, updated_at }) => ({ id, name, updatedAt: updated_at }))
    },
    async create(name, project) {
      return read(await call(token, 'POST', '', { name, document: project }))
    },
    async open(id) {
      // 422 means that the address holds something that cannot be an ID.
      const problems = { 404: 'missing', 422: 'missing' } as const
      return read(await call(token, 'GET', `/${id}`, undefined, problems))
    },
    async save({ id, name, project, revision }) {
      const problems = { 404: 'missing', 409: 'conflict' } as const
      const body = { name, document: project, revision }
      return read(await call(token, 'PUT', `/${id}`, body, problems))
    },
    async remove(id) {
      await call(token, 'DELETE', `/${id}`, undefined, { 404: 'missing' })
    },
  }
}
