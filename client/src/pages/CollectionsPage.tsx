import { Plus, Trash2, X } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { useSearchParams } from 'react-router'
import { PageHeader } from '../components/layout/PageHeader'
import { TrackerOffNotice } from '../components/playthrough/TrackerOffNotice'
import { usePt } from '../components/playthrough/context'
import { Button } from '../components/ui/Button'
import { CheckBox } from '../components/ui/CheckBox'
import { Input } from '../components/ui/Field'
import { EmptyState, ErrorNote, Loading, ProgressBar, QueryError, Tag } from '../components/ui/bits'
import { itemProgress } from '../data/derive'
import {
  useChecklistItems,
  useChecklists,
  useCreateChecklist,
  useCreateChecklistItem,
  useDeleteChecklist,
  useDeleteChecklistItem,
  useUpdateChecklistItem,
} from '../hooks/queries'
import { cn } from '../lib/cn'
import type { Checklist, ChecklistItem, ID } from '../types/domain'

/** Per-playthrough checklists (Fig 12). */
export function CollectionsPage() {
  const { pt, crumb } = usePt()
  const lists = useChecklists(pt.id)
  const items = useChecklistItems(pt.id)
  const [params, setParams] = useSearchParams()
  const [creatingList, setCreatingList] = useState(false)

  const all = lists.data ?? []
  const selected = all.find((l) => l.id === params.get('list')) ?? all[0]
  const select = (id: ID) => setParams({ list: id }, { replace: true })
  const itemsOf = (listId: ID) => (items.data ?? []).filter((i) => i.checklistId === listId)

  return (
    <>
      <PageHeader back={{ to: `/p/${pt.id}`, label: crumb }} title="Collections" />
      <TrackerOffNotice pt={pt} kind="collections" />

      {lists.isPending || items.isPending ? (
        <Loading />
      ) : lists.isError || items.isError ? (
        <QueryError error={lists.error ?? items.error} onRetry={() => Promise.all([lists.refetch(), items.refetch()])} />
      ) : all.length === 0 && !creatingList ? (
        <EmptyState title="No checklists yet" action={<Button variant="gold" onClick={() => setCreatingList(true)}>New checklist</Button>}>
          Track collectibles, gear, locations or anything else you want to tick off.
        </EmptyState>
      ) : (
        <div className="grid items-start gap-8 lg:grid-cols-[240px_minmax(0,1fr)]">
          <nav aria-label="Checklists">
            <h2 className="mb-4 font-display text-[1.75rem] text-ink">Checklists</h2>
            {all.length > 0 && (
              <ul className="panel divide-y divide-line-soft overflow-hidden">
                {all.map((l) => {
                  const p = itemProgress(itemsOf(l.id))
                  const active = l.id === selected?.id
                  return (
                    <li key={l.id}>
                      <button
                        type="button"
                        aria-current={active ? 'true' : undefined}
                        onClick={() => select(l.id)}
                        className={cn(
                          'w-full border-l-2 px-4 py-3.5 text-left transition-colors',
                          active ? 'border-gold bg-panel-hi/80' : 'border-transparent hover:bg-panel-hi/40',
                        )}
                      >
                        <span className="block text-[0.95rem] text-ink">{l.name}</span>
                        <span className="block text-xs text-muted">
                          {p.done} / {p.total} collected
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
            {creatingList ? (
              <NewChecklistForm
                playthroughId={pt.id}
                onDone={(list) => {
                  setCreatingList(false)
                  if (list) select(list.id)
                }}
              />
            ) : (
              <button type="button" onClick={() => setCreatingList(true)} className="mt-3 font-display text-[0.95rem] text-gold-bright/90 italic hover:text-gold-bright">
                + New checklist
              </button>
            )}
          </nav>

          {selected && <ChecklistPanel key={selected.id} list={selected} items={itemsOf(selected.id)} autoAdd={params.get('focus') === 'add'} />}
        </div>
      )}
    </>
  )
}

function NewChecklistForm({ playthroughId, onDone }: { playthroughId: ID; onDone: (list?: Checklist) => void }) {
  const create = useCreateChecklist()
  const [name, setName] = useState('')

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const list = await create.mutateAsync({ playthroughId, name }).catch(() => null)
    if (list) onDone(list)
  }

  return (
    <form onSubmit={onSubmit} className="mt-3 flex flex-col gap-2">
      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Checklist name" aria-label="Checklist name" autoFocus onKeyDown={(e) => e.key === 'Escape' && onDone()} />
      <div className="flex gap-2">
        <Button type="submit" variant="gold-soft" size="sm" disabled={create.isPending}>
          Create
        </Button>
        <Button variant="quiet" size="sm" onClick={() => onDone()}>
          Cancel
        </Button>
      </div>
      <ErrorNote error={create.error} />
    </form>
  )
}

function ChecklistPanel({ list, items, autoAdd }: { list: Checklist; items: ChecklistItem[]; autoAdd: boolean }) {
  const [adding, setAdding] = useState(autoAdd)
  const update = useUpdateChecklistItem()
  const removeItem = useDeleteChecklistItem()
  const removeList = useDeleteChecklist()
  const [, setParams] = useSearchParams()
  const prog = itemProgress(items)

  return (
    <section aria-labelledby="checklist-title" className="min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="checklist-title" className="font-display text-[1.9rem] leading-tight text-ink">
            {list.name}
          </h2>
          <p className="text-xs text-muted">
            {prog.done} of {prog.total} collected
          </p>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={() => setAdding(true)}>
            <Plus className="size-3.5" /> Add Item
          </Button>
          <button
            type="button"
            aria-label={`Delete checklist ${list.name}`}
            title="Delete checklist"
            disabled={removeList.isPending}
            onClick={() => {
              if (!window.confirm(`Delete the “${list.name}” checklist and its ${items.length} items?`)) return
              removeList.mutate(list.id, { onSuccess: () => setParams({}, { replace: true }) })
            }}
            className="grid size-8 place-items-center text-muted hover:text-danger"
          >
            <Trash2 className="size-4" />
          </button>
        </div>
      </div>
      <ProgressBar pct={prog.pct} className="mt-3" label={`${list.name} collected`} />

      {adding && <AddItemForm checklistId={list.id} onClose={() => setAdding(false)} />}

      {items.length === 0 ? (
        <p className="panel mt-5 px-5 py-8 text-center text-sm text-muted">This checklist is empty. Add the first item to start tracking.</p>
      ) : (
        <ul className="panel mt-5 divide-y divide-line-soft px-5">
          {items.map((item) => (
            <li key={item.id} className="group flex items-center gap-4 py-3.5">
              <CheckBox
                checked={item.collected}
                onChange={(collected) => update.mutate({ id: item.id, patch: { collected } })}
                label={`${item.collected ? 'Unmark' : 'Mark'} ${item.name} collected`}
              />
              <div className="min-w-0 flex-1">
                <p className="text-[0.95rem] text-ink">{item.name}</p>
                {item.location && <p className="text-xs text-muted">{item.location}</p>}
              </div>
              {item.collected ? <span className="text-xs text-ink-soft">Collected</span> : <Tag>Missing</Tag>}
              <button
                type="button"
                aria-label={`Delete ${item.name}`}
                onClick={() => window.confirm(`Delete “${item.name}”?`) && removeItem.mutate(item.id)}
                className="text-muted opacity-0 transition-opacity group-hover:opacity-100 hover:text-danger focus-visible:opacity-100"
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <ErrorNote error={update.error ?? removeItem.error ?? removeList.error} className="mt-2" />
    </section>
  )
}

function AddItemForm({ checklistId, onClose }: { checklistId: ID; onClose: () => void }) {
  const create = useCreateChecklistItem()
  const [name, setName] = useState('')
  const [location, setLocation] = useState('')

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const ok = await create.mutateAsync({ checklistId, name, location }).catch(() => null)
    if (!ok) return
    setName('')
    setLocation('')
  }

  return (
    <form onSubmit={onSubmit} className="panel mt-5 flex flex-col gap-3 p-4 sm:flex-row sm:flex-wrap sm:items-center">
      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Item name" aria-label="Item name" autoFocus required className="sm:flex-[1.2]" />
      <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Where to find it (optional)" aria-label="Location" className="sm:flex-1" />
      <div className="flex gap-2">
        <Button type="submit" variant="gold-soft" disabled={create.isPending}>
          Add
        </Button>
        <button type="button" aria-label="Close" onClick={onClose} className="grid size-10 place-items-center text-muted hover:text-ink">
          <X className="size-4" />
        </button>
      </div>
      <ErrorNote error={create.error} className="sm:basis-full" />
    </form>
  )
}
