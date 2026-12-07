import { ArrowRight, Bookmark, Box, CalendarDays, Pencil, Plus } from 'lucide-react'
import { Link } from 'react-router'
import { useUser } from '../auth/useAuth'
import { PageHeader } from '../components/layout/PageHeader'
import { ButtonLink, TextLink } from '../components/ui/Button'
import { CoverImage } from '../components/ui/CoverImage'
import { EmptyState, Loading, ProgressBar, QueryError, SectionTitle } from '../components/ui/bits'
import { progress } from '../data/derive'
import { useSummaries } from '../hooks/queries'
import { relativeTime } from '../lib/time'
import type { PlaythroughSummary } from '../types/domain'

const QUICK_ACTIONS = [
  { to: '/playthroughs/new', label: 'New Playthrough', icon: Plus },
  { to: '/current/journal?focus=log', label: 'Log Event', icon: Pencil },
  { to: '/current/collections?focus=add', label: 'Add Item', icon: Box },
  { to: '/current/objectives?focus=add', label: 'Set Objective', icon: Bookmark },
]

/** Home dashboard (Fig 3). */
export function HomePage() {
  const user = useUser()
  const { data, isPending, error, refetch } = useSummaries()
  const current = data?.[0]
  const recent = data?.slice(1, 4) ?? []

  return (
    <>
      <PageHeader
        eyebrow="Welcome back,"
        title={user.displayName}
        subtitle="Continue your journey, track your progress, and keep your stories in one place."
      />

      {isPending ? (
        <Loading />
      ) : error ? (
        <QueryError error={error} onRetry={refetch} />
      ) : !current ? (
        <EmptyState
          title="Begin your first chronicle"
          action={
            <>
              <ButtonLink to="/library" variant="ghost">Add a game</ButtonLink>
              <ButtonLink to="/playthroughs/new" variant="gold">New playthrough</ButtonLink>
            </>
          }
        >
          Add a game to your library, then start a playthrough to log events, objectives and collections.
        </EmptyState>
      ) : (
        <div className="grid gap-x-10 gap-y-10 lg:grid-cols-[minmax(0,1fr)_240px]">
          <div className="min-w-0">
            <CurrentCard pt={current} />

            <SectionTitle className="mt-10" right={<TextLink to="/playthroughs">View All <ArrowRight className="inline size-4" /></TextLink>}>
              Recent Playthroughs
            </SectionTitle>
            {recent.length === 0 ? (
              <p className="text-sm text-muted">Your other playthroughs will show up here.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {recent.map((pt) => (
                  <li key={pt.id}>
                    <RecentRow pt={pt} />
                  </li>
                ))}
              </ul>
            )}
          </div>

          <aside className="lg:pt-0">
            <SectionTitle as="h2">Quick Actions</SectionTitle>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
              {QUICK_ACTIONS.map(({ to, label, icon: Icon }) => (
                <ButtonLink key={to} to={to} variant="ghost" className="h-11 justify-start gap-3.5 px-4">
                  <Icon className="size-[18px] text-ink-soft" strokeWidth={1.6} />
                  {label}
                </ButtonLink>
              ))}
            </div>
          </aside>
        </div>
      )}
    </>
  )
}

function CurrentCard({ pt }: { pt: PlaythroughSummary }) {
  const prog = progress(pt.objectivesDone, pt.objectivesTotal)
  return (
    <section aria-label="Current playthrough" className="panel clip-corner grid overflow-hidden sm:grid-cols-[1.05fr_1fr]">
      <CoverImage title={pt.game.title} src={pt.game.coverUrl} className="min-h-48" />
      <div className="flex flex-col p-6">
        <p className="eyebrow">Current playthrough</p>
        <h2 className="mt-1 font-display text-[2.1rem] leading-tight font-medium text-ink">{pt.game.title}</h2>
        <p className="text-xs text-muted">{pt.name}</p>
        <div className="mt-4 flex items-start gap-3">
          <CalendarDays className="mt-0.5 size-5 shrink-0 text-gold" strokeWidth={1.5} />
          <div>
            <p className="text-xs text-ink-soft">Last Logged Event</p>
            <p className="font-display text-[1.05rem] text-ink italic">{pt.lastEvent?.title ?? 'Nothing logged yet'}</p>
          </div>
        </div>
        <p className="mt-5 text-xs text-ink-soft">
          {prog.done} / {prog.total} Objectives
        </p>
        <ProgressBar pct={prog.pct} className="mt-2" label="Objectives completed" />
        <ButtonLink to={`/p/${pt.id}/recap`} variant="gold" className="mt-6 self-start">
          Continue <ArrowRight className="size-4" />
        </ButtonLink>
      </div>
    </section>
  )
}

function RecentRow({ pt }: { pt: PlaythroughSummary }) {
  return (
    <Link to={`/p/${pt.id}`} className="panel flex items-center gap-4 p-1.5 pr-5 transition-colors hover:border-line hover:bg-panel-hi/60">
      <CoverImage title={pt.game.title} src={pt.game.coverUrl} className="h-14 w-[88px] shrink-0 rounded-[2px]" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-display text-xl text-ink">{pt.game.title}</p>
        <p className="truncate text-xs text-muted sm:hidden">{pt.lastEvent?.title}</p>
      </div>
      {pt.lastEvent && (
        <div className="hidden max-w-[46%] items-start gap-3 sm:flex">
          <CalendarDays className="mt-0.5 size-4 shrink-0 text-gold" strokeWidth={1.5} />
          <div className="min-w-0">
            <p className="truncate font-display text-[0.95rem] text-ink italic">{pt.lastEvent.title}</p>
            <p className="text-xs text-muted">{relativeTime(pt.lastEvent.loggedAt)}</p>
          </div>
        </div>
      )}
    </Link>
  )
}
