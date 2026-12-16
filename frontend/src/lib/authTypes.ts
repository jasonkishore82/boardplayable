// What the app needs from sign-in, whichever service provides it (Supabase, or the local SQLite API).

export type AppUser = {
  id: string
  email: string
  username: string | null
  createdAt: string
  /** Playing without an account: no email, and the profile is temporary. */
  isGuest: boolean
  /** The player's profile picture, when they have one. */
  avatarUrl?: string | null
}

export type AppSession = {
  accessToken: string
  user: AppUser
}

export interface AuthBackend {
  kind: 'supabase' | 'local'
  getSession(): Promise<AppSession | null>
  /** Called whenever the session changes. Returns an unsubscribe function. */
  onChange(callback: (session: AppSession | null) => void): () => void
  signInWithPassword(email: string, password: string): Promise<void>
  /** Start playing at once with a temporary name. No email, no password. */
  signInAsGuest(): Promise<void>
  /** Emails a 6-digit code. In local mode it also returns the code so it can be shown on screen. */
  sendCode(email: string): Promise<{ devCode?: string }>
  /** Checks the code and signs the user in. */
  verifyCode(email: string, code: string): Promise<void>
  /** Step 3 of sign-up. Throws ApiError(409) when the username is taken. */
  completeSignUp(username: string, password: string): Promise<void>
  signOut(): Promise<void>
  deleteAccount(): Promise<void>
  /** `chessRating` is the Elo rating, or null before the first rated chess game. */
  getStats(): Promise<{ played: number; won: number; chessRating: number | null }>
  /** Forgot password, step 1: emails a 6-digit reset code if the address has an account. In local mode it also
   *  returns the code so it can be shown on screen. */
  requestPasswordReset(email: string): Promise<{ devCode?: string }>
  /** Forgot password, step 2: checks the code, saves the new password and signs the user in with it. */
  resetPassword(email: string, code: string, password: string): Promise<void>
}
