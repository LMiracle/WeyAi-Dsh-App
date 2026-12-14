<script setup lang="ts">
/**
 * The web edition's sidebar (H5 on wide screens, see `useWide`): the computer, a new-chat button and the
 * conversation list, rendered by the chat and settings pages beside their content.
 */
import { computed } from 'vue'
import SessionList from '@/components/SessionList.vue'
import { loadMoreSessions, store } from '@/app/store'
import { openChat, openSettings } from '@/app/layout'
import { errorText, toast } from '@/app/format'
import type { SessionSummary } from '@/core/api/types'

const linkText = computed(() => store.link === 'open' ? '已连接' : store.link === 'connecting' ? '连接中…' : '未连接')

function open(session: SessionSummary): void {
  if (session.id !== store.activeSessionId) openChat(session.id)
}

async function more(): Promise<void> {
  try {
    await loadMoreSessions()
  } catch (error) {
    toast(errorText(error))
  }
}
</script>

<template>
  <view class="side">
    <view class="head">
      <image class="logo" src="/static/logo.png" mode="aspectFit" />
      <view class="computer">
        <text class="name">{{ store.connection?.host.name ?? 'WeyAi' }}</text>
        <text :class="['link', store.link === 'open' ? 'link-on' : '']">{{ linkText }}</text>
      </view>
    </view>
    <view class="new" @click="openChat()">＋ 新对话</view>
    <scroll-view class="list" scroll-y @scrolltolower="more">
      <SessionList :sessions="store.sessions" :loaded="store.sessionsLoaded" :active-id="store.activeSessionId" compact @open="open" />
      <view v-if="store.sessionsNext" class="more" @click="more">加载更多</view>
    </scroll-view>
    <view class="foot" @click="openSettings">设置</view>
  </view>
</template>

<style lang="scss" scoped>
.side { display: flex; flex-direction: column; width: 280px; flex: none; height: 100%; box-sizing: border-box; padding: 16px 12px; background: #f0f2f5; border-right: 0.5px solid $weyai-border; }
.head { display: flex; align-items: center; padding: 0 4px 14px; }
.logo { width: 32px; height: 32px; border-radius: 8px; flex: none; }
.computer { display: flex; flex-direction: column; min-width: 0; margin-left: 10px; }
.name { font-size: 15px; font-weight: 600; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.link { font-size: 12px; color: $weyai-text-3; }
.link-on { color: $weyai-success; }
.new { margin-bottom: 12px; padding: 9px 12px; border-radius: 8px; background: $weyai-primary; color: #fff; font-size: 14px; text-align: center; cursor: pointer; }
.list { flex: 1; min-height: 0; }
.more { padding: 10px; text-align: center; font-size: 12px; color: $weyai-text-3; cursor: pointer; }
.foot { padding: 10px 12px 0; border-top: 0.5px solid $weyai-border; font-size: 14px; color: $weyai-text-2; cursor: pointer; }
</style>
