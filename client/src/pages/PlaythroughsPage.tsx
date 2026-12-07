import { ArrowRight, Bookmark, Box, CalendarDays, Pencil, Play, Plus, Search } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { PageHeader } from '../components/layout/PageHeader'
import { Button, ButtonLink, TextLink } from '../components/ui/Button'
import { CoverImage } from '../components/ui/CoverImage'
import { Input } from '../components/ui/Field'
import { EmptyState, ErrorNote, Loading, ProgressBar, QueryError } from '../components/ui/bits'
import { progress } from '../data/derive'
import { useDeletePlaythrough, useSummaries } from '../hooks/queries'
import { cn } from '../lib/cn'
import { relativeTime } from '../lib/time'
import type { PlaythroughSummary } from '../types/domain'

/** Playthrough list + detail panel (Fig 4). */
export function PlaythroughsPage() {
  const { data, isPending, error, refetch } = useSummaries()
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')

  const q = query.trim().toLowerCase()
  const filtered = (data ?? []).filter((p) => !q || p.game.title.toLowerCase().includes(q) || p.name.toLowerCase().includes(q))
  const selected = filtered.find((p) => p.id === params.get('selected')) ?? filtered[0]

  return (
    <>
      <PageHeader eyebrow="Your" title="Playthroughs" subtitle="Track and manage your game journeys." />

      {isPending ? (
        <Loading />
      ) : error ? (
        <QueryError error={error} onRetry={refetch} />
      ) : !data?.length ? (
        <EmptyState
          title="No playthroughs yet"
          action={
            <>
              <ButtonLink to="/library" variant="ghost">Add a game</ButtonLink>
              <ButtonLink to="/playthroughs/new" variant="gold">New playthrough</ButtonLink>
            </>
          }
        >
          Each playthrough is a named save with its own timeline, objectives and collections.
        </EmptyState>
      ) : (
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)] lg:-mt-24">
          <div className="min-w-0 lg:pt-24">
            <div className="mb-4 flex gap-3">
              <div className="relative flex-1">
                <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search playthroughs…" aria-label="Search playthroughs" className="pl-9" />
              </div>
              <ButtonLink to="/playthroughs/new" variant="gold-soft">
                <Plus className="size-4" /> New Playthrough
              </ButtonLink>
            </div>

            {filtered.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted">No playthroughs match “{query}”.</p>
            ) : (
              <ul className="flex flex-col gap-2.5">
                {filtered.map((pt) => (
                  <li key={pt.id}>
                    <PlaythroughCard pt={pt} selected={pt.id === selected?.id} onSelect={() => setParams({ selected: pt.id }, { replace: true })} />
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-6 text-sm text-muted">
              Game not listed? <Link to="/library" className="text-gold-bright underline-offset-2 hover:underline">Add it to your library</Link>.
            </p>
          </div>

          {selected && <DetailPanel key={selected.id} pt={selected} />}
        </div>
      )}
    </>
  )
}

function PlaythroughCard({ pt, selected, onSelect }: { pt: PlaythroughSummary; selected: boolean; onSelect: () => void }) {
  const prog = progress(pt.objectivesDone, pt.objectivesTotal)
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        'panel flex w-full items-center gap-4 p-2 pr-5 text-left transition-colors',
        selected ? 'clip-corner border-gold/70! bg-panel-hi/70' : 'hover:border-line hover:bg-panel-hi/50',
      )}
    >
      <CoverImage title={pt.game.title} src={pt.game.coverUrl} className="h-[62px] w-[92px] shrink-0 rounded-[2px]" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-display text-[1.4rem] leading-tight text-ink">{pt.game.title}</p>
        <p className="mt-1 flex items-center gap-2 truncate text-xs text-ink-soft">
          <CalendarDays className="size-3.5 shrink-0 text-gold" strokeWidth={1.6} />
          <span className="truncate">
            {pt.name}
            {pt.lastEvent && (
              <>
                {' · '}Last: <i className="font-display text-[0.85rem]">{pt.lastEvent.title}</i>
              </>
            )}
          </span>
        </p>
      </div>
      <div className="hidden w-[84px] shrink-0 sm:block">
        <p className="mb-1.5 text-xs text-ink-soft">
          {prog.done} / {prog.total}
        </p>
        <ProgressBar pct={prog.pct} label={`${pt.game.title} objectives`} />
      </div>
    </button>
  )
}

