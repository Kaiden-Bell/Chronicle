import type {
  Checklist,
  ChecklistItem,
  Game,
  JournalEvent,
  Objective,
  Playthrough,
  PlaythroughDetail,
  PlaythroughSummary,
  TrackerKind,
  User,
} from '../types/domain'
import { routes } from './apiRoutes'
import { searchStaticCatalog } from './catalog'
import type { Http, HttpMethod } from './http'
import { type ChronicleService, type PlaythroughPatch, ServiceError, SessionExpiredError } from './service'

/**
 * ChronicleService backed by the Chronicle REST API (FastAPI, see docs/api.md).
 *
 * The API already speaks the frontend's shapes: camelCase fields, ISO
 * timestamps, and absent (not null) optional fields. So requests and responses
 * pass through unchanged. The server owns validation, ownership checks,
 * ordering and event day numbering, and its error messages are shown as-is.
 */
export function createApiService(http: Http): ChronicleService {
  const call = <T>([method, path]: readonly [HttpMethod, string], body?: unknown) => http.request<T>(method, path, body)

  return {
    /* ---------------- Auth ---------------- */

    getSession: async () => {
      try {
        // The server answers 200 with `null` when nobody is signed in.
        return (await call<User | null>(routes.session())) ?? null
      } catch (err) {
        if (err instanceof SessionExpiredError) return null
        throw err
      }
    },

    signIn: (input) => call<User>(routes.signIn(), { email: input.email, password: input.password }),

    register: (input) =>
      call<User>(routes.register(), { email: input.email, password: input.password, displayName: input.displayName }),

    signOut: () => call<void>(routes.signOut()),

    updateUser: (patch) => call<User>(routes.updateUser(), patch),

    requestPasswordReset: (email) => call<void>(routes.requestPasswordReset(), { email }),

    resetPassword: (input) => call<User>(routes.resetPassword(), { token: input.token, password: input.password }),

    /* ---------------- Games ---------------- */

    listGames: () => call<Game[]>(routes.listGames()),

    createGame: (input) => call<Game>(routes.createGame(), input),

    deleteGame: (id) => call<void>(routes.deleteGame(id)),

    // The external catalog (A16) is a stretch goal; until then search the built-in list.
    searchCatalog: async (query) => searchStaticCatalog(query),

    /* ---------------- Playthroughs ---------------- */

    listPlaythroughSummaries: () => call<PlaythroughSummary[]>(routes.listPlaythroughSummaries()),

    getPlaythrough: (id) => call<PlaythroughDetail>(routes.getPlaythrough(id)),

    createPlaythrough: (input) =>
      call<Playthrough>(routes.createPlaythrough(), { ...input, trackers: unique(input.trackers) }),

    updatePlaythrough: (id, patch) => call<Playthrough>(routes.updatePlaythrough(id), playthroughPatchBody(patch)),

    deletePlaythrough: (id) => call<void>(routes.deletePlaythrough(id)),

    /* ---------------- Events ---------------- */

    listEvents: (playthroughId) => call<JournalEvent[]>(routes.listEvents(playthroughId)),

    // Without a `day`, the server numbers the event (same day if the latest
    // entry was logged on the same calendar date, otherwise the next day).
    createEvent: (input) => call<JournalEvent>(routes.createEvent(), input),

    updateEvent: (id, patch) => call<JournalEvent>(routes.updateEvent(id), patch),

    deleteEvent: (id) => call<void>(routes.deleteEvent(id)),

    /* ---------------- Objectives ---------------- */

    listObjectives: (playthroughId) => call<Objective[]>(routes.listObjectives(playthroughId)),

    createObjective: (input) => call<Objective>(routes.createObjective(), input),

    // The server sets or clears `completedAt` when `completed` changes.
    updateObjective: (id, patch) => call<Objective>(routes.updateObjective(id), patch),

    deleteObjective: (id) => call<void>(routes.deleteObjective(id)),

    /* ---------------- Collections ---------------- */

    listChecklists: (playthroughId) => call<Checklist[]>(routes.listChecklists(playthroughId)),

    createChecklist: (input) => call<Checklist>(routes.createChecklist(), input),

    updateChecklist: (id, patch) => call<Checklist>(routes.updateChecklist(id), patch),

    deleteChecklist: (id) => call<void>(routes.deleteChecklist(id)),

    listChecklistItems: (playthroughId) => call<ChecklistItem[]>(routes.listChecklistItems(playthroughId)),

    createChecklistItem: (input) => call<ChecklistItem>(routes.createChecklistItem(), input),

    updateChecklistItem: (id, patch) => call<ChecklistItem>(routes.updateChecklistItem(id), patch),

    deleteChecklistItem: (id) => call<void>(routes.deleteChecklistItem(id)),

    /* ---------------- Demo data ---------------- */

    resetDemoData: async () => {
      throw new ServiceError('Demo data reset is only available in mock mode.')
    },
  }
}

const unique = (trackers: TrackerKind[]) => [...new Set(trackers)]

/** The server stamps the note's time itself, so only text and day are sent. `null` clears the note. */
function playthroughPatchBody({ sessionNote, trackers, ...rest }: PlaythroughPatch) {
  return {
    ...rest,
    ...(trackers !== undefined && { trackers: unique(trackers) }),
    ...(sessionNote !== undefined && { sessionNote: sessionNote && { text: sessionNote.text, day: sessionNote.day } }),
  }
}
