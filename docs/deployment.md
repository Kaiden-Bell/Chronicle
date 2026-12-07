# Deployment

The root `Dockerfile` builds one image that serves both the API (`/api`) and
the built client from the same origin, which the session cookie and Origin
check require. FastAPI serves `client/dist` when `CHRONICLE_STATIC_DIR` is set,
and falls back to `index.html` for client routes such as `/p/<id>/journal`.
On start, `backend/start.sh` applies pending migrations, then runs uvicorn on
`$PORT`.

### Render

`render.yaml` is a Render Blueprint for a free PostgreSQL 17 database and a
free Docker web service. In the Render dashboard choose **New → Blueprint**,
pick this repository and apply it. Render passes the database credentials to
the service, and `CHRONICLE_APP_ORIGIN` defaults to the service's
`https://….onrender.com` URL. Set it explicitly if you add a custom domain.
`/health/db` is the health check.

On the free plan the service sleeps when idle (the first request after that
takes about a minute) and the free database expires after 30 days. The demo
seed only targets local databases, so register an account on the deployed site.

### Run the image locally

With PostgreSQL on this machine (use `--network host` so the API's database
address check sees the real server address):

```bash
docker build -t chronicle .
docker run --rm --network host -e PORT=8000 \
  -e CHRONICLE_APP_ORIGIN=http://localhost:8000 \
  -e CHRONICLE_DB_HOST=localhost -e CHRONICLE_DB_NAME=chronicle_dev \
  -e CHRONICLE_DB_USER=chronicle_app -e CHRONICLE_DB_PASSWORD=… chronicle
```

Then open `http://localhost:8000`.

