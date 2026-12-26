import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'

import { App } from './App'
import { createProject, setTempo } from './domain/project'

const EMAIL = 'user@example.com'
const PASSWORD = 'correct-horse-battery'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const me = () => json({ id: 1, email: EMAIL, created_at: '2026-01-01T00:00:00Z' })
const token = () => json({ access_token: 'a-token', token_type: 'bearer' })
const noProjects = () => json([])
const expired = () => json({ detail: 'Invalid or expired token' }, 401)
const project = (id = 5, name = 'My beat', revision = 1) =>
  json({ id, name, document: createProject(), revision })

/** Answers by path, or by method and path, such as 'POST /api/projects'. */
function mockApi(routes: Record<string, () => Response>) {
  const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    const request = `${init?.method ?? 'GET'} ${path}`
    const route = routes[request] ?? routes[path]
    if (!route) throw new Error(`unexpected request: ${request}`)
    return route()
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
  return userEvent.setup()
}

async function fillAndSubmit(user: ReturnType<typeof userEvent.setup>, button: string) {
  await user.type(screen.getByLabelText('Email'), EMAIL)
  await user.type(screen.getByLabelText('Password'), PASSWORD)
  await user.click(screen.getByRole('button', { name: button }))
}

describe('authentication', () => {
  it('sends a signed-out visitor to the login page', () => {
    renderAt('/')
    expect(screen.getByRole('heading', { name: 'Log in' })).toBeTruthy()
  })

  it('logs in and shows the current user', async () => {
    const fetchMock = mockApi({ '/auth/login': token, '/auth/me': me, '/api/projects': noProjects })
    await fillAndSubmit(renderAt('/login'), 'Log in')

    expect(await screen.findByText(`Signed in as ${EMAIL}`)).toBeTruthy()
    expect(sessionStorage.getItem('daw.token')).toBe('a-token')
    const body = fetchMock.mock.calls[0][1]?.body as URLSearchParams
    expect(body.get('username')).toBe(EMAIL)
  })

  it('shows why a login failed', async () => {
    mockApi({ '/auth/login': () => json({ detail: 'Incorrect email or password' }, 401) })
    await fillAndSubmit(renderAt('/login'), 'Log in')

    expect((await screen.findByRole('alert')).textContent).toBe('Incorrect email or password')
    expect(sessionStorage.getItem('daw.token')).toBeNull()
  })

  it('registers and then logs straight in', async () => {
    const fetchMock = mockApi({
      '/auth/register': () => json({ id: 1 }, 201),
      '/auth/login': token,
      '/auth/me': me,
      '/api/projects': noProjects,
    })
    await fillAndSubmit(renderAt('/register'), 'Create account')

    expect(await screen.findByText(`Signed in as ${EMAIL}`)).toBeTruthy()
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual([
      '/auth/register',
      '/auth/login',
      '/auth/me',
      '/api/projects',
    ])
  })

  it('drops a rejected token and returns to login', async () => {
    sessionStorage.setItem('daw.token', 'expired')
    mockApi({ '/auth/me': expired })
    renderAt('/')

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeTruthy()
    expect(sessionStorage.getItem('daw.token')).toBeNull()
  })

  it('stays signed in during a server error and can retry', async () => {
    sessionStorage.setItem('daw.token', 'a-token')
    mockApi({ '/auth/me': () => new Response('bad gateway', { status: 502 }) })
    const user = renderAt('/')

    expect((await screen.findByRole('alert')).textContent).toContain('HTTP 502')
    expect(sessionStorage.getItem('daw.token')).toBe('a-token')

    mockApi({ '/auth/me': me, '/api/projects': noProjects })
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText(`Signed in as ${EMAIL}`)).toBeTruthy()
  })

  it('logs out', async () => {
    sessionStorage.setItem('daw.token', 'a-token')
    mockApi({ '/auth/me': me, '/api/projects': noProjects })
    const user = renderAt('/')
    // The button moves when the projects replace the loading message.
    await screen.findByText(`Signed in as ${EMAIL}`)

    await user.click(screen.getByRole('button', { name: 'Log out' }))
    expect(screen.getByRole('heading', { name: 'Log in' })).toBeTruthy()
    expect(sessionStorage.getItem('daw.token')).toBeNull()
  })
})

