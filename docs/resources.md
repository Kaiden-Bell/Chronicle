# Core resource database operations

These functions are independent of FastAPI. Pass the verified PostgreSQL
connection from the existing API database dependency and take `user_id`
from `AuthenticatedUser.id`. Parse path IDs as `UUID` and validate requests
with the input models below. The models reject unknown fields, including
client-supplied owner IDs.

## Functions and models

All functions take `db: psycopg.Connection` and `user_id: UUID` as their first
two arguments. IDs shown in the table are `UUID` values.

| Module | Function after `db, user_id` | Result |
|---|---|---|
| `app.games` | `list_games()` | `list[Game]`, case-insensitive title order |
| `app.games` | `get_game(game_id)` | `Game` |
| `app.games` | `create_game(data: NewGame)` | `Game` |
| `app.games` | `update_game(game_id, patch: GamePatch)` | `Game` |
| `app.games` | `delete_game(game_id)` | `None` |
| `app.playthroughs` | `list_playthroughs()` | `list[Playthrough]`, most recently updated first |
| `app.playthroughs` | `get_playthrough(playthrough_id)` | `PlaythroughDetail`, including the game, trackers and current note |
| `app.playthroughs` | `create_playthrough(data: NewPlaythrough)` | `Playthrough` |
| `app.playthroughs` | `update_playthrough(playthrough_id, patch: PlaythroughPatch)` | `Playthrough`, with tracker or note changes included |
| `app.playthroughs` | `delete_playthrough(playthrough_id)` | `None` |
| `app.playthroughs` | `lock_owned_playthrough(playthrough_id)` | `None`, holds the owned parent row lock until the caller's transaction ends |

- `NewGame` takes `title` and optional `coverUrl`. `GamePatch` allows
  both fields to be omitted. `Game` returns `id`, `userId`, `title`,
  optional `coverUrl` and `createdAt`. The cover is stored as supplied
  metadata. Part 1 adds no upload or remote image fetching.
- `NewPlaythrough` takes `gameId`, `name`, `templateId`, `trackers` and
  optional `character` and `notes`. One game can have several playthroughs.
  `PlaythroughPatch` accepts `name`, `templateId`, `trackers`, `character`,
  `notes` and `sessionNote`. The game and owner are fixed after creation.
  `Playthrough` returns these fields plus `id`, `userId`, `gameId`,
  `createdAt` and `updatedAt`. A detail response also includes `game`.
- Titles, names and note text must contain non-whitespace text. Text is
  trimmed and null characters are rejected. Optional text fields clear
  when set to `null` or blank. An omitted patch field leaves its current
  value in place. An empty patch reads the current resource without touching it.
- Creation requires at least one of `journal`, `objectives`,
  `collections` and `milestones`. A patch may set `trackers: []`. Repeated
  choices are deduplicated, and returned tracker lists follow the order
  above. Turning off a tracker preserves its associated content. Accepted
  template IDs are `story`, `survival`, `simulation` and `scratch`.
- `sessionNote: { text, day, updatedAt? }` appends to the note history.
  The day must be a positive PostgreSQL integer. The client can send its
  existing `updatedAt` field, and PostgreSQL assigns the stored timestamp.
  `sessionNote: null` removes all notes for that playthrough so the
  cleared card stays empty. Reads expose the latest note as
  `{ text, day, updatedAt }`.

Return a model with `response_model_exclude_none=True` in FastAPI, or use
`model.model_dump(mode="json", exclude_none=True)`. UUIDs serialize as
strings, timestamps as UTC ISO strings, and absent optional fields are
omitted. Empty lists serialize as `[]`.

## Errors, ownership and transactions

- Map `ResourceNotFound` to `404` for both missing and unowned resources.
  Map `DuplicateGameTitle` to `409`. The case-insensitive unique index is
  authoritative for both create and rename, including concurrent writes.
  Invalid request models and malformed IDs are `422` at the API boundary.
- Games are scoped by `games.user_id`. Playthrough reads join to that owner.
  Creation takes a key-share lock on the owned game before inserting.
  Playthrough updates lock the owned playthrough before touching its
  trackers or notes. Deletions scope the owner in the delete statement and
  let PostgreSQL cascade to descendants.
- For Part 2 child writes, open a transaction, call
  `lock_owned_playthrough(db, user_id, playthrough_id)` before modifying
  child rows, then scope the child lookup or mutation to that playthrough.
  Keep the lock until the child write and related changes finish. The
  resource write functions use a transaction or, inside the auth
  dependency's transaction, a savepoint. They preserve the caller's outer
  transaction. PostgreSQL triggers maintain `updatedAt`.

