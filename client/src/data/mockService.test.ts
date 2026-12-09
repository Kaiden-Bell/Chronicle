import { beforeEach, describe, expect, it } from 'vitest'
import { DEMO_EMAIL, type KeyValueStorage, createMockService } from './mockService'
import { type ChronicleService, ServiceError } from './service'

function memoryStorage(): KeyValueStorage {
  const map = new Map<string, string>()
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  }
}

describe('mockService', () => {
  let storage: KeyValueStorage
  let svc: ChronicleService
  let time: number

  beforeEach(() => {
    storage = memoryStorage()
    time = Date.parse('2026-11-27T18:00:00Z')
    svc = createMockService(storage, () => new Date(time))
  })

  it('requires a session for data access', async () => {
    expect(await svc.getSession()).toBeNull()
    await expect(svc.listGames()).rejects.toThrow(/signed out/)
  })

  it('seeds the demo account with the mockup data', async () => {
    await svc.signIn({ email: DEMO_EMAIL, password: 'x' })
    const summaries = await svc.listPlaythroughSummaries()
    expect(summaries.map((s) => s.game.title)).toEqual(['Elden Ring', 'Skyrim', 'Dark Souls III', 'Cyberpunk 2077'])
    expect(summaries[0].lastEvent?.title).toBe('Defeated Radahn')
    expect(summaries[0].recentEvents).toHaveLength(3)
    expect(summaries[0].objectivesTotal).toBeGreaterThan(summaries[0].objectivesDone)
  })

  it('rejects unknown sign-ins and duplicate registrations', async () => {
    await expect(svc.signIn({ email: 'nobody@x.io', password: 'secret' })).rejects.toThrow(/No account/)
    await expect(svc.register({ email: DEMO_EMAIL, password: 'a long enough password', displayName: 'A' })).rejects.toThrow(/already exists/)
    await expect(svc.register({ email: 'new@x.io', password: '123', displayName: 'A' })).rejects.toThrow(/15 characters/)
  })

  it('validates reset requests but cannot reset passwords it never stored', async () => {
    await expect(svc.requestPasswordReset(DEMO_EMAIL)).resolves.toBeUndefined()
    await expect(svc.requestPasswordReset('nobody@x.io')).resolves.toBeUndefined()
    await expect(svc.requestPasswordReset('not an email')).rejects.toThrow(/valid email/)
    await expect(svc.resetPassword({ token: 'x', password: 'a long enough password' })).rejects.toBeInstanceOf(ServiceError)
  })

  it('isolates data between users and persists across instances', async () => {
    const user = await svc.register({ email: 'New@X.io', password: 'a long enough password', displayName: 'Ada' })
    expect(user.email).toBe('new@x.io')
    expect(await svc.listGames()).toEqual([])

    const game = await svc.createGame({ title: '  Hollow Knight ' })
    expect(game.title).toBe('Hollow Knight')
    await expect(svc.createGame({ title: 'hollow knight' })).rejects.toThrow(/already in your library/)

    const reopened = createMockService(storage, () => new Date(time))
    expect((await reopened.getSession())?.id).toBe(user.id)
    expect((await reopened.listGames()).map((g) => g.title)).toEqual(['Hollow Knight'])
  })

  it('runs a full playthrough round-trip and cascades deletes', async () => {
    await svc.register({ email: 'a@b.co', password: 'a long enough password', displayName: 'Ada' })
    const game = await svc.createGame({ title: 'Valheim' })
    const pt = await svc.createPlaythrough({
      gameId: game.id,
      name: 'Viking run',
      templateId: 'survival',
      trackers: ['journal', 'objectives', 'collections'],
    })

    // Template starter checklists are created.
    const lists = await svc.listChecklists(pt.id)
    expect(lists.map((l) => l.name)).toEqual(['Projects', 'Resources', 'Locations'])

    // Events get day numbers: same calendar date -> same day, later date -> next day.
    const e1 = await svc.createEvent({ playthroughId: pt.id, title: 'Landed', type: 'story' })
    const e2 = await svc.createEvent({ playthroughId: pt.id, title: 'Killed Eikthyr', type: 'combat' })
    time += 3 * 86_400_000
    const e3 = await svc.createEvent({ playthroughId: pt.id, title: 'Found the swamp', type: 'exploration' })
    expect([e1.day, e2.day, e3.day]).toEqual([1, 1, 2])
    expect((await svc.listEvents(pt.id))[0].id).toBe(e3.id)

    const updated = await svc.updateEvent(e2.id, { importance: 'high', details: '  ' })
    expect(updated.importance).toBe('high')
    expect(updated.details).toBeUndefined()
    await expect(svc.updateEvent(e2.id, { title: '' })).rejects.toThrow(/required/)

    const obj = await svc.createObjective({ playthroughId: pt.id, title: 'Build a longhouse' })
    const done = await svc.updateObjective(obj.id, { completed: true })
    expect(done.completed).toBe(true)
    expect(done.completedAt).toBeDefined()
    expect((await svc.updateObjective(obj.id, { completed: false })).completedAt).toBeUndefined()

    const item = await svc.createChecklistItem({ checklistId: lists[0].id, name: 'Longhouse', location: 'Meadows' })
    await svc.updateChecklistItem(item.id, { collected: true })
    expect((await svc.listChecklistItems(pt.id))[0].collected).toBe(true)

    await svc.deleteGame(game.id)
    expect(await svc.listPlaythroughSummaries()).toEqual([])
    await expect(svc.listEvents(pt.id)).rejects.toThrow(/not found/)
  })

  it('blocks access to another user’s playthrough', async () => {
    await svc.signIn({ email: DEMO_EMAIL, password: 'x' })
    const demoPt = (await svc.listPlaythroughSummaries())[0]
    await svc.signOut()
    await svc.register({ email: 'c@d.co', password: 'a long enough password', displayName: 'Cy' })
    await expect(svc.getPlaythrough(demoPt.id)).rejects.toThrow(/not found/)
    await expect(svc.createEvent({ playthroughId: demoPt.id, title: 'x', type: 'story' })).rejects.toThrow(/not found/)
  })

  it('resets demo data for the signed-in user only', async () => {
    await svc.register({ email: 'e@f.co', password: 'a long enough password', displayName: 'Ed' })
    await svc.resetDemoData('demo')
    expect(await svc.listPlaythroughSummaries()).toHaveLength(4)
    await svc.resetDemoData('empty')
    expect(await svc.listPlaythroughSummaries()).toHaveLength(0)
    await svc.signOut()
    await svc.signIn({ email: DEMO_EMAIL, password: 'x' })
    expect(await svc.listPlaythroughSummaries()).toHaveLength(4)
  })
})
