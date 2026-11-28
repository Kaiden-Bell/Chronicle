# Chronicle

An RPG narrative companion: track playthroughs, log story events on a timeline, manage objectives and item checklists, and get a "where you left off" recap when you come back to a game.

CS 420 · Team 2 · University of Nevada, Reno. The design doc is in [`docs/CS420 - Design.pdf`](docs/CS420%20-%20Design.pdf).

## Running the frontend

Requires Node 20+.

```bash
cd client
npm install
npm run dev        # http://localhost:5173
```

Sign in with the demo account **demo@chronicle.app** (any password) to see sample data, or create a new account to start empty.

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Type-check (`tsc -b`) and production build to `client/dist` |
| `npm run lint` | oxlint |
| `npm test` | Vitest unit tests (data layer) |

## Stack

React 19 + TypeScript, Vite, Tailwind CSS v4, React Router, TanStack Query, lucide icons. Fonts: Cormorant Garamond (display) and Inter (UI), self-hosted through Fontsource.

## Where things live

```
client/src/
  types/domain.ts       Domain model: one interface per future DB table
  data/
    service.ts          ChronicleService: everything the UI needs from a backend
    mockService.ts      Current implementation (localStorage, no real auth)
    index.ts            Picks the active service; swap the backend here
    seed.ts             Demo data matching the mockups
    templates.ts        Tracking templates and tracker definitions
    catalog.ts          Static game catalog (stand-in for an external games API)
    derive.ts           Progress / ordering helpers (computed, not stored)
  hooks/queries.ts      React Query hooks: pages only talk to these
  auth/                 Session context + route guard
  components/
    layout/             App shell, sidebar, page header
    ui/                 Buttons, fields, checkbox, cover image, progress bar...
    playthrough/        Shared playthrough pieces (hero + tabs, log form...)
  pages/                One file per screen
  styles/index.css      Design tokens (colors, fonts) and shared utilities
```

### Screens → design figures

| Route | Screen | Fig |
|---|---|---|
| `/signin`, `/register` | Sign in / create account | 2 |
| `/` | Home dashboard | 3 |
| `/playthroughs` | Playthrough list + detail panel | 4 |
| `/library` | Add game to library | 6 |
| `/playthroughs/new` | New playthrough + tracking style | 7 |
| `/p/:id/journal` | Playthrough overview / journey timeline + log event | 5 |
| `/p/:id/events/:eventId` | Edit event | 9 |
| `/p/:id/timeline` | Timeline search & filters | 10 |
| `/p/:id/objectives` | Objectives | 11 |
| `/p/:id/collections` | Collections / checklists | 12 |
| `/p/:id/recap` | Where you left off | 13 |
| `/p/:id/tracking` | Customize tracking | 8 |
| `/p/:id/progress` | Progress stats (not in the design doc) | — |
| `/settings` | Profile, demo-data reset | — |

The sidebar's Timeline / Collections / Objectives links go to `/current/<section>`, which opens that section of the most recently updated playthrough.

## Connecting a real backend

The UI never touches storage directly. To move to a real backend:

1. Implement `ChronicleService` from `client/src/data/service.ts`, for example `apiService.ts` using `fetch` against a REST API, or a Supabase adapter.
2. Export it from `client/src/data/index.ts` instead of the mock.
3. Use `client/src/types/domain.ts` as the starting point for the DB schema. Each interface is one table, and the foreign keys are the `...Id` fields.

Things the mock fakes that the backend must provide:
- **Auth.** Passwords are not checked or stored. The real backend needs proper sign-up/sign-in and password reset (the "Forgot password?" link is a placeholder).
- **Authorization.** Every call must be scoped to the signed-in user. `mockService.test.ts` describes the expected behavior.
- **Game catalog search.** `searchCatalog` could call an external API such as IGDB or RAWG.
- **Cover uploads.** Covers are currently stored as data URLs. Move them to object storage and keep only the URL.
- **`listPlaythroughSummaries`.** One joined query: playthrough + game + last 3 events + objective counts.

## Cover art

Seed games point at `client/public/covers/<slug>.jpg` (for example `elden-ring.jpg`). Drop exported art there. Missing images fall back to a generated placeholder cover.