function DetailPanel({ pt }: { pt: PlaythroughSummary }) {
  const prog = progress(pt.objectivesDone, pt.objectivesTotal)
  const base = `/p/${pt.id}`
  const del = useDeletePlaythrough()
  const navigate = useNavigate()

  return (
    <section aria-label={`${pt.game.title} details`} className="panel overflow-hidden lg:sticky lg:top-8">
      <div className="relative">
        <CoverImage title={pt.game.title} src={pt.game.coverUrl} className="h-48" />
        <div className="absolute inset-0 bg-gradient-to-t from-panel via-panel/30 to-transparent" />
      </div>
      <div className="relative -mt-16 px-6 pb-6">
        <Link to={base} className="font-display text-[2.3rem] leading-tight font-medium text-ink hover:text-gold-bright">
          {pt.game.title}
        </Link>
        <p className="eyebrow">{pt.name}</p>
        <span className="gold-rule mt-3 w-12" />

        <div className="mt-6 flex justify-between text-sm text-ink-soft">
          <span>
            {prog.done} / {prog.total} Objectives
          </span>
          <span>{prog.pct}% Complete</span>
        </div>
        <ProgressBar pct={prog.pct} className="mt-2" label="Objectives completed" />

        <div className="mt-7 mb-3 flex items-end justify-between">
          <h3 className="font-display text-xl text-ink">Recent Events</h3>
          <TextLink to={`${base}/timeline`} className="text-sm">
            View Timeline <ArrowRight className="inline size-3.5" />
          </TextLink>
        </div>
        {pt.recentEvents.length === 0 ? (
          <p className="text-sm text-muted">No events logged yet.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {pt.recentEvents.map((ev) => (
              <li key={ev.id}>
                <Link to={`${base}/events/${ev.id}`} className="flex items-center gap-3 rounded-[2px] border border-line-soft bg-panel-hi/40 px-3 py-2 text-sm hover:border-line">
                  <CalendarDays className="size-4 shrink-0 text-gold" strokeWidth={1.6} />
                  <span className="min-w-0 flex-1 truncate text-ink">{ev.title}</span>
                  <span className="shrink-0 text-xs text-muted italic">{relativeTime(ev.loggedAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}

        <div className="my-6 h-px bg-line-soft" />
        <h3 className="mb-3 font-display text-xl text-ink">Quick Actions</h3>
        <div className="grid grid-cols-2 gap-2">
          <ButtonLink to={`${base}/recap`} variant="gold-soft" className="col-span-2 h-11 justify-start px-5">
            <Play className="size-4" /> Continue
          </ButtonLink>
          <ButtonLink to={`${base}/journal?focus=log`} variant="ghost" className="justify-start">
            <Pencil className="size-4" /> Log Event
          </ButtonLink>
          <ButtonLink to={`${base}/collections?focus=add`} variant="ghost" className="justify-start">
            <Box className="size-4" /> Add Item
          </ButtonLink>
          <ButtonLink to={`${base}/objectives?focus=add`} variant="ghost" className="justify-start">
            <Bookmark className="size-4" /> Set Objective
          </ButtonLink>
        </div>

        <div className="mt-6 flex items-center justify-between border-t border-line-soft pt-4">
          <TextLink to={`${base}/tracking`} className="text-sm">Customize tracking</TextLink>
          <Button
            variant="quiet"
            size="sm"
            className="text-muted hover:text-danger"
            disabled={del.isPending}
            onClick={() => {
              if (!window.confirm(`Delete “${pt.name}” and everything logged in it? This cannot be undone.`)) return
              del.mutate(pt.id, { onSuccess: () => navigate('/playthroughs', { replace: true }) })
            }}
          >
            Delete playthrough
          </Button>
        </div>
        <ErrorNote error={del.error} className="mt-2" />
      </div>
    </section>
  )
}
