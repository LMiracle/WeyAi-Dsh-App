<script setup lang="ts">
/** The conversation list: the phone's list page and the web edition's left window. */
import { relativeTime } from '@/app/format'
import type { SessionSummary } from '@/core/api/types'

defineProps<{ sessions: SessionSummary[]; loaded: boolean; activeId?: string | null; compact?: boolean }>()
const emit = defineEmits<{ (event: 'open', session: SessionSummary): void }>()
</script>

<template>
  <view>
    <view v-if="loaded && sessions.length === 0" class="empty">
      <text>还没有对话</text>
      <text class="empty-sub">点「新对话」开始第一个对话</text>
    </view>
    <view
      v-for="item in sessions"
      :key="item.id"
      :class="['item', compact ? 'item-compact' : '', item.id === activeId ? 'item-active' : '']"
      @click="emit('open', item)"
    >
      <view class="item-head">
        <text class="item-title">{{ item.title || '新对话' }}</text>
        <text class="item-time">{{ relativeTime(item.updatedAt) }}</text>
      </view>
      <view v-if="item.pending > 0 || item.running || item.workspace || (!compact && item.model)" class="item-meta">
        <text v-if="item.pending > 0" class="badge badge-warn">待你确认</text>
        <text v-else-if="item.running" class="badge">运行中</text>
        <text v-if="item.workspace" class="meta">{{ item.workspace }}</text>
        <text v-if="!compact && item.model" class="meta">{{ item.model }}</text>
      </view>
    </view>
  </view>
</template>

<style lang="scss" scoped>
.empty { display: flex; flex-direction: column; align-items: center; padding: 80px 0; color: $weyai-text-2; }
.empty-sub { margin-top: 6px; font-size: 13px; color: $weyai-text-3; }
.item { margin-bottom: 8px; padding: 14px; border-radius: $weyai-radius; background: $weyai-card; cursor: pointer; }
.item-compact { margin-bottom: 2px; padding: 10px 12px; border-radius: 8px; background: transparent; }
.item-compact:hover { background: rgba(0, 0, 0, 0.04); }
.item-active, .item-active:hover { background: $weyai-primary-weak; }
.item-head { display: flex; align-items: baseline; }
.item-title { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 16px; font-weight: 500; }
.item-compact .item-title { font-size: 14px; font-weight: 400; }
.item-time { margin-left: 8px; font-size: 12px; color: $weyai-text-3; flex: none; }
.item-meta { display: flex; flex-wrap: wrap; align-items: center; margin-top: 6px; }
.item-compact .item-meta { margin-top: 4px; }
.meta { margin-right: 10px; font-size: 12px; color: $weyai-text-3; }
.badge { margin-right: 10px; padding: 1px 8px; border-radius: 10px; background: $weyai-primary-weak; color: $weyai-primary; font-size: 12px; }
.badge-warn { background: #fff4e5; color: $weyai-warning; }
</style>
