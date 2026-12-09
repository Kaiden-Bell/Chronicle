# Chronicle HTTP API

Resource routes live under `/api`. The API provides OpenAPI at `/openapi.json`
and Swagger UI at `/docs`. See the [auth contract](auth.md) for account and
session setup and the [resource contract](resources.md) for model fields,
validation, ownership and transaction behavior.

## Client setup

- Use relative /api URLs on the same origin as the frontend. For the Vite
  dev server, proxy /api to http://localhost:8000 without stripping the
  prefix or rewriting the browser's Origin header. Set the backend's
  `CHRONICLE_APP_ORIGIN` to http://localhost:5173 (or the actual Vite origin).
  In deployment, serve both through one HTTPS origin and configure that origin.
- Use `fetch` with `credentials: "same-origin"` and `Content-Type: application/json`
  for JSON requests. The browser manages the HttpOnly session cookie.
  It also supplies Origin on writes. Non-browser clients must send the
  configured Origin explicitly for POST, PATCH and DELETE.
- On success, parse JSON except for 204 responses, which have an empty body.
  A missing current playthrough is JSON null. Map error detail strings
  to `ServiceError` and clear account-scoped query state on sign-out, account
  switch or session expiry.

## Routes

Every path in the tables includes the /api prefix. Path IDs are UUIDs.

| Method and path | Body | Success | `ChronicleService` |
|---|---|---|---|
| `POST /api/auth/register` | { email, password, displayName } | 201 User | register |
| `POST /api/auth/sign-in` | { email, password } | 200 User | signIn |
| `POST /api/auth/sign-out` | None | 204 | signOut |
| `GET /api/auth/session` | None | 200 User or null | getSession |
| `PATCH /api/auth/profile` | { displayName? } | 200 User | updateUser |
| `POST /api/auth/password-reset` | { email } | 204 | requestPasswordReset |
| `POST /api/auth/password-reset/confirm` | { token, password } | 200 User | resetPassword |
| `GET /api/games` | None | 200 Game[] | listGames |
| `POST /api/games` | NewGame | 201 Game | createGame |
| `GET /api/games/{game_id}` | None | 200 Game | Individual read |
| `PATCH /api/games/{game_id}` | GamePatch | 200 Game | Library rename or cover edit |
| `DELETE /api/games/{game_id}` | None | 204 | deleteGame |
| `GET /api/playthroughs` | None | 200 Playthrough[] | Basic playthrough list |
| `GET /api/playthroughs/summaries` | None | 200 PlaythroughSummary[] | listPlaythroughSummaries |
| `GET /api/playthroughs/current` | None | 200 PlaythroughSummary or null | First summary, for direct current lookup |
| `GET /api/playthroughs/{playthrough_id}` | None | 200 PlaythroughDetail | getPlaythrough |
| `POST /api/playthroughs` | NewPlaythrough | 201 Playthrough | createPlaythrough |
| `PATCH /api/playthroughs/{playthrough_id}` | PlaythroughPatch | 200 Playthrough | updatePlaythrough, including trackers and notes |
| `DELETE /api/playthroughs/{playthrough_id}` | None | 204 | deletePlaythrough |

| Method and path | Body | Success | `ChronicleService` |
|---|---|---|---|
| `GET /api/playthroughs/{playthrough_id}/events` | None | 200 Event[] | listEvents |
| `POST /api/events` | NewEvent | 201 Event | createEvent |
| `GET /api/events/{event_id}` | None | 200 Event | Individual read |
| `PATCH /api/events/{event_id}` | EventPatch | 200 Event | updateEvent |
| `DELETE /api/events/{event_id}` | None | 204 | deleteEvent |
| `GET /api/playthroughs/{playthrough_id}/objectives` | None | 200 Objective[] | listObjectives |
| `POST /api/objectives` | NewObjective | 201 Objective | createObjective |
| `GET /api/objectives/{objective_id}` | None | 200 Objective | Individual read |
| `PATCH /api/objectives/{objective_id}` | ObjectivePatch | 200 Objective | updateObjective |
| `DELETE /api/objectives/{objective_id}` | None | 204 | deleteObjective |
| `GET /api/playthroughs/{playthrough_id}/checklists` | None | 200 Checklist[] | listChecklists |
| `POST /api/checklists` | NewChecklist | 201 Checklist | createChecklist |
| `GET /api/checklists/{checklist_id}` | None | 200 Checklist | Individual read |
| `PATCH /api/checklists/{checklist_id}` | ChecklistPatch | 200 Checklist | updateChecklist |
| `DELETE /api/checklists/{checklist_id}` | None | 204 | deleteChecklist |
| `GET /api/playthroughs/{playthrough_id}/checklist-items` | None | 200 ChecklistItem[] | listChecklistItems |
| `POST /api/checklist-items` | NewChecklistItem | 201 ChecklistItem | createChecklistItem |
| `GET /api/checklist-items/{item_id}` | None | 200 ChecklistItem | Individual read |
| `PATCH /api/checklist-items/{item_id}` | ChecklistItemPatch | 200 ChecklistItem | updateChecklistItem |
| `DELETE /api/checklist-items/{item_id}` | None | 204 | deleteChecklistItem |

