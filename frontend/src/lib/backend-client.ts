'use client'

export type BackendRole =
  | 'SUPER_ADMIN'
  | 'DEAN'
  | 'DEPT_ADMIN'
  | 'COORDINATOR'
  | 'TEACHING_STAFF'
  | 'NON_TEACHING_STAFF'
  | 'STUDENT'

export type BackendUser = {
  userId: string
  pnr: string | null
  rollNumber?: string | null
  fullName: string
  email: string
  role: BackendRole
  departmentId: string | null
  sectionId: string | null
  /** School-wide governance scope for an executive DEAN (e.g. 'SOAC', 'SOAE'). */
  schoolId?: string | null
  status: string
}

export type AuthSession = {
  token: string
  user: BackendUser
}

declare const __API_BASE_URL__: string | undefined

const SESSION_KEY = 'gmritdu-auth-session'
const API_URL_STORAGE_KEY = 'gmritdu-api-base-url'
const DEFAULT_APK_BACKEND_URL = 'https://gmritdu-timetable.onrender.com'
export const API_BASE_URL = String(
  (typeof __API_BASE_URL__ !== 'undefined' ? __API_BASE_URL__ : '') || ''
).trim().replace(/\/+$/, '')

export function isNativeMobileWrapper(): boolean {
  if (typeof window === 'undefined') return false
  const win = window as any
  if (win.Capacitor?.isNativePlatform?.()) return true
  if (window.location.protocol === 'capacitor:' || window.location.protocol === 'file:') return true
  return (
    !API_BASE_URL &&
    window.location.hostname === 'localhost' &&
    !window.location.port
  )
}

export function getActiveApiBaseUrl(): string {
  if (typeof window !== 'undefined') {
    const override = String(window.localStorage.getItem(API_URL_STORAGE_KEY) || '').trim().replace(/\/+$/, '')
    if (override) return override
  }
  if (API_BASE_URL) return API_BASE_URL
  if (isNativeMobileWrapper()) return DEFAULT_APK_BACKEND_URL
  return ''
}

export function setStoredApiBaseUrl(url: string) {
  if (typeof window === 'undefined') return
  const clean = String(url || '').trim().replace(/\/+$/, '')
  if (clean) window.localStorage.setItem(API_URL_STORAGE_KEY, clean)
  else window.localStorage.removeItem(API_URL_STORAGE_KEY)
}

export function resolveApiUrl(input: string): string {
  if (!input || /^https?:\/\//i.test(input)) return input
  const base = getActiveApiBaseUrl()
  if (!base) return input
  const path = input.startsWith('/') ? input : `/${input}`
  return `${base}${path}`
}
const BACKEND_ROLES: BackendRole[] = [
  'SUPER_ADMIN',
  'DEAN',
  'DEPT_ADMIN',
  'COORDINATOR',
  'TEACHING_STAFF',
  'NON_TEACHING_STAFF',
  'STUDENT',
]

export function readAuthSession(): AuthSession | null {
  if (typeof window === 'undefined') return null
  try {
    const store = isNativeMobileWrapper() ? window.localStorage : window.sessionStorage
    const value = store.getItem(SESSION_KEY) || window.sessionStorage.getItem(SESSION_KEY)
    if (!value) return null
    const parsed = JSON.parse(value) as Partial<AuthSession>
    if (
      typeof parsed.token !== 'string' ||
      !parsed.token ||
      !parsed.user ||
      typeof parsed.user.userId !== 'string' ||
      !BACKEND_ROLES.includes(parsed.user.role as BackendRole)
    ) {
      return null
    }
    return parsed as AuthSession
  } catch {
    return null
  }
}

export function saveAuthSession(session: AuthSession) {
  const serialized = JSON.stringify(session)
  window.sessionStorage.setItem(SESSION_KEY, serialized)
  if (isNativeMobileWrapper()) {
    window.localStorage.setItem(SESSION_KEY, serialized)
  }
  window.dispatchEvent(new Event('gmritdu:auth-change'))
}

export function clearAuthSession() {
  window.sessionStorage.removeItem(SESSION_KEY)
  window.localStorage.removeItem(SESSION_KEY)
  window.dispatchEvent(new Event('gmritdu:auth-change'))
}

let refreshPromise: Promise<AuthSession | null> | null = null

async function attemptTokenRefresh(): Promise<AuthSession | null> {
  if (refreshPromise) return refreshPromise
  refreshPromise = (async () => {
    try {
      const resp = await fetch(resolveApiUrl('/api/v1/auth/refresh'), {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: { accept: 'application/json' },
      })
      if (!resp.ok) return null
      const json = (await resp.json()) as { data?: { token?: string; user?: BackendUser }; token?: string; user?: BackendUser }
      const token = json.data?.token || json.token
      const user = json.data?.user || json.user
      if (!token || !user) return null
      const nextSession: AuthSession = { token, user }
      saveAuthSession(nextSession)
      return nextSession
    } catch {
      return null
    } finally {
      refreshPromise = null
    }
  })()
  return refreshPromise
}

export async function backendFetch(
  input: string,
  init: RequestInit = {},
  options: { authenticated?: boolean } = { authenticated: true },
) {
  const headers = new Headers(init.headers)
  headers.set('accept', 'application/json')
  if (init.body && !headers.has('content-type') && !(init.body instanceof FormData)) {
    headers.set('content-type', 'application/json')
  }
  if (options.authenticated !== false) {
    const token = readAuthSession()?.token
    if (token) headers.set('authorization', `Bearer ${token}`)
  }
  const targetUrl = resolveApiUrl(input)
  let response = await fetch(targetUrl, {
    ...init,
    headers,
    credentials: 'include',
    cache: 'no-store',
  })

  if (
    options.authenticated !== false &&
    response.status === 401 &&
    !input.includes('/api/v1/auth/refresh') &&
    !input.includes('/api/v1/auth/login')
  ) {
    const refreshed = await attemptTokenRefresh()
    if (refreshed?.token) {
      const retryHeaders = new Headers(headers)
      retryHeaders.set('authorization', `Bearer ${refreshed.token}`)
      response = await fetch(targetUrl, {
        ...init,
        headers: retryHeaders,
        credentials: 'include',
        cache: 'no-store',
      })
    } else {
      clearAuthSession()
    }
  } else if (options.authenticated !== false && response.status === 401) {
    clearAuthSession()
  }

  return response
}

export function backendError(body: unknown, status: number) {
  if (body && typeof body === 'object') {
    const value = body as { message?: unknown; error?: unknown }
    if (typeof value.message === 'string') return value.message
    if (typeof value.error === 'string') return value.error
  }
  return `Request failed with ${status}`
}
