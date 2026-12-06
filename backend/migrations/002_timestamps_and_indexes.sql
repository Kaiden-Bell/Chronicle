-- Keep write timestamps independent of the transaction start time.
CREATE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    NEW.updated_at := greatest(clock_timestamp(), OLD.updated_at + interval '1 microsecond');
    RETURN NEW;
END;
$$;

CREATE TRIGGER playthroughs_set_updated_at
BEFORE UPDATE ON playthroughs
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER journal_events_set_updated_at
BEFORE UPDATE ON journal_events
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE FUNCTION touch_parent_playthrough() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    previous_parent uuid;
    current_parent uuid;
BEGIN
    IF TG_TABLE_NAME = 'checklist_items' THEN
        IF TG_OP <> 'INSERT' THEN
            previous_parent := OLD.checklist_id;
        END IF;
        IF TG_OP <> 'DELETE' THEN
            current_parent := NEW.checklist_id;
        END IF;

        -- During a checklist cascade, the checklist itself touches the playthrough.
        EXECUTE format(
            'UPDATE %1$I.playthroughs SET updated_at = clock_timestamp()
             WHERE id IN (
                 SELECT playthrough_id FROM %1$I.checklists WHERE id IN ($1, $2)
             )', TG_TABLE_SCHEMA
        ) USING previous_parent, current_parent;
    ELSE
        IF TG_OP <> 'INSERT' THEN
            previous_parent := OLD.playthrough_id;
        END IF;
        IF TG_OP <> 'DELETE' THEN
            current_parent := NEW.playthrough_id;
        END IF;

        -- This updates zero rows when the playthrough is itself being deleted.
        EXECUTE format(
            'UPDATE %I.playthroughs SET updated_at = clock_timestamp() WHERE id IN ($1, $2)',
            TG_TABLE_SCHEMA
        ) USING previous_parent, current_parent;
    END IF;

    RETURN NULL;
END;
$$;

CREATE TRIGGER journal_events_touch_playthrough
AFTER INSERT OR UPDATE OR DELETE ON journal_events
FOR EACH ROW EXECUTE FUNCTION touch_parent_playthrough();

CREATE TRIGGER objectives_touch_playthrough
AFTER INSERT OR UPDATE OR DELETE ON objectives
FOR EACH ROW EXECUTE FUNCTION touch_parent_playthrough();

CREATE TRIGGER playthrough_trackers_touch_playthrough
AFTER INSERT OR UPDATE OR DELETE ON playthrough_trackers
FOR EACH ROW EXECUTE FUNCTION touch_parent_playthrough();

CREATE TRIGGER session_notes_touch_playthrough
AFTER INSERT OR UPDATE OR DELETE ON session_notes
FOR EACH ROW EXECUTE FUNCTION touch_parent_playthrough();

CREATE TRIGGER checklists_touch_playthrough
AFTER INSERT OR UPDATE OR DELETE ON checklists
FOR EACH ROW EXECUTE FUNCTION touch_parent_playthrough();

CREATE TRIGGER checklist_items_touch_playthrough
AFTER INSERT OR UPDATE OR DELETE ON checklist_items
FOR EACH ROW EXECUTE FUNCTION touch_parent_playthrough();

CREATE INDEX playthroughs_game_id_idx ON playthroughs (game_id);
CREATE INDEX journal_events_timeline_idx ON journal_events (playthrough_id, day DESC, logged_at DESC, id DESC);
CREATE INDEX objectives_playthrough_created_idx ON objectives (playthrough_id, created_at);
CREATE INDEX session_notes_playthrough_created_idx ON session_notes (playthrough_id, created_at DESC);
CREATE INDEX checklists_playthrough_created_idx ON checklists (playthrough_id, created_at);
CREATE INDEX checklist_items_checklist_created_idx ON checklist_items (checklist_id, created_at);
