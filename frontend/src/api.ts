export type User = { id: number; email: string; created_at: string }

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** FastAPI sends `detail` as a string, or as a list of problems for invalid input. */
async function errorMessage(response: Response): Promise<string> {
  const body = await response.json().catch(() => null)
  const detail = body?.detail
  if (typeof detail === 'string') return detail
  if (typeof detail?.[0]?.msg === 'string') return detail[0].msg
  return `Something went wrong (HTTP ${response.status}).`
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, init)
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check your connection and try again.')
  }
  if (!response.ok) throw new ApiError(response.status, await errorMessage(response))
  // 204 has no body.
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

export function register(email: string, password: string) {
  return request<User>('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
}

export async function login(email: string, password: string): Promise<string> {
  const token = await request<{ access_token: string }>('/auth/login', {
    method: 'POST',
    // OAuth2 form fields: the email goes in "username".
    body: new URLSearchParams({ username: email, password }),
  })
  return token.access_token
}

export function fetchCurrentUser(token: string, signal?: AbortSignal) {
  return request<User>('/auth/me', { headers: { Authorization: `Bearer ${token}` }, signal })
}
