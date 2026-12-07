#!/bin/sh
# Container entry point: apply pending migrations, then start the API.
set -eu

# On Render the public URL is the browser origin that writes must come from.
if [ -z "${CHRONICLE_APP_ORIGIN:-}" ] && [ -n "${RENDER_EXTERNAL_URL:-}" ]; then
    CHRONICLE_APP_ORIGIN="$RENDER_EXTERNAL_URL"
    export CHRONICLE_APP_ORIGIN
fi

python -m app.migrate --database "$CHRONICLE_DB_NAME"
exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}"
