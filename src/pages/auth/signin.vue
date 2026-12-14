<script setup lang="ts">
/**
 * WeyAi account sign-in for public access, in a web view on the relay's sign-in page.
 * - App: the relay sends the page to `weyai-mobile://auth/relay-callback?…`; the web view's URL hook catches it.
 * - Mini program: the relay's page calls `wx.miniProgram.redirectTo('/pages/auth/relay-callback?…')` by itself.
 */
import { ref } from 'vue'
import { onLoad, onReady } from '@dcloudio/uni-app'
import { APP_CALLBACK, beginSignIn, callbackParams, completeSignIn } from '@/core/relay'
import { relayEnv } from '@/app/relayEnv'
import { toast } from '@/app/format'

const url = ref('')
let finished = false

async function finish(callback: string): Promise<void> {
  if (finished) return
  finished = true
  const result = await completeSignIn(relayEnv(), callbackParams(callback))
  if (!result.ok && result.reason !== 'cancelled') toast(result.reason === 'remote_disabled' ? '这个账号没有开通公网访问。' : '登录没有完成，请重试。')
  uni.reLaunch({ url: `/pages/index/index?reason=${result.ok ? 'signed-in' : 'sign-in-failed'}` })
}

onLoad(async query => {
  url.value = await beginSignIn(relayEnv(), { switchAccount: query?.switch === '1' })
})

// #ifdef APP-PLUS
type PlusWebview = { children(): PlusWebview[]; overrideUrlLoading(options: { mode: string; match: string }, callback: (event: { url: string }) => void): void }
onReady(() => {
  const pages = getCurrentPages()
  const page = pages[pages.length - 1] as unknown as { $getAppWebview(): PlusWebview }
  // The <web-view> child appears shortly after the page is ready.
  const hook = (attempt: number): void => {
    const child = page.$getAppWebview().children()[0]
    if (child === undefined) {
      if (attempt < 20) setTimeout(() => hook(attempt + 1), 100)
      return
    }
    child.overrideUrlLoading({ mode: 'reject', match: `${APP_CALLBACK.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}.*` }, event => { void finish(event.url) })
  }
  hook(0)
})
// #endif
</script>

<template>
  <web-view v-if="url" :src="url" />
</template>