Responses use camelCase fields, UUID strings and UTC ISO timestamps. Lists
return `[]` when empty. Optional response fields are omitted when absent.
In PATCH bodies, omitted fields retain their value. Explicit `null` clears
optional text fields and `sessionNote`. Use `trackers: []` to disable all
trackers on an existing playthrough. Tracker changes leave existing content
in place. A session note object takes text and day, and accepts the
frontend's updatedAt field. The server assigns the stored timestamp.
Templates create starter checklists only when collections is enabled at
creation. Game, playthrough and checklist deletion cascade to descendants
as described in the [schema](schema.md).

Errors use `{"detail": "message"}`. A missing or invalid session returns 401.
On writes, a missing or rejected Origin returns 403, including when the
caller is also signed out. Missing and unowned resources return the same
404. Duplicate game titles within one library return 409. Invalid input
and automatic event day overflow return 422. A 422 names the first invalid
field and the rule it broke (for example `Title: This field is required.`),
but never repeats the rejected value. An invalid or expired password reset
link returns 400. Database failures return a generic 503. The API takes owner identity from the session.

**Event editing:** Omit `loggedAt` from an event patch unless the date field
actually changed. Rebuilding an unchanged timestamp with JavaScript Date
can discard sub-millisecond precision or shift an ambiguous local time.
Automatic event days use the America/Los_Angeles calendar. Timeline order
is day, `loggedAt` and ID descending.

Keep `searchCatalog`, timeline filtering and derived progress/recap
calculations on the client. `resetDemoData` stays mock-only. Hide reset
controls in API mode; the explicit [seed command](resources.md#demo-seed)
sets up demo content without resetting anyone's data.

## Swagger walkthrough

From `backend/`, check and apply the migrations to your chosen local
development database first. If `--check` reports an unversioned A2 schema,
follow the [baseline adoption instructions](../README.MD#initialize-or-upgrade-the-schema).

```powershell
.\.venv\Scripts\python.exe -B -m app.migrate --database chronicle_dev --check
.\.venv\Scripts\python.exe -B -m app.migrate --database chronicle_dev
$env:CHRONICLE_APP_ORIGIN = 'http://localhost:8000'
.\.venv\Scripts\python.exe -B -m uvicorn app.main:app --reload
```

Open `http://localhost:8000/docs` using that exact hostname. Use **Try it out**
for the calls below. Use a fresh example email or sign in if you previously
registered it. The browser sends the session cookie on subsequent requests.

| Call | Example body or expected result |
|---|---|
| `POST /api/auth/register` | `{"email":"walkthrough@example.com","password":"demo example password","displayName":"Traveler"}` → 201. |
| `POST /api/games` | `{"title":"Field Journal"}` → 201. Save its id as GAME. |
| `POST /api/playthroughs` | `{"gameId":"GAME","name":"First journey","templateId":"survival","trackers":["journal","objectives","collections"]}` → 201. Replace GAME with the UUID and save the new id as RUN. |
| `GET /api/playthroughs/{playthrough_id}/checklists` | Use RUN. Expect Projects, Resources and Locations. Save the Projects id as LIST. |
| `POST /api/events` | `{"playthroughId":"RUN","title":"Reached camp","type":"exploration"}` → 201, day 1. Save its id as EVENT. |
| `PATCH /api/events/`{event_id}` | Use EVENT. {"details":"Camp is ready."}` → 200 and the same `loggedAt`. |
| `POST /api/objectives` | `{"playthroughId":"RUN","title":"Find shelter"}` → 201. Save its id as GOAL. |
| `PATCH /api/objectives/`{objective_id}` | Use GOAL. {"completed":true}` → 200 with completedAt. |
| `POST /api/checklist-items` | `{"checklistId":"LIST","name":"Map"}` → 201. Save its id as ITEM. |
| `PATCH /api/checklist-items/`{item_id}` | Use ITEM. {"collected":true}` → 200. |
| `PATCH /api/playthroughs/`{playthrough_id}` | Use RUN. {"sessionNote":{"text":"Follow the river","day":1}}` → 200. |
| `GET /api/playthroughs/summaries` | Expect the run first, with a recent event, a session note and objective counts 1/1. |
| `POST /api/auth/sign-out` | Expect 204. A subsequent `GET /api/games` returns 401. |

Replace each uppercase placeholder in a JSON body or path field with the
UUID from the earlier response.
