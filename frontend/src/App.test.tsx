import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'

import { App } from './App'

const EMAIL = 'user@example.com'
const PASSWORD = 'correct-horse-battery'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const me = () => json({ id: 1, email: EMAIL, created_at: '2026-01-01T00:00:00Z' })
const token = () => json({ access_token: 'a-token', token_type: 'bearer' })

function mockApi(routes: Record<string, () => Response>) {
  const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    const route = routes[path]
    if (!route) throw new Error(`unexpected request: ${path} ${init?.method ?? 'GET'}`)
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
    const fetchMock = mockApi({ '/auth/login': token, '/auth/me': me })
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
    })
    await fillAndSubmit(renderAt('/register'), 'Create account')

    expect(await screen.findByText(`Signed in as ${EMAIL}`)).toBeTruthy()
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual([
      '/auth/register',
      '/auth/login',
      '/auth/me',
    ])
  })

  it('drops a rejected token and returns to login', async () => {
    sessionStorage.setItem('daw.token', 'expired')
    mockApi({ '/auth/me': () => json({ detail: 'Invalid or expired token' }, 401) })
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

    mockApi({ '/auth/me': me })
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText(`Signed in as ${EMAIL}`)).toBeTruthy()
  })

  it('logs out', async () => {
    sessionStorage.setItem('daw.token', 'a-token')
    mockApi({ '/auth/me': me })
    const user = renderAt('/')
    // The button moves when the studio replaces the loading message.
    await screen.findByText(`Signed in as ${EMAIL}`)

    await user.click(screen.getByRole('button', { name: 'Log out' }))
    expect(screen.getByRole('heading', { name: 'Log in' })).toBeTruthy()
    expect(sessionStorage.getItem('daw.token')).toBeNull()
  })
})
