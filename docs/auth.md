# Authentication API

Serve the frontend and `/api` from the same browser origin. Set
`CHRONICLE_APP_ORIGIN` to the exact browser origin, including any non-default
port and without a trailing slash. Environment variables override
`backend/.env`.

- **Local Swagger.** The default origin is `http://localhost:8000`. Open
  `http://localhost:8000/docs` and use that hostname consistently.
- **Future Vite integration.** Set the backend origin to
  `http://localhost:5173`. Proxy `/api` to `http://localhost:8000`, preserving
  the request's `Origin` header. Call relative URLs such as
  `fetch('/api/auth/session', { credentials: 'same-origin' })`. The browser
  handles the cookie. The frontend does not need to read or store the token.
- **Deployment.** Set the public HTTPS origin and route `/api` to FastAPI.
  The `chronicle_session` cookie is host-only, `HttpOnly`, `SameSite=Lax`,
  scoped to `/api` and marked `Secure` when the configured origin is HTTPS.
  HTTP origins are allowed for loopback development.

Send JSON with `Content-Type: application/json` where a body is listed.
For writes, the browser must send the configured `Origin`; non-browser
clients must set it explicitly. The API rejects missing, duplicate or
different origins with `403`. Keep auth responses out of browser caches.

| Method and path | Request body | Success |
|---|---|---|
| `POST /api/auth/register` | `{ email, password, displayName }` | `201` with a `User`, and sets a session cookie. |
| `POST /api/auth/sign-in` | `{ email, password }` | `200` with a `User`, and sets a fresh session cookie. |
| `POST /api/auth/sign-out` | None | `204` with an empty body. Revokes any presented session and clears the cookie. |
| `GET /api/auth/session` | None | `200` with a `User`, or JSON `null` when the session is absent, invalid, expired or revoked. |
| `PATCH /api/auth/profile` | `{ displayName }` or `{}` | `200` with the signed-in `User`. An empty object leaves the profile as is. |

`User` is `{ id, email, displayName, createdAt }`. The ID is a UUID string
and `createdAt` is a UTC ISO timestamp. Email is trimmed and lowercased.
Registration accepts passwords of 15–128 characters and does not trim them.
Display names are trimmed and accept up to 100 characters.

Errors use JSON `{ "detail": "message" }`. Duplicate registration returns
`409`. Unknown email and wrong password both return `401` with
`Invalid email or password.` A profile write without a valid session
returns `401`. Invalid input returns `422`; rejected input is not echoed.
A database outage returns `503`.

Sessions expire seven days after creation. Registration and sign-in replace
the session presented by that browser, while sessions on other browsers
remain usable. For future protected routes use
`user: AuthenticatedUser` from `app.auth`. The dependency checks the session
and enforces the origin on writes. Resource queries must still use
`user.id` to enforce ownership.

The prototype leaves password recovery, production rate limiting and
automatic expired-session cleanup for later work. The frontend adapter still
needs to map errors to `ServiceError` and clear account-scoped query data when
the session ends or the user switches accounts.

For the API and migration runner, set `CHRONICLE_DB_HOST` and
`CHRONICLE_DB_PORT` to a direct PostgreSQL TCP endpoint. Unset
`PGHOSTADDR` and `PGSERVICE`. Connections are rejected if PostgreSQL
reports an address, port or database that differs from the expected target.
For a public deployment, serve the site over HTTPS, keep the backend behind
the same-origin entry point, and configure the hosting edge to limit
requests to registration and sign-in. Exclude authentication bodies and
cookie headers from request logs. Treat email as a login identifier because
registration does not verify email ownership.
