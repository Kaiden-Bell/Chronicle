# Chronicle Backlog

Built from the Discovery & Specification doc (FR-01 to FR-15, UC01 to UC12) and the Design doc (Figs 1 to 13).

**Where things stand (Dec 2026):** the FastAPI + PostgreSQL backend is done (A1–A11, A15; see `docs/api.md`) and the frontend uses it by default through `client/src/data/apiService.ts` (A6, B1). The localStorage mock remains available with `VITE_DATA_SOURCE=mock`. It deploys to Render from `render.yaml` (B4). Password reset (A3/B2) is done, which completes Level 1. The reset link is written to the server log because there is no email delivery yet (see `docs/auth.md`). Issues on GitHub track each item by its ID.

**How the frontend talks to data:** every screen goes through one interface, `ChronicleService` in `client/src/data/service.ts`. The database work is done when a real implementation of that interface passes the same behaviour tests the mock passes (`client/src/data/mockService.test.ts`). The table shapes are already written out in `client/src/types/domain.ts`: one interface per table, and the `...Id` fields are the foreign keys.

Priority follows the spec's requirement levels: **L1** must have, **L2** should have, **L3** nice to have.

---

## Track A: Database and backend

Suggested order: A1 → A2 → A3/A4 → A5 → A6, then the rest in any order.

| ID | Task | Reqs | Priority | Depends on |
|---|---|---|---|---|
| A1 | Choose the backend stack | all | L1 | none |
| A2 | Schema, ER diagram, migrations | FR-01, 06, 09, 10 | L1 | A1 |
| A3 | User accounts and auth | FR-07 | L1 | A1 |
| A4 | Per-user data access (authorization) | FR-07 | L1 | A2, A3 |
| A5 | "Last updated" bookkeeping (`updated_at` trigger) | FR-01, FR-05 | L1 | A2 |
| A6 | Implement `ChronicleService` against the real backend | all | L1 | A2 to A5 |
| A7 | Demo seed script | none | L1 | A2 |
| A8 | Playthrough summary query (Home and Playthroughs screens) | FR-01, FR-05 | L1 | A2 |
| A9 | Event day numbering and ordering | FR-02, FR-04 | L1 | A2 |
| A10 | Indexes | none | L2 | A2 |
| A11 | Templates and starter checklists | FR-11 | L2 | A2 |
| A12 | Event search and filter in SQL | FR-08 | L2 | A2 |
| A13 | Recap and progress dashboard queries | FR-12, FR-13 | L2 | A2 |
| A14 | Cover image storage | FR-06 | L2 | A1 |
| A15 | Backend tests (port the mock test suite) | none | L2 | A6 |
| A16 | External game catalog search (IGDB or RAWG) | FR-06 | L3 | A1 |
| A17 | Characters and cross-character events | FR-14, FR-15 | L3 | A2 |
| A18 | Custom event categories (decision first) | UC04, FR-11 | L3 | A2 |

### A1. Choose the backend stack
Neither doc names a backend yet, so this decision comes first. Two realistic options:
- **Supabase (hosted Postgres).** Includes sign-up/sign-in, password reset, file storage for covers, and row-level security (the database itself enforces "users only see their own rows"). Most of the work is SQL plus one TypeScript adapter. This option covers A3, A4 and A14 with the least custom code. **Recommended.**
- **Node/Express + Postgres (e.g. Prisma).** More control, but auth, password hashing, sessions and file uploads all have to be built.

Done when: the choice is written down in the README and a dev database exists that both of us can reach.