describe('projects', () => {
  const list = () =>
    json([
      { id: 5, name: 'My beat', updated_at: '2026-01-02T12:00:00Z' },
      { id: 4, name: 'Old beat', updated_at: '2026-01-01T12:00:00Z' },
    ])
  const tempo = () => screen.getByLabelText<HTMLInputElement>('Tempo').value
  const nameField = () => screen.findByLabelText<HTMLInputElement>('Project name')
  const draft = (revision: number) =>
    JSON.stringify({ name: 'My draft', project: setTempo(createProject(), 90), revision })

  function signedInAt(path: string) {
    sessionStorage.setItem('daw.token', 'a-token')
    return renderAt(path)
  }

  it('creates a project and opens it in the studio', async () => {
    const fetchMock = mockApi({
      '/auth/me': me,
      'GET /api/projects': noProjects,
      'POST /api/projects': () => project(5, 'Untitled'),
      '/api/projects/5': () => project(5, 'Untitled'),
    })
    const user = signedInAt('/')
    expect(await screen.findByText('You have no projects yet.')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'New project' }))

    expect((await nameField()).value).toBe('Untitled')
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')!
    expect(JSON.parse(String(post[1]!.body))).toEqual({
      name: 'Untitled',
      document: createProject(),
    })
  })

  it('opens a project from the list, and goes back to a fresh list', async () => {
    const fetchMock = mockApi({
      '/auth/me': me,
      '/api/projects': list,
      '/api/projects/5': project,
    })
    const user = signedInAt('/')
    await user.click(await screen.findByRole('link', { name: 'My beat' }))
    expect((await nameField()).value).toBe('My beat')

    await user.click(screen.getByRole('link', { name: 'All projects' }))
    expect(await screen.findByRole('link', { name: 'Old beat' })).toBeTruthy()
    expect(fetchMock.mock.calls.filter(([path]) => path === '/api/projects')).toHaveLength(2)
    expect(fetchMock.mock.calls.filter(([path]) => path === '/auth/me')).toHaveLength(1)
  })

  it('deletes a project and its draft, but only after confirming', async () => {
    const confirm = vi.fn(() => false)
    vi.stubGlobal('confirm', confirm)
    localStorage.setItem('daw.draft.1.5', draft(1))
    const fetchMock = mockApi({
      '/auth/me': me,
      '/api/projects': list,
      'DELETE /api/projects/5': () => new Response(null, { status: 204 }),
    })
    const user = signedInAt('/')
    const remove = await screen.findByRole('button', { name: 'Delete My beat' })
    await user.click(remove)
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('"My beat"'))
    expect(fetchMock.mock.calls.every(([, init]) => init?.method !== 'DELETE')).toBe(true)

    confirm.mockReturnValue(true)
    await user.click(remove)
    expect(await screen.findByRole('link', { name: 'Old beat' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'My beat' })).toBeNull()
    expect(localStorage.getItem('daw.draft.1.5')).toBeNull()
  })

  it('says why a project was refused, and keeps the list', async () => {
    mockApi({
      '/auth/me': me,
      'GET /api/projects': list,
      'POST /api/projects': () => json({ detail: 'You can have at most 50 projects.' }, 409),
    })
    const user = signedInAt('/')
    await screen.findByRole('link', { name: 'My beat' })
    await user.click(screen.getByRole('button', { name: 'New project' }))
    expect((await screen.findByRole('alert')).textContent).toContain('at most 50')
    expect(screen.getByRole('link', { name: 'My beat' })).toBeTruthy()
  })

  it.each(['/', '/projects/5'])('can try again when loading %s fails', async (path) => {
    const down = () => new Response('bad gateway', { status: 502 })
    mockApi({ '/auth/me': me, '/api/projects': down, '/api/projects/5': down })
    const user = signedInAt(path)
    expect((await screen.findByRole('alert')).textContent).toContain('HTTP 502')

    mockApi({ '/api/projects': list, '/api/projects/5': project })
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(
      await (path === '/' ? screen.findByRole('link', { name: 'My beat' }) : nameField()),
    ).toBeTruthy()
  })

  it('returns to the project with its unsaved changes after an expired login', async () => {
    mockApi({
      '/auth/me': me,
      'GET /api/projects/5': project,
      'PUT /api/projects/5': expired,
      '/auth/login': token,
    })
    const user = signedInAt('/projects/5')
    await user.type(await nameField(), '!')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect((await screen.findByRole('status')).textContent).toContain('Your login has expired')
    await fillAndSubmit(user, 'Log in')
    expect((await nameField()).value).toBe('My beat!')
    expect(screen.getByRole('status').textContent).toBe('Unsaved changes')
  })

  it('returns to a bookmarked project after logging in', async () => {
    mockApi({ '/auth/me': me, '/api/projects/5': project, '/auth/login': token })
    const user = renderAt('/projects/5')
    expect(screen.queryByRole('status')).toBeNull()
    await fillAndSubmit(user, 'Log in')
    expect((await nameField()).value).toBe('My beat')
  })

  it('starts at the list after logging out, and does not show another user the draft', async () => {
    mockApi({
      '/auth/me': me,
      '/api/projects': noProjects,
      '/api/projects/5': project,
      '/auth/login': token,
    })
    const user = signedInAt('/projects/5')
    await user.type(await nameField(), '!')
    await user.click(screen.getByRole('button', { name: 'Log out' }))
    expect(localStorage.getItem('daw.draft.1.5')).toContain('My beat!')
    expect(localStorage.getItem('daw.draft.2.5')).toBeNull()

    await fillAndSubmit(user, 'Log in')
    expect(await screen.findByText('You have no projects yet.')).toBeTruthy()
  })

  it('restores a draft, and asks when the project was saved since', async () => {
    localStorage.setItem('daw.draft.1.5', draft(1))
    mockApi({ '/auth/me': me, '/api/projects/5': () => project(5, 'My beat', 2) })
    signedInAt('/projects/5')
    expect((await nameField()).value).toBe('My draft')
    expect(tempo()).toBe('90')
    expect(screen.getByRole('button', { name: 'Keep my version' })).toBeTruthy()
  })

  it('offers to save the draft of a deleted project as a new one', async () => {
    localStorage.setItem('daw.draft.1.5', draft(1))
    mockApi({
      '/auth/me': me,
      '/api/projects/5': () => json({ detail: 'Project not found' }, 404),
      'POST /api/projects': () => project(6, 'My draft'),
      '/api/projects/6': () => project(6, 'My draft'),
    })
    const user = signedInAt('/projects/5')
    await user.click(await screen.findByRole('button', { name: /as a new project/ }))
    expect((await nameField()).value).toBe('My draft')
    expect(localStorage.length).toBe(0)
  })

  it('explains an address without a project', async () => {
    mockApi({ '/auth/me': me, '/api/projects/NaN': () => json({ detail: [] }, 422) })
    signedInAt('/projects/abc')
    expect((await screen.findByRole('alert')).textContent).toContain('does not exist')
    expect(screen.queryByRole('button', { name: /as a new project/ })).toBeNull()
  })
})