## Journal, objectives and collections

These functions also take `db: psycopg.Connection, user_id: UUID` first. The
remaining ID arguments are UUIDs. List calls return lists, and delete calls
return `None`.

| Module | List and retrieve | Create | Update and delete |
|---|---|---|---|
| `app.events` | `list_events(playthrough_id) → list[Event]`, `get_event(event_id) → Event` | `create_event(data: NewEvent) → Event` | `update_event(event_id, patch: EventPatch) → Event`, `delete_event(event_id)` |
| `app.objectives` | `list_objectives(playthrough_id) → list[Objective]`, `get_objective(objective_id) → Objective` | `create_objective(data: NewObjective) → Objective` | `update_objective(objective_id, patch: ObjectivePatch) → Objective`, `delete_objective(objective_id)` |
| `app.collections` | `list_checklists(playthrough_id) → list[Checklist]`, `get_checklist(checklist_id) → Checklist` | `create_checklist(data: NewChecklist) → Checklist` | `update_checklist(checklist_id, patch: ChecklistPatch) → Checklist`, `delete_checklist(checklist_id)` |
| `app.collections` | `list_checklist_items(playthrough_id) → list[ChecklistItem]`, `get_checklist_item(item_id) → ChecklistItem` | `create_checklist_item(data: NewChecklistItem) → ChecklistItem` | `update_checklist_item(item_id, patch: ChecklistItemPatch) → ChecklistItem`, `delete_checklist_item(item_id)` |

- **Events** return `id`, `playthroughId`, `title`, optional `details`, `type`,
  `importance`, `day`, `loggedAt`, `createdAt` and `updatedAt`. Create with
  `playthroughId`, `title` and `type`; the remaining editable fields are
  optional. Types are `combat`, `story`, `exploration`, `item`, `objective`
  and `milestone`. Importance is `low`, `normal` or `high` and defaults to
  `normal`. Patches support `title`, `details`, `type`, `importance`, `day`
  and `loggedAt`. Use a timezone-aware timestamp for `loggedAt`; omission
  on creation uses the write time. Edits preserve `createdAt` and use the
  trigger for `updatedAt`.
- **Objectives** return `id`, `playthroughId`, `title`, optional `details`,
  `priority`, `completed`, optional `completedAt` and `createdAt`. Create
  with `playthroughId` and `title`, with optional `details` and `priority`
  (`normal` by default, or `high`). Patches can also set `completed` to a
  boolean. Completion is derived from `completed_at`. Repeating completion
  keeps the original timestamp and reopening clears it.
- **Checklists** return `id`, `playthroughId`, `name` and `createdAt`. Create
  with `playthroughId` and `name`; patch only `name`. **Items** return
  `id`, `checklistId`, `name`, optional `location`, `collected` and
  `createdAt`. Create with `checklistId` and `name`, with optional
  `location`. Patch `name`, `location` or boolean `collected`. Deleting a
  checklist cascades to its items. Item listing takes the playthrough ID
  and includes items across all its checklists.

Titles and names must be nonblank. Optional text clears with blank or
`null`. Omitted patch fields stay as they are. Lists for an owned, empty
playthrough return `[]`. Objectives, checklists and items sort by
`createdAt` ascending, then ID ascending. Child writes take the same
owned-playthrough lock as Part 1, then scope the write to that playthrough.
Checklist items follow their checklist to resolve ownership. The existing
triggers maintain the playthrough timestamp. Trackers affect what the UI
shows; disabling one leaves existing content accessible.

### Automatic event days

Event days are positive PostgreSQL integers. An explicit day overrides
automation. The first automatic day is 1. For subsequent events, compare
the calendar date of the latest existing `loggedAt` with the write date
in `America/Los_Angeles`. On the same date reuse the highest existing day;
otherwise add 1 to that maximum. Like the mock, this calculation uses
the current date even if the new event supplies a backdated `loggedAt`.
The mock uses the browser's local timezone; the backend uses the fixed
project timezone so users get consistent results. The parent lock covers
the calculation and insert. If the next day exceeds the supported integer
range, map `ResourceValidationError` to `422` and accept an explicit day.
Timeline reads sort by `day DESC, loggedAt DESC, id DESC`.

## Summaries and templates

| Module | Function after `db, user_id` | Result |
|---|---|---|
| `app.summaries` | `list_playthrough_summaries()` | `list[PlaythroughSummary]`, most recently updated first |
| `app.summaries` | `get_playthrough_summary(playthrough_id)` | `PlaythroughSummary`, or the usual `ResourceNotFound` |
| `app.summaries` | `get_current_playthrough_summary()` | First summary in the same order, or `None` |

