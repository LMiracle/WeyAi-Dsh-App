/**
 * The `/events` WebSocket: authenticates with the first frame, keeps one watched session,
 * pings to keep NAT and proxies awake, and reconnects with backoff until closed.
 */

import { eventsUrl } from './pairing'
import { platform, type PlatformSocket } from './platform'
import type { ClientEvent, ServerEvent } from './api/types'

const PING_MS = 25_000
const BACKOFF_MS = [1_000, 2_000, 5_000, 10_000, 20_000]

export type RealtimeState = 'connecting' | 'open' | 'closed'

export type RealtimeHandlers = {
  event(event: ServerEvent): void
  state?(state: RealtimeState): void
  /** After every (re)connect: reload whatever may have been missed while offline. */
  resync?(): void
  /** The computer refused the token: pair again. */
  unauthorized?(): void
}

export class Realtime {
  private socket: PlatformSocket | null = null
  private watched: string | null = null
  private attempt = 0
  private stopped = false
  private ready = false
  private pingTimer: unknown = null
  private retryTimer: unknown = null
  private readonly url: string
  private readonly token: string
  private readonly handlers: RealtimeHandlers
  private readonly headers: Record<string, string> | undefined

  constructor(baseUrl: string, token: string, handlers: RealtimeHandlers, headers?: Record<string, string>) {
    this.url = eventsUrl(baseUrl)
    this.token = token
    this.handlers = handlers
    this.headers = headers
  }

  start(): void {
    this.stopped = false
    this.open()
  }

  stop(): void {
    this.stopped = true
    this.clearTimers()
    const socket = this.socket
    this.socket = null
    socket?.close()
    this.setState('closed')
  }

  /** Receive messages of this session; `null` = only list updates. */
  watch(sessionId: string | null): void {
    this.watched = sessionId
    if (this.ready) this.send({ type: 'watch', sessionId })
  }

  /** Reconnect now (e.g. the app came back to the foreground). */
  wake(): void {
    if (this.stopped || this.socket !== null) return
    this.clearTimers()
    this.open()
  }

  private open(): void {
    this.ready = false
    this.setState('connecting')
    let socket: PlatformSocket
    try {
      socket = platform().socket(this.url, this.headers)
    } catch {
      this.scheduleRetry()
      return
    }
    this.socket = socket
    socket.onOpen(() => {
      if (this.socket !== socket) return
      this.send({ type: 'auth', token: this.token })
    })
    socket.onMessage(data => {
      if (this.socket !== socket) return
      let event: ServerEvent
      try {
        event = JSON.parse(data) as ServerEvent
      } catch {
        return
      }
      if (event.type === 'ready') {
        this.ready = true
        this.attempt = 0
        if (this.watched !== null) this.send({ type: 'watch', sessionId: this.watched })
        this.schedulePing()
        this.setState('open')
        this.handlers.resync?.()
      } else if (event.type === 'error' && event.code === 'unauthorized') {
        this.stopped = true
        this.handlers.unauthorized?.()
      }
      this.handlers.event(event)
    })
    socket.onClose(() => {
      if (this.socket !== socket) return
      this.socket = null
      this.ready = false
      this.clearTimers()
      if (this.stopped) {
        this.setState('closed')
        return
      }
      this.scheduleRetry()
    })
  }

  private send(event: ClientEvent): void {
    try {
      this.socket?.send(JSON.stringify(event))
    } catch {
      // The close handler reconnects.
    }
  }

  private schedulePing(): void {
    const p = platform()
    this.pingTimer = p.setTimeout(() => {
      this.send({ type: 'ping' })
      this.schedulePing()
    }, PING_MS)
  }

  private scheduleRetry(): void {
    this.setState('connecting')
    const delay = BACKOFF_MS[Math.min(this.attempt, BACKOFF_MS.length - 1)]
    this.attempt += 1
    this.retryTimer = platform().setTimeout(() => {
      this.retryTimer = null
      if (!this.stopped) this.open()
    }, delay)
  }

  private clearTimers(): void {
    const p = platform()
    if (this.pingTimer !== null) p.clearTimeout(this.pingTimer)
    if (this.retryTimer !== null) p.clearTimeout(this.retryTimer)
    this.pingTimer = null
    this.retryTimer = null
  }

  private setState(state: RealtimeState): void {
    this.handlers.state?.(state)
  }
}
