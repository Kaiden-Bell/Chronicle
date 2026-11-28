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
  Priority,
} from '../types/domain'
import { getTemplate } from './templates'

/** Demo content matching the design mockups. Timestamps are relative to `now`. */

export interface SeedData {
  games: Game[]
  playthroughs: Playthrough[]
  events: JournalEvent[]
  objectives: Objective[]
  checklists: Checklist[]
  items: ChecklistItem[]
}

type EventSeed = [day: number, title: string, details: string, type: EventType, importance: Importance, hoursAgo: number]
type ObjectiveSeed = [title: string, details: string, priority: Priority, completedHoursAgo?: number]
type ChecklistSeed = [name: string, items: [name: string, location: string, collected: boolean][]]

interface PlaythroughSeed {
  game: string
  cover: string
  name: string
  character?: string
  notes?: string
  note?: [text: string, day: number]
  events: EventSeed[]
  objectives: ObjectiveSeed[]
  checklists: ChecklistSeed[]
}

const SEEDS: PlaythroughSeed[] = [
  {
    game: 'Elden Ring',
    cover: '/covers/elden-ring.jpg',
    name: 'The Tarnished – First Journey',
    character: 'Astra',
    notes: 'Strength/faith build. Saving Rune Arcs for Radahn.',
    note: ['Remember to explore Nokron next.', 42],
    events: [
      [42, 'Defeated Radahn', 'Finished the Starscourge Radahn fight after several attempts. Remember to explore Nokron next.', 'combat', 'high', 2],
      [41, 'Discovered Nokron', 'Found the entrance to Nokron, Eternal City.', 'exploration', 'normal', 5],
      [40, 'Acquired Mimic Tear', 'Obtained the Mimic Tear Ashes.', 'item', 'high', 7],
      [38, 'Find Starscourge Radahn', 'Travel to Redmane Castle and begin the festival.', 'objective', 'normal', 96],
      [35, 'Swore fealty to Ranni', 'Agreed to serve Ranni the Witch at the Three Sisters.', 'story', 'high', 150],
      [30, 'Reached Liurnia of the Lakes', 'Crossed the bridge out of Stormveil into the lake country.', 'exploration', 'normal', 216],
      [21, 'Defeated Godrick the Grafted', 'First shardbearer down. Took far too many tries.', 'milestone', 'high', 330],
      [12, 'Defeated Margit, the Fell Omen', 'Summoned Rogier and finally broke through.', 'combat', 'normal', 400],
    ],
    objectives: [
      ['Explore Nokron, Eternal City', 'Locate the entrance after defeating Radahn', 'high'],
      ["Complete Ranni's quest", 'Return with the Fingerslayer Blade', 'normal'],
      ['Upgrade Mimic Tear Ashes', 'Gather Ghost Glovewort', 'normal'],
      ['Reach Altus Plateau', 'Explore the northern route', 'normal'],
      ['Find Starscourge Radahn', 'Travel to Redmane Castle', 'normal', 2],
      ['Defeat Godrick the Grafted', 'Stormveil Castle', 'high', 330],
      ['Get Torrent', 'Meet Melina at a Site of Grace', 'normal', 420],
      ['Unlock the Roundtable Hold', 'Rest at a Site of Grace in Stormveil', 'normal', 350],
      ['Find the Academy Glintstone Key', 'Liurnia, near the Debate Parlor', 'normal', 200],
    ],
    checklists: [
      [
        'Spirit Ashes',
        [
          ['Mimic Tear Ashes', 'Nokron, Eternal City', true],
          ['Lone Wolf Ashes', 'Church of Elleh', true],
          ['Black Knife Tiche', "Ringleader's Evergaol", false],
          ['Lhutel the Headless', 'Tombsward Catacombs', false],
          ['Banished Knight Oleg', "Fringefolk Hero's Grave", false],
        ],
      ],
      [
        'Legendary Weapons',
        [
          ['Grafted Blade Greatsword', 'Castle Morne', true],
          ['Sword of Night and Flame', 'Caria Manor', false],
          ["Marais Executioner's Sword", 'Shaded Castle', false],
        ],
      ],
      [
        'Talismans',
        [
          ['Radagon Icon', 'Raya Lucaria Academy', true],
          ["Erdtree's Favor", "Fringefolk Hero's Grave", true],
          ['Green Turtle Talisman', 'Summonwater Village', false],
        ],
      ],
      [
        'Key Items',
        [
          ['Academy Glintstone Key', 'Liurnia of the Lakes', true],
          ['Dectus Medallion (Left)', 'Fort Haight', false],
          ['Dectus Medallion (Right)', 'Fort Faroth', false],
        ],
      ],
    ],
  },
  {
    game: 'Skyrim',
    cover: '/covers/skyrim.jpg',
    name: 'Dragonborn',
    character: 'Kaela',
    events: [
      [18, 'Harbinger of the Companions', 'Took up the mantle after Kodlak.', 'story', 'high', 48],
      [12, 'Joined the Companions', 'Proved myself at Jorrvaskr.', 'story', 'normal', 120],
      [5, 'Absorbed first dragon soul', 'Western Watchtower outside Whiterun.', 'milestone', 'high', 200],
    ],
    objectives: [
      ['Find the Horn of Jurgen Windcaller', "Ustengrav — for the Greybeards", 'normal'],
      ['Clear Bleak Falls Barrow', '', 'normal', 190],
      ['Reach High Hrothgar', '7000 steps', 'normal', 150],
    ],
    checklists: [['Dragon Priest Masks', [['Konahrik', 'Volskygge', false], ['Morokei', 'Labyrinthian', true]]]],
  },
  {
    game: 'Dark Souls III',
    cover: '/covers/dark-souls-iii.jpg',
    name: 'Ashen One',
    events: [
      [22, 'Defeated Pontiff Sulyvahn', 'Two phases, parried nothing, won anyway.', 'combat', 'high', 96],
      [21, 'Reached Irithyll of the Boreal Valley', 'The view from the bridge is unreal.', 'exploration', 'normal', 110],
    ],
    objectives: [
      ['Defeat Aldrich', 'Anor Londo', 'high'],
      ['Ring all bells', '', 'normal', 300],
    ],
    checklists: [],
  },
  {
    game: 'Cyberpunk 2077',
    cover: '/covers/cyberpunk-2077.jpg',
    name: 'Corpo V',
    character: 'V',
    events: [[9, 'Completed "The Heist"', 'Konpeki Plaza did not go to plan.', 'story', 'high', 168]],
    objectives: [
      ['Meet Takemura', '', 'normal'],
      ['Find Evelyn Parker', '', 'normal', 190],
    ],
    checklists: [],
  },
]

