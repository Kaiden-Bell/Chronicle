import type { TemplateId, TrackerKind, TrackingTemplate } from '../types/domain'

export const TEMPLATES: TrackingTemplate[] = [
  {
    id: 'story',
    name: 'Story & Exploration',
    description: 'Narrative adventures and open worlds',
    summary: 'Journal · Objectives · Collections',
    trackers: ['journal', 'objectives', 'collections', 'milestones'],
    starterChecklists: ['Key Items'],
  },
  {
    id: 'survival',
    name: 'Survival & Building',
    description: 'Worlds, resources and ongoing projects',
    summary: 'Projects · Resources · Locations',
    trackers: ['journal', 'objectives', 'collections'],
    starterChecklists: ['Projects', 'Resources', 'Locations'],
  },
  {
    id: 'simulation',
    name: 'Simulation & Lifestyle',
    description: 'Routines, relationships and collections',
    summary: 'Routines · Relationships · Collections',
    trackers: ['journal', 'objectives', 'collections'],
    starterChecklists: ['Routines', 'Relationships', 'Collections'],
  },
  {
    id: 'scratch',
    name: 'Start from Scratch',
    description: 'Choose exactly what to track',
    summary: 'Choose exactly what to track',
    trackers: ['journal'],
    starterChecklists: [],
  },
]

export function getTemplate(id: TemplateId): TrackingTemplate {
  return TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[0]
}

export const TRACKERS: { kind: TrackerKind; label: string; description: string }[] = [
  { kind: 'journal', label: 'Journal Events', description: 'Decisions, discoveries and milestones' },
  { kind: 'objectives', label: 'Objectives', description: 'Tasks and unfinished goals' },
  { kind: 'collections', label: 'Item Collections', description: 'Custom checklists' },
  { kind: 'milestones', label: 'Milestones', description: 'Moments worth remembering' },
]
