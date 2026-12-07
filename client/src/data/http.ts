import { ServiceError, SessionExpiredError, TransientError } from './service'

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'

export interface Http {
  /** Sends JSON and parses JSON. Resolves `undefined` for 204 / empty bodies. */
  request<T>(method: HttpMethod, path: string, body?: unknown): Promise<T>
}

export interface HttpOptions {
  /** Prefix for every path, e.g. `/api` (same origin, proxied by Vite in dev). */
  baseUrl: string
  /** Injected for tests; defaults to the global fetch. */
  fetch?: typeof fetch
}

const UNREACHABLE = 'Can’t reach the Chronicle server. Check your connection and try again.'
const SERVER_FAILED = 'The server had a problem. Please try again.'

/**
 * Thin fetch wrapper for the Chronicle API.
 *
 * Auth is an HttpOnly session cookie set by the server, so every request sends
 * credentials and nothing about the session is visible to JavaScript.
 *
 * Errors become:
 * - `SessionExpiredError` on 401,
 * - `ServiceError` with the server's message on other 4xx (FastAPI's
 *   `{"detail": "..."}` or its 422 validation list),
 * - `TransientError` on network failure or 5xx, which queries retry.
 */
export function createHttp({ baseUrl, fetch: fetchImpl = globalThis.fetch.bind(globalThis) }: HttpOptions): Http {
  const base = baseUrl.replace(/\/+$/, '')

  return {
    async request<T>(method: HttpMethod, path: string, body?: unknown): Promise<T> {
      let res: Response
      try {
        res = await fetchImpl(base + path, {
          method,
          credentials: 'include',
          headers: body === undefined ? { Accept: 'application/json' } : { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: body === undefined ? undefined : JSON.stringify(body),
        })
      } catch {
        throw new TransientError(UNREACHABLE)
      }

      const payload = await readJson(res)
      if (res.ok) return payload as T

      const detail = detailMessage(payload)
      if (res.status === 401) throw new SessionExpiredError(detail)
      // 502/503/504: the dev proxy (or a gateway) couldn't reach the API.
      if (res.status === 502 || res.status === 503 || res.status === 504) throw new TransientError(UNREACHABLE)
      if (res.status >= 500) throw new TransientError(SERVER_FAILED)
      if (detail) throw new ServiceError(detail)
      if (res.status === 404) throw new ServiceError('Not found.')
      throw new ServiceError('That request was not accepted. Please check it and try again.')
    },
  }
}

async function readJson(res: Response): Promise<unknown> {
  if (res.status === 204) return undefined
  const text = await res.text().catch(() => '')
  if (!text) return undefined
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** Pulls a user-facing message out of a FastAPI error body, if there is one. */
function detailMessage(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object' || !('detail' in payload)) return undefined
  const { detail } = payload as { detail: unknown }
  if (typeof detail === 'string' && detail.trim()) return detail
  // 422 from request validation: [{ loc: [...], msg: "...", type: "..." }, ...]
  if (Array.isArray(detail)) {
    const first = detail.find((d): d is { msg: string } => !!d && typeof d === 'object' && typeof d.msg === 'string')
    if (first) return first.msg
  }
  return undefined
}
