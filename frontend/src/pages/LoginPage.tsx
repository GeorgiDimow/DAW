import { Link } from 'react-router'

import { login } from '../api'
import { AuthForm } from '../components/AuthForm'

type Props = { onSignedIn: (token: string) => void; expired: boolean }

export function LoginPage({ onSignedIn, expired }: Props) {
  return (
    <AuthForm
      title="Log in"
      submitLabel="Log in"
      notice={
        expired ? 'Your login has expired. Log in again to continue where you left off.' : undefined
      }
      onSubmit={async (email, password) => onSignedIn(await login(email, password))}
      footer={
        <>
          New here? <Link to="/register">Create an account</Link>
        </>
      }
    />
  )
}
