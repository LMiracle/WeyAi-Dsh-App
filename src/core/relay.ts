/**
 * The WeyAi public-access relay, phone side (protocol of WeyAi 2.x docs/fork/13 and 16): signing in to the relay with
 * the WeyAi account (PKCE through `my.<domain>/sso/start`), listing the account's computers, and how to address one.
 * The relay token goes in `X-WeyAi-Relay-Token` on every request; it never reaches the computer.
 */
import { ApiError, NetworkError } from './api/client'
import { platform } from './platform'
import { base64url, sha256, utf8 } from './sha256'

export const RELAY_DOMAIN = 'remote.weytoken.com'
export const RELAY_TOKEN_HEADER = 'X-WeyAi-Relay-Token'
export const RELAY_DEVICE_HEADER = 'X-WeyAi-Relay-Device'
/** Where the relay sends the App back after sign-in (2.x scheme; the App catches it inside its sign-in web view). */
export const APP_CALLBACK = 'weyai-mobile://auth/relay-callback'
/** The mini-program page the relay's sign-in page returns to (`wx.miniProgram.redirectTo`). */
export const MP_CALLBACK_PAGE = '/pages/auth/relay-callback'
const RELAY_ID = /^[a-z2-7]{10}$/
const TIMEOUT_MS = 20_000

/**
 * How this client reaches computers: `subdomain` = `https://<relay_id>.<domain>` (App, H5);
 * `mp` = the fixed `https://mp.<domain>` naming the computer in a header (the mini program can only call registered domains).
 */
export type RelayEntry = 'subdomain' | 'mp'

export interface RelayEnv {
  domain: string
  scheme: 'https' | 'http'
  entry: RelayEntry
  /** `app=` of the sign-in: `mobile` (custom-scheme hand-back) or `mp` (mini-program page hand-back). */
  app: 'mobile' | 'mp'
}

export const myOrigin = (env: RelayEnv): string => `${env.scheme}://my.${env.domain}`

/** The computer's `<base>` for the mobile API, and the headers every request to it needs. */
export function deviceTarget(env: RelayEnv, relayId: string, token: string): { baseUrl: string; headers: Record<string, string> } {
  if (env.entry === 'mp') return { baseUrl: `${env.scheme}://mp.${env.domain}`, headers: { [RELAY_TOKEN_HEADER]: token, [RELAY_DEVICE_HEADER]: relayId } }
  return { baseUrl: `${env.scheme}://${relayId}.${env.domain}`, headers: { [RELAY_TOKEN_HEADER]: token } }
}

/** The relay id when a page runs on a computer's relay host (H5 opened at `https://<relay_id>.<domain>/m/`). */
export function relayIdOfHost(hostname: string, domain: string): string | null {
  const suffix = `.${domain}`
  if (!hostname.endsWith(suffix)) return null
  const label = hostname.slice(0, -suffix.length)
  return RELAY_ID.test(label) ? label : null
}

/**
 * The relay id in a computer's public-access QR code (「设置 → 手机访问 → 公网访问」): the computer's public address
 * `http(s)://<relay_id>.<domain>[:port][/…]`. As in WeyAi 2.x it carries no secret: the phone must be signed in to the
 * same WeyAi account as the computer, and any path or query is ignored. `null` when it is not one for `env`.
 */
