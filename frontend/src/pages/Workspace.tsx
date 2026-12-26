import { useEffect, useMemo, useState } from 'react'
import { Outlet, useOutletContext } from 'react-router'

import { ApiError, fetchCurrentUser, type User } from '../api'
import { createBrowserDraftStore } from '../storage/browserDraftStore'
import { createHttpProjectRepository } from '../storage/httpProjectRepository'
import type { ProjectStorage } from '../studio/useProject'

type Props = { token: string; onSignOut: () => void; onExpired: () => void }

/** What the pages inside the workspace use to load and save projects */
export const useStorage = () => useOutletContext<ProjectStorage>()

/** The frame around every page for a signed-in user. */
export function Workspace({ token, onSignOut, onExpired }: Props) {
  const [user, setUser] = useState<User | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    fetchCurrentUser(token, controller.signal)
      .then(setUser)
      .catch((err: Error) => {
        if (controller.signal.aborted) return
        // Only a rejected token ends the session; an outage should not log people out.
        if (err instanceof ApiError && err.status === 401) onExpired()
        else setError(err.message)
      })
    return () => controller.abort()
  }, [token, attempt, onExpired])

  const userId = user?.id
  const storage = useMemo<ProjectStorage | null>(
    () =>
      userId === undefined
        ? null
        : {
            repository: createHttpProjectRepository(token),
            drafts: createBrowserDraftStore(userId),
            onSignedOut: onExpired,
          },
    [token, userId, onExpired],
  )

  function retry() {
    setError(null)
    setAttempt((n) => n + 1)
  }

  if (user && storage) {
    return (
      <main className="workspace">
        <header>
          <h1>DAW</h1>
          <span className="hint">Signed in as {user.email}</span>
          <button className="secondary" onClick={onSignOut}>
            Log out
          </button>
        </header>
        <Outlet context={storage} />
      </main>
    )
  }

  return (
    <main className="card">
      <h1>DAW</h1>
      {error ? (
        <>
          <p className="error" role="alert">
            {error}
          </p>
          <button onClick={retry}>Try again</button>
        </>
      ) : (
        <p>Loading…</p>
      )}
      <button className="secondary" onClick={onSignOut}>
        Log out
      </button>
    </main>
  )
}
