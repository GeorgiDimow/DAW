import { useCallback, useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router'

import { LoginPage } from './pages/LoginPage'
import { ProjectPage } from './pages/ProjectPage'
import { ProjectsPage } from './pages/ProjectsPage'
import { RegisterPage } from './pages/RegisterPage'
import { Workspace } from './pages/Workspace'

// sessionStorage survives a reload but not closing the tab. Scripts can still read it, so
// an httpOnly cookie is the thing to move to before this is exposed publicly.
const TOKEN_KEY = 'daw.token'

/** Travels with the redirect to the login page. */
type LoginState = { from: string; expired: boolean } | null

export function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY))
  const [signedOut, setSignedOut] = useState<'by-user' | 'expired' | null>(null)
  const location = useLocation()
  const loginState = location.state as LoginState

  const signIn = useCallback((value: string) => {
    sessionStorage.setItem(TOKEN_KEY, value)
    setSignedOut(null)
    setToken(value)
  }, [])

  const drop = useCallback((reason: 'by-user' | 'expired') => {
    sessionStorage.removeItem(TOKEN_KEY)
    setSignedOut(reason)
    setToken(null)
  }, [])
  const signOut = useCallback(() => drop('by-user'), [drop])
  const expire = useCallback(() => drop('expired'), [drop])

  // After logging out, somebody else may log in, so they start at their own list.
  const toLogin: LoginState = {
    from: signedOut === 'by-user' ? '/' : location.pathname,
    expired: signedOut === 'expired',
  }

  // Signing in or out re-renders these routes, which performs the redirect.
  return (
    <Routes>
      <Route
        path="/login"
        element={
          token ? (
            <Navigate to={loginState?.from ?? '/'} replace />
          ) : (
            <LoginPage onSignedIn={signIn} expired={loginState?.expired ?? false} />
          )
        }
      />
      <Route
        path="/register"
        element={token ? <Navigate to="/" replace /> : <RegisterPage onSignedIn={signIn} />}
      />
      <Route
        element={
          token ? (
            <Workspace token={token} onSignOut={signOut} onExpired={expire} />
          ) : (
            <Navigate to="/login" state={toLogin} replace />
          )
        }
      >
        <Route path="/" element={<ProjectsPage />} />
        <Route path="/projects/:projectId" element={<ProjectPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
