import { createContext } from 'react'
import type { User } from '../types/domain'

export interface AuthState {
  user: User | null
  loading: boolean
  /** The session check itself failed (server unreachable), so we don't know who is signed in. */
  sessionError: unknown
  retrySession(): Promise<unknown>
  signIn(input: { email: string; password: string }): Promise<User>
  register(input: { email: string; password: string; displayName: string }): Promise<User>
  signOut(): Promise<void>
  updateUser(patch: { displayName?: string }): Promise<User>
  requestPasswordReset(email: string): Promise<void>
  /** Set a new password from a reset link and sign in with it. */
  resetPassword(input: { token: string; password: string }): Promise<User>
}

export const AuthContext = createContext<AuthState | null>(null)
