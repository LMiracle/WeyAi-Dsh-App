import { setPlatform, type HttpRequest, type HttpResponse, type PlatformSocket } from '../src/core/platform'

export class FakeSocket implements PlatformSocket {
  sent: string[] = []
  closed = false
  private openHandler: () => void = () => {}
  private messageHandler: (data: string) => void = () => {}
  private closeHandler: () => void = () => {}
  constructor(readonly url: string, readonly headers?: Record<string, string>) {}
  send(data: string): void {
    this.sent.push(data)
  }
  close(): void {
    if (this.closed) return
    this.closed = true
    this.closeHandler()
  }
  onOpen(handler: () => void): void {
    this.openHandler = handler
  }
  onMessage(handler: (data: string) => void): void {
    this.messageHandler = handler
  }
  onClose(handler: () => void): void {
    this.closeHandler = handler
  }
  /** Test side: the server end. */
  open(): void {
    this.openHandler()
  }
  receive(frame: unknown): void {
    this.messageHandler(JSON.stringify(frame))
  }
  drop(): void {
    this.closed = true
    this.closeHandler()
  }
}

export type Fake = {
  requests: HttpRequest[]
  respond: (request: HttpRequest) => HttpResponse | Promise<HttpResponse>
  sockets: FakeSocket[]
  store: Map<string, string>
  timers: { handler: () => void; ms: number; id: number }[]
  clock: number
  /** Run every pending timer once. */
  tick(): void
}

export function installFake(): Fake {
  let nextId = 1
  const fake: Fake = {
    requests: [],
    respond: () => ({ status: 404, body: '' }),
    sockets: [],
    store: new Map(),
    timers: [],
    clock: 1_000,
    tick() {
      const due = fake.timers
      fake.timers = []
      for (const timer of due) timer.handler()
    },
  }
  setPlatform({
    async http(request) {
      fake.requests.push(request)
      return fake.respond(request)
    },
    socket(url, headers) {
      const socket = new FakeSocket(url, headers)
      fake.sockets.push(socket)
      return socket
    },
    async randomBytes(length) {
      return Uint8Array.from({ length }, (_, index) => (index * 37 + fake.clock) & 0xff)
    },
    storage: {
      get: key => fake.store.get(key) ?? null,
      set: (key, value) => void fake.store.set(key, value),
      remove: key => void fake.store.delete(key),
    },
    setTimeout(handler, ms) {
      const id = nextId++
      fake.timers.push({ handler, ms, id })
      return id
    },
    clearTimeout(handle) {
      fake.timers = fake.timers.filter(timer => timer.id !== handle)
    },
    now: () => fake.clock,
  })
  return fake
}
