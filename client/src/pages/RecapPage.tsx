import { type FormEvent, useState } from 'react'
import { Link } from 'react-router'
import { PageHeader } from '../components/layout/PageHeader'
import { defaultSection, usePt } from '../components/playthrough/context'
import { eventMeta } from '../components/playthrough/eventMeta'
import { Button, ButtonLink, TextLink } from '../components/ui/Button'
import { CheckBox } from '../components/ui/CheckBox'
import { CoverImage } from '../components/ui/CoverImage'
import { Textarea } from '../components/ui/Field'
import { ErrorNote, Loading, QueryError } from '../components/ui/bits'
import { currentDay, openObjectives } from '../data/derive'
import { useEvents, useObjectives, useUpdateObjective, useUpdatePlaythrough } from '../hooks/queries'
import { relativeTime } from '../lib/time'
import type { PlaythroughDetail } from '../types/domain'

/** "Where You Left Off" session recap (Fig 13). */
export function RecapPage() {
  const { pt, crumb } = usePt()
  const events = useEvents(pt.id)
  const objectives = useObjectives(pt.id)
  const complete = useUpdateObjective()

  const last = (events.data ?? []).slice(0, 3)
  const allOpen = openObjectives(objectives.data ?? [])
  const next = allOpen.slice(0, 3)

  return (
    <>
      <PageHeader back={{ to: `/p/${pt.id}`, label: crumb }} eyebrow="Welcome back" title="Where You Left Off" />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0">
          <div className="relative h-40 overflow-hidden rounded-[2px] border border-line-soft">
            <CoverImage title={pt.game.title} src={pt.game.coverUrl} className="absolute inset-0" />
            <div className="absolute inset-0 bg-gradient-to-r from-black/65 via-black/25 to-transparent" />
            <div className="absolute bottom-4 left-5">
              <p className="eyebrow text-ink-soft!">Current playthrough</p>
              <p className="font-display text-[2.2rem] leading-tight text-ink">{pt.game.title}</p>
            </div>
          </div>

          <div className="mt-6 mb-3 flex items-end justify-between">
            <h2 className="font-display text-[1.75rem] text-ink">Last Logged Events</h2>
            <TextLink to={`/p/${pt.id}/timeline`}>View timeline →</TextLink>
          </div>
          {events.isPending ? (
            <Loading />
          ) : events.isError ? (
            <QueryError error={events.error} onRetry={events.refetch} />
          ) : last.length === 0 ? (
            <p className="panel px-5 py-8 text-center text-sm text-muted">Nothing logged yet.</p>
          ) : (
            <ul className="panel divide-y divide-line-soft px-5">
              {last.map((ev) => (
                <li key={ev.id}>
                  <Link to={`/p/${pt.id}/events/${ev.id}`} className="group flex items-center justify-between gap-4 py-3.5">
                    <span className="min-w-0">
                      <span className="block truncate text-[0.95rem] text-ink group-hover:text-gold-bright">{ev.title}</span>
                      <span className="block text-xs text-muted">{eventMeta(ev.type).label}</span>
                    </span>
                    <span className="shrink-0 text-xs text-muted">{relativeTime(ev.loggedAt)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex flex-col gap-5">
          <section className="panel p-5" aria-labelledby="next-objectives">
            <div className="mb-2 flex items-end justify-between">
              <h2 id="next-objectives" className="font-display text-[1.6rem] text-ink">
                Next Objectives
              </h2>
              {objectives.isSuccess && <span className="text-xs text-muted">{allOpen.length} open</span>}
            </div>
            {objectives.isPending ? (
              <p className="py-3 text-sm text-muted italic">Loading…</p>
            ) : objectives.isError ? (
              <div className="py-3">
                <ErrorNote error={objectives.error} />
                <Button variant="ghost" size="sm" className="mt-2" onClick={() => void objectives.refetch()}>
                  Try again
                </Button>
              </div>
            ) : next.length === 0 ? (
              <p className="py-3 text-sm text-muted">No open objectives.</p>
            ) : (
              <ul className="divide-y divide-line-soft">
                {next.map((o) => (
                  <li key={o.id} className="flex items-center gap-3 py-3">
                    <CheckBox checked={false} onChange={() => complete.mutate({ id: o.id, patch: { completed: true } })} label={`Complete ${o.title}`} />
                    <span className="text-[0.95rem] text-ink">{o.title}</span>
                  </li>
                ))}
              </ul>
            )}
            <ErrorNote error={complete.error} />
            <ButtonLink to={`/p/${pt.id}/${defaultSection(pt)}`} variant="gold" size="lg" className="mt-4 w-full">
              Open Playthrough →
            </ButtonLink>
          </section>

          <SessionNoteCard pt={pt} day={currentDay(events.data ?? [])} />
        </div>
      </div>
    </>
  )
}

function SessionNoteCard({ pt, day }: { pt: PlaythroughDetail; day: number }) {
  const update = useUpdatePlaythrough()
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(pt.sessionNote?.text ?? '')
  const note = pt.sessionNote

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const trimmed = text.trim()
    const sessionNote = trimmed ? { text: trimmed, day: Math.max(day, 1), updatedAt: new Date().toISOString() } : null
    const ok = await update.mutateAsync({ id: pt.id, patch: { sessionNote } }).catch(() => null)
    if (ok) setEditing(false)
  }

  return (
    <section className="panel p-5" aria-labelledby="last-note">
      <div className="flex items-end justify-between">
        <h2 id="last-note" className="font-display text-[1.6rem] text-ink">
          Your Last Note
        </h2>
        {note?.text && <span className="text-xs text-muted">Day {note.day}</span>}
      </div>
      {editing ? (
        <form onSubmit={onSubmit} className="mt-3 flex flex-col gap-3">
          <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} autoFocus aria-label="Note" placeholder="Leave yourself a reminder for next time…" />
          <ErrorNote error={update.error} />
          <div className="flex justify-end gap-2">
            <Button variant="quiet" size="sm" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="gold-soft" size="sm" disabled={update.isPending}>
              Save note
            </Button>
          </div>
        </form>
      ) : (
        <>
          <p className="mt-2 font-display text-lg text-ink-soft italic">
            {note?.text ? `“${note.text}”` : 'No note yet. Leave yourself a reminder for next time.'}
          </p>
          <button
            type="button"
            onClick={() => {
              setText(note?.text ?? '')
              setEditing(true)
            }}
            className="mt-2 font-display text-[0.95rem] text-gold-bright/90 italic hover:text-gold-bright"
          >
            {note?.text ? 'Edit note →' : 'Add note →'}
          </button>
        </>
      )}
    </section>
  )
}
