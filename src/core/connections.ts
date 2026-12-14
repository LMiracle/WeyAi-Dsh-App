/** Paired computers, kept in platform storage. A phone may be paired with several computers. */

import { platform } from './platform'
import type { HostInfo, PairResult } from './api/types'

export type Connection = {
  /**
   * `lan`: paired on the local network (device token). `relay`: through the WeyAi relay as the signed-in account
   * (the relay token is the account's, not stored here). `browser`: H5 opened on the computer's relay host, where the
   * relay's cookie authenticates.
   */
  kind?: 'lan' | 'relay' | 'browser'
  /** Device id the computer gave this phone (`lan`), or `relay:<relay_id>`; unique per computer. */
  id: string
  /** `relay`: the computer's relay id. */
  relayId?: string
  baseUrl: string
  token: string
  host: HostInfo
  pairedAt: number
  lastUsedAt: number
}

const KEY = 'weyai.connections.v1'
const CURRENT = 'weyai.connections.current'

function isConnection(value: unknown): value is Connection {
  if (typeof value !== 'object' || value === null) return false
  const item = value as Record<string, unknown>
  return typeof item.id === 'string' && typeof item.baseUrl === 'string' && typeof item.token === 'string'
    && (item.kind !== 'relay' || typeof item.relayId === 'string')
    && typeof item.host === 'object' && item.host !== null
}

export function listConnections(): Connection[] {
  const raw = platform().storage.get(KEY)
  if (raw === null) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter(isConnection).sort((a, b) => b.lastUsedAt - a.lastUsedAt) : []
  } catch {
    return []
  }
}

function save(list: Connection[]): void {
  platform().storage.set(KEY, JSON.stringify(list))
}

/** Record a fresh pairing; replaces an older pairing with the same computer address. */
export function addConnection(baseUrl: string, result: PairResult): Connection {
  const now = platform().now()
  const connection: Connection = { id: result.device.id, baseUrl, token: result.token, host: result.host, pairedAt: now, lastUsedAt: now }
  save([connection, ...listConnections().filter(item => item.id !== connection.id && item.baseUrl !== baseUrl)])
  platform().storage.set(CURRENT, connection.id)
  return connection
}

/** Remember a computer reached through the relay (no pairing: the account proves access). */
export function addRelayConnection(relayId: string, name: string): Connection {
  const now = platform().now()
  const id = `relay:${relayId}`
  const previous = listConnections().find(item => item.id === id)
  const connection: Connection = {
    kind: 'relay', id, relayId, baseUrl: '', token: '',
    host: previous?.host ?? { name, version: '', apiVersion: 1 },
    pairedAt: previous?.pairedAt ?? now, lastUsedAt: now,
  }
  save([connection, ...listConnections().filter(item => item.id !== id)])
  platform().storage.set(CURRENT, id)
  return connection
}

export function removeConnection(id: string): void {
  save(listConnections().filter(item => item.id !== id))
  if (platform().storage.get(CURRENT) === id) platform().storage.remove(CURRENT)
}

export function currentConnection(): Connection | null {
  const id = platform().storage.get(CURRENT)
  return listConnections().find(item => item.id === id) ?? null
}

export function useConnection(id: string): Connection | null {
  const list = listConnections()
  const found = list.find(item => item.id === id)
  if (found === undefined) return null
  found.lastUsedAt = platform().now()
  save(list)
  platform().storage.set(CURRENT, id)
  return found
}

export function updateHost(id: string, host: HostInfo): void {
  const list = listConnections()
  const found = list.find(item => item.id === id)
  if (found === undefined) return
  found.host = host
  save(list)
}
