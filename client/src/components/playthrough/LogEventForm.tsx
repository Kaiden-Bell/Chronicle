import { type FormEvent, useState } from 'react'
import { useCreateEvent } from '../../hooks/queries'
import type { EventType, PlaythroughDetail } from '../../types/domain'
import { Button } from '../ui/Button'
import { Field, Input, Select, Textarea } from '../ui/Field'
import { ErrorNote } from '../ui/bits'
import { availableEventTypes } from './eventMeta'

/** "Log a New Event" form (Fig 5). */
export function LogEventForm({ pt, autoFocus }: { pt: PlaythroughDetail; autoFocus?: boolean }) {
  const create = useCreateEvent()
  const [title, setTitle] = useState('')
  const [details, setDetails] = useState('')
  const [type, setType] = useState<EventType>('story')
  const [logged, setLogged] = useState<string | null>(null)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setLogged(null)
    const ev = await create.mutateAsync({ playthroughId: pt.id, title, details, type }).catch(() => null)
    if (!ev) return
    setTitle('')
    setDetails('')
    setLogged(`Logged “${ev.title}” on Day ${ev.day}.`)
  }

  return (
    <form onSubmit={onSubmit} className="panel flex flex-col gap-4 p-6">
      <div>
        <h2 className="font-display text-[1.75rem] text-ink">Log a New Event</h2>
        <span className="gold-rule mt-1 w-12" />
      </div>
      <Field label="Event Title">
        {(id) => (
          <Input
            id={id}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Defeated a boss, Discovered a location…"
            autoFocus={autoFocus}
            required
          />
        )}
      </Field>
      <Field label="Details" optional>
        {(id) => <Textarea id={id} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Add notes, context, or anything you want to remember…" rows={3} />}
      </Field>
      <Field label="Event Type">
        {(id) => (
          <Select id={id} value={type} onChange={(e) => setType(e.target.value as EventType)}>
            {availableEventTypes(pt.trackers).map((t) => (
              <option key={t.type} value={t.type}>
                {t.label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <ErrorNote error={create.error} />
      {logged && (
        <p role="status" className="text-sm text-gold-bright">
          {logged}
        </p>
      )}
      <Button type="submit" variant="gold" size="lg" disabled={create.isPending} className="mt-1">
        Add Event
      </Button>
    </form>
  )
}
