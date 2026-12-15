<script setup lang="ts">
import { computed, ref } from 'vue'
import { markdownToHtml } from '@/core/markdown'
import type { ImagePart, Message, ToolPart } from '@/core/api/types'
import ToolMediaView from './ToolMediaView.vue'
import MessageImage from './MessageImage.vue'

const props = defineProps<{ message: Message }>()

const open = ref<Record<number, boolean>>({})
const toggle = (index: number): void => {
  open.value = { ...open.value, [index]: !open.value[index] }
}

const isUser = computed(() => props.message.role === 'user')
const images = computed(() => props.message.parts.filter((part): part is ImagePart => part.kind === 'image'))
const userText = computed(() => props.message.parts.map(part => part.kind === 'text' ? part.text : '').join('\n').trim())

const STATUS: Record<ToolPart['status'], string> = { running: '运行中', done: '完成', error: '失败', cancelled: '已取消' }
</script>

<template>
  <view v-if="isUser" class="user">
    <view v-if="images.length" class="user-images">
      <MessageImage v-for="image in images" :key="image.ref" :image="image" :all="images" />
    </view>
    <text v-if="userText" class="user-bubble" selectable user-select>{{ userText }}</text>
  </view>
  <view v-else-if="message.role === 'system'" class="system">
    <text>{{ userText }}</text>
  </view>
  <view v-else class="assistant">
    <block v-for="(part, index) in message.parts" :key="index">
      <rich-text v-if="part.kind === 'text' && part.text" class="text" :nodes="markdownToHtml(part.text)" />
      <view v-else-if="part.kind === 'reasoning' && part.text" class="reasoning" @click="toggle(index)">
        <text class="reasoning-head">{{ open[index] ? '▾' : '▸' }} 思考过程</text>
        <text v-if="open[index]" class="reasoning-body" selectable user-select>{{ part.text }}</text>
      </view>
      <view v-else-if="part.kind === 'tool'" class="tool" :class="`tool-${part.status}`" @click="toggle(index)">
        <view class="tool-head">
          <text class="tool-name">{{ part.name }}</text>
          <text class="tool-title">{{ part.title }}</text>
          <text class="tool-status">{{ STATUS[part.status] }}</text>
        </view>
        <view v-if="open[index]" class="tool-body">
          <text v-if="part.input" class="tool-code" selectable user-select>{{ part.input }}</text>
          <text v-if="part.output" class="tool-code" selectable user-select>{{ part.output }}</text>
        </view>
        <ToolMediaView v-for="item in part.media ?? []" :key="item.path" :media="item" />
      </view>
    </block>
    <view v-if="message.error" class="error">{{ message.error }}</view>
  </view>
</template>

<style lang="scss" scoped>
.user { display: flex; flex-direction: column; align-items: flex-end; margin: 10px 0; }
.user-images { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; max-width: 82%; margin-bottom: 6px; }
.user-bubble { max-width: 82%; padding: 10px 12px; border-radius: 14px 14px 4px 14px; background: $weyai-primary; color: #fff; font-size: 15px; line-height: 1.6; white-space: pre-wrap; word-break: break-word; }
.system { margin: 8px 0; text-align: center; font-size: 12px; color: $weyai-text-3; }
.assistant { margin: 10px 0; font-size: 15px; color: $weyai-text; }
.text { display: block; }
.reasoning { margin: 6px 0; padding: 8px 10px; border-radius: 8px; background: #f2f3f5; }
.reasoning-head { font-size: 13px; color: $weyai-text-3; }
.reasoning-body { display: block; margin-top: 6px; font-size: 13px; line-height: 1.6; color: $weyai-text-2; white-space: pre-wrap; }
.tool { margin: 6px 0; padding: 8px 10px; border: 0.5px solid $weyai-border; border-radius: 8px; background: $weyai-card; }
.tool-head { display: flex; align-items: center; font-size: 13px; }
.tool-name { flex: none; margin-right: 8px; padding: 0 6px; border-radius: 4px; background: #f2f3f5; color: $weyai-text-2; font-family: Menlo, Consolas, monospace; font-size: 12px; }
.tool-title { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: $weyai-text-2; }
.tool-status { flex: none; margin-left: 8px; font-size: 12px; color: $weyai-text-3; }
.tool-running .tool-status { color: $weyai-primary; }
.tool-error .tool-status { color: $weyai-danger; }
.tool-body { margin-top: 8px; }
.tool-code { display: block; margin-top: 6px; padding: 8px; border-radius: 6px; background: #f7f8fa; font-family: Menlo, Consolas, monospace; font-size: 12px; line-height: 1.5; white-space: pre-wrap; word-break: break-all; color: $weyai-text-2; }
.error { margin-top: 6px; padding: 8px 10px; border-radius: 8px; background: #fff3f3; color: #a10c0c; font-size: 13px; }
</style>
