import { ArrowRight, Check, ImagePlus, Search, Trash2, X } from 'lucide-react'
import { type DragEvent, type FormEvent, useRef, useState } from 'react'
import { Link } from 'react-router'
import { PageHeader } from '../components/layout/PageHeader'
import { Button, ButtonLink } from '../components/ui/Button'
import { CoverImage } from '../components/ui/CoverImage'
import { Field, Input } from '../components/ui/Field'
import { ErrorNote, Loading, QueryError } from '../components/ui/bits'
import type { CatalogGame } from '../data'
import { useCatalog, useCreateGame, useDeleteGame, useGames, useSummaries } from '../hooks/queries'
import { cn } from '../lib/cn'
import type { Game } from '../types/domain'

/** Covers are sent as data: URLs and stored in the game row until cover storage (A14) exists, so keep them small. */
const MAX_COVER_BYTES = 1_500_000

type Row = { kind: 'owned'; game: Game } | { kind: 'catalog'; entry: CatalogGame }

/** Add Game to Library (Fig 6). */
export function LibraryPage() {
  const [query, setQuery] = useState('')
  const games = useGames()
  const catalog = useCatalog(query)
  const create = useCreateGame()
  const remove = useDeleteGame()
  const summaries = useSummaries()
  const [justAdded, setJustAdded] = useState<Game | null>(null)

  const q = query.trim().toLowerCase()
  const owned = games.data ?? []
  const ownedTitles = new Set(owned.map((g) => g.title.toLowerCase()))
  const rows: Row[] = [
    ...owned.filter((g) => g.title.toLowerCase().includes(q)).map((game): Row => ({ kind: 'owned', game })),
    ...(catalog.data ?? []).filter((c) => !ownedTitles.has(c.title.toLowerCase())).map((entry): Row => ({ kind: 'catalog', entry })),
  ]

  // create.error is shown on the page, so the rejection only needs handling here.
  const add = (input: CatalogGame) =>
    create.mutateAsync(input).then((game) => setJustAdded(game), () => undefined)

  function confirmDelete(game: Game) {
    // The delete cascades, so say exactly what goes with the game.
    const runs = summaries.data?.filter((s) => s.gameId === game.id).length
    const what =
      runs === undefined ? `${game.title} and all of its playthroughs` : runs === 0 ? game.title : `${game.title} and its ${runs} playthrough${runs === 1 ? '' : 's'}`
    if (!window.confirm(`Delete ${what}? Every logged event, objective and checklist goes with it. This cannot be undone.`)) return
    remove.mutate(game.id, { onSuccess: () => setJustAdded((g) => (g?.id === game.id ? null : g)) })
  }

  return (
    <>
      <PageHeader back={{ to: '/playthroughs', label: 'Playthroughs' }} title="Add Game to Library" />

      {justAdded && (
        <div role="status" className="panel mb-6 flex flex-wrap items-center justify-between gap-3 border-gold/40! px-4 py-3 text-sm">
          <span>
            <Check className="mr-2 inline size-4 text-gold" />
            <b className="font-medium text-ink">{justAdded.title}</b> is in your library.
          </span>
          <span className="flex items-center gap-4">
            <Link to={`/playthroughs/new?gameId=${justAdded.id}`} className="font-display text-base text-gold-bright italic hover:underline">
              Start a playthrough <ArrowRight className="inline size-4" />
            </Link>
            <button type="button" aria-label="Dismiss" onClick={() => setJustAdded(null)} className="text-muted hover:text-ink">
              <X className="size-4" />
            </button>
          </span>
        </div>
      )}

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          <div className="relative mb-4">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search games…" aria-label="Search games" className="h-11 pl-9" />
          </div>
          <ErrorNote error={create.error ?? remove.error} className="mb-3" />
          {games.isPending ? (
            <Loading />
          ) : games.isError ? (
            <QueryError error={games.error} onRetry={games.refetch} />
          ) : rows.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">No games match “{query}”. Add it manually instead.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {rows.map((row) =>
                row.kind === 'owned' ? (
                  <li key={row.game.id} className="panel flex items-center gap-4 border-gold/60! bg-panel-hi/60 p-1.5 pr-4">
                    <CoverImage title={row.game.title} src={row.game.coverUrl} className="h-[54px] w-[100px] shrink-0 rounded-[2px]" />
                    <p className="min-w-0 flex-1 truncate font-display text-[1.4rem] text-ink">{row.game.title}</p>
                    <span className="hidden items-center gap-1.5 text-sm text-gold-bright sm:flex">
                      <Check className="size-4" /> Added
                    </span>
                    <ButtonLink to={`/playthroughs/new?gameId=${row.game.id}`} variant="ghost" size="sm">
                      New playthrough
                    </ButtonLink>
                    <button
                      type="button"
                      aria-label={`Delete ${row.game.title}`}
                      title="Delete from library"
                      disabled={remove.isPending}
                      onClick={() => confirmDelete(row.game)}
                      className="grid size-9 shrink-0 place-items-center text-muted transition-colors hover:text-danger disabled:opacity-50"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </li>
                ) : (
                  <li key={row.entry.title} className="panel flex items-center gap-4 p-1.5 pr-4">
                    <CoverImage title={row.entry.title} src={row.entry.coverUrl} className="h-[54px] w-[100px] shrink-0 rounded-[2px]" />
                    <p className="min-w-0 flex-1 truncate font-display text-[1.4rem] text-ink">{row.entry.title}</p>
                    <Button variant="ghost" size="sm" className="w-16" disabled={create.isPending} onClick={() => add(row.entry)}>
                      Add
                    </Button>
                  </li>
                ),
              )}
            </ul>
          )}
        </div>

        <AddManually onAdded={setJustAdded} />
      </div>
    </>
  )
}

