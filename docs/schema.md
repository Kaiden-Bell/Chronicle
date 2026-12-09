# Chronicle database schema

[`backend/schema.sql`](../backend/schema.sql) is the original A2 baseline.
From `backend/`, use `python -m app.migrate --database chronicle_dev --check`
to inspect an existing database. Omit `--check` to initialize an empty schema
or apply pending numbered SQL upgrades. If the check reports a compatible
unversioned A2 installation, use `--adopt-baseline` to preserve its rows and
apply the upgrades. See the [README](../README.MD) for setup and test commands.

The guiding rule: **each table does one thing, and each fact is stored in one place.** Anything that can be worked out from stored data is computed when it's read, not stored as a second copy.

## ER diagram

```mermaid
erDiagram
    users ||--o{ games : "owns"
    games ||--o{ playthroughs : "played in"
    playthroughs ||--o{ playthrough_trackers : "switches on"
    playthroughs ||--o{ session_notes : "leaves"
    playthroughs ||--o{ journal_events : "logs"
    playthroughs ||--o{ objectives : "tracks"
    playthroughs ||--o{ checklists : "has"
    checklists ||--o{ checklist_items : "contains"

    users {
        uuid id PK
        text email UK "lowercase, valid format"
        text password_hash
        text display_name
        timestamptz created_at
    }
    games {
        uuid id PK
        uuid user_id FK
        text title "unique per user, ignoring case"
        text cover_url "nullable"
        timestamptz created_at
    }
    playthroughs {
        uuid id PK
        uuid game_id FK
        text name
        text character "nullable"
        text notes "nullable, describes the run"
        text template_id "story | survival | simulation | scratch"
        timestamptz created_at
        timestamptz updated_at
    }
    playthrough_trackers {
        uuid playthrough_id PK, FK
        text tracker PK "journal | objectives | collections | milestones"
    }
    session_notes {
        uuid id PK
        uuid playthrough_id FK
        text text
        int day ">= 1"
        timestamptz created_at
    }
    journal_events {
        uuid id PK
        uuid playthrough_id FK
        text title
        text details "nullable"
        text type "combat | story | exploration | item | objective | milestone"
        text importance "low | normal | high"
        int day ">= 1"
        timestamptz logged_at
        timestamptz created_at
        timestamptz updated_at
    }
    objectives {
        uuid id PK
        uuid playthrough_id FK
        text title
        text details "nullable"
        text priority "normal | high"
        timestamptz completed_at "NULL while open"
        timestamptz created_at
    }
    checklists {
        uuid id PK
        uuid playthrough_id FK
        text name
        timestamptz created_at
    }
    checklist_items {
        uuid id PK
        uuid checklist_id FK
        text name
        text location "nullable"
        boolean collected
        timestamptz created_at
    }
```

## What each table is for

| Table | Purpose |
|---|---|
| `users` | An account. |
| `games` | A game in one user's library. This is the only table with a `user_id`. |
| `playthroughs` | One run of a game: its name, character, description (`notes`) and tracking template. |
| `playthrough_trackers` | Which trackers are switched on for a playthrough, one row each. |
| `session_notes` | Notes left at the end of a session. The newest one is "Your Last Note" on the Recap screen. |
| `journal_events` | Moments logged on the journey timeline. |
| `objectives` | Goals in a playthrough, open or completed. |
| `checklists` | Named collections in a playthrough, such as "Spirit Ashes". |
| `checklist_items` | The entries in a checklist. |

## Design notes

- **Ownership follows the foreign keys.** A user owns games, a game owns its playthroughs, and a playthrough owns everything logged in it. Only `games` stores `user_id`. To find who owns a playthrough or anything under it, join up to `games`. Per-user access checks (A4) work this way.
- **Deletes cascade** down the same chain: user → games → playthroughs → trackers, session notes, events, objectives and checklists → checklist items.
- **An objective is completed when `completed_at` is set.** There is no separate `completed` flag, because it would just repeat whether `completed_at` is NULL.
- **Session notes are kept, not overwritten.** Saving a note adds a row. The Recap screen shows the newest one (`ORDER BY created_at DESC LIMIT 1`), and older notes stay available as history.
- **Fixed value lists are `text` with CHECK constraints**, not Postgres enum types. A CHECK is changed with one `ALTER TABLE`, while enum values are hard to remove or rename. If per-user custom event categories (A18) happen, `journal_events.type` can become a foreign key to a lookup table.
- **Text fields reject blank values.** Required names and titles must contain a non-whitespace character. Optional text is NULL when absent, never `''`.
- **Derived values are not stored:** progress percentages, the current day number, and objective counts are computed by queries (A8, A13).
- **IDs are UUIDs** from `gen_random_uuid()`. **Timestamps are `timestamptz`** and default to `now()`.

## Mapping to the frontend model

The frontend types in `client/src/types/domain.ts` stay the same. The real
`ChronicleService` (A6) will build them from these tables:

| Frontend field | Comes from |
|---|---|
| `Playthrough.userId` | `games.user_id`, through `playthroughs.game_id` |
| `Playthrough.trackers` | `playthrough_trackers` rows, e.g. `array_agg(tracker)` |
| `Playthrough.sessionNote` | the newest `session_notes` row (`updatedAt` = its `created_at`) |
| `Objective.completed` | `completed_at IS NOT NULL` |

Core resource write behavior is implemented in the [database service contract](resources.md):
- **Saving the trackers** replaces that playthrough's `playthrough_trackers` rows in one transaction. Require at least one tracker on creation and allow an empty list when updating an existing playthrough, matching the two frontend forms.
- **Saving a session note** inserts a new row.
- **Clearing the note** (`sessionNote: null`) clears all session notes for that playthrough so that the card stays empty.

## Version 2

- **Timestamps (A5).** Updating a playthrough bumps its `updated_at`. Adding, editing or deleting an event, objective, tracker, session note, checklist or checklist item also bumps the owning playthrough. Event edits bump the event's own `updated_at`. The trigger leaves `created_at` and `logged_at` alone. A checklist deletion touches the playthrough once its items cascade away.
- **Indexes (A10).** The upgrade adds `playthroughs(game_id)`, a timeline index on `(playthrough_id, day DESC, logged_at DESC, id DESC)`, and parent plus creation-time indexes on objectives, session notes, checklists and checklist items. The baseline already indexes tracker parents and enforces unique game titles per user.
- **Migration records.** `schema_migrations` stores applied versions and a fingerprint of the PostgreSQL catalog layout after each version. The runner compares unversioned schemas with the committed A2 layout reference before adoption. These checks use PostgreSQL 17 catalog definitions and assume a dedicated Chronicle schema. Adopt A2 only with `--adopt-baseline`, then add future changes as new SQL files.

## Version 3

Migration 003 adds `auth_sessions`. Each row stores a SHA-256 digest of a
random session token, its user ID, and creation and expiration timestamps.
The browser holds the raw token in a cookie. Logout and session rotation
revoke the old token by deleting its row. Deleting a user cascades to their
sessions. `users.password_hash` stores the encoded Argon2id hash for accounts
registered through the API. See the [authentication contract](auth.md).

## Version 4

Migration 004 adds `password_reset_tokens`, with the same shape as
`auth_sessions`: a SHA-256 digest of a random token, the user ID, and
creation and expiration timestamps. Tokens last one hour. Requesting a new
link deletes the user's older ones, and a successful reset deletes them all.
Deleting a user cascades to their reset tokens.

## Not yet covered

- **A17:** characters. `playthroughs.character` stays plain text. A `characters` table and an `event_characters` join table can be added without changing the tables above.
