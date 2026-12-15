import { beforeEach, describe, expect, it } from 'vitest'
import { eventsUrl, normalizeBaseUrl, parsePairingLink } from '../src/core/pairing'
import { ApiError, MobileApi, NetworkError } from '../src/core/api/client'
import { applyEvent, applyToList, emptyChat, mergePage } from '../src/core/chat'
import { markdownToHtml } from '../src/core/markdown'
import { addConnection, currentConnection, listConnections, removeConnection } from '../src/core/connections'
import { Realtime } from '../src/core/realtime'
import type { Message, ServerEvent, SessionSummary } from '../src/core/api/types'
import { installFake, type Fake } from './fakePlatform'

let fake: Fake
beforeEach(() => {
  fake = installFake()
})

describe('pairing links', () => {
  it('reads the QR link in its forms', () => {
    expect(parsePairingLink('http://192.168.0.150:8790/m/?pair=abcDEF_123-x')).toEqual({ baseUrl: 'http://192.168.0.150:8790', code: 'abcDEF_123-x' })
    expect(parsePairingLink(' https://pc.example/prefix/m/?x=1&pair=abcdef12#top ')).toEqual({ baseUrl: 'https://pc.example/prefix', code: 'abcdef12' })
    expect(parsePairingLink('http://10.0.0.2:1/m/#/pages/index/index?pair=abcdef12')).toEqual({ baseUrl: 'http://10.0.0.2:1', code: 'abcdef12' })
    expect(parsePairingLink('http://10.0.0.2:1/m/index.html?pair=abcdef12')?.code).toBe('abcdef12')
  })
  it('refuses other links', () => {
    expect(parsePairingLink('http://10.0.0.2/?pair=abcdef12')).toBeNull()
    expect(parsePairingLink('ftp://10.0.0.2/m/?pair=abcdef12')).toBeNull()
    expect(parsePairingLink('http://user@10.0.0.2/m/?pair=abcdef12')).toBeNull()
    expect(parsePairingLink('http://10.0.0.2/m/?pair=a<b')).toBeNull()
    expect(parsePairingLink('hello')).toBeNull()
  })
  it('normalizes typed addresses', () => {
    expect(normalizeBaseUrl('192.168.0.150:8790')).toBe('http://192.168.0.150:8790')
    expect(normalizeBaseUrl('HTTPS://pc.example/app/m/?pair=1')).toBe('https://pc.example/app')
    expect(normalizeBaseUrl('  ')).toBeNull()
    expect(eventsUrl('https://pc.example/app')).toBe('wss://pc.example/app/weyai/mobile/v1/events')
  })
})

describe('api client', () => {
  it('pairs, then sends the token', async () => {
    fake.respond = request => request.url.endsWith('/pair')
      ? { status: 200, body: JSON.stringify({ token: 'T', device: { id: 'd1', name: 'p', createdAt: 1 }, host: { name: 'PC', version: '1', apiVersion: 1 } }) }
      : { status: 200, body: JSON.stringify({ items: [], next: null }) }
    const api = new MobileApi('http://h:1')
    await api.pair('code1234', 'phone')
    await api.listSessions(null, 10)
    expect(fake.requests[0]).toMatchObject({ url: 'http://h:1/weyai/mobile/v1/pair', method: 'POST', body: '{"code":"code1234","deviceName":"phone"}' })
    expect(fake.requests[0].headers.authorization).toBeUndefined()
    expect(fake.requests[1].url).toBe('http://h:1/weyai/mobile/v1/sessions?limit=10')
    expect(fake.requests[1].headers.authorization).toBe('Bearer T')
  })
  it('reports API and network errors', async () => {
    fake.respond = () => ({ status: 401, body: '{"error":{"code":"unauthorized","message":"no"}}' })
    const api = new MobileApi('http://h:1', 'T')
    await expect(api.me()).rejects.toMatchObject({ name: 'ApiError', status: 401, code: 'unauthorized' })
    fake.respond = () => ({ status: 502, body: '<html>' })
    await expect(api.me()).rejects.toBeInstanceOf(ApiError)
    fake.respond = () => Promise.reject(new Error('timeout'))
    await expect(api.me()).rejects.toBeInstanceOf(NetworkError)
    fake.respond = () => ({ status: 204, body: '' })
    await expect(api.cancel('a/b')).resolves.toBeUndefined()
    expect(fake.requests.at(-1)?.url).toBe('http://h:1/weyai/mobile/v1/sessions/a%2Fb/cancel')
  })
})

const message = (id: string, createdAt: number, text = id): Message => ({ id, role: 'assistant', createdAt, parts: [{ kind: 'text', text }] })

