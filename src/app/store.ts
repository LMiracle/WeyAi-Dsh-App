/**
 * App-wide state: the active computer, its API client, the `/events` link and the session list.
 * Pages read `store` (reactive) and subscribe to frames with {@link onEvent}.
 */

import { reactive } from 'vue'
import { ApiError, MobileApi } from '@/core/api/client'
import { applyToList } from '@/core/chat'
import { currentConnection, removeConnection, updateHost, useConnection, type Connection } from '@/core/connections'
import { Realtime, type RealtimeState } from '@/core/realtime'
import type { ServerEvent, SessionSummary } from '@/core/api/types'
import { deviceTarget, forgetRelayAccount, relayAccount } from '@/core/relay'
import { canSignIn, relayEnv } from './relayEnv'

type Listener = (event: ServerEvent) => void
type ResyncListener = () => void

export const store = reactive({
  connection: null as Connection | null,
  link: 'closed' as RealtimeState,
  sessions: [] as SessionSummary[],
  sessionsNext: null as string | null,
  sessionsLoaded: false,
  /** The conversation open in the chat page (highlighted in the web edition's list). */
  activeSessionId: null as string | null,
})

let api: MobileApi | null = null
let realtime: Realtime | null = null
const listeners = new Set<Listener>()
const resyncListeners = new Set<ResyncListener>()

export function currentApi(): MobileApi {
  if (api === null) throw new Error('No computer connected')
  return api
}

export function onEvent(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Called after every reconnect, so pages can reload what they show. */
export function onResync(listener: ResyncListener): () => void {
  resyncListeners.add(listener)
  return () => resyncListeners.delete(listener)
}

export function watchSession(sessionId: string | null): void {
  realtime?.watch(sessionId)
}

/** The computer no longer accepts this phone: forget it and go back to pairing (or, through the relay, to sign-in). */
function forgetCurrent(): void {
  const kind = store.connection?.kind ?? 'lan'
  if (kind === 'relay') {
    forgetRelayAccount()
    disconnect()
    uni.reLaunch({ url: '/pages/index/index?reason=signed-out' })
    return
  }
  if (store.connection !== null) removeConnection(store.connection.id)
  disconnect()
  uni.reLaunch({ url: '/pages/index/index?reason=unpaired' })
}

/** The API base, token and extra headers of a connection; `null` when a relay computer has no signed-in account. */
function endpointOf(connection: Connection): { baseUrl: string; token: string; headers: Record<string, string> } | null {
  if (connection.kind === 'relay' && connection.relayId !== undefined) {
    const account = relayAccount()
    if (account === null) return null
    const target = deviceTarget(relayEnv(), connection.relayId, account.token)
    return { baseUrl: target.baseUrl, token: '', headers: target.headers }
  }
  // `browser`: the page's own origin; the relay's cookie authenticates.
  return { baseUrl: connection.baseUrl, token: connection.token, headers: {} }
}

export function connect(connection: Connection): boolean {
  disconnect()
  const active = connection.kind === 'browser' ? connection : useConnection(connection.id) ?? connection
  const endpoint = endpointOf(active)
  if (endpoint === null) return false
  store.connection = active
  api = new MobileApi(endpoint.baseUrl, endpoint.token, endpoint.headers)
  realtime = new Realtime(endpoint.baseUrl, endpoint.token, {
    event(event) {
      if (event.type === 'ready') updateHost(active.id, event.host)
      store.sessions = applyToList(store.sessions, event)
      for (const listener of listeners) listener(event)
    },
    state(state) {
      store.link = state
    },
    resync() {
      void refreshSessions()
      for (const listener of resyncListeners) listener()
    },
    unauthorized: forgetCurrent,
  }, endpoint.headers)
  realtime.start()
  return true
}

export function disconnect(): void {
  realtime?.stop()
  realtime = null
  api = null
  store.connection = null
  store.sessions = []
  store.sessionsNext = null
  store.sessionsLoaded = false
}

/** Restore the last used computer; `false` when none is paired. */
export function resume(): boolean {
  if (store.connection !== null) return true
  const saved = currentConnection()
  if (saved === null) return false
  // The App and the mini program no longer pair on the LAN: an old pairing is not reopened there.
  if (saved.kind === 'lan' && canSignIn()) return false
  return connect(saved)
}

export function wake(): void {
  realtime?.wake()
}

/** Turn API errors that mean "pair again" into a redirect; rethrow the rest. */
export function handleAuthError(error: unknown): void {
  // The relay's 401 means its token expired (sign in again); the computer's means this phone was unpaired.
  if (error instanceof ApiError && error.status === 401) {
    forgetCurrent()
    return
  }
  throw error
}

export async function refreshSessions(): Promise<void> {
  if (api === null) return
  try {
    const page = await api.listSessions(null)
    store.sessions = page.items
    store.sessionsNext = page.next
    store.sessionsLoaded = true
  } catch (error) {
    handleAuthError(error)
  }
}

export async function loadMoreSessions(): Promise<void> {
  if (api === null || store.sessionsNext === null) return
  const page = await api.listSessions(store.sessionsNext)
  const ids = new Set(store.sessions.map(item => item.id))
  store.sessions = [...store.sessions, ...page.items.filter(item => !ids.has(item.id))]
  store.sessionsNext = page.next
}
