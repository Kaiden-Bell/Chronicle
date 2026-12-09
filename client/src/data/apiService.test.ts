import { beforeEach, describe, expect, it } from 'vitest'
import { createApiService } from './apiService'
import { createHttp } from './http'
import type { JournalEvent, Objective, PlaythroughSummary } from '../types/domain'
import { type ChronicleService, ServiceError, SessionExpiredError, TransientError } from './service'

interface Call {
  method: string
  url: string
  body: unknown
  credentials: RequestCredentials | undefined
}

/** A fake fetch that records requests and answers from a queue. */
function fakeFetch() {
  const calls: Call[] = []
  const replies: Array<() => Response> = []
  const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({
      method: init?.method ?? 'GET',
      url: String(input),
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      credentials: init?.credentials,
    })
    const next = replies.shift()
    if (!next) throw new Error(`Unexpected request: ${init?.method} ${String(input)}`)
    return next()
  }) as typeof globalThis.fetch
  const json = (status: number, body?: unknown) =>
    replies.push(() => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
  const offline = () =>
    replies.push(() => {
      throw new TypeError('Failed to fetch')
    })
  return { fetch, calls, json, offline }
}

const T0 = '2026-11-27T18:00:00Z'

// What the API sends: camelCase, optional fields left out rather than null.
const event = (over: Partial<JournalEvent> = {}): JournalEvent => ({
  id: 'e1',
  playthroughId: 'p1',
  title: 'Landed',
  type: 'story',
  importance: 'normal',
  day: 1,
  loggedAt: T0,
  createdAt: T0,
  updatedAt: T0,
  ...over,
})

const playthrough = { id: 'p1', userId: 'u1', gameId: 'g1', name: 'Main', templateId: 'story', trackers: ['journal'], createdAt: T0, updatedAt: T0 }

