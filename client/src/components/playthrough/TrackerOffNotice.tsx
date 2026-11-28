import { Link } from 'react-router'
import { TRACKERS } from '../../data/templates'
import type { PlaythroughDetail, TrackerKind } from '../../types/domain'

/** Shown when a page's tracker is turned off for this playthrough. */
export function TrackerOffNotice({ pt, kind }: { pt: PlaythroughDetail; kind: TrackerKind }) {
  if (pt.trackers.includes(kind)) return null
  const label = TRACKERS.find((t) => t.kind === kind)?.label ?? kind
  return (
    <p className="panel mb-6 border-gold/30! px-4 py-3 text-sm text-ink-soft">
      {label} tracking is turned off for this playthrough.{' '}
      <Link to={`/p/${pt.id}/tracking`} className="text-gold-bright hover:underline">
        Customize tracking
      </Link>
    </p>
  )
}
