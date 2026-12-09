import { Filter } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { LogEventForm } from '../components/playthrough/LogEventForm'
import { PlaythroughHero } from '../components/playthrough/PlaythroughHero'
import { TrackerOffNotice } from '../components/playthrough/TrackerOffNotice'
import { usePt } from '../components/playthrough/context'
import { EVENT_TYPES } from '../components/playthrough/eventMeta'
import { EventTypeTile } from '../components/playthrough/EventTypeTile'
import { TextLink } from '../components/ui/Button'
import { Loading, QueryError } from '../components/ui/bits'
import { useEvents } from '../hooks/queries'
import { cn } from '../lib/cn'
import { relativeTime } from '../lib/time'
import type { EventType, JournalEvent } from '../types/domain'

const PAGE = 15

/** Playthrough overview / journal (Fig 5). */
export function JournalPage() {
  const { pt } = usePt()
  const events = useEvents(pt.id)
  const [params] = useSearchParams()
  const [filter, setFilter] = useState<EventType | 'all'>('all')

  const all = events.data ?? []
  const shown = all.filter((e) => filter === 'all' || e.type === filter)
  const visible = shown.slice(0, PAGE)

  // Group consecutive events by day: [[42, [...]], [41, [...]]]
  const groups: [number, JournalEvent[]][] = []
  for (const ev of visible) {
    const last = groups.at(-1)
    if (last && last[0] === ev.day) last[1].push(ev)
    else groups.push([ev.day, [ev]])
  }

  return (
    <>
      <PlaythroughHero pt={pt} />
      <TrackerOffNotice pt={pt} kind="journal" />

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_350px]">
        <section aria-labelledby="timeline-heading" className="min-w-0">
          <div className="mb-5 flex items-center justify-between gap-4">
            <h2 id="timeline-heading" className="font-display text-[1.75rem] text-ink">
              Recent Entries
            </h2>
            <label className="relative flex items-center gap-2 text-sm text-ink-soft">
              <Filter aria-hidden className="size-4" strokeWidth={1.6} />
              <span className="sr-only">Filter events</span>
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value as EventType | 'all')}
                className="cursor-pointer appearance-none bg-transparent pr-1 text-ink-soft outline-none hover:text-ink [&>option]:bg-panel"
              >
                <option value="all">All Events</option>
                {EVENT_TYPES.map((t) => (
                  <option key={t.type} value={t.type}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {events.isPending ? (
            <Loading />
          ) : events.isError ? (
            <QueryError error={events.error} onRetry={events.refetch} />
          ) : shown.length === 0 ? (
            <p className="panel px-5 py-8 text-center text-sm text-muted">
              {all.length === 0 ? 'Nothing logged yet. Record your first moment with the form.' : 'No events of that type yet.'}
            </p>
          ) : (
            <ol className="relative pl-8">
              <span aria-hidden className="absolute top-2 bottom-2 left-[5px] w-px bg-line" />
              {groups.map(([day, evs]) => (
                <li key={`${day}-${evs[0].id}`} className="mb-5">
                  <p className="eyebrow mb-2.5">Day {day}</p>
                  <ul className="flex flex-col gap-2.5">
                    {evs.map((ev) => (
                      <li key={ev.id} className="relative">
                        <span
                          aria-hidden
                          className={cn(
                            'absolute top-1/2 -left-8 size-[11px] -translate-y-1/2 rounded-[2px] border',
                            ev.id === all[0]?.id ? 'border-gold bg-gold' : 'border-ink-soft/60 bg-surface',
                          )}
                        />
                        <EventCard ev={ev} highlight={ev.id === all[0]?.id} />
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          )}
          {all.length > 0 && (
            <TextLink to={`/p/${pt.id}/timeline`} className="ml-8">
              {shown.length > PAGE ? `View all ${shown.length} events in the timeline →` : 'Search the timeline →'}
            </TextLink>
          )}
        </section>

        {pt.trackers.includes('journal') && <LogEventForm pt={pt} autoFocus={params.get('focus') === 'log'} />}
      </div>
    </>
  )
}

function EventCard({ ev, highlight }: { ev: JournalEvent; highlight: boolean }) {
  return (
    <Link
      to={`/p/${ev.playthroughId}/events/${ev.id}`}
      className={cn(
        'panel flex gap-4 p-2 pr-4 transition-colors',
        highlight ? 'border-gold/60! bg-panel-hi/70' : 'hover:border-line hover:bg-panel-hi/50',
      )}
    >
      <EventTypeTile type={ev.type} className="h-[62px] w-[92px]" />
      <div className="min-w-0 flex-1 py-0.5">
        <div className="flex items-start justify-between gap-3">
          <p className="font-display text-[1.25rem] leading-snug text-ink">{ev.title}</p>
          <span className="shrink-0 pt-1 text-xs text-muted">{relativeTime(ev.loggedAt)}</span>
        </div>
        {ev.details && <p className="line-clamp-2 font-display text-[0.95rem] text-ink-soft italic">{ev.details}</p>}
      </div>
    </Link>
  )
}
