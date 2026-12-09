import type {
  Checklist,
  ChecklistItem,
  Game,
  ID,
  JournalEvent,
  Objective,
  Playthrough,
  PlaythroughDetail,
  PlaythroughSummary,
  User,
} from '../types/domain'
import { searchStaticCatalog } from './catalog'
import { nextEventDay, sortEventsNewestFirst } from './derive'
import { buildSeed } from './seed'
import { type ChronicleService, ServiceError, SessionExpiredError } from './service'
import { getTemplate } from './templates'

/**
 * In-browser implementation of ChronicleService.
 *
 * Keeps the whole dataset as one JSON blob in localStorage. Passwords are NOT
 * checked or stored: this is a stand-in until the real backend exists.
 */

export interface KeyValueStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

interface Store {
  version: 1
  sessionUserId: ID | null
  users: User[]
  games: Game[]
  playthroughs: Playthrough[]
  events: JournalEvent[]
  objectives: Objective[]
  checklists: Checklist[]
  items: ChecklistItem[]
}

export const STORAGE_KEY = 'chronicle:v1'
export const DEMO_EMAIL = 'demo@chronicle.app'
/** Same minimum as the backend (`backend/app/auth.py`). */
const MIN_PASSWORD = 15

function makeId(): ID {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  // Fallback for insecure contexts (e.g. opening the dev server over a LAN IP).
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10)
}

const clean = (s: string | undefined) => {
  const t = s?.trim()
  return t ? t : undefined
}

function required(value: string, label: string): string {
  const t = value.trim()
  if (!t) throw new ServiceError(`${label} is required.`)
  return t
}