export function buildSeed(userId: ID, now: Date, newId: () => ID): SeedData {
  const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString()
  const out: SeedData = { games: [], playthroughs: [], events: [], objectives: [], checklists: [], items: [] }
  const template = getTemplate('story')

  SEEDS.forEach((seed) => {
    const latestHours = Math.min(...seed.events.map((e) => e[5]))
    const startedHours = Math.max(...seed.events.map((e) => e[5])) + 24
    const game: Game = { id: newId(), userId, title: seed.game, coverUrl: seed.cover, createdAt: ago(startedHours + 1) }
    const pt: Playthrough = {
      id: newId(),
      userId,
      gameId: game.id,
      name: seed.name,
      character: seed.character,
      notes: seed.notes,
      templateId: template.id,
      trackers: [...template.trackers],
      sessionNote: seed.note ? { text: seed.note[0], day: seed.note[1], updatedAt: ago(latestHours) } : undefined,
      createdAt: ago(startedHours),
      updatedAt: ago(latestHours),
    }
    out.games.push(game)
    out.playthroughs.push(pt)

    for (const [day, title, details, type, importance, hoursAgo] of seed.events) {
      const at = ago(hoursAgo)
      out.events.push({ id: newId(), playthroughId: pt.id, title, details, type, importance, day, loggedAt: at, createdAt: at, updatedAt: at })
    }
    seed.objectives.forEach(([title, details, priority, completedHoursAgo], i) => {
      out.objectives.push({
        id: newId(),
        playthroughId: pt.id,
        title,
        details: details || undefined,
        priority,
        completed: completedHoursAgo !== undefined,
        completedAt: completedHoursAgo !== undefined ? ago(completedHoursAgo) : undefined,
        createdAt: ago(startedHours - i),
      })
    })
    seed.checklists.forEach(([name, items], i) => {
      const list: Checklist = { id: newId(), playthroughId: pt.id, name, createdAt: ago(startedHours - i) }
      out.checklists.push(list)
      items.forEach(([itemName, location, collected], j) => {
        out.items.push({ id: newId(), checklistId: list.id, name: itemName, location, collected, createdAt: ago(startedHours - i - j / 10) })
      })
    })
  })
  return out
}