function AddManually({ onAdded }: { onAdded: (g: Game) => void }) {
  const create = useCreateGame()
  const [title, setTitle] = useState('')
  const [cover, setCover] = useState<string | undefined>()
  const [fileError, setFileError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  function readFile(file: File | undefined) {
    setFileError(null)
    if (!file) return
    if (!file.type.startsWith('image/')) return setFileError('Choose an image file.')
    if (file.size > MAX_COVER_BYTES) return setFileError('Images must be under 1.5 MB for now.')
    const reader = new FileReader()
    reader.onload = () => setCover(String(reader.result))
    reader.readAsDataURL(file)
  }

  function onDrop(e: DragEvent) {
    e.preventDefault()
    setDragging(false)
    readFile(e.dataTransfer.files[0])
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const game = await create.mutateAsync({ title, coverUrl: cover }).catch(() => null)
    if (!game) return
    setTitle('')
    setCover(undefined)
    onAdded(game)
  }

  return (
    <form onSubmit={onSubmit} className="panel clip-corner flex flex-col gap-5 p-6">
      <div>
        <h2 className="font-display text-[1.9rem] text-ink">Add Manually</h2>
        <span className="gold-rule mt-1 w-12" />
      </div>
      <Field label="Game Title">
        {(id) => <Input id={id} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Baldur's Gate 3" required />}
      </Field>
      <div className="flex flex-col gap-1.5">
        <span className="text-[0.8rem] text-ink-soft">
          Cover Image <span className="text-muted">(optional)</span>
        </span>
        {cover ? (
          <div className="relative">
            <img src={cover} alt="Selected cover preview" className="h-28 w-full rounded-[2px] border border-line object-cover" />
            <button
              type="button"
              aria-label="Remove image"
              onClick={() => setCover(undefined)}
              className="absolute top-2 right-2 grid size-7 place-items-center rounded-full bg-black/60 text-ink hover:bg-black/80"
            >
              <X className="size-4" />
            </button>
          </div>
        ) : (
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cn(
              'flex h-24 flex-col items-center justify-center gap-2 rounded-[2px] border border-line bg-field/50 text-sm text-ink-soft transition-colors',
              dragging && 'border-gold/70 bg-field',
            )}
          >
            <ImagePlus className="size-5 text-ink-soft" strokeWidth={1.5} />
            <span>
              Drag and drop or{' '}
              <button type="button" onClick={() => fileRef.current?.click()} className="text-gold-bright underline underline-offset-2">
                browse
              </button>
            </span>
          </div>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            readFile(e.target.files?.[0])
            // Clear the input so picking the same file again still fires onChange.
            e.target.value = ''
          }}
        />
        {fileError && <p className="text-xs text-danger">{fileError}</p>}
      </div>
      <ErrorNote error={create.error} />
      <Button type="submit" variant="gold" size="lg" disabled={create.isPending}>
        Add Game
      </Button>
    </form>
  )
}