### A2. Schema, ER diagram, migrations
Convert `client/src/types/domain.ts` into tables: `users` (or `profiles` if the auth system owns the users table), `games`, `playthroughs`, `journal_events`, `objectives`, `checklists`, `checklist_items`.
- Enums (or check constraints): `event_type` (combat, story, exploration, item, objective, milestone), `importance` (low, normal, high), `priority` (normal, high), `template_id` (story, survival, simulation, scratch), `tracker_kind` (journal, objectives, collections, milestones).
- `playthroughs.trackers` is a list of tracker kinds: an array column or a join table.
- `playthroughs.session_note` (the "Your Last Note" card): either three nullable columns (`session_note_text`, `session_note_day`, `session_note_updated_at`) or a 1:1 table.
- Constraints: `games` unique on `(user_id, lower(title))`; `journal_events.day >= 1`; required titles and names are NOT NULL and not empty.
- Deletes cascade: game → playthroughs → events, objectives, checklists → checklist items. The mock already behaves this way.
- Timestamps use `timestamptz` and default to `now()`.

Done when: migrations run from scratch with one command, and the ER diagram is committed (it can also go in the next course doc).

### A3. User accounts and auth (FR-07)
Register, sign in, sign out, get current session, update display name, and the "Forgot password?" link (currently a placeholder). Match the mock's validation messages so the UI doesn't change: valid email, password at least 15 characters, "An account with that email already exists.", "No account uses that email. Create one first."

Done when: real accounts persist across browsers and wrong passwords are rejected.

### A4. Per-user data access
Every read and write must be limited to the signed-in user's data. Child tables (events, objectives, checklists, items) check ownership through their playthrough. On Supabase this is row-level security policies. On Express it's a check in every route.

Done when: one user can't read, edit, or delete another user's playthrough by ID. This matches the mock test "blocks access to another user's playthrough".

### A5. "Last updated" bookkeeping
`playthroughs.updated_at` must change whenever anything inside the playthrough changes: an event, objective, checklist, or item is added, edited, or deleted. The most recently updated playthrough counts as the "current" one, which drives the Home screen, sort order, and the sidebar's `/current/...` links. A database trigger is the cleanest way to do this. `journal_events.updated_at` also changes when an event is edited.

### A6. Implement `ChronicleService` against the backend
Write `client/src/data/supabaseService.ts` (or `apiService.ts`) implementing every method in `service.ts`, then switch `client/src/data/index.ts` to use it. This mostly means converting column names (`snake_case`) to the frontend's names (`camelCase`) and turning database errors into `ServiceError` with a readable message. List ordering must match the comments in `service.ts`. `resetDemoData` can stay mock-only.

Done when: the app works end to end against the real database with no UI changes. Kaiden can pair on the frontend side.

### A7. Demo seed script
Port `client/src/data/seed.ts` into a SQL or script seed that creates the demo account (`demo@chronicle.app`) and its sample data, for demos and grading.

### A8. Playthrough summary query
`listPlaythroughSummaries` needs, for each of the user's playthroughs: the playthrough, its game, its 3 most recent events, and completed/total objective counts, sorted by `updated_at` descending. Use a single query (a view or database function), not one query per playthrough.

### A9. Event day numbering and ordering
- Events list newest first: `day DESC, logged_at DESC`.
- When a new event doesn't specify a day, it gets the same day as the latest entry if that entry was logged on the same calendar date, otherwise the latest day + 1. The rule is in `nextEventDay` in `client/src/data/derive.ts`. Decide whether this lives in SQL or in the service code.

### A10. Indexes
- `playthroughs (user_id, updated_at DESC)`
- `journal_events (playthrough_id, day DESC, logged_at DESC)`
- `objectives (playthrough_id, created_at)`, `checklists (playthrough_id, created_at)`, `checklist_items (checklist_id, created_at)`
- `games (user_id, lower(title))` unique

### A11. Templates and starter checklists (FR-11)
The four templates live in code (`client/src/data/templates.ts`). Decide whether they stay in code or move into a reference table (a table becomes useful if users will save their own templates later). Either way, creating a playthrough with the `collections` tracker on must also create that template's starter checklists (for example Survival creates Projects, Resources and Locations). Creating the playthrough and its checklists should succeed or fail together (one transaction).

### A12. Event search and filter (FR-08, Fig 10)
The timeline currently searches and filters in the browser, which is fine for small playthroughs. Move it into SQL: text search over title and details (`ILIKE` to start, Postgres full-text search if time allows), filtered by event type and importance.

