<script setup lang="ts">
import { computed } from 'vue'
import { onLoad, onPullDownRefresh, onReachBottom, onShow } from '@dcloudio/uni-app'
import SessionList from '@/components/SessionList.vue'
import { loadMoreSessions, refreshSessions, resume, store, watchSession } from '@/app/store'
import { isWide, openChat, openSettings } from '@/app/layout'
import { errorText, toast } from '@/app/format'
import type { SessionSummary } from '@/core/api/types'

const linkText = computed(() => store.link === 'open' ? '' : store.link === 'connecting' ? '正在连接电脑…' : '未连接')

onLoad(() => {
  if (!resume()) {
    uni.reLaunch({ url: '/pages/index/index' })
    return
  }
  // The web edition lists conversations beside the page: start with a new chat there.
  if (isWide()) {
    uni.redirectTo({ url: '/pages/chat/index' })
    return
  }
  if (store.connection !== null) uni.setNavigationBarTitle({ title: store.connection.host.name })
})

onShow(() => {
  watchSession(null)
  store.activeSessionId = null
  if (store.connection !== null) void refreshSessions()
})

onPullDownRefresh(async () => {
  try {
    await refreshSessions()
  } finally {
    uni.stopPullDownRefresh()
  }
})

onReachBottom(async () => {
  try {
    await loadMoreSessions()
  } catch (error) {
    toast(errorText(error))
  }
})

function open(session: SessionSummary): void {
  openChat(session.id)
}
</script>

<template>
  <view class="page">
    <view v-if="linkText" class="link">{{ linkText }}</view>

    <view class="toolbar">
      <text class="toolbar-title">对话</text>
      <text class="toolbar-action" @click="openSettings">设置</text>
    </view>

    <SessionList :sessions="store.sessions" :loaded="store.sessionsLoaded" @open="open" />

    <view v-if="store.sessionsNext" class="more">上拉加载更多</view>

    <view class="fab" @click="openChat()">＋ 新对话</view>
  </view>
</template>

<style lang="scss" scoped>
.page { padding: 8px 12px calc(96px + env(safe-area-inset-bottom)); }
.link { margin: 0 4px 8px; padding: 8px 12px; border-radius: 8px; background: $weyai-primary-weak; color: $weyai-primary; font-size: 13px; }
.toolbar { display: flex; align-items: center; justify-content: space-between; padding: 4px 4px 10px; }
.toolbar-title { font-size: 13px; color: $weyai-text-3; }
.toolbar-action { font-size: 14px; color: $weyai-primary; }
.more { padding: 12px; text-align: center; font-size: 12px; color: $weyai-text-3; }
.fab { position: fixed; left: 50%; bottom: calc(24px + env(safe-area-inset-bottom)); transform: translateX(-50%); padding: 12px 28px; border-radius: 24px; background: $weyai-primary; color: #fff; font-size: 16px; box-shadow: 0 6px 16px rgba(65, 118, 230, 0.35); }
</style>
