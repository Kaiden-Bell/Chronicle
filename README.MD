# Chronicle

An RPG narrative companion: track playthroughs, log story events on a timeline, manage objectives and item checklists, and get a "where you left off" recap when you come back to a game.

CS 420 · Team 2 · University of Nevada, Reno. The design doc is in [`docs/CS420 - Design.pdf`](docs/CS420%20-%20Design.pdf).

## Try Chronicle

The hosted app will be available on Render once deployed. **The live URL has not yet been added here.**

Create an account, add a game to your library, and start a playthrough. From there you can log story events, track objectives and collections, and revisit your recap when you return. Accounts require a password of at least 15 characters.

On Render's free plan, the service may take about a minute to respond after a period of inactivity. The deployed app does not currently include a seeded demo account, so you will need to create an account and add your own data.

## Run locally

For full local development, you will need Python 3.13, PostgreSQL 17, and Node 20+. Follow the [local setup guide](docs/local-setup.md) for database setup, migrations, the API, the frontend, and tests.

To explore the interface with sample data without running the backend or PostgreSQL, use the frontend's browser-based mock mode:

```bash
cd client
npm install
VITE_DATA_SOURCE=mock npm run dev
```

In PowerShell, use `$env:VITE_DATA_SOURCE = "mock"` followed by `npm run dev` in place of the last command.

Open `http://localhost:5173` and sign in as **demo@chronicle.app** with any password. Mock data is stored in the browser's localStorage. See the [local setup guide](docs/local-setup.md#running-the-frontend) for more options.

## Deploy

The repository includes a Render Blueprint that provisions a PostgreSQL database and a Docker web service. See the [deployment guide](docs/deployment.md) for Render and local Docker instructions.

## Stack

React 19 + TypeScript, Vite, Tailwind CSS v4, React Router, TanStack Query, lucide icons. Fonts: Cormorant Garamond (display) and Inter (UI), self-hosted through Fontsource.

## Where things live

```
client/src/
  types/domain.ts       Domain model: one interface per future DB table
  data/
    service.ts          ChronicleService: everything the UI needs from a backend
    apiService.ts       Implementation against the REST API (default)
    apiRoutes.ts        Every API path the client calls
    http.ts             fetch wrapper: session cookie, error mapping
    mockService.ts      localStorage implementation (VITE_DATA_SOURCE=mock)
    index.ts            Picks the active service from VITE_DATA_SOURCE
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

The UI never touches storage directly. It goes through `ChronicleService` (`client/src/data/service.ts`), which `apiService.ts` implements against the REST API. The API contract, with routes, JSON shapes, errors and the cookie session, is in [`docs/api.md`](docs/api.md). The API already uses the frontend's camelCase shapes, so `apiService.ts` passes requests and responses through; if a path changes, only `apiRoutes.ts` changes. No pages need to change.

Still to come from the backend:
- **Password reset.** The "Forgot password?" link is a placeholder (A3, B2).
- **Game catalog search.** `searchCatalog` searches a built-in list (`catalog.ts`); an external API such as IGDB or RAWG is A16.
- **Cover uploads.** Covers are sent as `data:` URLs in `games.cover_url`. Moving them to object storage is A14.

## Cover art

Seed games point at `client/public/covers/<slug>.jpg` (for example `elden-ring.jpg`). Drop exported art there. Missing images fall back to a generated placeholder cover.
