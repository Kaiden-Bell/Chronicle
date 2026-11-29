import { Compass, Flag, Gem, type LucideIcon, Scroll, Swords, Target } from 'lucide-react'
import type { EventType, Importance, TrackerKind } from '../../types/domain'

export const EVENT_TYPES: { type: EventType; label: string; icon: LucideIcon }[] = [
  { type: 'combat', label: 'Combat', icon: Swords },
  { type: 'story', label: 'Story', icon: Scroll },
  { type: 'exploration', label: 'Exploration', icon: Compass },
  { type: 'item', label: 'Item', icon: Gem },
  { type: 'objective', label: 'Objective', icon: Target },
  { type: 'milestone', label: 'Milestone', icon: Flag },
]

export const eventMeta = (type: EventType) => EVENT_TYPES.find((t) => t.type === type) ?? EVENT_TYPES[1]

/** Event types offered in forms. Milestones only when that tracker is on. */
export function availableEventTypes(trackers: TrackerKind[]) {
  return EVENT_TYPES.filter((t) => t.type !== 'milestone' || trackers.includes('milestones'))
}

export const IMPORTANCE: { value: Importance; label: string }[] = [
  { value: 'low', label: 'Low' },
  { value: 'normal', label: 'Normal' },
  { value: 'high', label: 'High' },
]
