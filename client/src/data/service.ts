import type {
  Checklist,
  ChecklistItem,
  EventType,
  Game,
  ID,
  Importance,
  JournalEvent,
  Objective,
  Playthrough,
  PlaythroughDetail,
  PlaythroughSummary,
  Priority,
  SessionNote,
  TemplateId,
  TrackerKind,
  User,
} from '../types/domain'

/**
 * Everything the UI needs from a backend.
 *
 * The app talks only to this interface (via `src/data/index.ts`). It has two
 * implementations: `apiService.ts` (the Chronicle REST API) and
 * `mockService.ts` (localStorage, for working without a backend).
 *
 * All methods are scoped to the signed-in user and throw `ServiceError`
 * with a user-presentable message on failure.
 */
export interface ChronicleService {
  /* Auth */
  getSession(): Promise<User | null>
  signIn(input: { email: string; password: string }): Promise<User>
  register(input: { email: string; password: string; displayName: string }): Promise<User>
  signOut(): Promise<void>
  updateUser(patch: { displayName?: string }): Promise<User>
  /** Issue a reset link if an account uses this email. Resolves either way, so it never reveals which emails exist. */
  requestPasswordReset(email: string): Promise<void>
  /** Set a new password from a reset link's token. Signs out every other session and signs this one in. */
  resetPassword(input: { token: string; password: string }): Promise<User>

  /* Game library */
  listGames(): Promise<Game[]>
  createGame(input: NewGame): Promise<Game>
  deleteGame(id: ID): Promise<void>
  /** Known games to add from. Later: an external catalog API (IGDB, RAWG, ...). */
  searchCatalog(query: string): Promise<CatalogGame[]>

  /* Playthroughs */
  /** Sorted by most recently updated first; index 0 is the "current" playthrough. */
  listPlaythroughSummaries(): Promise<PlaythroughSummary[]>
  getPlaythrough(id: ID): Promise<PlaythroughDetail>
  createPlaythrough(input: NewPlaythrough): Promise<Playthrough>
  updatePlaythrough(id: ID, patch: PlaythroughPatch): Promise<Playthrough>
  deletePlaythrough(id: ID): Promise<void>

  /* Journal events */
  /** Newest first (day desc, then loggedAt desc). */
  listEvents(playthroughId: ID): Promise<JournalEvent[]>
  createEvent(input: NewEvent): Promise<JournalEvent>
  updateEvent(id: ID, patch: EventPatch): Promise<JournalEvent>
  deleteEvent(id: ID): Promise<void>

  /* Objectives */
  listObjectives(playthroughId: ID): Promise<Objective[]>
  createObjective(input: NewObjective): Promise<Objective>
  updateObjective(id: ID, patch: ObjectivePatch): Promise<Objective>
  deleteObjective(id: ID): Promise<void>

  /* Collections */
  listChecklists(playthroughId: ID): Promise<Checklist[]>
  createChecklist(input: NewChecklist): Promise<Checklist>
  updateChecklist(id: ID, patch: { name?: string }): Promise<Checklist>
  deleteChecklist(id: ID): Promise<void>
  /** All items of all checklists in the playthrough. */
  listChecklistItems(playthroughId: ID): Promise<ChecklistItem[]>
  createChecklistItem(input: NewChecklistItem): Promise<ChecklistItem>
  updateChecklistItem(id: ID, patch: ChecklistItemPatch): Promise<ChecklistItem>
  deleteChecklistItem(id: ID): Promise<void>

  /* Mock-only conveniences (a real backend can omit or no-op these). */
  resetDemoData(mode: 'demo' | 'empty'): Promise<void>
}

export interface NewGame {
  title: string
  coverUrl?: string
}

export interface CatalogGame {
  title: string
  coverUrl?: string
}

export interface NewPlaythrough {
  gameId: ID
  name: string
  character?: string
  notes?: string
  templateId: TemplateId
  trackers: TrackerKind[]
}

export type PlaythroughPatch = Partial<Pick<Playthrough, 'name' | 'character' | 'notes' | 'templateId' | 'trackers'>> & {
  /** `null` clears the note. */
  sessionNote?: SessionNote | null
}

export interface NewEvent {
  playthroughId: ID
  title: string
  details?: string
  type: EventType
  importance?: Importance
  /** Defaults to the playthrough's next day number. */
  day?: number
  loggedAt?: string
}

export type EventPatch = Partial<
  Pick<JournalEvent, 'title' | 'details' | 'type' | 'importance' | 'day' | 'loggedAt'>
>

export interface NewObjective {
  playthroughId: ID
  title: string
  details?: string
  priority?: Priority
}

export type ObjectivePatch = Partial<Pick<Objective, 'title' | 'details' | 'priority' | 'completed'>>

export interface NewChecklist {
  playthroughId: ID
  name: string
}

export interface NewChecklistItem {
  checklistId: ID
  name: string
  location?: string
}

export type ChecklistItemPatch = Partial<Pick<ChecklistItem, 'name' | 'location' | 'collected'>>

export class ServiceError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ServiceError'
  }
}

/** The session is missing or has expired: the user has to sign in again. */
export class SessionExpiredError extends ServiceError {
  constructor(message = 'You are signed out. Please sign in again.') {
    super(message)
    this.name = 'SessionExpiredError'
  }
}

/**
 * The server could not be reached or failed (network error, 5xx). Deliberately
 * not a `ServiceError`: trying again may work, so queries retry it.
 */
export class TransientError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TransientError'
  }
}
