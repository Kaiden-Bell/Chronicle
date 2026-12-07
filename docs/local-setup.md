# Local development setup

Run these commands from the repository root unless a section says otherwise.

## Running the backend

Use Python 3.13 and a running PostgreSQL 17 instance.

The commands below are for PowerShell. On Linux or macOS, use `.venv/bin/python` wherever they say `.\.venv\Scripts\python.exe`, `cp` for `Copy-Item`, and `export NAME=value` for `$env:NAME = 'value'`.

### Set up PostgreSQL

If you already have access to the Chronicle databases locally or on a shared
instance, skip this step and use the connection settings provided to you.

For a fresh local installation, connect to the default database as the
PostgreSQL administrator. Use the administrator password you chose during
installation. If `psql` is unavailable in PowerShell, open **SQL Shell (psql)**
from the Windows Start menu and connect to `localhost` on port `5432`
with `postgres` as both the database and username.

```powershell
psql -h localhost -p 5432 -U postgres -d postgres
```

At the `psql` prompt, run these commands one at a time. When `\password`
prompts you, enter and confirm a new password for `chronicle_app`. This
keeps the password out of your command history.

```sql
CREATE ROLE chronicle_app LOGIN;
\password chronicle_app
CREATE DATABASE chronicle_dev OWNER chronicle_app;
CREATE DATABASE chronicle_test OWNER chronicle_app;
\q
```

### Configure and start the API

From the repository root in PowerShell:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
if (-not (Test-Path -LiteralPath .env)) {
    Copy-Item -LiteralPath .env.example -Destination .env
}
```

Open `backend/.env` in VS Code and replace the example password with the
password for `chronicle_app`. For a shared instance, use the host, port, and
credentials provided to you. Environment variables with the same names override
the file. In VS Code, you can select `backend/.venv/Scripts/python.exe` as the
Python interpreter. The commands below use that interpreter directly.

Start the API from `backend/`:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

In a second PowerShell terminal, check both endpoints:

```powershell
curl.exe -i http://127.0.0.1:8000/health
curl.exe -i http://127.0.0.1:8000/health/db
```

`/health` checks the API process. `/health/db` also opens a connection, verifies
the database endpoint, runs `SELECT 1`, and closes the connection. Each returns HTTP 200 with
`{"status":"ok"}` when healthy. A database configuration or connection failure
returns HTTP 503 with `{"detail":"Database unavailable."}`. If that happens,
check that PostgreSQL is running and that the local connection settings match
the host, port, role, and database you use in `psql`.

### Initialize or upgrade the schema

Run from `backend/`. Use the explicit database name each time. The CLI
verifies and prints the connected server address, port, database and schema
before applying changes. Set `CHRONICLE_DB_HOST` and `CHRONICLE_DB_PORT` for
the intended direct local or remote TCP endpoint. Unset libpq's `PGHOSTADDR`
and `PGSERVICE` when running migrations.

```powershell
.\.venv\Scripts\python.exe -m app.migrate --database chronicle_test --check
.\.venv\Scripts\python.exe -m app.migrate --database chronicle_test
.\.venv\Scripts\python.exe -m app.migrate --database chronicle_dev --check
.\.venv\Scripts\python.exe -m app.migrate --database chronicle_dev
```

`--check` reports the current state and pending versions without writing.
The database and target schema must already exist. The schema defaults to
`public`, which is what the app uses with the local setup above. For an isolated
schema, pass `--schema NAME` and configure any application connection to use
that same schema. Keep the target schema dedicated to Chronicle.

The apply command starts an empty schema at version 1 using `backend/schema.sql`,
then runs pending numbered files in `backend/migrations/`. At this stage,
success reports `Current schema version: 3.` and `No pending migrations.`
Rerunning makes no changes once up to date. All work runs in one transaction,
so a failed upgrade preserves the prior schema and data. Applied migration
files are immutable. Add a new numbered file for each change. The runner owns
the transaction boundaries, so migration files omit `BEGIN`, `COMMIT` and
`ROLLBACK` statements.

If the check reports a compatible unversioned A2 baseline, back up any
valuable data and adopt it explicitly before continuing. For example:

```powershell
.\.venv\Scripts\python.exe -m app.migrate --database chronicle_dev --adopt-baseline
```

Adoption checks the existing layout, records A2 as applied and runs pending
upgrades with the existing rows in place. A partial, conflicting or modified
schema stops the command. Review that layout before applying changes or
adopting a baseline. Coordinate with your partner before upgrading a shared
instance.

The tables and an ER diagram are described in [`docs/schema.md`](schema.md).

### Test authentication locally

After applying migration 003 to your local development database, start the
API from `backend/`. With the default `CHRONICLE_APP_ORIGIN`, open Swagger at
`http://localhost:8000/docs`.

```powershell
$env:CHRONICLE_APP_ORIGIN = 'http://localhost:8000'
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

In Swagger, register with a fresh email, a display name and a password of at
least 15 characters. Expect `201` and the public user. Use session lookup to
verify the cookie, update the display name with the profile endpoint, then
sign out and verify that session lookup returns `null`. Use sign-in to check
that the same account still works. Swagger sends the cookie automatically
when opened at the configured origin.

See the [authentication API contract](auth.md) for endpoint payloads,
cookie settings and frontend proxy instructions. The opt-in suite below tests
authentication in isolated schemas inside local `chronicle_test`.

The [resource API guide](api.md) maps the HTTP routes to
`ChronicleService` and includes a complete Swagger walkthrough.

### Run the tests

Run the unit tests from `backend/`:

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

With local PostgreSQL running and the configured role allowed to connect to
`chronicle_test`, opt in to the live database tests:

```powershell
$env:CHRONICLE_RUN_DB_TESTS = '1'
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
Remove-Item Env:CHRONICLE_RUN_DB_TESTS
```

The live tests use a loopback connection and verify that PostgreSQL reports
`chronicle_test` before creating fixtures. The schema tests create their own
temporary schemas and remove only those schemas on cleanup. They can run
before initializing `public` and leave its tables untouched. The role needs
permission to create schemas in `chronicle_test`, which it has if it owns the
database as in the setup above.

## Running the frontend

Requires Node 20+.

```bash
cd client
npm install
npm run dev        # http://localhost:5173
```

By default the client talks to the backend: start the API first (see above) with `CHRONICLE_APP_ORIGIN=http://localhost:5173` in `backend/.env`, then open exactly `http://localhost:5173`. The dev server forwards `/api/*` to `http://127.0.0.1:8000`, so the session cookie works without any CORS setup. Accounts need a password of at least 15 characters. To get the demo account, run the [demo seed](resources.md#demo-seed) against `chronicle_dev` and sign in as **demo@chronicle.app** with the password you chose.

To work on the UI without a backend, use the mock data layer, which keeps everything in the browser's localStorage:

```bash
VITE_DATA_SOURCE=mock npm run dev
```

In mock mode, sign in with the demo account **demo@chronicle.app** (any password) to see sample data, or create a new account to start empty. To change the proxy target or make mock mode stick, copy `client/.env.example` to `client/.env.local`.

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Type-check (`tsc -b`) and production build to `client/dist` |
| `npm run lint` | oxlint |
| `npm test` | Vitest unit tests (data layer) |

