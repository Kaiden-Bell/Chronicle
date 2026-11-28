import { useOutletContext } from 'react-router'
import type { PlaythroughDetail } from '../../types/domain'

export interface PlaythroughContext {
  pt: PlaythroughDetail
  /** "Elden Ring · First Journey" */
  crumb: string
}

/** The playthrough loaded by <PlaythroughRoute> for every /p/:id/* page. */
export function usePt(): PlaythroughContext {
  return useOutletContext<PlaythroughContext>()
}

/** Where /p/:id lands: the first enabled tracker's page. */
export function defaultSection(pt: PlaythroughDetail): string {
  if (pt.trackers.includes('journal')) return 'journal'
  if (pt.trackers.includes('objectives')) return 'objectives'
  if (pt.trackers.includes('collections')) return 'collections'
  return 'progress'
}
