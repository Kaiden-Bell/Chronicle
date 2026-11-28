import { createContext } from 'react'
import type { User } from '../types/domain'

export interface AuthState {
  user: User | null
  loading: boolean
  signIn(input: { email: string; password: string }): Promise<User>
  register(input: { email: string; password: string; displayName: string }): Promise<User>
  signOut(): Promise<void>
  updateUser(patch: { displayName?: string }): Promise<User>
}

export const AuthContext = createContext<AuthState | null>(null)
