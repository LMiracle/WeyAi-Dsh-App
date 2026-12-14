/** The core's platform on uni-app: one implementation for H5, the App and the mini program. */

import { setPlatform, type HttpResponse, type PlatformSocket } from '@/core/platform'

function socket(url: string, headers?: Record<string, string>): PlatformSocket {
  const task = uni.connectSocket({ url, ...(headers === undefined ? {} : { header: headers }), complete: () => {} })
  let closed = false
  let closeHandler: () => void = () => {}
  const finish = (): void => {
    if (closed) return
    closed = true
    closeHandler()
  }
  task.onClose(finish)
  task.onError(() => {
    finish()
    try {
      task.close({})
    } catch {
      // already closed
    }
  })
  return {
    send: data => task.send({ data }),
    close: () => {
      try {
        task.close({})
      } finally {
        finish()
      }
    },
    onOpen: handler => task.onOpen(() => handler()),
    onMessage: handler => task.onMessage(result => {
      if (typeof result.data === 'string') handler(result.data)
    }),
    onClose: handler => {
      closeHandler = handler
    },
  }
}

type RandomSource = { getRandomValues?(array: Uint8Array): Uint8Array }
type WxRandom = { getRandomValues?(options: { length: number; success(result: { randomValues: ArrayBuffer }): void; fail(error: unknown): void }): void }

async function randomBytes(length: number): Promise<Uint8Array> {
  const bytes = new Uint8Array(length)
  const crypto = (globalThis as { crypto?: RandomSource }).crypto
  if (crypto?.getRandomValues !== undefined) {
    crypto.getRandomValues(bytes)
    return bytes
  }
  // The WeChat mini program has no WebCrypto but a secure random source of its own.
  const wx = (globalThis as { wx?: WxRandom }).wx
  if (wx?.getRandomValues !== undefined) {
    const values = await new Promise<ArrayBuffer>((resolve, reject) => wx.getRandomValues?.({ length, success: result => resolve(result.randomValues), fail: reject }))
    return new Uint8Array(values)
  }
  // Last resort (an App runtime without either): not cryptographic, mixed with the clock.
  for (let i = 0; i < length; i++) bytes[i] = (Math.floor(Math.random() * 256) ^ (Date.now() >> (i % 8))) & 0xff
  return bytes
}

export function installUniPlatform(): void {
  setPlatform({
    http: request => new Promise<HttpResponse>((resolve, reject) => {
      uni.request({
        url: request.url,
        method: request.method,
        header: request.headers,
        data: request.body,
        timeout: request.timeoutMs,
        // Keep the body as text: the core parses JSON itself, and error bodies may not be JSON.
        dataType: 'text',
        responseType: 'text',
        success: result => resolve({ status: result.statusCode, body: typeof result.data === 'string' ? result.data : JSON.stringify(result.data ?? '') }),
        fail: error => reject(new Error(error.errMsg ?? 'request failed')),
      })
    }),
    socket,
    randomBytes,
    storage: {
      get: key => {
        const value: unknown = uni.getStorageSync(key)
        return typeof value === 'string' && value !== '' ? value : null
      },
      set: (key, value) => uni.setStorageSync(key, value),
      remove: key => uni.removeStorageSync(key),
    },
    setTimeout: (handler, ms) => setTimeout(handler, ms),
    clearTimeout: handle => clearTimeout(handle as ReturnType<typeof setTimeout>),
    now: () => Date.now(),
  })
}
