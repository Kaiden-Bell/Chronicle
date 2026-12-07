import { Trash2 } from 'lucide-react'
import { type FormEvent, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { PageHeader } from '../components/layout/PageHeader'
import { TrackerOffNotice } from '../components/playthrough/TrackerOffNotice'
import { usePt } from '../components/playthrough/context'
import { Button } from '../components/ui/Button'
import { CheckBox } from '../components/ui/CheckBox'
import { Field, Input, Select, Textarea } from '../components/ui/Field'
import { ErrorNote, Loading, ProgressBar, QueryError, Tag } from '../components/ui/bits'
import { completedObjectives, objectiveProgress, openObjectives } from '../data/derive'
import { useCreateObjective, useDeleteObjective, useObjectives, useUpdateObjective } from '../hooks/queries'
import { cn } from '../lib/cn'
import { relativeTime } from '../lib/time'
import type { ID, Objective, Priority } from '../types/domain'

const RECENT = 3

/** Objectives checklist (Fig 11). */
export function ObjectivesPage() {
  const { pt, crumb } = usePt()
  const objectives = useObjectives(pt.id)
  const update = useUpdateObjective()
  const remove = useDeleteObjective()
  const [params] = useSearchParams()
  const [showAllDone, setShowAllDone] = useState(false)
  const doneRef = useRef<HTMLDivElement>(null)

  const all = objectives.data ?? []
  const prog = objectiveProgress(all)
  const open = openObjectives(all)
  const done = completedObjectives(all)

  const toggle = (id: ID, completed: boolean) => update.mutate({ id, patch: { completed } })
  const del = (o: Objective) => window.confirm(`Delete “${o.title}”?`) && remove.mutate(o.id)

  return (
    <>
      <PageHeader back={{ to: `/p/${pt.id}`, label: crumb }} title="Objectives" />
      <TrackerOffNotice pt={pt} kind="objectives" />

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">
          <div className="flex items-end justify-between gap-4">
            <p className="font-display text-xl text-ink">
              {prog.done} completed <span className="text-base text-muted">/ {prog.total} total</span>
            </p>
            <button
              type="button"
              onClick={() => {
                setShowAllDone(true)
                doneRef.current?.scrollIntoView({ behavior: 'smooth' })
              }}
              className="font-display text-[0.95rem] text-gold-bright/90 italic hover:text-gold-bright"
            >
              View completed →
            </button>
          </div>
          <ProgressBar pct={prog.pct} className="mt-3" label="Objectives completed" />

          <div className="mt-8 mb-3 flex items-end justify-between">
            <h2 className="font-display text-[1.75rem] text-ink">In Progress</h2>
            <span className="text-xs text-muted">
              {open.length} {open.length === 1 ? 'objective' : 'objectives'}
            </span>
          </div>

          {objectives.isPending ? (
            <Loading />
          ) : objectives.isError ? (
            <QueryError error={objectives.error} onRetry={objectives.refetch} />
          ) : open.length === 0 ? (
            <p className="panel px-5 py-8 text-center text-sm text-muted">Nothing in progress. Add an objective to keep track of what’s next.</p>
          ) : (
            <ul className="panel divide-y divide-line-soft px-5">
              {open.map((o) => (
                <ObjectiveRow key={o.id} o={o} onToggle={toggle} onDelete={del} />
              ))}
            </ul>
          )}
          <ErrorNote error={update.error ?? remove.error} className="mt-2" />

          <div ref={doneRef} className="mt-6 flex items-center justify-between scroll-mt-8">
            <h3 className="text-sm text-ink-soft">Recently completed</h3>
            {done.length > RECENT && (
              <button type="button" onClick={() => setShowAllDone((v) => !v)} className="font-display text-[0.95rem] text-gold-bright/90 italic hover:text-gold-bright">
                {showAllDone ? 'Show less' : `Show all ${done.length}`}
              </button>
            )}
          </div>
          {done.length === 0 ? (
            <p className="mt-2 text-sm text-muted">Completed objectives will appear here.</p>
          ) : (
            <ul className="mt-2 divide-y divide-line-soft/60 px-5">
              {(showAllDone ? done : done.slice(0, RECENT)).map((o) => (
                <ObjectiveRow key={o.id} o={o} onToggle={toggle} onDelete={del} />
              ))}
            </ul>
          )}
        </div>

        <AddObjectiveForm playthroughId={pt.id} autoFocus={params.get('focus') === 'add'} />
      </div>
    </>
  )
}

function ObjectiveRow({ o, onToggle, onDelete }: { o: Objective; onToggle: (id: ID, completed: boolean) => void; onDelete: (o: Objective) => void }) {
  return (
    <li className="group flex items-start gap-4 py-4">
      <CheckBox checked={o.completed} onChange={(c) => onToggle(o.id, c)} label={`${o.completed ? 'Reopen' : 'Complete'} ${o.title}`} className="mt-0.5" />
      <div className="min-w-0 flex-1">
        <p className={cn('text-[0.95rem]', o.completed ? 'text-muted line-through decoration-muted/60' : 'text-ink')}>{o.title}</p>
        <p className="text-xs text-muted">
          {o.completed && o.completedAt ? `Completed ${relativeTime(o.completedAt)}` : o.details}
        </p>
      </div>
      {o.priority === 'high' && !o.completed && <Tag>Priority</Tag>}
      <button
        type="button"
        aria-label={`Delete ${o.title}`}
        onClick={() => onDelete(o)}
        className="text-muted opacity-0 transition-opacity group-hover:opacity-100 hover:text-danger focus-visible:opacity-100"
      >
        <Trash2 className="size-4" />
      </button>
    </li>
  )
}

function AddObjectiveForm({ playthroughId, autoFocus }: { playthroughId: ID; autoFocus: boolean }) {
  const create = useCreateObjective()
  const [title, setTitle] = useState('')
  const [details, setDetails] = useState('')
  const [priority, setPriority] = useState<Priority>('normal')

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const ok = await create.mutateAsync({ playthroughId, title, details, priority }).catch(() => null)
    if (!ok) return
    setTitle('')
    setDetails('')
    setPriority('normal')
  }

  return (
    <form onSubmit={onSubmit} className="panel flex flex-col gap-4 p-5">
      <h2 className="font-display text-[1.75rem] text-ink">Add Objective</h2>
      <Field label="Objective Title">
        {(id) => <Input id={id} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What needs to be done?" autoFocus={autoFocus} required />}
      </Field>
      <Field label="Details" optional>
        {(id) => <Textarea id={id} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Add a reminder or notes…" rows={3} />}
      </Field>
      <Field label="Priority">
        {(id) => (
          <Select id={id} value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
            <option value="normal">Normal</option>
            <option value="high">High</option>
          </Select>
        )}
      </Field>
      <ErrorNote error={create.error} />
      <Button type="submit" variant="gold" size="lg" disabled={create.isPending}>
        Add Objective
      </Button>
    </form>
  )
}
