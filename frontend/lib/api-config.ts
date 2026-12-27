/**
 * Central backend URL configuration for the whole frontend.
 *
 * Resolution order:
 *  1. `NEXT_PUBLIC_API_BASE_URL` (preferred) or legacy `NEXT_PUBLIC_API_URL`.
 *  2. Local development: when the page is served from localhost/127.0.0.1 the
 *     API is assumed to run on the same hostname at port 8000. Using the same
 *     hostname keeps the `SameSite=Lax` session cookie working.
 *  3. Deployed production: the deployed backend.
 *
 * Every HTTP request and WebSocket connection must obtain its base URL here —
 * never hardcode a backend address in a component.
 */

/** Deployed production backend (authoritative). */
export const PRODUCTION_API_BASE = 'https://talim-ai-c3ji.vercel.app'

/** True when an explicit backend URL is configured via env. */
export const HAS_CONFIGURED_API_BASE = Boolean(
  process.env.NEXT_PUBLIC_API_BASE_URL ?? process.env.NEXT_PUBLIC_API_URL,
)

/** Normalise a base URL: trim whitespace and trailing slashes. */
function normalise(url: string): string {
  return url.trim().replace(/\/+$/, '')
}

const CONFIGURED = normalise(
  process.env.NEXT_PUBLIC_API_BASE_URL ?? process.env.NEXT_PUBLIC_API_URL ?? '',
)

function isLocalHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1'
}

export function apiBase(): string {
  if (CONFIGURED) return CONFIGURED
  if (typeof window !== 'undefined' && window.location?.hostname) {
    const host = window.location.hostname
    if (isLocalHost(host)) return `http://${host}:8000`
    // Deployed frontend without an explicit env var → use the deployed backend.
    return PRODUCTION_API_BASE
  }
  // Server-side render fallback.
  return PRODUCTION_API_BASE
}

/** WebSocket base derived from the HTTP base (`https` → `wss`, `http` → `ws`). */
export function wsBase(): string {
  return apiBase().replace(/^http/i, 'ws')
}

/** Build an absolute API URL for a path (e.g. `/api/plan`). */
export function apiUrl(path: string): string {
  const suffix = path.startsWith('/') ? path : `/${path}`
  return `${apiBase()}${suffix}`
}
