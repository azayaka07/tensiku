import { Capacitor } from '@capacitor/core'
import { SecureStorage } from '@aparajita/capacitor-secure-storage'

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')
const API_ROOT = `${API_BASE || 'http://localhost:3000'}/api/v1`

export interface TokenPair {
  accessToken: string
  refreshToken?: string
}

export class ApiError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

async function fetchApi(url: string, options: RequestInit): Promise<Response> {
  try {
    return await fetch(url, options)
  } catch (error) {
    if (error instanceof TypeError) {
      throw new ApiError(
        'Server TensiKu belum dapat dijangkau. Pastikan backend berjalan dan alamat API benar.',
        0,
      )
    }
    throw error
  }
}

let tokens: TokenPair | null = null
let refreshInFlight: Promise<boolean> | null = null
let secureStorageReady: Promise<void> | null = null
let rememberSession = false

function isTokenPair(value: unknown): value is TokenPair {
  return typeof value === 'object' && value !== null &&
    'accessToken' in value && typeof value.accessToken === 'string' &&
    'refreshToken' in value && typeof value.refreshToken === 'string'
}

function isAccessToken(value: unknown): value is { accessToken: string } {
  return typeof value === 'object' && value !== null &&
    'accessToken' in value && typeof value.accessToken === 'string'
}

async function responseBody(response: Response): Promise<unknown> {
  if (response.status === 204) return undefined
  const contentType = response.headers.get('content-type') ?? ''
  if (contentType.includes('application/json')) return response.json()
  const text = await response.text()
  return text ? { message: text } : undefined
}

function prepareSecureStorage(): Promise<void> {
  if (!secureStorageReady) {
    secureStorageReady = SecureStorage.setKeyPrefix('tensiku')
  }
  return secureStorageReady
}

export async function restoreTokens(): Promise<TokenPair | null> {
  if (!Capacitor.isNativePlatform()) {
    const response = await fetchApi(`${API_ROOT}/auth/web/refresh`, {
      method: 'POST',
      credentials: 'include',
    })
    if (response.status === 401) {
      tokens = null
      rememberSession = false
      return null
    }
    const body: unknown = await responseBody(response)
    if (!response.ok) throw new ApiError(messageFromBody(body), response.status)
    if (!isAccessToken(body)) {
      throw new Error('Respons pemulihan sesi tidak lengkap. Silakan masuk kembali.')
    }
    tokens = { accessToken: body.accessToken }
    return tokens
  }

  await prepareSecureStorage()
  const stored = await SecureStorage.get('session')
  tokens = isTokenPair(stored) ? stored : null
  if (!tokens && stored !== null) await SecureStorage.remove('session')
  rememberSession = Boolean(tokens)
  return tokens
}

export function getTokens(): TokenPair | null {
  return tokens
}

export async function saveTokens(
  value: TokenPair | null,
  remember = rememberSession,
): Promise<void> {
  if (!value) {
    if (Capacitor.isNativePlatform()) {
      await prepareSecureStorage()
      await SecureStorage.remove('session')
    } else {
      const response = await fetchApi(`${API_ROOT}/auth/web/logout`, {
        method: 'POST',
        credentials: 'include',
      })
      const body = await responseBody(response)
      if (!response.ok) throw new ApiError(messageFromBody(body), response.status)
    }
    tokens = null
    rememberSession = false
    return
  }

  if (Capacitor.isNativePlatform()) {
    if (!value.refreshToken) {
      throw new Error('Respons masuk tidak menyertakan sesi aman.')
    }
    try {
      await prepareSecureStorage()
      if (remember) {
        await SecureStorage.set('session', {
          accessToken: value.accessToken,
          refreshToken: value.refreshToken,
        })
      } else {
        await SecureStorage.remove('session')
      }
    } catch (error) {
      tokens = null
      rememberSession = false
      throw error
    }
  }
  tokens = value
  rememberSession = remember
}

function messageFromBody(body: unknown): string {
  if (typeof body === 'object' && body !== null && 'message' in body) {
    const message = body.message
    if (typeof message === 'string') return message
    if (Array.isArray(message)) return message.filter((item): item is string => typeof item === 'string').join(', ')
  }
  return 'Terjadi kendala. Silakan coba lagi.'
}

async function refreshTokens(): Promise<boolean> {
  if (!tokens) return false
  const native = Capacitor.isNativePlatform()
  if (native && !tokens.refreshToken) return false
  if (!refreshInFlight) {
    const currentRefreshToken = tokens.refreshToken
    refreshInFlight = (async () => {
      const response = native
        ? await fetchApi(`${API_ROOT}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken: currentRefreshToken }),
        })
        : await fetchApi(`${API_ROOT}/auth/web/refresh`, {
          method: 'POST',
          credentials: 'include',
        })
      if (!response.ok) return false
      const body: unknown = await responseBody(response)
      if (native) {
        if (!isTokenPair(body)) return false
        await saveTokens(body)
      } else {
        if (!isAccessToken(body)) return false
        await saveTokens({ accessToken: body.accessToken })
      }
      return true
    })()
      .finally(() => {
        refreshInFlight = null
      })
  }
  const refreshed = await refreshInFlight
  if (!refreshed) await saveTokens(null)
  return refreshed
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const perform = (accessToken?: string) => {
    const headers = new Headers(options.headers)
    if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
    if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`)
    return fetchApi(`${API_ROOT}${path}`, { ...options, headers })
  }

  let response = await perform(tokens?.accessToken)
  if (response.status === 401 && tokens && !path.startsWith('/auth/')) {
    if (await refreshTokens() && tokens) response = await perform(tokens.accessToken)
    else throw new ApiError('Sesi berakhir. Silakan masuk kembali.', 401)
  }

  const body: unknown = await responseBody(response)
  if (!response.ok) throw new ApiError(messageFromBody(body), response.status)
  return body as T
}

export function apiUrl(path: string): string {
  return `${API_ROOT}${path}`
}
