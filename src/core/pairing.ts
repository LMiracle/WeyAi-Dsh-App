/**
 * Pairing links. The computer shows one QR code for every client:
 *   `http(s)://<host>[:port][/prefix]/m/?pair=<code>`
 * A phone camera opens it in the browser (the computer serves the H5 build under `/m/`); the App
 * and the mini program scan it and read the server address and the one-time code from it.
 * No `URL` class: the mini program has none.
 */

export type PairingLink = {
  /** Server root without a trailing slash, e.g. `http://192.168.0.150:8790`. */
  baseUrl: string
  code: string
}

const LINK = /^(https?):\/\/([^/?#\s]+)((?:\/[^?#\s]*)?)\/m\/?(?:index\.html)?\/?(?:#\/?[^?]*)?\?(?:[^#\s]*&)?pair=([A-Za-z0-9_-]{6,128})(?:[&#].*)?$/

/** Read a scanned or pasted pairing link; `null` when it is not one. */
export function parsePairingLink(raw: string): PairingLink | null {
  const match = LINK.exec(raw.trim())
  if (match === null) return null
  const [, scheme, authority, prefix, code] = match
  if (authority.includes('@')) return null
  return { baseUrl: `${scheme}://${authority}${prefix.replace(/\/+$/, '')}`, code }
}

/** Normalize a typed server address: adds `http://`, drops a trailing slash and any `/m/...` page part. */
export function normalizeBaseUrl(raw: string): string | null {
  let text = raw.trim()
  if (text === '') return null
  if (!/^https?:\/\//i.test(text)) text = `http://${text}`
  const match = /^(https?):\/\/([^/?#\s@]+)((?:\/[^?#\s]*)?)/i.exec(text)
  if (match === null) return null
  const path = match[3].replace(/\/m(?:\/.*)?$/, '').replace(/\/+$/, '')
  return `${match[1].toLowerCase()}://${match[2]}${path}`
}

/** `http://host:port/prefix` → `ws://host:port/prefix/weyai/mobile/v1/events`. */
export function eventsUrl(baseUrl: string): string {
  return `${baseUrl.replace(/^http/, 'ws')}/weyai/mobile/v1/events`
}
