import { describe, expect, it } from 'vitest'
import type { JournalEvent, Objective } from '../types/domain'
import { completedObjectives, nextEventDay, objectiveProgress, openObjectives, progress, sortEventsNewestFirst } from './derive'

const ev = (day: number, loggedAt: string): JournalEvent => ({
  id: `${day}-${loggedAt}`,
  playthroughId: 'p',
  title: 't',
  type: 'story',
  importance: 'normal',
  day,
  loggedAt,
  createdAt: loggedAt,
  updatedAt: loggedAt,
})

const obj = (id: string, extra: Partial<Objective> = {}): Objective => ({
  id,
  playthroughId: 'p',
  title: id,
  priority: 'normal',
  completed: false,
  createdAt: '2026-01-0' + id,
  ...extra,
})

describe('derive', () => {
  it('computes rounded progress and handles empty totals', () => {
    expect(progress(32, 165)).toEqual({ done: 32, total: 165, pct: 19 })
    expect(progress(0, 0).pct).toBe(0)
    expect(objectiveProgress([obj('1', { completed: true }), obj('2')]).pct).toBe(50)
  })

  it('sorts events by day then logged time', () => {
    const sorted = sortEventsNewestFirst([ev(1, '2026-01-01T10:00:00Z'), ev(2, '2026-01-02T09:00:00Z'), ev(2, '2026-01-02T11:00:00Z')])
    expect(sorted.map((e) => e.loggedAt)).toEqual(['2026-01-02T11:00:00Z', '2026-01-02T09:00:00Z', '2026-01-01T10:00:00Z'])
  })

  it('picks the next day number', () => {
    expect(nextEventDay([], new Date())).toBe(1)
    const events = [ev(4, '2026-03-10T12:00:00'), ev(3, '2026-03-09T12:00:00')]
    expect(nextEventDay(events, new Date('2026-03-10T20:00:00'))).toBe(4)
    expect(nextEventDay(events, new Date('2026-03-12T08:00:00'))).toBe(5)
  })

  it('orders open objectives by priority, completed by recency', () => {
    const list = [
      obj('1'),
      obj('2', { priority: 'high' }),
      obj('3', { completed: true, completedAt: '2026-02-01' }),
      obj('4', { completed: true, completedAt: '2026-03-01' }),
    ]
    expect(openObjectives(list).map((o) => o.id)).toEqual(['2', '1'])
    expect(completedObjectives(list).map((o) => o.id)).toEqual(['4', '3'])
  })
})
