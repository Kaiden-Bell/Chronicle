import { createMockService } from './mockService'
import type { ChronicleService } from './service'

/**
 * The one place the app chooses its backend.
 *
 * To move to a real backend, implement `ChronicleService` (e.g. `apiService.ts`
 * using fetch, or a Supabase adapter) and export it here instead.
 */
export const service: ChronicleService = createMockService(window.localStorage)

export { ServiceError } from './service'
export type * from './service'
