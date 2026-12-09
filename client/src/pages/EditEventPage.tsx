import { type FormEvent, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { PageHeader } from '../components/layout/PageHeader'
import { usePt } from '../components/playthrough/context'
import { IMPORTANCE, availableEventTypes, eventMeta } from '../components/playthrough/eventMeta'
import { Button, ButtonLink } from '../components/ui/Button'
import { CoverImage } from '../components/ui/CoverImage'
import { Field, Input, Select, Textarea } from '../components/ui/Field'
import { EmptyState, ErrorNote, Loading, QueryError } from '../components/ui/bits'
import { useDeleteEvent, useEvents, useUpdateEvent } from '../hooks/queries'
import { fromDateInput, relativeTime, toDateInput } from '../lib/time'
import type { EventType, Importance, JournalEvent, PlaythroughDetail } from '../types/domain'

/** Edit Event (Fig 9). */
export function EditEventPage() {
  const { eventId } = useParams()
  const { pt } = usePt()
  const events = useEvents(pt.id)
  const location = useLocation()
  const fromTimeline = (location.state as { from?: string } | null)?.from === 'timeline'

  const back = fromTimeline
    ? { to: `/p/${pt.id}/timeline`, label: `${pt.game.title} · Timeline search` }
    : { to: `/p/${pt.id}/journal`, label: `${pt.game.title} · Journey Timeline` }

  if (events.isPending) return <Loading />
  if (events.isError) return <QueryError error={events.error} onRetry={events.refetch} />
  const all = events.data ?? []
  const index = all.findIndex((e) => e.id === eventId)
  const ev = all[index]

  if (!ev) {
    return (
      <>
        <PageHeader back={back} title="Edit Event" />
        <EmptyState title="Event not found" action={<ButtonLink to={back.to}>Back</ButtonLink>}>
          It may have been deleted.
        </EmptyState>
      </>
    )
  }

  // `all` is newest first: the previous (older) event comes after this one.
  const previous = all[index + 1]
  const next = all[index - 1]

  return (
    <>
      <PageHeader back={back} title="Edit Event" />
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <EditForm key={ev.id} ev={ev} pt={pt} backTo={back.to} />
        <SideCard ev={ev} pt={pt} previous={previous} next={next} />
      </div>
    </>
  )
}

function EditForm({ ev, pt, backTo }: { ev: JournalEvent; pt: PlaythroughDetail; backTo: string }) {
  const update = useUpdateEvent()
  const del = useDeleteEvent()
  const navigate = useNavigate()

  const [title, setTitle] = useState(ev.title)
  const [details, setDetails] = useState(ev.details ?? '')
  const [type, setType] = useState<EventType>(ev.type)
  const [importance, setImportance] = useState<Importance>(ev.importance)
  const [date, setDate] = useState(toDateInput(ev.loggedAt))
  const [day, setDay] = useState(String(ev.day))
  const [saved, setSaved] = useState(false)
  const [dayError, setDayError] = useState<string | null>(null)

  const dirty =
    title !== ev.title ||
    details !== (ev.details ?? '') ||
    type !== ev.type ||
    importance !== ev.importance ||
    date !== toDateInput(ev.loggedAt) ||
    day !== String(ev.day)

  // Keep the event's current type selectable even if its tracker was turned off.
  const types = availableEventTypes(pt.trackers)
  if (!types.some((t) => t.type === ev.type)) types.push(eventMeta(ev.type))

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setSaved(false)
    // Number('') is 0, so check the raw text before converting.
    const dayNumber = Number(day)
    if (day.trim() === '' || !Number.isInteger(dayNumber) || dayNumber < 1) {
      setDayError('Day must be a whole number of 1 or more.')
      return
    }
    setDayError(null)
    // Rebuilding an unchanged timestamp through Date can lose precision, so
    // loggedAt is only sent when the date was actually changed.
    const dateChanged = date !== '' && date !== toDateInput(ev.loggedAt)
    const patch = {
      title,
      details,
      type,
      importance,
      day: dayNumber,
      ...(dateChanged && { loggedAt: fromDateInput(date, ev.loggedAt) }),
    }
    const ok = await update.mutateAsync({ id: ev.id, patch }).catch(() => null)
    if (ok) setSaved(true)
  }

  return (
    <form onSubmit={onSubmit} className="panel flex flex-col gap-5 p-6">
      <Field label="Event Title">
        {(id) => (
          <Input
            id={id}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value)
              setSaved(false)
            }}
            required
          />
        )}
      </Field>
      <Field label="Details">
        {(id) => <Textarea id={id} value={details} onChange={(e) => setDetails(e.target.value)} rows={5} placeholder="Add notes, context, or anything you want to remember…" />}
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Event Type">
          {(id) => (
            <Select id={id} value={type} onChange={(e) => setType(e.target.value as EventType)}>
              {types.map((t) => (
                <option key={t.type} value={t.type}>
                  {t.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Importance">
          {(id) => (
            <Select id={id} value={importance} onChange={(e) => setImportance(e.target.value as Importance)}>
              {IMPORTANCE.map((i) => (
                <option key={i.value} value={i.value}>
                  {i.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Logged On">
          {(id) => <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} className="[color-scheme:dark]" />}
        </Field>
        <Field label="Day">
          {(id) => <Input id={id} type="number" min={1} step={1} value={day} onChange={(e) => setDay(e.target.value)} />}
        </Field>
      </div>
      <p className="-mt-2 text-right text-xs text-muted" aria-live="polite">
        {dirty ? 'Unsaved changes' : saved ? 'All changes saved' : ''}
      </p>
      <ErrorNote error={dayError ?? update.error ?? del.error} />
      <div className="flex items-center justify-between border-t border-line-soft pt-5">
        <button
          type="button"
          className="text-sm text-muted hover:text-danger disabled:opacity-50"
          disabled={del.isPending}
          onClick={() => {
            if (!window.confirm(`Delete “${ev.title}”? This cannot be undone.`)) return
            del.mutate(ev.id, { onSuccess: () => navigate(backTo, { replace: true }) })
          }}
        >
          Delete event
        </button>
        <Button type="submit" variant="gold" size="lg" disabled={!dirty || update.isPending}>
          Save Changes
        </Button>
      </div>
    </form>
  )
}

function SideCard({ ev, pt, previous, next }: { ev: JournalEvent; pt: PlaythroughDetail; previous?: JournalEvent; next?: JournalEvent }) {
  const link = (e: JournalEvent) => `/p/${pt.id}/events/${e.id}`
  return (
    <aside className="panel overflow-hidden">
      <CoverImage title={pt.game.title} src={pt.game.coverUrl} className="h-36" />
      <div className="p-6">
        <p className="eyebrow">
          {pt.game.title} / {pt.name}
        </p>
        <p className="mt-2 font-display text-[2rem] text-ink">Day {ev.day}</p>
        <p className="text-sm text-ink-soft">Added {relativeTime(ev.createdAt)}</p>

        <div className="my-5 h-px bg-line-soft" />
        <p className="text-xs text-muted">Previous event</p>
        {previous ? (
          <Link to={link(previous)} className="group block">
            <span className="font-display text-xl text-ink group-hover:text-gold-bright">{previous.title}</span>
            <span className="block text-xs text-muted">
              {eventMeta(previous.type).label} · Day {previous.day}
            </span>
          </Link>
        ) : (
          <p className="font-display text-xl text-ink">No earlier entries</p>
        )}

        <div className="my-5 h-px bg-line-soft" />
        <p className="text-xs text-muted">Next event</p>
        {next ? (
          <Link to={link(next)} className="group block">
            <span className="font-display text-xl text-ink group-hover:text-gold-bright">{next.title}</span>
            <span className="block text-xs text-muted">
              {eventMeta(next.type).label} · Day {next.day}
            </span>
          </Link>
        ) : (
          <p className="font-display text-xl text-ink">No later entries</p>
        )}
      </div>
    </aside>
  )
}
