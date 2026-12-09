import type { ID } from '../types/domain'
import type { HttpMethod } from './http'

/**
 * Every Chronicle API endpoint the frontend calls, in one place.
 *
 * Matches the backend's routes in `docs/api.md` (FastAPI, `backend/app/auth.py`
 * and `backend/app/resource_api.py`). Paths are relative to the API base
 * (`/api` by default). Creates are flat: the parent ID travels in the body.
 */
type Route = readonly [HttpMethod, string]

const e = encodeURIComponent

export const routes = {
  /* Auth (cookie session) */
  session: (): Route => ['GET', '/auth/session'],
  signIn: (): Route => ['POST', '/auth/sign-in'],
  register: (): Route => ['POST', '/auth/register'],
  signOut: (): Route => ['POST', '/auth/sign-out'],
  requestPasswordReset: (): Route => ['POST', '/auth/password-reset'],
  resetPassword: (): Route => ['POST', '/auth/password-reset/confirm'],
  updateUser: (): Route => ['PATCH', '/auth/profile'],

  /* Games */
  listGames: (): Route => ['GET', '/games'],
  createGame: (): Route => ['POST', '/games'],
  deleteGame: (id: ID): Route => ['DELETE', `/games/${e(id)}`],

  /* Playthroughs */
  listPlaythroughSummaries: (): Route => ['GET', '/playthroughs/summaries'],
  createPlaythrough: (): Route => ['POST', '/playthroughs'],
  getPlaythrough: (id: ID): Route => ['GET', `/playthroughs/${e(id)}`],
  updatePlaythrough: (id: ID): Route => ['PATCH', `/playthroughs/${e(id)}`],
  deletePlaythrough: (id: ID): Route => ['DELETE', `/playthroughs/${e(id)}`],

  /* Journal events */
  listEvents: (playthroughId: ID): Route => ['GET', `/playthroughs/${e(playthroughId)}/events`],
  createEvent: (): Route => ['POST', '/events'],
  updateEvent: (id: ID): Route => ['PATCH', `/events/${e(id)}`],
  deleteEvent: (id: ID): Route => ['DELETE', `/events/${e(id)}`],

  /* Objectives */
  listObjectives: (playthroughId: ID): Route => ['GET', `/playthroughs/${e(playthroughId)}/objectives`],
  createObjective: (): Route => ['POST', '/objectives'],
  updateObjective: (id: ID): Route => ['PATCH', `/objectives/${e(id)}`],
  deleteObjective: (id: ID): Route => ['DELETE', `/objectives/${e(id)}`],

  /* Checklists */
  listChecklists: (playthroughId: ID): Route => ['GET', `/playthroughs/${e(playthroughId)}/checklists`],
  createChecklist: (): Route => ['POST', '/checklists'],
  updateChecklist: (id: ID): Route => ['PATCH', `/checklists/${e(id)}`],
  deleteChecklist: (id: ID): Route => ['DELETE', `/checklists/${e(id)}`],

  /* Checklist items */
  listChecklistItems: (playthroughId: ID): Route => ['GET', `/playthroughs/${e(playthroughId)}/checklist-items`],
  createChecklistItem: (): Route => ['POST', '/checklist-items'],
  updateChecklistItem: (id: ID): Route => ['PATCH', `/checklist-items/${e(id)}`],
  deleteChecklistItem: (id: ID): Route => ['DELETE', `/checklist-items/${e(id)}`],
} as const
