import { createApiService } from './apiService'
import { createHttp } from './http'
import { createMockService } from './mockService'
import type { ChronicleService } from './service'

/**
 * The one place the app chooses its backend, set by `VITE_DATA_SOURCE`:
 * - `api` (default): the Chronicle REST API at `VITE_API_BASE` (default `/api`).
 * - `mock`: everything in this browser's localStorage, no server needed.
 */
export const dataSource: 'api' | 'mock' = import.meta.env.VITE_DATA_SOURCE === 'mock' ? 'mock' : 'api'

export const service: ChronicleService =
  dataSource === 'mock'
    ? createMockService(window.localStorage)
    : createApiService(createHttp({ baseUrl: import.meta.env.VITE_API_BASE || '/api' }))

export { DEMO_EMAIL } from './mockService'
export { ServiceError, SessionExpiredError, TransientError } from './service'
export type * from './service'
