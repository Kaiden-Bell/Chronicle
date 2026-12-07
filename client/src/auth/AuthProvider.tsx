import { useQuery, useQueryClient } from '@tanstack/react-query'
import { type ReactNode, useMemo } from 'react'
import { service } from '../data'
import type { User } from '../types/domain'
import { AuthContext, type AuthState } from './context'

const SESSION_KEY = ['session'] as const

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const session = useQuery({ queryKey: SESSION_KEY, queryFn: () => service.getSession(), staleTime: Infinity })

  const value = useMemo<AuthState>(() => {
    // Switching users must never show the previous user's cached data.
    const startSession = (user: User) => {
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== SESSION_KEY[0] })
      qc.setQueryData(SESSION_KEY, user)
      return user
    }
    return {
      user: session.data ?? null,
      loading: session.isPending,
      sessionError: session.error,
      retrySession: session.refetch,
      signIn: async (input) => startSession(await service.signIn(input)),
      register: async (input) => startSession(await service.register(input)),
      signOut: async () => {
        await service.signOut()
        qc.clear()
        qc.setQueryData(SESSION_KEY, null)
      },
      updateUser: async (patch) => {
        const user = await service.updateUser(patch)
        qc.setQueryData(SESSION_KEY, user)
        return user
      },
    }
  }, [qc, session.data, session.isPending, session.error, session.refetch])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
