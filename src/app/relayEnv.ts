/** How this build reaches the WeyAi relay: the mini program through `mp.<domain>`, the App and H5 by subdomain. */

import { RELAY_DOMAIN, type RelayEnv } from '@/core/relay'

/** Development only: `uni.setStorageSync('weyai.dev.relay', '{"domain":"…","scheme":"http"}')` points at a test relay. */
const DEV_KEY = 'weyai.dev.relay'

export function relayEnv(): RelayEnv {
  let entry: RelayEnv['entry'] = 'subdomain'
  let app: RelayEnv['app'] = 'mobile'
  // #ifdef MP-WEIXIN
  entry = 'mp'
  app = 'mp'
  // #endif
  let domain = RELAY_DOMAIN
  let scheme: RelayEnv['scheme'] = 'https'
  try {
    const raw: unknown = uni.getStorageSync(DEV_KEY)
    if (typeof raw === 'string' && raw !== '') {
      const dev = JSON.parse(raw) as { domain?: unknown; scheme?: unknown }
      if (typeof dev.domain === 'string') domain = dev.domain
      if (dev.scheme === 'http') scheme = 'http'
    }
  } catch {
    // no override
  }
  return { domain, scheme, entry, app }
}

/** Sign-in through the relay is offered by the App and the mini program; H5 is signed in by the relay itself. */
export function canSignIn(): boolean {
  let able = true
  // #ifdef H5
  able = false
  // #endif
  return able
}
