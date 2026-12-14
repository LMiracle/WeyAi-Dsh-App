<script setup lang="ts">
import type { Approval, ApprovalOption } from '@/core/api/types'

defineProps<{ approval: Approval; busy: boolean }>()
const emit = defineEmits<{ (event: 'answer', option: ApprovalOption): void }>()
</script>

<template>
  <view class="card">
    <text class="label">需要你确认</text>
    <text class="title">{{ approval.title }}</text>
    <text v-if="approval.detail" class="detail" selectable user-select>{{ approval.detail }}</text>
    <view class="actions">
      <button
        v-for="option in approval.options"
        :key="option.id"
        size="mini"
        :class="['action', `action-${option.kind}`]"
        :disabled="busy"
        @click="emit('answer', option)"
      >{{ option.label }}</button>
    </view>
  </view>
</template>

<style lang="scss" scoped>
.card { margin: 10px 0; padding: 12px; border: 1px solid #f3d19e; border-radius: $weyai-radius; background: #fffaf2; }
.label { display: block; font-size: 12px; color: $weyai-warning; }
.title { display: block; margin-top: 4px; font-size: 15px; font-weight: 500; word-break: break-word; }
.detail { display: block; margin-top: 6px; padding: 8px; border-radius: 6px; background: #fff; font-family: Menlo, Consolas, monospace; font-size: 12px; line-height: 1.5; white-space: pre-wrap; word-break: break-all; color: $weyai-text-2; max-height: 200px; overflow: auto; }
.actions { display: flex; flex-wrap: wrap; margin-top: 10px; gap: 8px; }
.action { margin: 0; border-radius: 8px; font-size: 14px; background: #fff; color: $weyai-text; }
.action-allow { background: $weyai-primary; color: #fff; }
.action-deny { color: $weyai-danger; }
</style>
