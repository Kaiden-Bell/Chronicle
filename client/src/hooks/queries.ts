import { type QueryKey, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type ChecklistItemPatch, type EventPatch, type ObjectivePatch, type PlaythroughPatch, service } from '../data'
import type { ID } from '../types/domain'

/**
 * React Query hooks over the ChronicleService. Pages use these, never the
 * service directly, so caching and refetching stay consistent.
 */

export const qk = {
  games: ['games'] as const,
  catalog: (q: string) => ['catalog', q] as const,
  playthroughs: ['playthroughs'] as const,
  summaries: ['playthroughs', 'summaries'] as const,
  playthrough: (id: ID) => ['playthroughs', 'detail', id] as const,
  events: (pid: ID) => ['events', pid] as const,
  objectives: (pid: ID) => ['objectives', pid] as const,
  checklists: (pid: ID) => ['checklists', pid] as const,
  items: (pid: ID) => ['items', pid] as const,
}

/* ---------------- Queries ---------------- */

export const useGames = () => useQuery({ queryKey: qk.games, queryFn: () => service.listGames() })

export const useCatalog = (q: string) =>
  useQuery({ queryKey: qk.catalog(q), queryFn: () => service.searchCatalog(q), placeholderData: (prev) => prev })

export const useSummaries = (options: { refetchOnMount?: 'always' } = {}) =>
  useQuery({ queryKey: qk.summaries, queryFn: () => service.listPlaythroughSummaries(), ...options })

export const usePlaythrough = (id: ID) => useQuery({ queryKey: qk.playthrough(id), queryFn: () => service.getPlaythrough(id) })

export const useEvents = (pid: ID) => useQuery({ queryKey: qk.events(pid), queryFn: () => service.listEvents(pid) })

export const useObjectives = (pid: ID) => useQuery({ queryKey: qk.objectives(pid), queryFn: () => service.listObjectives(pid) })

export const useChecklists = (pid: ID) => useQuery({ queryKey: qk.checklists(pid), queryFn: () => service.listChecklists(pid) })

export const useChecklistItems = (pid: ID) => useQuery({ queryKey: qk.items(pid), queryFn: () => service.listChecklistItems(pid) })

/* ---------------- Mutations ---------------- */

/** A mutation that refreshes the given query-key prefixes when it succeeds. */
function useServiceMutation<TVars, TResult>(fn: (vars: TVars) => Promise<TResult>, invalidate: QueryKey[]) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => Promise.all(invalidate.map((queryKey) => qc.invalidateQueries({ queryKey }))),
  })
}

// Any change inside a playthrough bumps its updatedAt, so summaries refresh too.
const PT = qk.playthroughs

export const useCreateGame = () => useServiceMutation(service.createGame, [qk.games, ['catalog']])

// Deleting a game cascades to its playthroughs and everything inside them.
export const useDeleteGame = () =>
  useServiceMutation(service.deleteGame, [qk.games, ['catalog'], PT, ['events'], ['objectives'], ['checklists'], ['items']])

export const useCreatePlaythrough = () => useServiceMutation(service.createPlaythrough, [PT, ['checklists']])

export const useUpdatePlaythrough = () =>
  useServiceMutation((v: { id: ID; patch: PlaythroughPatch }) => service.updatePlaythrough(v.id, v.patch), [PT])

export const useDeletePlaythrough = () => useServiceMutation(service.deletePlaythrough, [PT])

export const useCreateEvent = () => useServiceMutation(service.createEvent, [['events'], PT])

export const useUpdateEvent = () =>
  useServiceMutation((v: { id: ID; patch: EventPatch }) => service.updateEvent(v.id, v.patch), [['events'], PT])

export const useDeleteEvent = () => useServiceMutation(service.deleteEvent, [['events'], PT])

export const useCreateObjective = () => useServiceMutation(service.createObjective, [['objectives'], PT])

export const useUpdateObjective = () =>
  useServiceMutation((v: { id: ID; patch: ObjectivePatch }) => service.updateObjective(v.id, v.patch), [['objectives'], PT])

export const useDeleteObjective = () => useServiceMutation(service.deleteObjective, [['objectives'], PT])

export const useCreateChecklist = () => useServiceMutation(service.createChecklist, [['checklists'], PT])

export const useDeleteChecklist = () => useServiceMutation(service.deleteChecklist, [['checklists'], ['items'], PT])

export const useCreateChecklistItem = () => useServiceMutation(service.createChecklistItem, [['items'], PT])

export const useUpdateChecklistItem = () =>
  useServiceMutation((v: { id: ID; patch: ChecklistItemPatch }) => service.updateChecklistItem(v.id, v.patch), [['items'], PT])

export const useDeleteChecklistItem = () => useServiceMutation(service.deleteChecklistItem, [['items'], PT])

/** Wipes everything cached; used after demo resets. */
export function useResetDemoData() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: service.resetDemoData,
    onSuccess: () => qc.invalidateQueries(),
  })
}
