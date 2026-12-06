import { type FormEvent, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { PageHeader } from '../components/layout/PageHeader'
import { TemplatePicker } from '../components/playthrough/TemplatePicker'
import { Button } from '../components/ui/Button'
import { CheckBox } from '../components/ui/CheckBox'
import { CoverImage } from '../components/ui/CoverImage'
import { Field, Input, Select, Textarea } from '../components/ui/Field'
import { ErrorNote, Loading, QueryError } from '../components/ui/bits'
import { TEMPLATES, TRACKERS, getTemplate } from '../data/templates'
import { useCreatePlaythrough, useGames } from '../hooks/queries'
import type { TemplateId, TrackerKind } from '../types/domain'

/** New Playthrough (Fig 7). */
export function NewPlaythroughPage() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const games = useGames()
  const create = useCreatePlaythrough()

  const gameId = params.get('gameId') ?? ''
  const game = games.data?.find((g) => g.id === gameId)
  const [changing, setChanging] = useState(false)
  const [name, setName] = useState('')
  const [character, setCharacter] = useState('')
  const [notes, setNotes] = useState('')
  const [templateId, setTemplateId] = useState<TemplateId>('story')
  const [trackers, setTrackers] = useState<TrackerKind[]>(getTemplate('story').trackers)
  const [error, setError] = useState<string | null>(null)

  if (games.isPending) return <Loading />
  if (games.isError) return <QueryError error={games.error} onRetry={games.refetch} />

  const pickTemplate = (id: TemplateId) => {
    setTemplateId(id)
    if (id !== 'scratch') setTrackers(getTemplate(id).trackers)
  }
  const toggleTracker = (kind: TrackerKind, on: boolean) => setTrackers((t) => (on ? [...t, kind] : t.filter((k) => k !== kind)))

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!game) return setError('Choose a game for this playthrough.')
    if (trackers.length === 0) return setError('Pick at least one thing to track.')
    try {
      const pt = await create.mutateAsync({ gameId: game.id, name, character, notes, templateId, trackers })
      navigate(`/p/${pt.id}`)
    } catch {
      // Shown via create.error below.
    }
  }

  const showPicker = !game || changing

  return (
    <>
      <PageHeader back={{ to: '/playthroughs', label: 'Playthroughs' }} title="New Playthrough" />

      <form onSubmit={onSubmit} className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,410px)]">
        <div className="panel flex flex-col gap-5 p-6">
          {showPicker ? (
            <Field
              label="Game"
              hint={
                <>
                  Not in your library?{' '}
                  <Link to="/library" className="text-gold-bright hover:underline">
                    Add a game
                  </Link>
                </>
              }
            >
              {(id) => (
                <Select
                  id={id}
                  value={game?.id ?? ''}
                  onChange={(e) => {
                    setParams({ gameId: e.target.value }, { replace: true })
                    setChanging(false)
                  }}
                >
                  <option value="" disabled>
                    {games.data?.length ? 'Choose a game…' : 'Your library is empty'}
                  </option>
                  {games.data?.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.title}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          ) : (
            <div className="flex items-center gap-4 border-b border-line-soft pb-5">
              <CoverImage title={game.title} src={game.coverUrl} className="h-[52px] w-[70px] shrink-0 rounded-[2px]" />
              <div className="min-w-0 flex-1">
                <p className="eyebrow">Selected game</p>
                <p className="truncate font-display text-2xl text-ink">{game.title}</p>
              </div>
              <button type="button" onClick={() => setChanging(true)} className="font-display text-gold-bright italic hover:underline">
                Change
              </button>
            </div>
          )}

          <Field label="Playthrough Name">
            {(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. The Tarnished – First Journey" required />}
          </Field>
          <Field label="Character / Save File" optional>
            {(id) => <Input id={id} value={character} onChange={(e) => setCharacter(e.target.value)} placeholder="e.g. Astra" />}
          </Field>
          <Field label="Notes" optional>
            {(id) => <Textarea id={id} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Add anything you want to remember about this run…" rows={4} />}
          </Field>
        </div>

        <div>
          <h2 className="mb-4 font-display text-[1.8rem] text-ink">Choose a Tracking Style</h2>
          <TemplatePicker templates={TEMPLATES} value={templateId} onChange={pickTemplate} variant="compact" />

          {templateId === 'scratch' && (
            <fieldset className="panel mt-3 flex flex-col gap-3 p-4">
              <legend className="sr-only">What to track</legend>
              {TRACKERS.map((t) => (
                <label key={t.kind} className="flex items-center gap-3 text-sm">
                  <CheckBox checked={trackers.includes(t.kind)} onChange={(on) => toggleTracker(t.kind, on)} label={t.label} />
                  <span>
                    <span className="text-ink">{t.label}</span>
                    <span className="block text-xs text-muted">{t.description}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          )}

          <ErrorNote error={error ?? create.error} className="mt-4" />
          <div className="mt-6 flex items-center justify-end gap-6">
            <Button variant="quiet" onClick={() => navigate(-1)}>
              Cancel
            </Button>
            <Button type="submit" variant="gold" size="lg" disabled={create.isPending}>
              Create Playthrough
            </Button>
          </div>
        </div>
      </form>
    </>
  )
}
