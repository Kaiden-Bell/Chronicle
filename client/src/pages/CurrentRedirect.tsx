import { Navigate, useLocation, useParams } from 'react-router'
import { PageHeader } from '../components/layout/PageHeader'
import { ButtonLink } from '../components/ui/Button'
import { EmptyState, Loading, QueryError } from '../components/ui/bits'
import { useSummaries } from '../hooks/queries'

const SECTIONS: Record<string, string> = {
  journal: 'Journal',
  timeline: 'Timeline',
  collections: 'Collections',
  objectives: 'Objectives',
  recap: 'Recap',
  progress: 'Progress',
  tracking: 'Customize Tracking',
}

/** /current/:section -> the same section of the most recently updated playthrough. */
export function CurrentRedirect() {
  const { section = '' } = useParams()
  const { search } = useLocation()
  const { data, isPending, error, refetch } = useSummaries()

  if (!(section in SECTIONS)) return <Navigate to="/" replace />
  if (isPending) return <Loading />
  if (error) return <QueryError error={error} onRetry={refetch} />

  const current = data?.[0]
  if (current) return <Navigate to={`/p/${current.id}/${section}${search}`} replace />

  return (
    <>
      <PageHeader title={SECTIONS[section]} />
      <EmptyState
        title="No playthrough yet"
        action={
          <>
            <ButtonLink to="/library" variant="ghost">Add a game</ButtonLink>
            <ButtonLink to="/playthroughs/new" variant="gold">New playthrough</ButtonLink>
          </>
        }
      >
        {SECTIONS[section]} belongs to a playthrough. Start one and it will open here.
      </EmptyState>
    </>
  )
}
