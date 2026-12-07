import type { CatalogGame } from './service'

/**
 * Static stand-in for an external game catalog (IGDB, RAWG, ...).
 * Swap `searchCatalog` in the service for a real API call later.
 */
export const CATALOG: CatalogGame[] = [
  { title: 'Elden Ring', coverUrl: '/covers/elden-ring.jpg' },
  { title: 'Skyrim', coverUrl: '/covers/skyrim.jpg' },
  { title: 'Dark Souls III', coverUrl: '/covers/dark-souls-iii.jpg' },
  { title: 'Cyberpunk 2077', coverUrl: '/covers/cyberpunk-2077.jpg' },
  { title: "Baldur's Gate 3" },
  { title: 'The Witcher 3: Wild Hunt' },
  { title: 'Red Dead Redemption 2' },
  { title: 'Mass Effect Legendary Edition' },
  { title: 'Disco Elysium' },
  { title: 'Persona 5 Royal' },
  { title: 'Final Fantasy VII Rebirth' },
  { title: 'Hollow Knight' },
  { title: 'Starfield' },
  { title: 'Stardew Valley' },
  { title: 'The Sims 4' },
  { title: 'Valheim' },
  { title: 'Subnautica' },
  { title: 'Minecraft' },
]

/** Case-insensitive title match against the static catalog. */
export function searchStaticCatalog(query: string): CatalogGame[] {
  const q = query.trim().toLowerCase()
  return CATALOG.filter((g) => g.title.toLowerCase().includes(q))
}