export function createMockService(storage: KeyValueStorage, clock: () => Date = () => new Date()): ChronicleService {
  const now = () => clock().toISOString()

  function emptyStore(): Store {
    return { version: 1, sessionUserId: null, users: [], games: [], playthroughs: [], events: [], objectives: [], checklists: [], items: [] }
  }

  function seedUser(s: Store, userId: ID) {
    const seed = buildSeed(userId, clock(), makeId)
    s.games.push(...seed.games)
    s.playthroughs.push(...seed.playthroughs)
    s.events.push(...seed.events)
    s.objectives.push(...seed.objectives)
    s.checklists.push(...seed.checklists)
    s.items.push(...seed.items)
  }

  function initialStore(): Store {
    const s = emptyStore()
    const demo: User = { id: makeId(), email: DEMO_EMAIL, displayName: 'Traveler', createdAt: now() }
    s.users.push(demo)
    seedUser(s, demo.id)
    return s
  }

  function load(): Store {
    const raw = storage.getItem(STORAGE_KEY)
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Store
        if (parsed.version === 1) return parsed
      } catch {
        // Corrupt data: fall through and start fresh.
      }
    }
    const s = initialStore()
    storage.setItem(STORAGE_KEY, JSON.stringify(s))
    return s
  }

  /** Read-only access. */
  function read<T>(fn: (s: Store) => T): Promise<T> {
    try {
      return Promise.resolve(fn(load()))
    } catch (e) {
      return Promise.reject(e)
    }
  }

  /** Read-modify-write. Nothing is saved if `fn` throws. */
  function write<T>(fn: (s: Store) => T): Promise<T> {
    try {
      const s = load()
      const result = fn(s)
      storage.setItem(STORAGE_KEY, JSON.stringify(s))
      return Promise.resolve(result)
    } catch (e) {
      return Promise.reject(e)
    }
  }

  function requireUser(s: Store): User {
    const user = s.users.find((u) => u.id === s.sessionUserId)
    if (!user) throw new SessionExpiredError()
    return user
  }

  function ownPlaythrough(s: Store, id: ID): Playthrough {
    const user = requireUser(s)
    const pt = s.playthroughs.find((p) => p.id === id && p.userId === user.id)
    if (!pt) throw new ServiceError('Playthrough not found.')
    return pt
  }

  function ownGame(s: Store, id: ID): Game {
    const user = requireUser(s)
    const game = s.games.find((g) => g.id === id && g.userId === user.id)
    if (!game) throw new ServiceError('Game not found.')
    return game
  }

  function ownEvent(s: Store, id: ID) {
    const ev = s.events.find((e) => e.id === id)
    if (!ev) throw new ServiceError('Event not found.')
    return { ev, pt: ownPlaythrough(s, ev.playthroughId) }
  }

  function ownObjective(s: Store, id: ID) {
    const obj = s.objectives.find((o) => o.id === id)
    if (!obj) throw new ServiceError('Objective not found.')
    return { obj, pt: ownPlaythrough(s, obj.playthroughId) }
  }

  function ownChecklist(s: Store, id: ID) {
    const list = s.checklists.find((c) => c.id === id)
    if (!list) throw new ServiceError('Checklist not found.')
    return { list, pt: ownPlaythrough(s, list.playthroughId) }
  }

  function ownItem(s: Store, id: ID) {
    const item = s.items.find((i) => i.id === id)
    if (!item) throw new ServiceError('Item not found.')
    return { item, ...ownChecklist(s, item.checklistId) }
  }

  function touch(pt: Playthrough) {
    pt.updatedAt = now()
  }

  function detail(s: Store, pt: Playthrough): PlaythroughDetail {
    const game = s.games.find((g) => g.id === pt.gameId)
    if (!game) throw new ServiceError('Game not found.')
    return { ...pt, game }
  }

  function removePlaythroughs(s: Store, ids: Set<ID>) {
    const listIds = new Set(s.checklists.filter((c) => ids.has(c.playthroughId)).map((c) => c.id))
    s.items = s.items.filter((i) => !listIds.has(i.checklistId))
    s.checklists = s.checklists.filter((c) => !ids.has(c.playthroughId))
    s.events = s.events.filter((e) => !ids.has(e.playthroughId))
    s.objectives = s.objectives.filter((o) => !ids.has(o.playthroughId))
    s.playthroughs = s.playthroughs.filter((p) => !ids.has(p.id))
  }

  return {
    /* ---------------- Auth ---------------- */

    getSession: () => read((s) => s.users.find((u) => u.id === s.sessionUserId) ?? null),

    signIn: ({ email, password }) =>
      write((s) => {
        const e = required(email, 'Email').toLowerCase()
        required(password, 'Password')
        const user = s.users.find((u) => u.email === e)
        if (!user) throw new ServiceError('No account uses that email. Create one first.')
        s.sessionUserId = user.id
        return user
      }),

    register: ({ email, password, displayName }) =>
      write((s) => {
        const e = required(email, 'Email').toLowerCase()
        if (!/^\S+@\S+\.\S+$/.test(e)) throw new ServiceError('Enter a valid email address.')
        if (password.length < MIN_PASSWORD) throw new ServiceError(`Password must be at least ${MIN_PASSWORD} characters.`)
        if (s.users.some((u) => u.email === e)) throw new ServiceError('An account with that email already exists.')
        const user: User = { id: makeId(), email: e, displayName: required(displayName, 'Display name'), createdAt: now() }
        s.users.push(user)
        s.sessionUserId = user.id
        return user
      }),

    signOut: () =>
      write((s) => {
        s.sessionUserId = null
      }),

    updateUser: (patch) =>
      write((s) => {
        const user = requireUser(s)
        if (patch.displayName !== undefined) user.displayName = required(patch.displayName, 'Display name')
        return user
      }),

    // The mock stores no passwords (any password signs in), so there is
    // nothing to reset. Requests still validate the email like the backend.
    requestPasswordReset: (email) =>
      read(() => {
        if (!/^\S+@\S+\.\S+$/.test(email.trim())) throw new ServiceError('Enter a valid email address.')
      }),

    resetPassword: async () => {
      throw new ServiceError('Password reset needs the real backend. In demo mode, any password signs in.')
    },

    /* ---------------- Games ---------------- */

    listGames: () =>
      read((s) => {
        const user = requireUser(s)
        return s.games.filter((g) => g.userId === user.id).sort((a, b) => a.title.localeCompare(b.title))
      }),

    createGame: (input) =>
      write((s) => {
        const user = requireUser(s)
        const title = required(input.title, 'Game title')
        if (s.games.some((g) => g.userId === user.id && g.title.toLowerCase() === title.toLowerCase())) {
          throw new ServiceError(`${title} is already in your library.`)
        }
        const game: Game = { id: makeId(), userId: user.id, title, coverUrl: clean(input.coverUrl), createdAt: now() }
        s.games.push(game)
        return game
      }),

    deleteGame: (id) =>
      write((s) => {
        const game = ownGame(s, id)
        removePlaythroughs(s, new Set(s.playthroughs.filter((p) => p.gameId === game.id).map((p) => p.id)))
        s.games = s.games.filter((g) => g.id !== game.id)
      }),

    searchCatalog: (query) => read(() => searchStaticCatalog(query)),

    /* ---------------- Playthroughs ---------------- */

    listPlaythroughSummaries: () =>
      read((s) => {
        const user = requireUser(s)
        return s.playthroughs
          .filter((p) => p.userId === user.id)
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
          .map((pt): PlaythroughSummary => {
            const events = sortEventsNewestFirst(s.events.filter((e) => e.playthroughId === pt.id))
            const objectives = s.objectives.filter((o) => o.playthroughId === pt.id)
            return {
              ...detail(s, pt),
              lastEvent: events[0],
              recentEvents: events.slice(0, 3),
              objectivesDone: objectives.filter((o) => o.completed).length,
              objectivesTotal: objectives.length,
            }
          })
      }),

    getPlaythrough: (id) => read((s) => detail(s, ownPlaythrough(s, id))),

    createPlaythrough: (input) =>
      write((s) => {
        const user = requireUser(s)
        const game = ownGame(s, input.gameId)
        const template = getTemplate(input.templateId)
        const at = now()
        const pt: Playthrough = {
          id: makeId(),
          userId: user.id,
          gameId: game.id,
          name: required(input.name, 'Playthrough name'),
          character: clean(input.character),
          notes: clean(input.notes),
          templateId: template.id,
          trackers: [...new Set(input.trackers)],
          createdAt: at,
          updatedAt: at,
        }
        s.playthroughs.push(pt)
        if (pt.trackers.includes('collections')) {
          for (const name of template.starterChecklists) {
            s.checklists.push({ id: makeId(), playthroughId: pt.id, name, createdAt: at })
          }
        }
        return pt
      }),

    updatePlaythrough: (id, patch) =>
      write((s) => {
        const pt = ownPlaythrough(s, id)
        if (patch.name !== undefined) pt.name = required(patch.name, 'Playthrough name')
        if (patch.character !== undefined) pt.character = clean(patch.character)
        if (patch.notes !== undefined) pt.notes = clean(patch.notes)
        if (patch.templateId !== undefined) pt.templateId = patch.templateId
        if (patch.trackers !== undefined) pt.trackers = [...new Set(patch.trackers)]
        if (patch.sessionNote !== undefined) pt.sessionNote = patch.sessionNote ?? undefined
        touch(pt)
        return pt
      }),

    deletePlaythrough: (id) =>
      write((s) => {
        removePlaythroughs(s, new Set([ownPlaythrough(s, id).id]))
      }),

    /* ---------------- Events ---------------- */

    listEvents: (playthroughId) =>
      read((s) => {
        ownPlaythrough(s, playthroughId)
        return sortEventsNewestFirst(s.events.filter((e) => e.playthroughId === playthroughId))
      }),

    createEvent: (input) =>
      write((s) => {
        const pt = ownPlaythrough(s, input.playthroughId)
        const at = now()
        const existing = s.events.filter((e) => e.playthroughId === pt.id)
        const ev: JournalEvent = {
          id: makeId(),
          playthroughId: pt.id,
          title: required(input.title, 'Event title'),
          details: clean(input.details),
          type: input.type,
          importance: input.importance ?? 'normal',
          day: input.day ?? nextEventDay(existing, clock()),
          loggedAt: input.loggedAt ?? at,
          createdAt: at,
          updatedAt: at,
        }
        s.events.push(ev)
        touch(pt)
        return ev
      }),

    updateEvent: (id, patch) =>
      write((s) => {
        const { ev, pt } = ownEvent(s, id)
        if (patch.title !== undefined) ev.title = required(patch.title, 'Event title')
        if (patch.details !== undefined) ev.details = clean(patch.details)
        if (patch.type !== undefined) ev.type = patch.type
        if (patch.importance !== undefined) ev.importance = patch.importance
        if (patch.day !== undefined) {
          if (!Number.isInteger(patch.day) || patch.day < 1) throw new ServiceError('Day must be a whole number of 1 or more.')
          ev.day = patch.day
        }
        if (patch.loggedAt !== undefined) ev.loggedAt = patch.loggedAt
        ev.updatedAt = now()
        touch(pt)
        return ev
      }),

    deleteEvent: (id) =>
      write((s) => {
        const { ev, pt } = ownEvent(s, id)
        s.events = s.events.filter((e) => e.id !== ev.id)
        touch(pt)
      }),

    /* ---------------- Objectives ---------------- */

    listObjectives: (playthroughId) =>
      read((s) => {
        ownPlaythrough(s, playthroughId)
        return s.objectives.filter((o) => o.playthroughId === playthroughId).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      }),

    createObjective: (input) =>
      write((s) => {
        const pt = ownPlaythrough(s, input.playthroughId)
        const obj: Objective = {
          id: makeId(),
          playthroughId: pt.id,
          title: required(input.title, 'Objective title'),
          details: clean(input.details),
          priority: input.priority ?? 'normal',
          completed: false,
          createdAt: now(),
        }
        s.objectives.push(obj)
        touch(pt)
        return obj
      }),

    updateObjective: (id, patch) =>
      write((s) => {
        const { obj, pt } = ownObjective(s, id)
        if (patch.title !== undefined) obj.title = required(patch.title, 'Objective title')
        if (patch.details !== undefined) obj.details = clean(patch.details)
        if (patch.priority !== undefined) obj.priority = patch.priority
        if (patch.completed !== undefined && patch.completed !== obj.completed) {
          obj.completed = patch.completed
          obj.completedAt = patch.completed ? now() : undefined
        }
        touch(pt)
        return obj
      }),

    deleteObjective: (id) =>
      write((s) => {
        const { obj, pt } = ownObjective(s, id)
        s.objectives = s.objectives.filter((o) => o.id !== obj.id)
        touch(pt)
      }),

    /* ---------------- Collections ---------------- */

    listChecklists: (playthroughId) =>
      read((s) => {
        ownPlaythrough(s, playthroughId)
        return s.checklists.filter((c) => c.playthroughId === playthroughId).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      }),

    createChecklist: (input) =>
      write((s) => {
        const pt = ownPlaythrough(s, input.playthroughId)
        const list: Checklist = { id: makeId(), playthroughId: pt.id, name: required(input.name, 'Checklist name'), createdAt: now() }
        s.checklists.push(list)
        touch(pt)
        return list
      }),

    updateChecklist: (id, patch) =>
      write((s) => {
        const { list, pt } = ownChecklist(s, id)
        if (patch.name !== undefined) list.name = required(patch.name, 'Checklist name')
        touch(pt)
        return list
      }),

    deleteChecklist: (id) =>
      write((s) => {
        const { list, pt } = ownChecklist(s, id)
        s.items = s.items.filter((i) => i.checklistId !== list.id)
        s.checklists = s.checklists.filter((c) => c.id !== list.id)
        touch(pt)
      }),

    listChecklistItems: (playthroughId) =>
      read((s) => {
        ownPlaythrough(s, playthroughId)
        const listIds = new Set(s.checklists.filter((c) => c.playthroughId === playthroughId).map((c) => c.id))
        return s.items.filter((i) => listIds.has(i.checklistId)).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      }),

    createChecklistItem: (input) =>
      write((s) => {
        const { list, pt } = ownChecklist(s, input.checklistId)
        const item: ChecklistItem = {
          id: makeId(),
          checklistId: list.id,
          name: required(input.name, 'Item name'),
          location: clean(input.location),
          collected: false,
          createdAt: now(),
        }
        s.items.push(item)
        touch(pt)
        return item
      }),

    updateChecklistItem: (id, patch) =>
      write((s) => {
        const { item, pt } = ownItem(s, id)
        if (patch.name !== undefined) item.name = required(patch.name, 'Item name')
        if (patch.location !== undefined) item.location = clean(patch.location)
        if (patch.collected !== undefined) item.collected = patch.collected
        touch(pt)
        return item
      }),

    deleteChecklistItem: (id) =>
      write((s) => {
        const { item, pt } = ownItem(s, id)
        s.items = s.items.filter((i) => i.id !== item.id)
        touch(pt)
      }),

    /* ---------------- Demo data ---------------- */

    resetDemoData: (mode) =>
      write((s) => {
        const user = requireUser(s)
        removePlaythroughs(s, new Set(s.playthroughs.filter((p) => p.userId === user.id).map((p) => p.id)))
        s.games = s.games.filter((g) => g.userId !== user.id)
        if (mode === 'demo') seedUser(s, user.id)
      }),
  }
}
