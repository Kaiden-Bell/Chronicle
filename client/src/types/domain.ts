/**
 * Chronicle domain model.
 *
 * Each interface maps to one future DB table. Timestamps are ISO-8601 strings,
 * IDs are opaque strings (UUIDs in the mock service).
 */

export type ID = string

export interface User {
  id: ID
  email: string
  displayName: string
  createdAt: string
}

/** A game in the user's personal library. */
export interface Game {
  id: ID
  userId: ID
  title: string
  /** URL or data: URL. Missing -> generated placeholder cover. */
  coverUrl?: string
  createdAt: string
}

/** The kinds of progress a playthrough can track (Fig 8). */
export type TrackerKind = 'journal' | 'objectives' | 'collections' | 'milestones'

export type TemplateId = 'story' | 'survival' | 'simulation' | 'scratch'

/** A tracking style: which trackers are on by default plus starter checklists. */
export interface TrackingTemplate {
  id: TemplateId
  name: string
  description: string
  /** Short dot-separated summary shown on New Playthrough (Fig 7). */
  summary: string
  trackers: TrackerKind[]
  starterChecklists: string[]
}

/** The "Your Last Note" card on the recap screen (Fig 13). */
export interface SessionNote {
  text: string
  day: number
  updatedAt: string
}

/** One distinct run of a game (a named save). */
export interface Playthrough {
  id: ID
  userId: ID
  gameId: ID
  name: string
  character?: string
  notes?: string
  templateId: TemplateId
  trackers: TrackerKind[]
  sessionNote?: SessionNote
  createdAt: string
  /** Bumped whenever anything inside the playthrough changes. Drives "current playthrough". */
  updatedAt: string
}

export type EventType = 'combat' | 'story' | 'exploration' | 'item' | 'objective' | 'milestone'
export type Importance = 'low' | 'normal' | 'high'

/** A logged moment on the journey timeline (Figs 5, 9, 10). */
export interface JournalEvent {
  id: ID
  playthroughId: ID
  title: string
  details?: string
  type: EventType
  importance: Importance
  /** Playthrough day number ("Day 42"). */
  day: number
  /** When the event happened / was logged ("Logged On"). Editable. */
  loggedAt: string
  createdAt: string
  updatedAt: string
}

export type Priority = 'normal' | 'high'

export interface Objective {
  id: ID
  playthroughId: ID
  title: string
  details?: string
  priority: Priority
  completed: boolean
  completedAt?: string
  createdAt: string
}

/** A per-playthrough checklist such as "Spirit Ashes" (Fig 12). */
export interface Checklist {
  id: ID
  playthroughId: ID
  name: string
  createdAt: string
}

export interface ChecklistItem {
  id: ID
  checklistId: ID
  name: string
  location?: string
  collected: boolean
  createdAt: string
}

/* ---------- Read models (joined/derived shapes the UI consumes) ---------- */

export type PlaythroughDetail = Playthrough & { game: Game }

export interface PlaythroughSummary extends PlaythroughDetail {
  lastEvent?: JournalEvent
  recentEvents: JournalEvent[]
  objectivesDone: number
  objectivesTotal: number
}
