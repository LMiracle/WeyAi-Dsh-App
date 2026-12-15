import { createHash } from 'node:crypto'
import { beforeEach, describe, expect, it } from 'vitest'
import { base64url, sha256, utf8 } from '../src/core/sha256'
import {
  beginSignIn, callbackParams, completeSignIn, deviceTarget, listComputers, parseDeviceLink, relayAccount, relayIdOfHost,
  rememberScannedComputer, takeScannedComputer, type RelayEnv,
} from '../src/core/relay'
import { ApiError, MobileApi } from '../src/core/api/client'
import { addRelayConnection, currentConnection } from '../src/core/connections'
import { Realtime } from '../src/core/realtime'
import { installFake, type Fake } from './fakePlatform'

let fake: Fake
beforeEach(() => {
  fake = installFake()
})

const app: RelayEnv = { domain: 'remote.test', scheme: 'https', entry: 'subdomain', app: 'mobile' }
const mp: RelayEnv = { domain: 'remote.test', scheme: 'https', entry: 'mp', app: 'mp' }

describe('sha256 and base64url', () => {
  it('match Node for ASCII, UTF-8 and block edges', () => {
    for (const text of ['', 'abc', '中文配对', 'x'.repeat(55), 'x'.repeat(56), 'y'.repeat(64), 'z'.repeat(1000), '😀 emoji']) {
      const expected = createHash('sha256').update(text, 'utf8').digest()
      expect(Buffer.from(sha256(utf8(text)))).toEqual(expected)
      expect(base64url(sha256(utf8(text)))).toBe(expected.toString('base64url'))
    }
    expect(base64url(Uint8Array.from([0xfb, 0xff]))).toBe(Buffer.from([0xfb, 0xff]).toString('base64url'))
  })
})

describe('relay sign-in', () => {
  it('starts with a PKCE challenge and redeems the code once', async () => {
    const url = await beginSignIn(app)
    const params = callbackParams(url)
    expect(url.startsWith('https://my.remote.test/sso/start?app=mobile&')).toBe(true)
    const pending = JSON.parse(fake.store.get('weyai.relay.pending') as string)
    expect(params.app_challenge).toBe(createHash('sha256').update(pending.verifier).digest('base64url'))
    expect(params.app_challenge).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(params.app_state).toMatch(/^[A-Za-z0-9_-]{16,64}$/)

    fake.respond = request => ({ status: 200, body: JSON.stringify({ token: 'relay-token-1', expires_at: 9 }) })
    const result = await completeSignIn(app, callbackParams(`weyai-mobile://auth/relay-callback?code=abc&app_state=${params.app_state}`))
    expect(result).toEqual({ ok: true, account: { token: 'relay-token-1', expiresAt: 9, displayName: null } })
    expect(fake.requests[0]).toMatchObject({ url: 'https://my.remote.test/v1/mobile/token', method: 'POST' })
    expect(JSON.parse(fake.requests[0].body as string)).toEqual({ code: 'abc', code_verifier: pending.verifier })
    expect(relayAccount()?.token).toBe('relay-token-1')
    // The pending sign-in is used up.
    expect(await completeSignIn(app, { code: 'abc', app_state: params.app_state })).toEqual({ ok: false, reason: 'expired' })
  })
  it('refuses a foreign state and maps errors', async () => {
    const { app_state: state } = callbackParams(await beginSignIn(mp))
    expect(await completeSignIn(mp, { code: 'x', app_state: 'someone-elses-state' })).toEqual({ ok: false, reason: 'expired' })
    await beginSignIn(mp)
    const again = JSON.parse(fake.store.get('weyai.relay.pending') as string).state
    expect(state).not.toBe('')
    expect(await completeSignIn(mp, { error: 'access_denied', app_state: again })).toMatchObject({ ok: false, reason: 'cancelled' })
    // Mini-program page options arrive URL-encoded.
    expect(callbackParams({ code: 'a%2Bb', app_state: 's', n: 3 })).toEqual({ code: 'a+b', app_state: 's' })
  })
})

