import type { AppSession, AuthBackend } from './authTypes'
import { ApiError, request } from './http'

// Local testing without Supabase: the Python API signs people in against a SQLite file.
// The session lives in this browser's local storage.

const KEY = 'bp_local_session'

type Payload = {
  access_token: string
  user: { id: string; email: string; username: string | null; created_at: string; avatar_url?: string | null }
}

type Listener = (session: AppSession | null) => void

function load(): AppSession | null {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as AppSession) : null
  } catch {
    return null
  }
}

let current: AppSession | null = load()
let checked = false
const listeners = new Set<Listener>()

function save(session: AppSession | null) {
  current = session
  try {
    if (session) localStorage.setItem(KEY, JSON.stringify(session))
    else localStorage.removeItem(KEY)
  } catch {
    // Storage can be blocked; the session then lasts until the page reloads.
  }
  listeners.forEach((listener) => listener(session))
}

function fromPayload(payload: Payload): AppSession {
  return {
    accessToken: payload.access_token,
    user: {
      id: payload.user.id,
      email: payload.user.email,
      username: payload.user.username,
      createdAt: payload.user.created_at,
      isGuest: payload.user.email.endsWith('@guest.local'),
      avatarUrl: payload.user.avatar_url ?? null,
    },
  }
}

function token(): string {
  if (!current) throw new ApiError(401, 'Not signed in.')
  return current.accessToken
}

export const localAuth: AuthBackend = {
  kind: 'local',

  async getSession() {
    if (current && !checked) {
      checked = true
      try {
        // Confirms the saved token still works and refreshes the username.
        save(fromPayload(await request<Payload>('/v1/local/session', {}, current.accessToken)))
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) save(null)
      }
    }
    return current
  },

  onChange(callback) {
    listeners.add(callback)
    return () => listeners.delete(callback)
  },

  async signInWithPassword(email, password) {
    save(fromPayload(await request<Payload>('/v1/local/signin', { method: 'POST', body: JSON.stringify({ email, password }) })))
  },

  async signInAsGuest() {
    save(fromPayload(await request<Payload>('/v1/local/guest', { method: 'POST' })))
  },

  async sendCode(email) {
    // Only called after the age check has passed (AuthPage); the API refuses a sign-up code without it.
    const res = await request<{ sent: boolean; dev_code?: string }>('/v1/local/otp/send', {
      method: 'POST',
      body: JSON.stringify({ email, age_confirmed: true }),
    })
    return { devCode: res.dev_code }
  },

  async verifyCode(email, code) {
    save(fromPayload(await request<Payload>('/v1/local/otp/verify', { method: 'POST', body: JSON.stringify({ email, code }) })))
  },

  async completeSignUp(username, password) {
    const payload = await request<Payload>(
      '/v1/local/signup/complete',
      { method: 'POST', body: JSON.stringify({ username, password }) },
      token(),
    )
    save(fromPayload(payload))
  },

  async signOut() {
    save(null)
  },

  async deleteAccount() {
    await request('/v1/local/account', { method: 'DELETE' }, token())
    save(null)
  },

  async getStats() {
    const stats = await request<{ played: number; won: number; chess_rating?: number | null }>(
      '/v1/local/stats',
      {},
      token(),
    )
    return { played: stats.played, won: stats.won, chessRating: stats.chess_rating ?? null }
  },

  async requestPasswordReset(email) {
    const res = await request<{ sent: boolean; dev_code?: string }>('/v1/local/password/reset/send', {
      method: 'POST',
      body: JSON.stringify({ email }),
    })
    return { devCode: res.dev_code }
  },

  async resetPassword(email, code, password) {
    await request('/v1/local/password/reset/confirm', { method: 'POST', body: JSON.stringify({ email, code, password }) })
    save(fromPayload(await request<Payload>('/v1/local/signin', { method: 'POST', body: JSON.stringify({ email, password }) })))
  },
}
