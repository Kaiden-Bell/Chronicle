import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { Loading, QueryError } from '../components/ui/bits'
import { useAuth } from './useAuth'

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading, sessionError, retrySession } = useAuth()
  const location = useLocation()
  if (loading) return <Loading />
  // Can't tell whether anyone is signed in: offer a retry rather than a sign-in page.
  if (!user && sessionError) {
    return (
      <div className="grid min-h-screen place-items-center bg-bg p-6">
        <QueryError error={sessionError} onRetry={retrySession} className="w-full max-w-lg" />
      </div>
    )
  }
  if (!user) return <Navigate to="/signin" replace state={{ from: location.pathname + location.search }} />
  return children
}
