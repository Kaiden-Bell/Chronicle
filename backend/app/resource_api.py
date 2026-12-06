"""HTTP routes for Chronicle's persisted resources."""
from uuid import UUID

from fastapi import APIRouter, Depends

from . import collections, events, games, objectives, playthroughs, summaries
from .auth import AuthDB, AuthenticatedUser, RequestError, prevent_caching

router = APIRouter(
    prefix="/api",
    dependencies=[Depends(prevent_caching)],
    responses={
        401: {"model": RequestError, "description": "Sign-in required."},
        403: {"model": RequestError, "description": "Request origin not allowed."},
        404: {"model": RequestError, "description": "Resource not found."},
        422: {"model": RequestError, "description": "Invalid request."},
        503: {"model": RequestError, "description": "Database unavailable."},
    },
)
TITLE_CONFLICT = {409: {"model": RequestError, "description": "Game title already in this library."}}


@router.get("/games", tags=["Games"], response_model_exclude_none=True)
def list_games(user: AuthenticatedUser, db: AuthDB) -> list[games.Game]:
    return games.list_games(db, user.id)


@router.get("/games/{game_id}", tags=["Games"], response_model_exclude_none=True)
def get_game(game_id: UUID, user: AuthenticatedUser, db: AuthDB) -> games.Game:
    return games.get_game(db, user.id, game_id)


@router.post("/games", tags=["Games"], response_model_exclude_none=True, status_code=201, responses=TITLE_CONFLICT)
def create_game(body: games.NewGame, user: AuthenticatedUser, db: AuthDB) -> games.Game:
    return games.create_game(db, user.id, body)


@router.patch("/games/{game_id}", tags=["Games"], response_model_exclude_none=True, responses=TITLE_CONFLICT)
def update_game(game_id: UUID, body: games.GamePatch, user: AuthenticatedUser, db: AuthDB) -> games.Game:
    return games.update_game(db, user.id, game_id, body)


@router.delete("/games/{game_id}", tags=["Games"], status_code=204)
def delete_game(game_id: UUID, user: AuthenticatedUser, db: AuthDB) -> None:
    games.delete_game(db, user.id, game_id)


@router.get("/playthroughs", tags=["Playthroughs"], response_model_exclude_none=True)
def list_playthroughs(user: AuthenticatedUser, db: AuthDB) -> list[playthroughs.Playthrough]:
    return playthroughs.list_playthroughs(db, user.id)


@router.get("/playthroughs/summaries", tags=["Playthroughs"], response_model_exclude_none=True)
def list_playthrough_summaries(user: AuthenticatedUser, db: AuthDB) -> list[summaries.PlaythroughSummary]:
    return summaries.list_playthrough_summaries(db, user.id)


@router.get("/playthroughs/current", tags=["Playthroughs"], response_model_exclude_none=True)
def get_current_playthrough_summary(user: AuthenticatedUser, db: AuthDB) -> summaries.PlaythroughSummary | None:
    return summaries.get_current_playthrough_summary(db, user.id)


@router.get("/playthroughs/{playthrough_id}", tags=["Playthroughs"], response_model_exclude_none=True)
def get_playthrough(playthrough_id: UUID, user: AuthenticatedUser, db: AuthDB) -> playthroughs.PlaythroughDetail:
    return playthroughs.get_playthrough(db, user.id, playthrough_id)


@router.post("/playthroughs", tags=["Playthroughs"], response_model_exclude_none=True, status_code=201)
def create_playthrough(body: playthroughs.NewPlaythrough, user: AuthenticatedUser, db: AuthDB) -> playthroughs.Playthrough:
    return playthroughs.create_playthrough(db, user.id, body)


@router.patch("/playthroughs/{playthrough_id}", tags=["Playthroughs"], response_model_exclude_none=True)
def update_playthrough(playthrough_id: UUID, body: playthroughs.PlaythroughPatch, user: AuthenticatedUser, db: AuthDB) -> playthroughs.Playthrough:
    return playthroughs.update_playthrough(db, user.id, playthrough_id, body)


@router.delete("/playthroughs/{playthrough_id}", tags=["Playthroughs"], status_code=204)
def delete_playthrough(playthrough_id: UUID, user: AuthenticatedUser, db: AuthDB) -> None:
    playthroughs.delete_playthrough(db, user.id, playthrough_id)


@router.get("/playthroughs/{playthrough_id}/events", tags=["Journal"], response_model_exclude_none=True)
def list_events(playthrough_id: UUID, user: AuthenticatedUser, db: AuthDB) -> list[events.Event]:
    return events.list_events(db, user.id, playthrough_id)


@router.get("/events/{event_id}", tags=["Journal"], response_model_exclude_none=True)
def get_event(event_id: UUID, user: AuthenticatedUser, db: AuthDB) -> events.Event:
    return events.get_event(db, user.id, event_id)


@router.post("/events", tags=["Journal"], response_model_exclude_none=True, status_code=201)
def create_event(body: events.NewEvent, user: AuthenticatedUser, db: AuthDB) -> events.Event:
    return events.create_event(db, user.id, body)