The summary includes the playthrough, game, trackers and current session
note. `recentEvents` contains up to three events in timeline order, and
`lastEvent` is the first one when present. The objective counters are
`objectivesDone` and `objectivesTotal`. Use their difference for incomplete
objectives, also available as the Python property `objectivesIncomplete`.
The JSON shape stays compatible with `ChronicleService`. Independent SQL
aggregates count objectives and select recent events, so adding events
does not change the objective totals. An account with no playthroughs
gets `[]`. Empty playthroughs return `recentEvents: []` and zero counts.
The database's trigger-maintained `updated_at` drives recency, with
ascending playthrough ID as the stable tie-breaker.

Creation uses the tracker list provided by the caller, which can be
customized from the defaults in `client/src/data/templates.ts`. With
`collections` enabled, creation writes the matching starter checklists
in the same transaction:

| Template ID | Starter checklists |
|---|---|
| `story` | Key Items |
| `survival` | Projects, Resources, Locations |
| `simulation` | Routines, Relationships, Collections |
| `scratch` | None |

The frontend definitions contain checklist names without starter items.
Editing a template or re-enabling a tracker preserves existing checklists
and does not generate new ones.

## Service integration

The methods in [`ChronicleService`](../client/src/data/service.ts) map to
these backend entry points:

| Service methods | Backend |
|---|---|
| `getSession`, `signIn`, `signOut`, `register`, `updateUser` | Existing [auth API](auth.md) |
| `listGames`, `createGame`, `deleteGame` | Matching snake_case functions in `app.games` |
| `getPlaythrough`, `createPlaythrough`, `updatePlaythrough`, `deletePlaythrough` | Matching functions in `app.playthroughs` |
| `listPlaythroughSummaries` | `app.summaries.list_playthrough_summaries` |
| `listEvents`, `createEvent`, `updateEvent`, `deleteEvent` | Matching functions in `app.events` |
| `listObjectives`, `createObjective`, `updateObjective`, `deleteObjective` | Matching functions in `app.objectives` |
| `listChecklists`, `createChecklist`, `updateChecklist`, `deleteChecklist` | Matching functions in `app.collections` |
| `listChecklistItems`, `createChecklistItem`, `updateChecklistItem`, `deleteChecklistItem` | Matching functions in `app.collections`. The list takes a playthrough ID. |
| `searchCatalog` | Keep the client-side static catalog. |
| `resetDemoData` | Mock-only. The seed is an explicit, non-resetting command. |

The service functions are callable from future resource routes. Reuse the
auth request's verified connection and transaction, resolve `user_id` from
its session, and translate resource exceptions at the HTTP boundary. The
resource API routes and frontend adapter are still pending. Timeline
filtering and progress/recap derivation can continue to use the existing
client helpers with persisted data.

## Demo seed

From `backend/`, check and migrate the intended **local** database first.
These PowerShell commands target `chronicle_dev` as an example:

```powershell
.\.venv\Scripts\python.exe -B -m app.migrate --database chronicle_dev --check
.\.venv\Scripts\python.exe -B -m app.migrate --database chronicle_dev
.\.venv\Scripts\python.exe -B -m app.seed --database chronicle_dev
```

For a compatible unversioned A2 schema, explicitly adopt it before
seeding. For a dedicated schema, pass the same `--schema NAME` to each
command. The seed verifies the endpoint and current migration state and
prompts twice for a hidden 15–128-character password. Then sign in as
`demo@chronicle.app` with that password. Expect one game and one
playthrough with three journal events, two objectives, a session note
and two checklist items.

The command creates the account and content atomically. A rerun for the
reserved demo account leaves its password and data as they are. A separate
account already using the demo email causes an error. An existing seed
account whose content was edited or deleted stays in its current state.

## Local verification

From `backend/`, run the resource suite against isolated schemas in local
`chronicle_test`. Expect successful game and playthrough round trips,
rollback tests and two-account isolation checks.

```powershell
$env:CHRONICLE_RUN_DB_TESTS = '1'
.\.venv\Scripts\python.exe -B -m unittest discover -s tests -p test_resources.py -v
.\.venv\Scripts\python.exe -B -m unittest discover -s tests -p test_children.py -v
.\.venv\Scripts\python.exe -B -m unittest discover -s tests -p test_summaries_seed.py -v
Remove-Item Env:CHRONICLE_RUN_DB_TESTS
```
