import type { ChecklistItem, JournalEvent, Objective } from '../types/domain'

/** Pure helpers for values the UI shows but the backend does not store. */

export interface Progress {
  done: number
  total: number
  /** 0–100, rounded. */
  pct: number
}

export function progress(done: number, total: number): Progress {
  return { done, total, pct: total === 0 ? 0 : Math.round((done / total) * 100) }
}

export function objectiveProgress(objectives: Objective[]): Progress {
  return progress(objectives.filter((o) => o.completed).length, objectives.length)
}

export function itemProgress(items: ChecklistItem[]): Progress {
  return progress(items.filter((i) => i.collected).length, items.length)
}

/** Newest first: by day, then by logged time. */
export function sortEventsNewestFirst(events: JournalEvent[]): JournalEvent[] {
  return [...events].sort((a, b) => b.day - a.day || b.loggedAt.localeCompare(a.loggedAt))
}

/** Highest day number logged so far (0 when nothing is logged). */
export function currentDay(events: JournalEvent[]): number {
  return events.reduce((max, e) => Math.max(max, e.day), 0)
}

/**
 * Day number for a newly logged event: the same day as the latest entry if it
 * was logged on the same calendar date, otherwise the next day.
 */
export function nextEventDay(events: JournalEvent[], now: Date): number {
  if (events.length === 0) return 1
  const latest = events.reduce((a, b) => (b.loggedAt > a.loggedAt ? b : a))
  const sameDate = new Date(latest.loggedAt).toDateString() === now.toDateString()
  const max = currentDay(events)
  return sameDate ? max : max + 1
}

/** Open objectives, high priority first, then oldest first. */
export function openObjectives(objectives: Objective[]): Objective[] {
  return objectives
    .filter((o) => !o.completed)
    .sort((a, b) => (a.priority === b.priority ? a.createdAt.localeCompare(b.createdAt) : a.priority === 'high' ? -1 : 1))
}

/** Completed objectives, most recently completed first. */
export function completedObjectives(objectives: Objective[]): Objective[] {
  return objectives
    .filter((o) => o.completed)
    .sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''))
}
