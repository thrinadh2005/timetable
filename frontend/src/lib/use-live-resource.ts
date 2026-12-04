'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { backendError, backendFetch, readAuthSession } from './backend-client'

export type ResourceState<T> = {
  data: T | null
  error: string | null
  loading: boolean
  offline: boolean
  stale: boolean
  updatedAt: Date | null
  retry: () => void
}

const STALE_AFTER_MS = 60_000
const REFRESH_AFTER_MS = 30_000
const SWR_CACHE_TTL_MS = 20_000

type CacheEntry = { data: unknown; storedAt: number }
const clientResourceCache = new Map<string, CacheEntry>()
const inflightRequests = new Map<string, Promise<unknown>>()

if (typeof window !== 'undefined') {
  window.addEventListener('gmritdu:auth-change', () => {
    clientResourceCache.clear()
    inflightRequests.clear()
  })
  window.addEventListener('gmritdu:data-change', () => {
    clientResourceCache.clear()
  })
}

function getCacheKey(endpoint: string) {
  const uid = readAuthSession()?.user?.userId || 'ANON'
  return `${uid}::${endpoint}`
}

async function fetchWithCoalescing(endpoint: string, key: string): Promise<unknown> {
  const existing = inflightRequests.get(key)
  if (existing) {
    return existing
  }

  const requestPromise = (async () => {
    const response = await backendFetch(endpoint, {
      headers: { accept: 'application/json' },
    })
    const body = (await response.json().catch(() => null)) as
      | { error?: string; message?: string }
      | unknown
      | null
    if (!response.ok) {
      throw new Error(backendError(body, response.status))
    }
    clientResourceCache.set(key, { data: body, storedAt: Date.now() })
    return body
  })().finally(() => {
    inflightRequests.delete(key)
  })

  inflightRequests.set(key, requestPromise)
  return requestPromise
}

export function useLiveResource<T>(endpoint: string | null): ResourceState<T> {
  const initialCached = endpoint ? clientResourceCache.get(getCacheKey(endpoint)) : undefined
  const [data, setData] = useState<T | null>(() => (initialCached ? (initialCached.data as T) : null))
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(!initialCached && Boolean(endpoint))
  const [offline, setOffline] = useState(false)
  const [stale, setStale] = useState(false)
  const [updatedAt, setUpdatedAt] = useState<Date | null>(() =>
    initialCached ? new Date(initialCached.storedAt) : null,
  )
  const [attempt, setAttempt] = useState(0)
  const controller = useRef<AbortController | null>(null)
  const dataRef = useRef<T | null>(initialCached ? (initialCached.data as T) : null)
  const updatedAtRef = useRef<Date | null>(initialCached ? new Date(initialCached.storedAt) : null)

  useEffect(() => {
    if (!endpoint) {
      dataRef.current = null
      updatedAtRef.current = null
      setData(null)
      setUpdatedAt(null)
      setStale(false)
      setLoading(false)
      return
    }
    const cached = clientResourceCache.get(getCacheKey(endpoint))
    if (cached && Date.now() - cached.storedAt < SWR_CACHE_TTL_MS) {
      dataRef.current = cached.data as T
      const dt = new Date(cached.storedAt)
      updatedAtRef.current = dt
      setData(cached.data as T)
      setUpdatedAt(dt)
      setLoading(false)
      setStale(false)
    } else {
      dataRef.current = null
      updatedAtRef.current = null
      setData(null)
      setUpdatedAt(null)
      setStale(false)
      setLoading(true)
    }
  }, [endpoint])

  const load = useCallback(async (forceFresh = false) => {
    if (!endpoint) {
      setData(null)
      setError(null)
      setLoading(false)
      return
    }
    const key = getCacheKey(endpoint)
    controller.current?.abort()
    const next = new AbortController()
    controller.current = next
    if (!dataRef.current) setLoading(true)
    try {
      if (forceFresh) {
        inflightRequests.delete(key)
      }
      const body = (await fetchWithCoalescing(endpoint, key)) as T
      if (next.signal.aborted) return
      dataRef.current = body
      setData(body)
      setError(null)
      setOffline(false)
      setStale(false)
      const receivedAt = new Date()
      updatedAtRef.current = receivedAt
      setUpdatedAt(receivedAt)
    } catch (reason) {
      if (next.signal.aborted) return
      setError(reason instanceof Error ? reason.message : 'Unable to load data')
      setOffline(typeof navigator !== 'undefined' && !navigator.onLine)
      setStale(Boolean(dataRef.current))
    } finally {
      if (!next.signal.aborted) setLoading(false)
    }
  }, [endpoint])

  useEffect(() => {
    void load(false)
    if (!endpoint) return
    const refresh = window.setInterval(() => void load(true), REFRESH_AFTER_MS)
    const staleCheck = window.setInterval(() => {
      if (updatedAtRef.current) {
        setStale(Date.now() - updatedAtRef.current.getTime() > STALE_AFTER_MS)
      }
    }, 5_000)
    const online = () => {
      setOffline(false)
      void load(true)
    }
    const offlineListener = () => setOffline(true)
    const visible = () => {
      if (document.visibilityState === 'visible') void load(false)
    }
    window.addEventListener('online', online)
    window.addEventListener('offline', offlineListener)
    document.addEventListener('visibilitychange', visible)
    const invalidate = () => void load(true)
    window.addEventListener('gmritdu:data-change', invalidate)
    return () => {
      controller.current?.abort()
      window.clearInterval(refresh)
      window.clearInterval(staleCheck)
      window.removeEventListener('online', online)
      window.removeEventListener('offline', offlineListener)
      document.removeEventListener('visibilitychange', visible)
      window.removeEventListener('gmritdu:data-change', invalidate)
    }
  }, [attempt, endpoint, load])

  return {
    data,
    error,
    loading,
    offline,
    stale,
    updatedAt,
    retry: () => {
      if (endpoint) clientResourceCache.delete(getCacheKey(endpoint))
      setAttempt((value) => value + 1)
    },
  }
}

export async function mutateAcademicEndpoint(
  endpoint: string,
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  data?: Record<string, unknown>,
) {
  const response = await backendFetch(endpoint, {
    method,
    headers: {
      'content-type': 'application/json',
      'x-idempotency-key': crypto.randomUUID(),
    },
    body: data && method !== 'DELETE' ? JSON.stringify(data) : undefined,
    signal: AbortSignal.timeout(15_000),
  })
  const body = (await response.json().catch(() => null)) as {
    error?: string
    message?: string
    reference?: string
  } | null
  if (!response.ok) {
    const detail = backendError(body, response.status)
    throw new Error(response.status === 409 ? `Booking collision: ${detail}` : detail)
  }
  clientResourceCache.clear()
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('gmritdu:data-change'))
  }
  return body
}
