import { PlaythroughHero } from '../components/playthrough/PlaythroughHero'
import { usePt } from '../components/playthrough/context'
import { availableEventTypes } from '../components/playthrough/eventMeta'
import { TextLink } from '../components/ui/Button'
import { Loading, ProgressBar, QueryError } from '../components/ui/bits'
import { currentDay, itemProgress, objectiveProgress } from '../data/derive'
import { useChecklistItems, useChecklists, useEvents, useObjectives } from '../hooks/queries'

/**
 * Progress tab. Not in the mockups; built from the same parts.
 * All marks are single-hue (gold) magnitude, so each bar is labeled with its value.
 */
export function ProgressPage() {
  const { pt } = usePt()
  const events = useEvents(pt.id)
  const objectives = useObjectives(pt.id)
  const lists = useChecklists(pt.id)
  const items = useChecklistItems(pt.id)

  if (events.isPending || objectives.isPending || lists.isPending || items.isPending) {
    return (
      <>
        <PlaythroughHero pt={pt} />
        <Loading />
      </>
    )
  }
  const failed = [events, objectives, lists, items].find((q) => q.isError)
  if (failed) {
    return (
      <>
        <PlaythroughHero pt={pt} />
        <QueryError
          error={failed.error}
          onRetry={() => Promise.all([events, objectives, lists, items].filter((q) => q.isError).map((q) => q.refetch()))}
        />
      </>
    )
  }

  const evs = events.data ?? []
  const objProg = objectiveProgress(objectives.data ?? [])
  const itemProg = itemProgress(items.data ?? [])
  const byType = availableEventTypes(pt.trackers)
    .map((t) => ({ ...t, count: evs.filter((e) => e.type === t.type).length }))
    .filter((t) => t.count > 0 || t.type !== 'milestone')
  const maxCount = Math.max(1, ...byType.map((t) => t.count))
  const milestones = evs.filter((e) => e.type === 'milestone')

  const tiles = [
    { label: 'Objectives complete', value: `${objProg.pct}%`, sub: `${objProg.done} of ${objProg.total}` },
    { label: 'Items collected', value: `${itemProg.pct}%`, sub: `${itemProg.done} of ${itemProg.total}` },
    { label: 'Events logged', value: String(evs.length), sub: `${milestones.length} ${milestones.length === 1 ? 'milestone' : 'milestones'}` },
    { label: 'Days chronicled', value: String(currentDay(evs)), sub: `since ${new Date(pt.createdAt).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}` },
  ]

  return (
    <>
      <PlaythroughHero pt={pt} />

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className="panel px-5 py-4">
            <dt className="eyebrow">{t.label}</dt>
            <dd className="mt-1 font-display text-[2.6rem] leading-none text-ink tabular-nums">{t.value}</dd>
            <dd className="mt-1.5 text-xs text-muted">{t.sub}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-8 grid items-start gap-6 lg:grid-cols-2">
        <section className="panel p-5" aria-labelledby="by-type">
          <h2 id="by-type" className="mb-4 font-display text-[1.6rem] text-ink">
            Events by type
          </h2>
          {evs.length === 0 ? (
            <p className="text-sm text-muted">No events logged yet.</p>
          ) : (
            <ul className="flex flex-col gap-0.5">
              {byType.map((t) => (
                <li
                  key={t.type}
                  className="group grid grid-cols-[96px_1fr_2rem] items-center gap-3 rounded-[2px] py-1 hover:bg-panel-hi/40"
                  title={`${t.label}: ${t.count} ${t.count === 1 ? 'event' : 'events'}`}
                >
                  <span className="text-sm text-ink-soft">{t.label}</span>
                  <span className="block h-3.5">
                    <span
                      className="block h-full rounded-r-[4px] bg-gold/80 transition-colors group-hover:bg-gold-bright"
                      style={{ width: `${(t.count / maxCount) * 100}%`, minWidth: t.count ? 4 : 0 }}
                    />
                  </span>
                  <span className="text-xs text-ink-soft tabular-nums">{t.count}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel p-5" aria-labelledby="by-checklist">
          <div className="mb-4 flex items-end justify-between">
            <h2 id="by-checklist" className="font-display text-[1.6rem] text-ink">
              Collections
            </h2>
            <TextLink to={`/p/${pt.id}/collections`} className="text-sm">
              Open →
            </TextLink>
          </div>
          {(lists.data ?? []).length === 0 ? (
            <p className="text-sm text-muted">No checklists yet.</p>
          ) : (
            <ul className="flex flex-col gap-4">
              {(lists.data ?? []).map((l) => {
                const p = itemProgress((items.data ?? []).filter((i) => i.checklistId === l.id))
                return (
                  <li key={l.id}>
                    <div className="mb-1.5 flex justify-between text-sm">
                      <span className="text-ink">{l.name}</span>
                      <span className="text-xs text-ink-soft tabular-nums">
                        {p.done} / {p.total}
                      </span>
                    </div>
                    <ProgressBar pct={p.pct} label={`${l.name} collected`} />
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        {pt.trackers.includes('milestones') && (
          <section className="panel p-5 lg:col-span-2" aria-labelledby="milestones">
            <h2 id="milestones" className="mb-3 font-display text-[1.6rem] text-ink">
              Milestones
            </h2>
            {milestones.length === 0 ? (
              <p className="text-sm text-muted">Log an event with the Milestone type to mark moments worth remembering.</p>
            ) : (
              <ul className="divide-y divide-line-soft">
                {milestones.map((m) => (
                  <li key={m.id} className="flex items-baseline gap-4 py-2.5">
                    <span className="eyebrow w-16 shrink-0">Day {m.day}</span>
                    <span className="font-display text-lg text-ink">{m.title}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </>
  )
}
