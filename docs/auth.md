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
| `POST /api/auth/password-reset` | `{ email }` | `204` with an empty body, whether or not an account uses the email. |
| `POST /api/auth/password-reset/confirm` | `{ token, password }` | `200` with a `User`, and sets a fresh session cookie. |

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

## Password reset

`POST /api/auth/password-reset` normalizes the email the same way
registration does (an invalid email returns `422`). If an account uses the
email, it stores the SHA-256 digest of a new random token that expires after
one hour and deletes the account's older reset tokens. Either way, the
response is the same `204`, so the route can't be used to discover
registered emails.

**Delivery.** Chronicle does not send email yet. The reset link
`{CHRONICLE_APP_ORIGIN}/reset-password?token=…` is written to the server log
at WARNING level by the `chronicle.auth` logger. Locally it appears in the
uvicorn output. On Render it appears in the service's Logs tab. Anyone who
can read the logs can reset any account, so treat them as sensitive. Real
delivery (SMTP or an email API) is future work.

`POST /api/auth/password-reset/confirm` accepts the token and a new password
that follows the registration rules (15–128 characters, not trimmed). On
success it replaces the password hash, deletes all of the account's reset
tokens and **all of its sessions on every browser**, then signs this browser
in with a fresh session. A missing, malformed, used or expired token returns
`400` with `This reset link is invalid or has expired. Request a new one.`.
It is deliberately not `401`, which the client treats as a signed-out
session. A rejected password returns `422` and leaves the token usable.

The frontend screens are `/forgot-password` and `/reset-password`. The reset
page keeps the token in memory and removes it from the address bar.

The prototype leaves production rate limiting and automatic expired-session
and reset-token cleanup for later work.

For the API and migration runner, set `CHRONICLE_DB_HOST` and
`CHRONICLE_DB_PORT` to a direct PostgreSQL TCP endpoint. Unset
`PGHOSTADDR` and `PGSERVICE`. Connections are rejected if PostgreSQL
reports an address, port or database that differs from the expected target.
For a public deployment, serve the site over HTTPS, keep the backend behind
the same-origin entry point, and configure the hosting edge to limit
requests to registration and sign-in. Exclude authentication bodies and
cookie headers from request logs. Treat email as a login identifier because
registration does not verify email ownership.
