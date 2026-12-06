/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `api` (default) or `mock`. See src/data/index.ts. */
  readonly VITE_DATA_SOURCE?: 'api' | 'mock'
  /** Prefix for API requests. Defaults to `/api`. */
  readonly VITE_API_BASE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
