import { describe, expect, it, vi } from 'vitest'

import { createProject } from '../domain/project'
import { createBrowserDraftStore } from './browserDraftStore'
import { createHttpProjectRepository } from './httpProjectRepository'
import { StorageError } from './projectRepository'

const body = { id: 5, name: 'Beat', document: createProject(), revision: 2 }
const saved = { id: 5, name: 'Beat', project: createProject(), revision: 2 }

function respond(status: number, content?: unknown) {
  const fetchMock = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>(
    async () => new Response(content === undefined ? null : JSON.stringify(content), { status }),
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('project repository', () => {
  const repository = createHttpProjectRepository('a-token')

  it('lists projects', async () => {
    const fetchMock = respond(200, [{ id: 5, name: 'Beat', updated_at: '2026-01-01T00:00:00Z' }])
    expect(await repository.list()).toEqual([
      { id: 5, name: 'Beat', updatedAt: '2026-01-01T00:00:00Z' },
    ])
    const [path, init] = fetchMock.mock.calls[0]
    expect(path).toBe('/api/projects')
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer a-token' })
  })

  it('creates, opens, saves and removes a project', async () => {
    const fetchMock = respond(200, body)
    expect(await repository.create('Beat', saved.project)).toEqual(saved)
    expect(await repository.open(5)).toEqual(saved)
    expect(await repository.save({ ...saved, revision: 1 })).toEqual(saved)
    const deleted = respond(204)
    await repository.remove(5)

    const calls = [...fetchMock.mock.calls, ...deleted.mock.calls].map(([path, init]) => [
      init?.method,
      path,
      init?.body && JSON.parse(String(init.body)),
    ])
    const document = saved.project
    expect(calls).toEqual([
      ['POST', '/api/projects', { name: 'Beat', document }],
      ['GET', '/api/projects/5', undefined],
      ['PUT', '/api/projects/5', { name: 'Beat', document, revision: 1 }],
      ['DELETE', '/api/projects/5', undefined],
    ])
  })

  it.each([
    ['open', 401, 'signed-out'],
    ['open', 404, 'missing'],
    ['open', 422, 'missing'],
    ['open', 500, 'other'],
    ['save', 401, 'signed-out'],
    ['save', 404, 'missing'],
    ['save', 409, 'conflict'],
    ['save', 422, 'other'],
    ['create', 409, 'other'], // too many projects
    ['remove', 404, 'missing'],
  ] as const)('%s: status %i means %s', async (action, status, problem) => {
    respond(status, { detail: 'Why it failed' })
    const actions = {
      open: () => repository.open(5),
      save: () => repository.save(saved),
      create: () => repository.create('Beat', saved.project),
      remove: () => repository.remove(5),
    }
    const failure = await actions[action]().catch((error) => error)
    expect(failure).toBeInstanceOf(StorageError)
    expect(failure).toMatchObject({ problem, message: 'Why it failed' })
  })

  it('reports an unreachable server', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('failed')))
    await expect(repository.list()).rejects.toMatchObject({
      problem: 'other',
      message: expect.stringContaining('Cannot reach the server'),
    })
  })

  it('does not open a project from a newer version of the app', async () => {
    respond(200, { ...body, document: { ...body.document, schemaVersion: 2 } })
    await expect(repository.open(5)).rejects.toMatchObject({ problem: 'newer' })
  })
})

describe('browser drafts', () => {
  const draft = { name: 'Beat', project: createProject(), revision: 2 }

  it('belong to one user and one project', () => {
    const drafts = createBrowserDraftStore(1)
    drafts.write(5, draft)
    expect(createBrowserDraftStore(1).read(5)).toEqual(draft)
    expect(drafts.read(6)).toBeNull()
    expect(createBrowserDraftStore(2).read(5)).toBeNull()
    drafts.remove(5)
    expect(drafts.read(5)).toBeNull()
  })

  it('ignore what they cannot read', () => {
    const drafts = createBrowserDraftStore(1)
    for (const text of ['not json', 'null', '{}', '{"project":{"schemaVersion":2}}']) {
      localStorage.setItem('daw.draft.1.5', text)
      expect(drafts.read(5)).toBeNull()
    }
  })

  it('do nothing in a browser that refuses storage', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('full')
      },
      removeItem: () => {
        throw new Error('denied')
      },
    })
    const drafts = createBrowserDraftStore(1)
    drafts.write(5, draft)
    drafts.remove(5)
    expect(drafts.read(5)).toBeNull()
  })
})