export function parseDeviceLink(raw: string, env: Pick<RelayEnv, 'domain' | 'scheme'>): string | null {
  const match = /^(https?):\/\/([^/?#\s@]+)(?:[/?#]\S*)?$/i.exec(raw.trim())
  if (match === null || match[1].toLowerCase() !== env.scheme) return null
  return relayIdOfHost(match[2].toLowerCase().replace(/:\d+$/, ''), env.domain.toLowerCase())
}

const SCANNED_KEY = 'weyai.relay.scanned'

/** Remember the computer a scan asked for while the phone signs in first; connected when the sign-in returns. */
export function rememberScannedComputer(relayId: string): void {
  platform().storage.set(SCANNED_KEY, JSON.stringify({ relayId, createdAt: platform().now() }))
}

/** The computer a scan asked for before signing in, once (same lifetime as a pending sign-in); `null` when none. */
export function takeScannedComputer(): string | null {
  const raw = platform().storage.get(SCANNED_KEY)
  platform().storage.remove(SCANNED_KEY)
  if (raw === null) return null
  try {
    const value = JSON.parse(raw) as { relayId?: unknown; createdAt?: unknown }
    if (typeof value.relayId !== 'string' || !RELAY_ID.test(value.relayId) || typeof value.createdAt !== 'number') return null
    return platform().now() - value.createdAt > PENDING_TTL_MS ? null : value.relayId
  } catch {
    return null
  }
}

// ── sign-in ──

export interface PendingSignIn { verifier: string; state: string; createdAt: number }
const PENDING_KEY = 'weyai.relay.pending'
const ACCOUNT_KEY = 'weyai.relay.account'
const PENDING_TTL_MS = 15 * 60_000

async function randomToken(bytes: number): Promise<string> {
  return base64url(await platform().randomBytes(bytes))
}

/** Start a sign-in: remembers the PKCE verifier and returns the page to open. */
export async function beginSignIn(env: RelayEnv, options: { switchAccount?: boolean } = {}): Promise<string> {
  const verifier = await randomToken(32)
  const state = await randomToken(18)
  const pending: PendingSignIn = { verifier, state, createdAt: platform().now() }
  platform().storage.set(PENDING_KEY, JSON.stringify(pending))
  const challenge = base64url(sha256(utf8(verifier)))
  return `${myOrigin(env)}/sso/start?app=${env.app}&app_challenge=${challenge}&app_state=${encodeURIComponent(state)}${options.switchAccount ? '&prompt=select' : ''}`
}

export type SignInResult =
  | { ok: true; account: RelayAccount }
  | { ok: false; reason: 'cancelled' | 'remote_disabled' | 'expired' | 'failed'; message?: string }

/** The query of the hand-back (`?code&app_state` or `?error&app_state`), from a URL or a page's options. */
export function callbackParams(source: string | Record<string, unknown>): Record<string, string> {
  if (typeof source !== 'string') {
    return Object.fromEntries(Object.entries(source).filter(([, value]) => typeof value === 'string').map(([key, value]) => [key, decodeURIComponent(value as string)]))
  }
  const query = source.includes('?') ? source.slice(source.indexOf('?') + 1).split('#')[0] : ''
  const params: Record<string, string> = {}
  for (const pair of query.split('&')) {
    if (pair === '') continue
    const at = pair.indexOf('=')
    const key = decodeURIComponent(at === -1 ? pair : pair.slice(0, at))
    params[key] = decodeURIComponent(at === -1 ? '' : pair.slice(at + 1).replace(/\+/g, ' '))
  }
  return params
}

/** Finish a sign-in with the hand-back parameters: checks the state and redeems the code. */
export async function completeSignIn(env: RelayEnv, params: Record<string, string>): Promise<SignInResult> {
  const raw = platform().storage.get(PENDING_KEY)
  platform().storage.remove(PENDING_KEY)
  let pending: PendingSignIn | null = null
  try { pending = raw === null ? null : JSON.parse(raw) as PendingSignIn } catch { pending = null }
  if (pending === null || params.app_state !== pending.state || platform().now() - pending.createdAt > PENDING_TTL_MS) return { ok: false, reason: 'expired' }
  if (params.error !== undefined) {
    if (params.error === 'remote_disabled') return { ok: false, reason: 'remote_disabled' }
    return { ok: false, reason: params.error === 'access_denied' ? 'cancelled' : 'failed', message: params.error }
  }
  if (!params.code) return { ok: false, reason: 'failed' }
  try {
    const answer = await relayCall<{ token?: unknown; expires_at?: unknown }>(env, 'POST', '/v1/mobile/token', null, { code: params.code, code_verifier: pending.verifier })
    if (typeof answer.token !== 'string') return { ok: false, reason: 'failed' }
    const account: RelayAccount = { token: answer.token, expiresAt: typeof answer.expires_at === 'number' ? answer.expires_at : 0, displayName: null }
    saveRelayAccount(account)
    return { ok: true, account }
  } catch (error) {
    return { ok: false, reason: 'failed', message: error instanceof Error ? error.message : String(error) }
  }
}

// ── the account and its computers ──

export interface RelayAccount { token: string; expiresAt: number; displayName: string | null }

export function relayAccount(): RelayAccount | null {
  const raw = platform().storage.get(ACCOUNT_KEY)
  if (raw === null) return null
  try {
    const parsed = JSON.parse(raw) as RelayAccount
    return typeof parsed.token === 'string' ? parsed : null
  } catch {
    return null
  }
}

export function saveRelayAccount(account: RelayAccount): void {
  platform().storage.set(ACCOUNT_KEY, JSON.stringify(account))
}

export function forgetRelayAccount(): void {
  platform().storage.remove(ACCOUNT_KEY)
}

export async function signOutRelay(env: RelayEnv): Promise<void> {
  const account = relayAccount()
  forgetRelayAccount()
  if (account === null) return
  try {
    await relayCall(env, 'POST', '/v1/mobile/logout', account.token)
  } catch {
    // Signed out here anyway; the relay token expires by itself.
  }
}

export interface RelayComputer {
  relayId: string
  name: string
  platform: string
  online: boolean
  lastSeenAt: number
  /** Speaks the WeyAi 3.x mobile API (registered as `weyai3-<os>`); 2.x computers need the 2.x app. */
  supported: boolean
}

/** The account's computers, online first, then by last seen. A 401 forgets the account. */
export async function listComputers(env: RelayEnv): Promise<{ computers: RelayComputer[]; displayName: string | null }> {
  const account = relayAccount()
  if (account === null) throw new ApiError(401, 'UNAUTHENTICATED', 'Not signed in')
  let answer: { devices?: unknown; account?: unknown }
  try {
    answer = await relayCall(env, 'GET', '/v1/devices', account.token)
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) forgetRelayAccount()
    throw error
  }
  const list = Array.isArray(answer.devices) ? answer.devices : []
  const computers = list.flatMap(item => {
    const record = typeof item === 'object' && item !== null ? item as Record<string, unknown> : {}
    if (typeof record.relay_id !== 'string') return []
    const os = typeof record.platform === 'string' ? record.platform : ''
    return [{
      relayId: record.relay_id,
      name: typeof record.name === 'string' && record.name !== '' ? record.name : record.relay_id,
      platform: os,
      online: record.online === true,
      lastSeenAt: typeof record.last_seen_at === 'number' ? record.last_seen_at : 0,
      supported: os.startsWith('weyai3-'),
    }]
  }).sort((a, b) => Number(b.online) - Number(a.online) || b.lastSeenAt - a.lastSeenAt)
  const who = typeof answer.account === 'object' && answer.account !== null ? (answer.account as { display_name?: unknown }).display_name : null
  const displayName = typeof who === 'string' ? who : null
  if (displayName !== account.displayName) saveRelayAccount({ ...account, displayName })
  return { computers, displayName }
}

/** One JSON call to `my.<domain>`. Relay errors are `{ code, message }`. */
async function relayCall<T>(env: RelayEnv, method: 'GET' | 'POST', path: string, token: string | null, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json' }
  if (token !== null) headers[RELAY_TOKEN_HEADER] = token
  if (body !== undefined) headers['content-type'] = 'application/json'
  let response
  try {
    response = await platform().http({ url: `${myOrigin(env)}${path}`, method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }), timeoutMs: TIMEOUT_MS })
  } catch (error) {
    throw new NetworkError(error instanceof Error ? error.message : String(error))
  }
  let parsed: Record<string, unknown> = {}
  try { parsed = JSON.parse(response.body) as Record<string, unknown> } catch { /* not JSON */ }
  if (response.status < 200 || response.status >= 300) {
    throw new ApiError(response.status, typeof parsed.code === 'string' ? parsed.code : `http_${response.status}`, typeof parsed.message === 'string' ? parsed.message : `HTTP ${response.status}`)
  }
  return parsed as T
}
