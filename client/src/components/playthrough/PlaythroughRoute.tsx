import { Navigate, Outlet, useParams } from 'react-router'
import { ServiceError } from '../../data'
import { usePlaythrough } from '../../hooks/queries'
import { ButtonLink } from '../ui/Button'
import { EmptyState, Loading, QueryError } from '../ui/bits'
import { type PlaythroughContext, defaultSection } from './context'

/** Loads /p/:id and hands it to nested pages via outlet context. */
export function PlaythroughRoute() {
  const { id = '' } = useParams()
  const { data: pt, isPending, error, refetch } = usePlaythrough(id)

  if (isPending) return <Loading />
  // Network or server trouble can be retried; a ServiceError means the server said no.
  if (error && !(error instanceof ServiceError)) return <QueryError error={error} onRetry={refetch} />
  if (error || !pt) {
    return (
      <EmptyState title="Playthrough not found" action={<ButtonLink to="/playthroughs">Back to playthroughs</ButtonLink>}>
        It may have been deleted, or it belongs to a different account.
      </EmptyState>
    )
  }
  const ctx: PlaythroughContext = { pt, crumb: `${pt.game.title} · ${pt.name}` }
  return <Outlet context={ctx} />
}

export function PlaythroughIndex() {
  const { id = '' } = useParams()
  const { data: pt } = usePlaythrough(id)
  if (!pt) return null
  return <Navigate to={`/p/${id}/${defaultSection(pt)}`} replace />
}
