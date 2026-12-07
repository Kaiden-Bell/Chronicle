import { Search, X } from 'lucide-react'
import { useState } from 'react'
import { PageHeader } from '../components/layout/PageHeader'
import { usePt } from '../components/playthrough/context'
import { IMPORTANCE, availableEventTypes, eventMeta } from '../components/playthrough/eventMeta'
import { TextLink } from '../components/ui/Button'
import { CoverImage } from '../components/ui/CoverImage'
import { Input } from '../components/ui/Field'
import { Loading, QueryError } from '../components/ui/bits'
import { useEvents } from '../hooks/queries'
import { cn } from '../lib/cn'
import { longDate, relativeTime } from '../lib/time'
import type { EventType, Importance, JournalEvent, PlaythroughDetail } from '../types/domain'

const compactSelect =
  'h-8 cursor-pointer appearance-none rounded-[2px] border border-line-soft bg-panel-hi/50 px-3 text-xs text-ink-soft outline-none hover:border-line focus:border-gold/70 [&>option]:bg-panel'

/** Timeline search and filters (Fig 10). */
export function TimelinePage() {
  const { pt, crumb } = usePt()
  const events = useEvents(pt.id)
  const [query, setQuery] = useState('')
  const [type, setType] = useState<EventType | 'all'>('all')
  const [importance, setImportance] = useState<Importance | 'any'>('any')
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const q = query.trim().toLowerCase()
  const matches = (events.data ?? []).filter(
    (e) =>
      (type === 'all' || e.type === type) &&
      (importance === 'any' || e.importance === importance) &&
      (!q || e.title.toLowerCase().includes(q) || e.details?.toLowerCase().includes(q)),
  )
  if (sort === 'oldest') matches.reverse()
  const selected = matches.find((e) => e.id === selectedId) ?? matches[0]

  const chips: { value: EventType | 'all'; label: string }[] = [
    { value: 'all', label: 'All events' },
    ...availableEventTypes(pt.trackers).map((t) => ({ value: t.type, label: t.label })),
  ]

  return (
    <>
      <PageHeader back={{ to: `/p/${pt.id}/journal`, label: crumb }} title="Timeline" />

      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search events and notes…" aria-label="Search events" className="h-11 pr-10 pl-10" />
        {query && (
          <button type="button" aria-label="Clear search" onClick={() => setQuery('')} className="absolute top-1/2 right-3 -translate-y-1/2 text-muted hover:text-ink">
            <X className="size-4" />
          </button>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-b border-line-soft pb-5">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Event type">
          {chips.map((c) => (
            <button
              key={c.value}
              type="button"
              aria-pressed={type === c.value}
              onClick={() => setType(c.value)}
              className={cn(
                'h-8 rounded-[2px] border px-3 text-xs transition-colors',
                type === c.value ? 'border-gold/70 bg-gold/15 text-ink' : 'border-line-soft bg-panel-hi/40 text-ink-soft hover:border-line',
              )}
            >
              {c.label}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-3 text-xs text-ink-soft">
          Importance
          <select value={importance} onChange={(e) => setImportance(e.target.value as Importance | 'any')} className={compactSelect}>
            <option value="any">Any</option>
            {IMPORTANCE.map((i) => (
              <option key={i.value} value={i.value}>
                {i.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {events.isPending ? (
        <Loading />
      ) : events.isError ? (
        <QueryError error={events.error} onRetry={events.refetch} />
      ) : (
        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_330px]">
          <section className="min-w-0" aria-live="polite">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-[1.75rem] text-ink">
                {matches.length} matching {matches.length === 1 ? 'event' : 'events'}
              </h2>
              <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as 'newest' | 'oldest')} className={cn(compactSelect, 'border-transparent bg-transparent')}>
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
              </select>
            </div>
            {matches.length === 0 ? (
              <p className="panel px-5 py-8 text-center text-sm text-muted">No events match these filters.</p>
            ) : (
              <ul className="flex flex-col gap-2.5">
                {matches.map((ev) => (
                  <li key={ev.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(ev.id)}
                      aria-pressed={ev.id === selected?.id}
                      className={cn(
                        'panel w-full px-5 py-4 text-left transition-colors',
                        ev.id === selected?.id ? 'border-gold/60! bg-panel-hi/60' : 'hover:border-line hover:bg-panel-hi/40',
                      )}
                    >
                      <div className="flex justify-between gap-3">
                        <p className="eyebrow">
                          Day {ev.day} · {eventMeta(ev.type).label}
                        </p>
                        <span className="text-xs text-muted">{relativeTime(ev.loggedAt)}</span>
                      </div>
                      <p className="mt-1 font-display text-[1.5rem] leading-snug text-ink">{ev.title}</p>
                      {ev.details && <p className="mt-0.5 line-clamp-1 text-sm text-ink-soft">{ev.details}</p>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {selected && <Preview ev={selected} pt={pt} />}
        </div>
      )}
    </>
  )
}

function Preview({ ev, pt }: { ev: JournalEvent; pt: PlaythroughDetail }) {
  return (
    <aside className="panel overflow-hidden max-lg:order-first lg:sticky lg:top-8">
      <CoverImage title={pt.game.title} src={pt.game.coverUrl} className="h-36" />
      <div className="p-5">
        <p className="eyebrow">
          {eventMeta(ev.type).label} · {ev.importance} importance
        </p>
        <h3 className="mt-1 font-display text-[1.75rem] leading-tight text-ink">{ev.title}</h3>
        {ev.details && <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-ink-soft">{ev.details}</p>}
        <div className="mt-5 flex items-center justify-between border-t border-line-soft pt-4">
          <span className="text-xs text-ink-soft">Logged {longDate(ev.loggedAt)}</span>
          <TextLink to={`/p/${pt.id}/events/${ev.id}`} state={{ from: 'timeline' }}>
            Edit event →
          </TextLink>
        </div>
      </div>
    </aside>
  )
}