### A13. Recap and progress dashboard queries (FR-05, FR-12, FR-13, Figs 13 and Progress)
- Recap: latest events, open objectives (high priority first, then oldest), and the session note.
- Progress: completed/total objectives, collected/total items per checklist, event counts by type, and milestone events.

These are computed today from full lists (`derive.ts`). Make them aggregate queries if the lists get large. Values that can be computed should not be stored.

### A14. Cover image storage
Covers are currently stored as `data:` URLs inside the game row. Move them to object storage (a Supabase Storage bucket, S3, or similar) and keep only the URL in `games.cover_url`. Limit file type (jpg, png, webp) and size.

### A15. Backend tests
Port `client/src/data/mockService.test.ts` so the same scenarios run against the real service on a test database: session required, sign-in and duplicate registration rules, user isolation, full playthrough round-trip with cascading deletes, cross-user access blocked.

### A16. External game catalog (L3)
`searchCatalog` currently searches a hard-coded list (`client/src/data/catalog.ts`). Call IGDB (needs Twitch OAuth credentials) or RAWG (needs an API key) through the backend so the key stays out of the browser, and optionally cache results in a table. FR-06 only requires adding games by hand, so this is extra.

### A17. Characters and cross-character events (FR-14, FR-15, L3)
Today `playthroughs.character` is plain text. Add a `characters` table (profile fields per playthrough or game world) and an `event_characters` join table so one event can belong to several characters, which allows per-character and shared timelines. The A2 schema should leave room for this so it doesn't need a rework later.

### A18. Custom event categories (decision first, L3)
In the interviews the sandbox player wanted fully custom categories (UC04 says templates are customizable), but event types are currently a fixed list. If we support custom categories, `event_type` becomes a per-user lookup table instead of an enum. Decide this before A2 is final.

---

## Track B: Frontend and integration

| ID | Task | Reqs | Priority |
|---|---|---|---|
| B1 | Switch to the real service, then fix loading, error and empty states under real network delay | all | L1 |
| B2 | Forgot password / reset password screens (pairs with A3) | FR-07 | L1 |
| B3 | Cover upload UI against object storage (pairs with A14) | FR-06 | L2 |
| B4 | Hosting and deploy (frontend + env config for the backend) | none | L1 |
| B5 | Final design pass to replace the temporary design | none | L2 |
| B6 | Real cover art in `client/public/covers/` | none | L3 |
| B7 | Character profile UI and per-character timeline filter (pairs with A17) | FR-14, FR-15 | L3 |
| B8 | Faster in-game logging (shortcut or quick-add, from interview Q5 and Q11) | FR-02 | L3 |
| B9 | Offline support (requested in interview Q11, not in the FRs) | none | L3 |

---

## Requirement coverage

| Req | Name | Level | UI | Backend |
|---|---|---|---|---|
| FR-01 | Create and select playthroughs | 1 | Done | A2, A5, A8 |
| FR-02 | Quick event recording | 1 | Done | A2, A9 |
| FR-03 | Manage recorded events | 1 | Done | A2, A6 |
| FR-04 | Narrative timeline | 1 | Done | A9 |
| FR-05 | Resume session recap | 1 | Done | A8, A13 |
| FR-06 | Game library | 1 | Done | A2, A14 |
| FR-07 | User accounts | 1 | Done | A3, A4 |
| FR-08 | Find recorded events | 2 | Done (in browser) | A12 |
| FR-09 | Track objectives | 2 | Done | A2 |
| FR-10 | Item collection tracking | 2 | Done | A2 |
| FR-11 | Tracking templates | 2 | Done | A11 |
| FR-12 | Progress dashboard | 2 | Done | A13 |
| FR-13 | Advanced session recap | 2 | Done | A13 |
| FR-14 | Character-specific timelines | 3 | Not started | A17 |
| FR-15 | Cross-character events | 3 | Not started | A17 |
