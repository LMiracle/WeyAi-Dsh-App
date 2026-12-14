/**
 * What the shared core needs from the platform. The core is plain TypeScript and must run in
 * the WeChat mini program, which has no `fetch`, `WebSocket`, `URL` or `AbortController`, so every
 * capability is injected once at start-up with {@link setPlatform} (src/platform/uni.ts).
 */

export type HttpRequest = {
  url: string
  method: 'GET' | 'POST' | 'PUT' | 'DELETE'
  headers: Record<string, string>
  /** JSON text. */
  body?: string
  timeoutMs: number
}

export type HttpResponse = {
  status: number
  /** Response body as text. */
  body: string
}

/** The part of a WebSocket the core uses. */
export type PlatformSocket = {
  send(data: string): void
  close(): void
  onOpen(handler: () => void): void
  onMessage(handler: (data: string) => void): void
  /** Called once when the socket ends, for any reason (also after an error). */
  onClose(handler: () => void): void
}

export type Platform = {
  /** One HTTP exchange; rejects when no answer arrived (offline, timeout, bad address). */
  http(request: HttpRequest): Promise<HttpResponse>
  /** Open a WebSocket; `headers` are sent with the handshake where the platform allows (not in browsers). */
  socket(url: string, headers?: Record<string, string>): PlatformSocket
  /** Cryptographically secure random bytes where the platform has them. */
  randomBytes(length: number): Promise<Uint8Array>
  storage: {
    get(key: string): string | null
    set(key: string, value: string): void
    remove(key: string): void
  }
  /** Timers, injected so tests can run them by hand. */
  setTimeout(handler: () => void, ms: number): unknown
  clearTimeout(handle: unknown): void
  now(): number
}

let current: Platform | null = null

export function setPlatform(next: Platform): void {
  current = next
}

export function platform(): Platform {
  if (current === null) throw new Error('core: setPlatform() was not called')
  return current
}
