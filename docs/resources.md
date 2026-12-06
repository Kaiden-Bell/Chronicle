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

## Local verification

From `backend/`, run the resource suite against isolated schemas in local
`chronicle_test`. Expect successful game and playthrough round trips,
rollback tests and two-account isolation checks.

```powershell
$env:CHRONICLE_RUN_DB_TESTS = '1'
.\.venv\Scripts\python.exe -B -m unittest discover -s tests -p test_resources.py -v
Remove-Item Env:CHRONICLE_RUN_DB_TESTS
```

Part 1 supplies callable database operations. Resource routes, the frontend
adapter, summaries and template starter content are later integration work.
