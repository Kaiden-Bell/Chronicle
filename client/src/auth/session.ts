import type { QueryClient } from '@tanstack/react-query'
import type { User } from '../types/domain'

export const SESSION_KEY = ['session'] as const

/**
 * Replace the signed-in user (or clear it with null) and drop every other
 * cached query, so one account never sees another account's data.
 *
 * Don't use queryClient.clear() here: it discards the session query that
 * AuthProvider is observing, so the new value would land in a fresh query
 * nobody watches and the UI would keep showing the old user.
 */
export function setSessionUser(qc: QueryClient, user: User | null) {
  qc.removeQueries({ predicate: (q) => q.queryKey[0] !== SESSION_KEY[0] })
  qc.setQueryData(SESSION_KEY, user)
}
