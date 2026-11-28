import { useState } from 'react'
import { Link } from 'react-router'
import { PageHeader } from '../components/layout/PageHeader'
import { TemplatePicker } from '../components/playthrough/TemplatePicker'
import { usePt } from '../components/playthrough/context'
import { Button } from '../components/ui/Button'
import { CheckBox } from '../components/ui/CheckBox'
import { ErrorNote } from '../components/ui/bits'
import { TEMPLATES, TRACKERS, getTemplate } from '../data/templates'
import { useUpdatePlaythrough } from '../hooks/queries'
import type { TemplateId, TrackerKind } from '../types/domain'

const EDIT_TARGET: Record<TrackerKind, string> = {
  journal: 'journal',
  objectives: 'objectives',
  collections: 'collections',
  milestones: 'progress',
}

/** Customize Tracking (Fig 8). */
export function TrackingPage() {
  const { pt, crumb } = usePt()
  const update = useUpdatePlaythrough()
  const [templateId, setTemplateId] = useState<TemplateId>(pt.templateId)
  const [trackers, setTrackers] = useState<TrackerKind[]>(pt.trackers)
  const [saved, setSaved] = useState(false)

  const dirty = templateId !== pt.templateId || trackers.length !== pt.trackers.length || trackers.some((t) => !pt.trackers.includes(t))

  const pick = (id: TemplateId) => {
    setTemplateId(id)
    setSaved(false)
    if (id !== 'scratch') setTrackers(getTemplate(id).trackers)
  }
  const toggle = (kind: TrackerKind, on: boolean) => {
    setSaved(false)
    setTrackers((t) => (on ? [...t, kind] : t.filter((k) => k !== kind)))
  }

  return (
    <>
      <PageHeader back={{ to: `/p/${pt.id}`, label: crumb }} title="Customize Tracking" />

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div>
          <h2 className="mb-4 font-display text-[1.75rem] text-ink">Templates</h2>
          <TemplatePicker templates={TEMPLATES} value={templateId} onChange={pick} variant="large" />
          <p className="mt-3 text-xs text-muted">Picking a template resets your trackers to its defaults. Existing data is never deleted.</p>
        </div>

        <section className="panel p-6" aria-labelledby="trackers-heading">
          <div className="mb-2 flex items-end justify-between">
            <h2 id="trackers-heading" className="font-display text-[1.8rem] text-ink">
              Your Trackers
            </h2>
            <span className="text-xs text-muted">{trackers.length} active</span>
          </div>
          <ul className="divide-y divide-line-soft">
            {TRACKERS.map((t) => (
              <li key={t.kind} className="flex items-center gap-4 py-4">
                <CheckBox checked={trackers.includes(t.kind)} onChange={(on) => toggle(t.kind, on)} label={t.label} />
                <div className="min-w-0 flex-1">
                  <p className="text-[0.95rem] text-ink">{t.label}</p>
                  <p className="text-xs text-muted">{t.description}</p>
                </div>
                <Link to={`/p/${pt.id}/${EDIT_TARGET[t.kind]}`} className="text-xs text-muted hover:text-ink">
                  Edit
                </Link>
              </li>
            ))}
          </ul>
          <ErrorNote error={update.error} className="mt-3" />
          <div className="mt-5 flex items-center justify-end gap-4">
            <span className="text-xs text-muted" aria-live="polite">
              {dirty ? 'Unsaved changes' : saved ? 'Saved' : ''}
            </span>
            <Button
              variant="gold"
              size="lg"
              disabled={!dirty || update.isPending}
              onClick={() => update.mutate({ id: pt.id, patch: { templateId, trackers } }, { onSuccess: () => setSaved(true) })}
            >
              Save Changes
            </Button>
          </div>
        </section>
      </div>
    </>
  )
}