@router.patch("/events/{event_id}", tags=["Journal"], response_model_exclude_none=True)
def update_event(event_id: UUID, body: events.EventPatch, user: AuthenticatedUser, db: AuthDB) -> events.Event:
    return events.update_event(db, user.id, event_id, body)


@router.delete("/events/{event_id}", tags=["Journal"], status_code=204)
def delete_event(event_id: UUID, user: AuthenticatedUser, db: AuthDB) -> None:
    events.delete_event(db, user.id, event_id)


@router.get("/playthroughs/{playthrough_id}/objectives", tags=["Objectives"], response_model_exclude_none=True)
def list_objectives(playthrough_id: UUID, user: AuthenticatedUser, db: AuthDB) -> list[objectives.Objective]:
    return objectives.list_objectives(db, user.id, playthrough_id)


@router.get("/objectives/{objective_id}", tags=["Objectives"], response_model_exclude_none=True)
def get_objective(objective_id: UUID, user: AuthenticatedUser, db: AuthDB) -> objectives.Objective:
    return objectives.get_objective(db, user.id, objective_id)


@router.post("/objectives", tags=["Objectives"], response_model_exclude_none=True, status_code=201)
def create_objective(body: objectives.NewObjective, user: AuthenticatedUser, db: AuthDB) -> objectives.Objective:
    return objectives.create_objective(db, user.id, body)


@router.patch("/objectives/{objective_id}", tags=["Objectives"], response_model_exclude_none=True)
def update_objective(objective_id: UUID, body: objectives.ObjectivePatch, user: AuthenticatedUser, db: AuthDB) -> objectives.Objective:
    return objectives.update_objective(db, user.id, objective_id, body)


@router.delete("/objectives/{objective_id}", tags=["Objectives"], status_code=204)
def delete_objective(objective_id: UUID, user: AuthenticatedUser, db: AuthDB) -> None:
    objectives.delete_objective(db, user.id, objective_id)


@router.get("/playthroughs/{playthrough_id}/checklists", tags=["Collections"], response_model_exclude_none=True)
def list_checklists(playthrough_id: UUID, user: AuthenticatedUser, db: AuthDB) -> list[collections.Checklist]:
    return collections.list_checklists(db, user.id, playthrough_id)


@router.get("/checklists/{checklist_id}", tags=["Collections"], response_model_exclude_none=True)
def get_checklist(checklist_id: UUID, user: AuthenticatedUser, db: AuthDB) -> collections.Checklist:
    return collections.get_checklist(db, user.id, checklist_id)


@router.post("/checklists", tags=["Collections"], response_model_exclude_none=True, status_code=201)
def create_checklist(body: collections.NewChecklist, user: AuthenticatedUser, db: AuthDB) -> collections.Checklist:
    return collections.create_checklist(db, user.id, body)


@router.patch("/checklists/{checklist_id}", tags=["Collections"], response_model_exclude_none=True)
def update_checklist(checklist_id: UUID, body: collections.ChecklistPatch, user: AuthenticatedUser, db: AuthDB) -> collections.Checklist:
    return collections.update_checklist(db, user.id, checklist_id, body)


@router.delete("/checklists/{checklist_id}", tags=["Collections"], status_code=204)
def delete_checklist(checklist_id: UUID, user: AuthenticatedUser, db: AuthDB) -> None:
    collections.delete_checklist(db, user.id, checklist_id)


@router.get("/playthroughs/{playthrough_id}/checklist-items", tags=["Collections"], response_model_exclude_none=True)
def list_checklist_items(playthrough_id: UUID, user: AuthenticatedUser, db: AuthDB) -> list[collections.ChecklistItem]:
    return collections.list_checklist_items(db, user.id, playthrough_id)


@router.get("/checklist-items/{item_id}", tags=["Collections"], response_model_exclude_none=True)
def get_checklist_item(item_id: UUID, user: AuthenticatedUser, db: AuthDB) -> collections.ChecklistItem:
    return collections.get_checklist_item(db, user.id, item_id)


@router.post("/checklist-items", tags=["Collections"], response_model_exclude_none=True, status_code=201)
def create_checklist_item(body: collections.NewChecklistItem, user: AuthenticatedUser, db: AuthDB) -> collections.ChecklistItem:
    return collections.create_checklist_item(db, user.id, body)


@router.patch("/checklist-items/{item_id}", tags=["Collections"], response_model_exclude_none=True)
def update_checklist_item(item_id: UUID, body: collections.ChecklistItemPatch, user: AuthenticatedUser, db: AuthDB) -> collections.ChecklistItem:
    return collections.update_checklist_item(db, user.id, item_id, body)


@router.delete("/checklist-items/{item_id}", tags=["Collections"], status_code=204)
def delete_checklist_item(item_id: UUID, user: AuthenticatedUser, db: AuthDB) -> None:
    collections.delete_checklist_item(db, user.id, item_id)
