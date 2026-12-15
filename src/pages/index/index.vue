<script setup lang="ts">
import { ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { MobileApi } from '@/core/api/client'
import { addConnection, addRelayConnection, listConnections, removeConnection, type Connection } from '@/core/connections'
import { normalizeBaseUrl, parsePairingLink } from '@/core/pairing'
import { listComputers, parseDeviceLink, relayAccount, relayIdOfHost, rememberScannedComputer, signOutRelay, takeScannedComputer, type RelayComputer } from '@/core/relay'
import { connect, resume } from '@/app/store'
import { canSignIn, relayEnv } from '@/app/relayEnv'
import { errorText, relativeTime } from '@/app/format'

const saved = ref<Connection[]>([])
const signedIn = ref(false)
const accountName = ref<string | null>(null)
const computers = ref<RelayComputer[]>([])
const computersLoading = ref(false)
const offerSignIn = canSignIn()
const address = ref('')
const code = ref('')
const busy = ref(false)
const manual = ref(false)
const notice = ref('')
// LAN pairing is for H5 only, which the computer itself serves; the App and the mini program connect through the
// WeyAi account (a public-access QR code, or the account's computer list).
const lanPairing = !offerSignIn
// The H5 build cannot open the camera scanner; a phone browser arrives through the QR link itself.
let canScan = true
// #ifdef H5
canScan = false
// #endif

function deviceName(): string {
  try {
    const info = uni.getSystemInfoSync()
    const model = [info.brand, info.model].filter(Boolean).join(' ')
    return model !== '' ? model : info.platform
  } catch {
    return '手机'
  }
}

function openSessions(): void {
  uni.reLaunch({ url: '/pages/sessions/index' })
}

async function pair(baseUrl: string, pairCode: string): Promise<void> {
  if (busy.value) return
  busy.value = true
  notice.value = ''
  try {
    const api = new MobileApi(baseUrl)
    const result = await api.pair(pairCode, deviceName())
    connect(addConnection(baseUrl, result))
    openSessions()
  } catch (error) {
    notice.value = errorText(error)
  } finally {
    busy.value = false
  }
}

function scan(): void {
  uni.scanCode({
    scanType: ['qrCode'],
    success: result => {
      const link = parsePairingLink(result.result)
      if (link !== null && lanPairing) {
        void pair(link.baseUrl, link.code)
        return
      }
      if (link !== null) {
        notice.value = '这是局域网配对的二维码。请在电脑上打开「设置 → 手机访问 → 公网访问」，扫描那里的二维码，或登录同一个 WeyAi 账号后选择电脑。'
        return
      }
      const relayId = offerSignIn ? parseDeviceLink(result.result, relayEnv()) : null
      if (relayId !== null) {
        void openScanned(relayId)
        return
      }
      notice.value = lanPairing ? '这不是 WeyAi 的连接二维码。请扫描电脑上「设置 → 手机访问」里的二维码。' : '这不是 WeyAi 的连接二维码。请扫描电脑上「设置 → 手机访问 → 公网访问」里的二维码。'
    },
  })
}

function submitManual(): void {
  const link = parsePairingLink(address.value)
  if (link !== null) {
    void pair(link.baseUrl, link.code)
    return
  }
  const relayId = offerSignIn ? parseDeviceLink(address.value, relayEnv()) : null
  if (relayId !== null) {
    void openScanned(relayId)
    return
  }
  const baseUrl = normalizeBaseUrl(address.value)
  if (baseUrl === null) {
    notice.value = '请填写电脑地址，例如 192.168.0.150:8790'
    return
  }
  if (!/^[A-Za-z0-9_-]{6,128}$/.test(code.value.trim())) {
    notice.value = '请填写电脑上显示的配对码'
    return
  }
  void pair(baseUrl, code.value.trim())
}

function open(connection: Connection): void {
  if (!connect(connection)) {
    notice.value = '请先登录 WeyAi 账号。'
    return
  }
  openSessions()
}

/** H5: use this page's computer directly when it answers without a token (opened through the relay). */
async function openAsBrowser(): Promise<void> {
  const origin = window.location.origin
  try {
    const me = await new MobileApi(origin).me()
    const relayId = relayIdOfHost(window.location.hostname, relayEnv().domain) ?? undefined
    if (connect({ kind: 'browser', id: 'browser', ...(relayId === undefined ? {} : { relayId }), baseUrl: origin, token: '', host: me.host, pairedAt: 0, lastUsedAt: 0 })) {
      openSessions()
      return
    }
  } catch {
    // Not signed in by the relay: a LAN page, which pairs or uses its saved pairing.
  }
  if (resume()) openSessions()
}

async function loadComputers(): Promise<void> {
  signedIn.value = relayAccount() !== null
  if (!signedIn.value) return
  computersLoading.value = true
  try {
    const listed = await listComputers(relayEnv())
    computers.value = listed.computers
    accountName.value = listed.displayName
  } catch (error) {
    signedIn.value = relayAccount() !== null
    notice.value = errorText(error)
  } finally {
    computersLoading.value = false
  }
}

function signIn(switchAccount = false): void {
  uni.navigateTo({ url: `/pages/auth/signin${switchAccount ? '?switch=1' : ''}` })
}

async function signOut(): Promise<void> {
  await signOutRelay(relayEnv())
  // Relay computers need the account: forget them here too.
  for (const item of listConnections()) if (item.kind === 'relay') removeConnection(item.id)
  signedIn.value = false
  computers.value = []
  saved.value = listConnections().filter(item => item.kind !== 'relay')
}

function openComputer(computer: RelayComputer): void {
  if (!computer.supported) {
    notice.value = `「${computer.name}」装的是 WeyAi 2.x，请在电脑上升级到 WeyAi 3，或用 WeyAi 2.x 的手机端连接。`
    return
  }
  if (!computer.online) {
    notice.value = `「${computer.name}」现在不在线。请确认电脑开着、WeyAi 在运行，并打开了「设置 → 手机访问 → 公网访问」。`
    return
  }
  open(addRelayConnection(computer.relayId, computer.name))
}

/**
 * The computer of a public-access QR code (its public address, no secret, as in WeyAi 2.x): a phone that is not signed
 * in signs in to its WeyAi account first and connects when it returns; the relay only lets the computer's own account in.
 */
async function openScanned(relayId: string): Promise<void> {
  if (relayAccount() === null) {
    rememberScannedComputer(relayId)
    signIn()
    return
  }
  await loadComputers()
  if (!signedIn.value) {
    // The account expired while listing: sign in again, then connect.
    rememberScannedComputer(relayId)
    signIn()
    return
  }
  const computer = computers.value.find(item => item.relayId === relayId)
  if (computer === undefined) {
    notice.value = `扫到的电脑不在当前 WeyAi 账号${accountName.value ? `（${accountName.value}）` : ''}下。请确认电脑上登录的是同一个账号，或在这里退出后换成电脑上的账号。`
    return
  }
  openComputer(computer)
}

function forget(connection: Connection): void {
  uni.showModal({
    title: '移除这台电脑？',
    content: `移除后需要重新扫码才能连接「${connection.host.name}」。`,
    success: result => {
      if (!result.confirm) return
      removeConnection(connection.id)
      saved.value = listConnections()
    },
  })
}

onLoad(query => {
  if (query?.reason === 'unpaired') {
    notice.value = '电脑已取消对这台手机的授权，请重新扫码连接。'
    return
  }
  if (query?.reason === 'signed-out') notice.value = 'WeyAi 账号登录已过期，请重新登录。'
  if (query?.reason === 'sign-in-failed') {
    notice.value = '登录没有完成，请重试。'
    takeScannedComputer()
  }
  if (query?.reason === 'signed-in') {
    // Signed in because a public-access QR code asked for a computer: connect to it now.
    const scanned = takeScannedComputer()
    if (scanned !== null) void openScanned(scanned)
    return
  }
  if (query?.reason !== undefined) return
  // #ifdef H5
  // The computer itself serves this page, so its origin is the computer. Through the relay the browser is already
  // signed in (the relay's cookie) and the API answers without a token; on the LAN it needs pairing first.
  if (parsePairingLink(window.location.href) === null) {
    void openAsBrowser()
    return
  }
  // Opened from the QR code in a phone browser: the page itself is the pairing link.
  const link = parsePairingLink(window.location.href)
  if (link !== null) {
    window.history.replaceState(null, '', window.location.pathname)
    void pair(link.baseUrl, link.code)
    return
  }
  // #endif
  if (resume()) openSessions()
})

onShow(() => {
  // Relay computers are listed from the account below.
  saved.value = listConnections().filter(item => item.kind !== 'relay')
  void loadComputers()
})

function hostOf(connection: Connection): string {
  return connection.baseUrl.replace(/^https?:\/\//, '')
}
</script>

<template>
  <view class="page">
    <view class="hero">
      <image class="logo" src="/static/logo.png" mode="aspectFit" />
      <text class="title">在手机上使用 WeyAi</text>
      <text class="subtitle">{{ lanPairing ? '扫描电脑上「设置 → 手机访问」的二维码。' : '扫描电脑上「设置 → 手机访问 → 公网访问」的二维码，或登录同一个 WeyAi 账号后选择电脑。' }}</text>
    </view>

    <view v-if="notice" class="notice">{{ notice }}</view>

    <view v-if="offerSignIn" class="card">
      <view class="card-head">
        <text class="card-title">我的电脑（在外面也能用）</text>
        <text v-if="signedIn" class="card-link" @click="signOut">退出账号</text>
      </view>
      <view v-if="!signedIn">
        <text class="hint">登录和电脑上相同的 WeyAi 账号，就能连接打开了「公网访问」的电脑。</text>
        <button class="primary" :disabled="busy" @click="signIn()">登录 WeyAi 账号</button>
      </view>
      <view v-else>
        <text v-if="accountName" class="hint">已登录：{{ accountName }}</text>
        <text v-if="!computersLoading && computers.length === 0" class="hint">还没有电脑打开公网访问。在电脑上打开「设置 → 手机访问 → 公网访问」。</text>
        <view v-for="item in computers" :key="item.relayId" class="row" @click="openComputer(item)">
          <view class="row-main">
            <text class="row-title">{{ item.name }}</text>
            <text class="row-sub">{{ !item.supported ? 'WeyAi 2.x' : item.online ? '在线' : `离线 · ${relativeTime(item.lastSeenAt)}在线` }}</text>
          </view>
          <text :class="['dot', item.online && item.supported ? 'dot-on' : '']" />
        </view>
      </view>
    </view>

    <view v-if="lanPairing && saved.length > 0" class="card">
      <text class="card-title">局域网里配对的电脑</text>
      <view v-for="item in saved" :key="item.id" class="row" @click="open(item)" @longpress="forget(item)">
        <view class="row-main">
          <text class="row-title">{{ item.host.name }}</text>
          <text class="row-sub">{{ hostOf(item) }} · {{ relativeTime(item.lastUsedAt) }}使用</text>
        </view>
        <text class="row-action" @click.stop="forget(item)">移除</text>
      </view>
    </view>

    <button v-if="canScan" class="primary" :loading="busy" :disabled="busy" @click="scan">扫码连接电脑</button>
    <button v-if="lanPairing && !manual" class="secondary" :disabled="busy" @click="manual = true">手动输入地址</button>

    <view v-if="lanPairing && manual" class="card">
      <text class="card-title">手动连接</text>
      <input v-model="address" class="input" placeholder="电脑地址，例如 192.168.0.150:8790" :disabled="busy" />
      <input v-model="code" class="input" placeholder="配对码" :disabled="busy" />
      <button class="primary" :loading="busy" :disabled="busy" @click="submitManual">连接</button>
    </view>
  </view>
</template>

<style lang="scss" scoped>
.page { padding: 24px 16px calc(24px + env(safe-area-inset-bottom)); }
@media (min-width: 768px) { .page { max-width: 480px; margin: 0 auto; padding-top: 64px; } }
.hero { display: flex; flex-direction: column; align-items: center; padding: 24px 0 20px; }
.logo { width: 64px; height: 64px; border-radius: 16px; }
.title { margin-top: 14px; font-size: 20px; font-weight: 600; }
.subtitle { margin-top: 8px; font-size: 14px; color: $weyai-text-2; text-align: center; line-height: 1.6; }
.notice { margin-bottom: 12px; padding: 10px 12px; border-radius: 8px; background: #fff3f3; color: #a10c0c; font-size: 14px; line-height: 1.5; }
.card { margin-bottom: 12px; padding: 14px; border-radius: $weyai-radius; background: $weyai-card; }
.card-title { display: block; margin-bottom: 8px; font-size: 13px; color: $weyai-text-3; }
.card-head { display: flex; justify-content: space-between; align-items: baseline; }
.card-link { font-size: 13px; color: $weyai-primary; }
.hint { display: block; margin-bottom: 10px; font-size: 13px; color: $weyai-text-2; line-height: 1.6; }
.dot { width: 8px; height: 8px; border-radius: 4px; background: $weyai-border; }
.dot-on { background: $weyai-success; }
.row { display: flex; align-items: center; padding: 10px 0; border-top: 0.5px solid $weyai-border; }
.row:first-of-type { border-top: 0; }
.row-main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.row-title { font-size: 16px; font-weight: 500; }
.row-sub { margin-top: 2px; font-size: 12px; color: $weyai-text-3; }
.row-action { padding: 6px 0 6px 12px; font-size: 13px; color: $weyai-text-3; }
.input { height: 44px; margin-bottom: 10px; padding: 0 12px; border-radius: 8px; background: $weyai-bg; font-size: 15px; }
.primary { margin-bottom: 12px; border-radius: 10px; background: $weyai-primary; color: #fff; font-size: 16px; }
.secondary { margin-bottom: 12px; border-radius: 10px; background: $weyai-card; color: $weyai-text; font-size: 16px; }
</style>