describe('public-access QR code', () => {
  it('reads the relay id from the computer address and nothing else', () => {
    expect(parseDeviceLink('https://abcdefgh23.remote.test', app)).toBe('abcdefgh23')
    expect(parseDeviceLink(' https://ABCDEFGH23.Remote.Test/m/?x=1#y ', app)).toBe('abcdefgh23')
    expect(parseDeviceLink('https://abcdefgh23.remote.test:8443/', app)).toBe('abcdefgh23')
    // Another scheme, domain, relay id shape, a userinfo trick, or a LAN pairing link is not one.
    for (const raw of ['http://abcdefgh23.remote.test', 'https://abcdefgh23.remote.test.evil.example', 'https://abcdefgh23.evil.example',
      'https://my.remote.test', 'https://abcdefgh1.remote.test', 'https://user@abcdefgh23.remote.test', 'https://x.abcdefgh23.remote.test',
      'http://192.168.0.2:8790/m/?pair=abcdef123', 'abcdefgh23.remote.test', '']) {
      expect(parseDeviceLink(raw, app)).toBeNull()
    }
    expect(parseDeviceLink('http://abcdefgh23.remote.test', { domain: 'remote.test', scheme: 'http' })).toBe('abcdefgh23')
  })
  it('remembers the scanned computer across a sign-in, once and not for long', () => {
    expect(takeScannedComputer()).toBeNull()
    rememberScannedComputer('abcdefgh23')
    expect(takeScannedComputer()).toBe('abcdefgh23')
    expect(takeScannedComputer()).toBeNull()
    rememberScannedComputer('abcdefgh23')
    fake.clock += 16 * 60_000
    expect(takeScannedComputer()).toBeNull()
    fake.store.set('weyai.relay.scanned', JSON.stringify({ relayId: '../evil', createdAt: fake.clock }))
    expect(takeScannedComputer()).toBeNull()
  })
})

describe('computers', () => {
  it('lists online first and marks 3.x computers', async () => {
    fake.store.set('weyai.relay.account', JSON.stringify({ token: 'T', expiresAt: 0, displayName: null }))
    fake.respond = () => ({ status: 200, body: JSON.stringify({ devices: [
      { relay_id: 'aaaaaaaaaa', name: 'Old PC', platform: 'win32', online: true, last_seen_at: 5 },
      { relay_id: 'bbbbbbbbbb', name: 'Laptop', platform: 'weyai3-darwin', online: false, last_seen_at: 9 },
      { relay_id: 'cccccccccc', name: '', platform: 'weyai3-win32', online: true, last_seen_at: 1 },
    ], account: { display_name: '小王' } }) })
    const { computers, displayName } = await listComputers(app)
    expect(computers.map(item => [item.relayId, item.online, item.supported])).toEqual([['aaaaaaaaaa', true, false], ['cccccccccc', true, true], ['bbbbbbbbbb', false, true]])
    expect(computers[1].name).toBe('cccccccccc')
    expect(displayName).toBe('小王')
    expect(fake.requests[0].headers['X-WeyAi-Relay-Token']).toBe('T')
    fake.respond = () => ({ status: 401, body: '{"code":"UNAUTHENTICATED","message":"no"}' })
    await expect(listComputers(app)).rejects.toMatchObject({ status: 401, code: 'UNAUTHENTICATED' })
    expect(relayAccount()).toBeNull()
  })
  it('addresses a computer by subdomain or through the mini-program entry', () => {
    expect(deviceTarget(app, 'abcdefghij', 'T')).toEqual({ baseUrl: 'https://abcdefghij.remote.test', headers: { 'X-WeyAi-Relay-Token': 'T' } })
    expect(deviceTarget(mp, 'abcdefghij', 'T')).toEqual({ baseUrl: 'https://mp.remote.test', headers: { 'X-WeyAi-Relay-Token': 'T', 'X-WeyAi-Relay-Device': 'abcdefghij' } })
    expect(relayIdOfHost('abcdefghij.remote.test', 'remote.test')).toBe('abcdefghij')
    expect(relayIdOfHost('my.remote.test', 'remote.test')).toBeNull()
    expect(relayIdOfHost('192.168.0.150', 'remote.test')).toBeNull()
  })
  it('remembers relay computers and sends relay headers, not a bearer', async () => {
    const connection = addRelayConnection('abcdefghij', 'Laptop')
    expect(currentConnection()).toMatchObject({ kind: 'relay', relayId: 'abcdefghij', host: { name: 'Laptop' } })
    expect(connection.id).toBe('relay:abcdefghij')
    const target = deviceTarget(mp, 'abcdefghij', 'T')
    fake.respond = () => ({ status: 503, body: '{"code":"DEVICE_OFFLINE","message":"offline","last_seen_at":1}' })
    const api = new MobileApi(target.baseUrl, null, target.headers)
    const error = await api.me().catch((failure: unknown) => failure)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 503, code: 'DEVICE_OFFLINE' })
    expect(fake.requests[0].url).toBe('https://mp.remote.test/weyai/mobile/v1/me')
    expect(fake.requests[0].headers).toMatchObject({ 'X-WeyAi-Relay-Token': 'T', 'X-WeyAi-Relay-Device': 'abcdefghij' })
    expect(fake.requests[0].headers.authorization).toBeUndefined()
    const realtime = new Realtime(target.baseUrl, '', { event: () => {} }, target.headers)
    realtime.start()
    expect(fake.sockets[0].url).toBe('wss://mp.remote.test/weyai/mobile/v1/events')
    expect(fake.sockets[0].headers).toEqual(target.headers)
    realtime.stop()
  })
})
