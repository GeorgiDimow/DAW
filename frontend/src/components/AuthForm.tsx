import { type ReactNode, type SubmitEvent, useState } from 'react'

import { ApiError } from '../api'

type Props = {
  title: string
  submitLabel: string
  /** Sign-up enforces the backend's length rules; sign-in accepts whatever was typed. */
  newPassword?: boolean
  notice?: string
  onSubmit: (email: string, password: string) => Promise<void>
  footer: ReactNode
}

export function AuthForm({ title, submitLabel, newPassword, notice, onSubmit, footer }: Props) {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setError(null)
    setBusy(true)
    try {
      await onSubmit(String(data.get('email')), String(data.get('password')))
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="card">
      <h1>{title}</h1>
      {notice && <p role="status">{notice}</p>}
      <form onSubmit={handleSubmit}>
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            autoComplete={newPassword ? 'new-password' : 'current-password'}
            minLength={newPassword ? 8 : undefined}
            maxLength={128}
            required
          />
        </label>
        {newPassword && <p className="hint">At least 8 characters.</p>}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy}>
          {busy ? 'Please wait…' : submitLabel}
        </button>
      </form>
      <p className="footer">{footer}</p>
    </main>
  )
}