describe('apiService', () => {
  let f: ReturnType<typeof fakeFetch>
  let svc: ChronicleService

  beforeEach(() => {
    f = fakeFetch()
    svc = createApiService(createHttp({ baseUrl: '/api/', fetch: f.fetch }))
  })

  it('registers with the session cookie and returns the user as sent', async () => {
    const user = { id: 'u1', email: 'a@b.co', displayName: 'Ada', createdAt: T0 }
    f.json(201, user)
    expect(await svc.register({ email: 'a@b.co', password: 'a long enough password', displayName: 'Ada' })).toEqual(user)
    expect(f.calls[0]).toEqual({
      method: 'POST',
      url: '/api/auth/register',
      body: { email: 'a@b.co', password: 'a long enough password', displayName: 'Ada' },
      credentials: 'include',
    })
  })

  it('uses the backend auth routes', async () => {
    const user = { id: 'u1', email: 'a@b.co', displayName: 'Ada', createdAt: T0 }
    f.json(200, user)
    await svc.signIn({ email: 'a@b.co', password: 'pw' })
    f.json(200, { ...user, displayName: 'Ada L.' })
    await svc.updateUser({ displayName: 'Ada L.' })
    f.json(204)
    await svc.signOut()

    expect(f.calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      'POST /api/auth/sign-in',
      'PATCH /api/auth/profile',
      'POST /api/auth/sign-out',
    ])
    expect(f.calls[1].body).toEqual({ displayName: 'Ada L.' })
  })

  it('requests and confirms password resets', async () => {
    const user = { id: 'u1', email: 'a@b.co', displayName: 'Ada', createdAt: T0 }
    f.json(204)
    expect(await svc.requestPasswordReset('a@b.co')).toBeUndefined()
    f.json(200, user)
    expect(await svc.resetPassword({ token: 't'.repeat(43), password: 'a long enough password' })).toEqual(user)

    expect(f.calls.map(({ method, url, body }) => ({ method, url, body }))).toEqual([
      { method: 'POST', url: '/api/auth/password-reset', body: { email: 'a@b.co' } },
      { method: 'POST', url: '/api/auth/password-reset/confirm', body: { token: 't'.repeat(43), password: 'a long enough password' } },
    ])
  })

  it('reports a bad reset link as a ServiceError, not a signed-out session', async () => {
    f.json(400, { detail: 'This reset link is invalid or has expired. Request a new one.' })
    const err = await svc.resetPassword({ token: 'old', password: 'a long enough password' }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ServiceError)
    expect(err).not.toBeInstanceOf(SessionExpiredError)
    expect((err as Error).message).toMatch(/expired/)
  })

  it('treats a null session (or a 401) as signed out', async () => {
    f.json(200, null)
    expect(await svc.getSession()).toBeNull()
    expect(f.calls[0]).toMatchObject({ method: 'GET', url: '/api/auth/session' })

    f.json(401, { detail: 'You are signed out. Please sign in again.' })
    expect(await svc.getSession()).toBeNull()
  })

  it('raises SessionExpiredError on 401 elsewhere', async () => {
    f.json(401, { detail: 'You are signed out. Please sign in again.' })
    const err = await svc.listGames().catch((e: unknown) => e)
    expect(err).toBeInstanceOf(SessionExpiredError)
    expect((err as Error).message).toMatch(/signed out/)
  })

  it('shows the server message from errors', async () => {
    f.json(409, { detail: 'An account with that email already exists.' })
    await expect(svc.register({ email: 'a@b.co', password: 'a long enough password', displayName: 'A' })).rejects.toThrow(
      new ServiceError('An account with that email already exists.'),
    )

    f.json(422, { detail: 'Password must be at least 15 characters.' })
    await expect(svc.register({ email: 'a@b.co', password: '1', displayName: 'A' })).rejects.toThrow('Password must be at least 15 characters.')

    f.json(403, { detail: 'Request origin not allowed.' })
    await expect(svc.deleteGame('g1')).rejects.toThrow(new ServiceError('Request origin not allowed.'))

    f.json(404, { detail: 'Playthrough not found.' })
    await expect(svc.getPlaythrough('nope')).rejects.toBeInstanceOf(ServiceError)
  })

  it('reports network and server failures as retryable, not ServiceError', async () => {
    f.offline()
    const offline = await svc.listGames().catch((e: unknown) => e)
    expect(offline).toBeInstanceOf(TransientError)
    expect(offline).not.toBeInstanceOf(ServiceError)

    f.json(500, { detail: 'psycopg.OperationalError: connection refused' })
    const failed = await svc.listGames().catch((e: unknown) => e)
    expect(failed).toBeInstanceOf(TransientError)
    // Server internals are never shown to the user.
    expect((failed as Error).message).not.toMatch(/psycopg/)

    // 503 is the backend's "Database unavailable."; 502 is the dev proxy with no backend.
    f.json(503, { detail: 'Database unavailable.' })
    await expect(svc.listGames()).rejects.toBeInstanceOf(TransientError)
    f.json(502)
    await expect(svc.listGames()).rejects.toThrow(/Can’t reach the Chronicle server/)
  })

  it('reads summaries from /playthroughs/summaries as sent', async () => {
    const summary: PlaythroughSummary = {
      ...playthrough,
      templateId: 'story',
      trackers: ['journal', 'objectives'],
      notes: 'Str/faith',
      sessionNote: { text: 'Go to Caelid', day: 4, updatedAt: T0 },
      game: { id: 'g1', userId: 'u1', title: 'Elden Ring', createdAt: T0 },
      lastEvent: event({ id: 'e2', day: 2 }),
      recentEvents: [event({ id: 'e2', day: 2 }), event()],
      objectivesDone: 1,
      objectivesTotal: 3,
    }
    f.json(200, [summary])
    expect(await svc.listPlaythroughSummaries()).toEqual([summary])
    expect(f.calls[0]).toMatchObject({ method: 'GET', url: '/api/playthroughs/summaries' })
  })

  it('creates children with flat routes and the parent ID in the body', async () => {
    f.json(201, { id: 'o1', playthroughId: 'p1', title: 'Beat Radahn', priority: 'high', completed: false, createdAt: T0 })
    await svc.createObjective({ playthroughId: 'p1', title: 'Beat Radahn', priority: 'high' })
    f.json(201, { id: 'c1', playthroughId: 'p1', name: 'Spirit Ashes', createdAt: T0 })
    await svc.createChecklist({ playthroughId: 'p1', name: 'Spirit Ashes' })
    f.json(201, { id: 'i1', checklistId: 'c1', name: 'Mimic Tear', collected: false, createdAt: T0 })
    await svc.createChecklistItem({ checklistId: 'c1', name: 'Mimic Tear', location: 'Nokron' })

    expect(f.calls.map((c) => [`${c.method} ${c.url}`, c.body])).toEqual([
      ['POST /api/objectives', { playthroughId: 'p1', title: 'Beat Radahn', priority: 'high' }],
      ['POST /api/checklists', { playthroughId: 'p1', name: 'Spirit Ashes' }],
      ['POST /api/checklist-items', { checklistId: 'c1', name: 'Mimic Tear', location: 'Nokron' }],
    ])
  })

  it('lets the server number a new event unless a day is given', async () => {
    f.json(201, event({ id: 'e2', day: 3 }))
    const created = await svc.createEvent({ playthroughId: 'p1', title: 'Killed Eikthyr', type: 'combat' })
    expect(created.day).toBe(3)
    // One request, no day: the server works it out.
    expect(f.calls).toHaveLength(1)
    expect(f.calls[0]).toMatchObject({ method: 'POST', url: '/api/events', body: { playthroughId: 'p1', title: 'Killed Eikthyr', type: 'combat' } })
    expect(f.calls[0].body).not.toHaveProperty('day')

    f.json(201, event({ id: 'e3', day: 9 }))
    await svc.createEvent({ playthroughId: 'p1', title: 'Flashback', type: 'story', day: 9 })
    expect(f.calls[1].body).toMatchObject({ day: 9 })
  })

  it('toggles objectives with `completed` and reads completedAt back', async () => {
    const open: Objective = { id: 'o1', playthroughId: 'p1', title: 'Beat Radahn', priority: 'high', completed: false, createdAt: T0 }
    f.json(200, { ...open, completed: true, completedAt: T0 })
    const done = await svc.updateObjective('o1', { completed: true })
    expect(f.calls[0]).toMatchObject({ method: 'PATCH', url: '/api/objectives/o1', body: { completed: true } })
    expect(done.completedAt).toBe(T0)

    f.json(200, open)
    expect((await svc.updateObjective('o1', { completed: false })).completedAt).toBeUndefined()
  })

  it('PATCH bodies carry only the changed fields', async () => {
    f.json(200, event({ importance: 'high' }))
    await svc.updateEvent('e1', { importance: 'high', details: '' })
    // Blank optional text is cleared server-side.
    expect(f.calls[0].body).toEqual({ importance: 'high', details: '' })

    f.json(200, playthrough)
    await svc.updatePlaythrough('p1', { sessionNote: null })
    expect(f.calls[1].body).toEqual({ sessionNote: null })

    // The server stamps the note time; duplicate trackers collapse.
    f.json(200, playthrough)
    await svc.updatePlaythrough('p1', { sessionNote: { text: 'Next: Nokron', day: 42, updatedAt: T0 }, trackers: ['journal', 'journal'] })
    expect(f.calls[2].body).toEqual({ sessionNote: { text: 'Next: Nokron', day: 42 }, trackers: ['journal'] })
  })

  it('handles 204 No Content on delete', async () => {
    f.json(204)
    await expect(svc.deleteGame('g1')).resolves.toBeUndefined()
    expect(f.calls[0]).toMatchObject({ method: 'DELETE', url: '/api/games/g1' })
  })

  it('searches the built-in catalog without calling the server', async () => {
    const results = await svc.searchCatalog('elden')
    expect(results.map((g) => g.title)).toEqual(['Elden Ring'])
    expect(f.calls).toHaveLength(0)
  })
})
