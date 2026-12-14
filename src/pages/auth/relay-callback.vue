<script setup lang="ts">
/**
 * Mini program: the relay's sign-in page returns here with `?code&app_state` (or `?error&app_state`) through
 * `wx.miniProgram.redirectTo`. The path is fixed by the relay (WeyAi 2.x docs/fork/16): keep it.
 */
import { onLoad } from '@dcloudio/uni-app'
import { callbackParams, completeSignIn } from '@/core/relay'
import { relayEnv } from '@/app/relayEnv'
import { toast } from '@/app/format'

onLoad(async query => {
  const result = await completeSignIn(relayEnv(), callbackParams(query ?? {}))
  if (!result.ok && result.reason !== 'cancelled') toast(result.reason === 'remote_disabled' ? '这个账号没有开通公网访问。' : '登录没有完成，请重试。')
  uni.reLaunch({ url: `/pages/index/index?reason=${result.ok ? 'signed-in' : 'sign-in-failed'}` })
})
</script>

<template>
  <view class="page"><text class="text">正在登录…</text></view>
</template>

<style lang="scss" scoped>
.page { display: flex; align-items: center; justify-content: center; height: 60vh; }
.text { color: $weyai-text-3; font-size: 14px; }
</style>