describe('chat state', () => {
  it('applies streaming deltas, whole messages and turns', () => {
    let state = emptyChat('s1')
    state = applyEvent(state, { type: 'delta', sessionId: 's1', messageId: 'm1', part: 0, kind: 'reasoning', text: 'th' })
    state = applyEvent(state, { type: 'delta', sessionId: 's1', messageId: 'm1', part: 0, kind: 'reasoning', text: 'ink' })
    state = applyEvent(state, { type: 'delta', sessionId: 's1', messageId: 'm1', part: 1, kind: 'text', text: 'Hi' })
    state = applyEvent(state, { type: 'delta', sessionId: 'other', messageId: 'x', part: 0, kind: 'text', text: 'no' })
    expect(state.running).toBe(true)
    expect(state.messages).toHaveLength(1)
    expect(state.messages[0].parts).toEqual([{ kind: 'reasoning', text: 'think' }, { kind: 'text', text: 'Hi' }])
    state = applyEvent(state, { type: 'message', sessionId: 's1', message: message('a7', 5, 'Hi there'), replaces: 'm1' })
    expect(state.messages.map(item => item.id)).toEqual(['a7'])
    expect(state.messages[0].parts).toEqual([{ kind: 'text', text: 'Hi there' }])
    state = applyEvent(state, { type: 'delta', sessionId: 's1', messageId: 't2', part: 0, kind: 'text', text: 'x' })
    state = applyEvent(state, { type: 'message.removed', sessionId: 's1', messageId: 't2' })
    expect(state.messages.map(item => item.id)).toEqual(['a7'])
    state = applyEvent(state, { type: 'turn', sessionId: 's1', running: false, error: 'quota' })
    expect(state).toMatchObject({ running: false, error: 'quota' })
    state = applyEvent(state, { type: 'turn', sessionId: 's1', running: true })
    expect(state.error).toBeNull()
  })
  it('tracks approvals and questions until resolved', () => {
    let state = emptyChat('s1')
    const approval = { id: 'a1', sessionId: 's1', title: 'Run: ls', options: [{ id: 'y', label: 'Allow', kind: 'allow' as const }] }
    state = applyEvent(state, { type: 'approval', approval })
    state = applyEvent(state, { type: 'approval', approval })
    state = applyEvent(state, { type: 'question', question: { id: 'q1', sessionId: 's1', items: [] } })
    expect(state.approvals).toHaveLength(1)
    state = applyEvent(state, { type: 'resolved', sessionId: 's1', id: 'a1' })
    state = applyEvent(state, { type: 'resolved', sessionId: 's1', id: 'q1' })
    expect(state.approvals).toEqual([])
    expect(state.questions).toEqual([])
  })
  it('merges pages', () => {
    let state = mergePage(emptyChat('s1'), [message('b', 2), message('c', 3)], 'cur-b', false)
    state = applyEvent(state, { type: 'message', sessionId: 's1', message: message('d', 4) })
    state = mergePage(state, [message('a', 1)], null, true)
    expect(state.messages.map(item => item.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(state.before).toBeNull()
    // A resync page replaces the list but keeps newer live messages.
    state = applyEvent(state, { type: 'message', sessionId: 's1', message: message('e', 9) })
    state = mergePage(state, [message('c', 3), message('d', 4, 'D')], 'cur-c', false)
    expect(state.messages.map(item => item.id)).toEqual(['c', 'd', 'e'])
    expect(state.before).toBe('cur-c')
  })
  it('keeps the session list newest first', () => {
    const s = (id: string, updatedAt: number): SessionSummary => ({ id, title: id, updatedAt, running: false, pending: 0 })
    let list = [s('a', 3), s('b', 2)]
    list = applyToList(list, { type: 'session', session: s('b', 5) })
    expect(list.map(item => item.id)).toEqual(['b', 'a'])
    list = applyToList(list, { type: 'session.removed', sessionId: 'a' })
    expect(list.map(item => item.id)).toEqual(['b'])
  })
})

describe('markdown', () => {
  it('escapes model text', () => {
    const html = markdownToHtml('<img src=x onerror=alert(1)> **b** `<i>`')
    expect(html).not.toContain('<img')
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
    expect(html).toContain('<b>b</b>')
    expect(html).toContain('&lt;i&gt;</code>')
  })
  it('renders blocks', () => {
    const html = markdownToHtml('# T\n\n- a\n- b\n\n1. x\n\n```js\nlet a = 1 < 2\n```\n> q\n\n[site](https://x.y)')
    expect(html).toMatch(/<p style="[^"]*font-size:20px;">T<\/p>/)
    expect(html).toMatch(/<ul[^>]*><li[^>]*>a<\/li><li[^>]*>b<\/li><\/ul>/)
    expect(html).toMatch(/<ol[^>]*><li[^>]*>x<\/li><\/ol>/)
    expect(html).toContain('let a = 1 &lt; 2</pre>')
    expect(html).toContain('>q</p>')
    expect(html).toContain('site (https://x.y)')
    expect(html).not.toContain('<a')
  })
})

describe('connections', () => {
  it('saves, replaces and removes pairings', () => {
    const result = (id: string) => ({ token: `t-${id}`, device: { id, name: 'p', createdAt: 1 }, host: { name: 'PC', version: '1', apiVersion: 1 } })
    addConnection('http://a:1', result('d1'))
    fake.clock = 2_000
    addConnection('http://b:1', result('d2'))
    fake.clock = 3_000
    addConnection('http://a:1', result('d3'))
    expect(listConnections().map(item => item.id)).toEqual(['d3', 'd2'])
    expect(currentConnection()?.id).toBe('d3')
    removeConnection('d3')
    expect(currentConnection()).toBeNull()
    expect(listConnections().map(item => item.id)).toEqual(['d2'])
  })
})

describe('realtime', () => {
  it('authenticates, watches, resyncs and reconnects', () => {
    const events: ServerEvent[] = []
    let resyncs = 0
    const realtime = new Realtime('http://h:1', 'T', { event: event => events.push(event), resync: () => resyncs++ })
    realtime.watch('s1')
    realtime.start()
    const first = fake.sockets[0]
    expect(first.url).toBe('ws://h:1/weyai/mobile/v1/events')
    first.open()
    expect(first.sent).toEqual(['{"type":"auth","token":"T"}'])
    first.receive({ type: 'ready', host: { name: 'PC', version: '1', apiVersion: 1 } })
    expect(first.sent.at(-1)).toBe('{"type":"watch","sessionId":"s1"}')
    expect(resyncs).toBe(1)
    realtime.watch('s2')
    expect(first.sent.at(-1)).toBe('{"type":"watch","sessionId":"s2"}')
    first.drop()
    expect(fake.sockets).toHaveLength(1)
    fake.tick()
    const second = fake.sockets[1]
    second.open()
    second.receive({ type: 'ready', host: { name: 'PC', version: '1', apiVersion: 1 } })
    expect(second.sent).toEqual(['{"type":"auth","token":"T"}', '{"type":"watch","sessionId":"s2"}'])
    expect(resyncs).toBe(2)
    realtime.stop()
    expect(second.closed).toBe(true)
    fake.tick()
    expect(fake.sockets).toHaveLength(2)
  })
  it('stops on an unauthorized token', () => {
    let unauthorized = 0
    const realtime = new Realtime('http://h:1', 'T', { event: () => {}, unauthorized: () => unauthorized++ })
    realtime.start()
    fake.sockets[0].open()
    fake.sockets[0].receive({ type: 'error', code: 'unauthorized', message: 'no' })
    fake.sockets[0].drop()
    fake.tick()
    expect(unauthorized).toBe(1)
    expect(fake.sockets).toHaveLength(1)
  })
})

describe('messages with images', () => {
  it('sends images only when there are some', async () => {
    fake.respond = () => ({ status: 204, body: '' })
    const api = new MobileApi('http://h:1', 'T')
    await api.prompt('s1', 'hi')
    await api.prompt('s1', '', [{ mediaType: 'image/png', data: 'AAAA', name: 'a.png' }])
    fake.respond = () => ({ status: 200, body: JSON.stringify({ id: 's2', title: '', updatedAt: 1, running: true, pending: 0 }) })
    await api.createSession('look', [{ mediaType: 'image/jpeg', data: 'BBBB' }])
    expect(fake.requests.map(request => JSON.parse(request.body as string))).toEqual([
      { text: 'hi' },
      { text: '', images: [{ mediaType: 'image/png', data: 'AAAA', name: 'a.png' }] },
      { text: 'look', images: [{ mediaType: 'image/jpeg', data: 'BBBB' }] },
    ])
  })
})

describe('generated media of tool cards', () => {
  it('builds the download address with the device token or the relay headers', () => {
    expect(new MobileApi('http://h:1', 'T').mediaRequest(String.raw`C:\w\weyai-media\a 1.png`)).toEqual({
      url: 'http://h:1/weyai/mobile/v1/media?path=C%3A%5Cw%5Cweyai-media%5Ca%201.png',
      headers: { authorization: 'Bearer T' },
    })
    expect(new MobileApi('https://abc.remote.example', '', { 'X-WeyAi-Relay-Token': 'R' }).mediaRequest('/w/weyai-media/b.png').headers).toEqual({ 'X-WeyAi-Relay-Token': 'R' })
  })
})

describe('pictures of user messages', () => {
  it('builds the download address with the device token or the relay headers', () => {
    expect(new MobileApi('http://h:1', 'T').imageRequest('eyJh-_x')).toEqual({
      url: 'http://h:1/weyai/mobile/v1/images?ref=eyJh-_x',
      headers: { authorization: 'Bearer T' },
    })
    expect(new MobileApi('https://abc.remote.example', '', { 'X-WeyAi-Relay-Token': 'R' }).imageRequest('x').headers).toEqual({ 'X-WeyAi-Relay-Token': 'R' })
  })
})
