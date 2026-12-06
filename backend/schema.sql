-- Chronicle database schema. Create the tables with `python -m app.migrate`.
--
-- One table per thing, and each fact is stored once. Ownership follows the
-- foreign keys: a user owns games, a game owns its playthroughs, and a
-- playthrough owns everything logged in it. See docs/schema.md for the ER
-- diagram and design notes.
--
-- Fixed value lists use CHECK constraints rather than enum types so they are
-- easy to change later. Text checks use `~ '\S'` (has a non-whitespace
-- character), so blank or whitespace-only values are rejected; a NULL passes a
-- CHECK, so optional columns accept NULL but not ''.

CREATE TABLE users (
    id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    email         text        NOT NULL UNIQUE
                              CHECK (email = lower(email) AND email ~ '^\S+@\S+\.\S+$'),
    password_hash text        NOT NULL,
    display_name  text        NOT NULL CHECK (display_name ~ '\S'),
    created_at    timestamptz NOT NULL DEFAULT now()
);

-- A game in a user's personal library.
CREATE TABLE games (
    id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title      text        NOT NULL CHECK (title ~ '\S'),
    cover_url  text        CHECK (cover_url ~ '\S'),
    created_at timestamptz NOT NULL DEFAULT now()
);

-- "Elden Ring" and "elden ring" are the same game in one library.
CREATE UNIQUE INDEX games_user_id_title_key ON games (user_id, lower(title));

-- One distinct run of a game (a named save). Its owner is the game's owner.
CREATE TABLE playthroughs (
    id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    game_id     uuid        NOT NULL REFERENCES games (id) ON DELETE CASCADE,
    name        text        NOT NULL CHECK (name ~ '\S'),
    character   text        CHECK (character ~ '\S'),
    -- A short description of the run, e.g. "Strength/faith build".
    notes       text        CHECK (notes ~ '\S'),
    template_id text        NOT NULL
                            CHECK (template_id IN ('story', 'survival', 'simulation', 'scratch')),
    created_at  timestamptz NOT NULL DEFAULT now(),
    -- Should change whenever anything inside the playthrough changes (A5).
    updated_at  timestamptz NOT NULL DEFAULT now()
);

-- Which trackers are switched on for a playthrough (Fig 8). One row per tracker.
CREATE TABLE playthrough_trackers (
    playthrough_id uuid NOT NULL REFERENCES playthroughs (id) ON DELETE CASCADE,
    tracker        text NOT NULL
                        CHECK (tracker IN ('journal', 'objectives', 'collections', 'milestones')),
    PRIMARY KEY (playthrough_id, tracker)
);

-- Notes left at the end of a session. The newest one is "Your Last Note" (Fig 13).
CREATE TABLE session_notes (
    id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    playthrough_id uuid        NOT NULL REFERENCES playthroughs (id) ON DELETE CASCADE,
    text           text        NOT NULL CHECK (text ~ '\S'),
    -- The playthrough day the note was written on.
    day            integer     NOT NULL CHECK (day >= 1),
    created_at     timestamptz NOT NULL DEFAULT now()
);

-- A logged moment on the journey timeline (Figs 5, 9, 10).
CREATE TABLE journal_events (
    id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    playthrough_id uuid        NOT NULL REFERENCES playthroughs (id) ON DELETE CASCADE,
    title          text        NOT NULL CHECK (title ~ '\S'),
    details        text        CHECK (details ~ '\S'),
    type           text        NOT NULL
                               CHECK (type IN ('combat', 'story', 'exploration', 'item', 'objective', 'milestone')),
    importance     text        NOT NULL DEFAULT 'normal'
                               CHECK (importance IN ('low', 'normal', 'high')),
    -- Playthrough day number ("Day 42").
    day            integer     NOT NULL CHECK (day >= 1),
    -- When the event happened ("Logged On"); editable, unlike created_at.
    logged_at      timestamptz NOT NULL DEFAULT now(),
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE objectives (
    id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    playthrough_id uuid        NOT NULL REFERENCES playthroughs (id) ON DELETE CASCADE,
    title          text        NOT NULL CHECK (title ~ '\S'),
    details        text        CHECK (details ~ '\S'),
    priority       text        NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'high')),
    -- NULL while open; an objective is completed exactly when this is set.
    completed_at   timestamptz,
    created_at     timestamptz NOT NULL DEFAULT now()
);

-- A per-playthrough checklist such as "Spirit Ashes" (Fig 12).
CREATE TABLE checklists (
    id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    playthrough_id uuid        NOT NULL REFERENCES playthroughs (id) ON DELETE CASCADE,
    name           text        NOT NULL CHECK (name ~ '\S'),
    created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE checklist_items (
    id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    checklist_id uuid        NOT NULL REFERENCES checklists (id) ON DELETE CASCADE,
    name         text        NOT NULL CHECK (name ~ '\S'),
    location     text        CHECK (location ~ '\S'),
    collected    boolean     NOT NULL DEFAULT false,
    created_at   timestamptz NOT NULL DEFAULT now()
);
