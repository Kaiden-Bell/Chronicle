import { useQuery, useQueryClient } from '@tanstack/react-query'
import { type ReactNode, useMemo } from 'react'
import { service } from '../data'
import type { User } from '../types/domain'
import { AuthContext, type AuthState } from './context'
import { SESSION_KEY, setSessionUser } from './session'

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const session = useQuery({ queryKey: SESSION_KEY, queryFn: () => service.getSession(), staleTime: Infinity })

  const value = useMemo<AuthState>(() => {
    // Switching users must never show the previous user's cached data.
    const startSession = (user: User) => {
      setSessionUser(qc, user)
      return user
    }
    return {
      user: session.data ?? null,
      loading: session.isPending,
      sessionError: session.error,
      retrySession: session.refetch,
      signIn: async (input) => startSession(await service.signIn(input)),
      register: async (input) => startSession(await service.register(input)),
      // Always sign out locally, even if the request fails (offline, server
      // error): the user asked to leave, and RequireAuth then shows /signin.
      signOut: async () => {
        try {
          await service.signOut()
        } catch {
          // The server session then lasts until it expires or the next sign-in replaces it.
        } finally {
          setSessionUser(qc, null)
        }
      },
      updateUser: async (patch) => {
        const user = await service.updateUser(patch)
        qc.setQueryData(SESSION_KEY, user)
        return user
      },
      requestPasswordReset: (email) => service.requestPasswordReset(email),
      resetPassword: async (input) => startSession(await service.resetPassword(input)),
    }
  }, [qc, session.data, session.isPending, session.error, session.refetch])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
