<script setup lang="ts">
import { reactive } from 'vue'
import type { Question, QuestionAnswer } from '@/core/api/types'

const props = defineProps<{ question: Question; busy: boolean }>()
const emit = defineEmits<{
  (event: 'answer', answers: QuestionAnswer[]): void
  (event: 'dismiss'): void
}>()

const chosen = reactive<Record<string, string[]>>({})
const texts = reactive<Record<string, string>>({})

function pick(itemId: string, optionId: string, multiple: boolean): void {
  const current = chosen[itemId] ?? []
  if (multiple) chosen[itemId] = current.includes(optionId) ? current.filter(id => id !== optionId) : [...current, optionId]
  else chosen[itemId] = current[0] === optionId ? [] : [optionId]
}

function submit(): void {
  emit('answer', props.question.items.map(item => {
    const text = (texts[item.id] ?? '').trim()
    return { itemId: item.id, optionIds: chosen[item.id] ?? [], ...(text === '' ? {} : { text }) }
  }))
}
</script>

<template>
  <view class="card">
    <text class="label">WeyAi 想问你</text>
    <view v-for="item in question.items" :key="item.id" class="item">
      <text class="text">{{ item.text }}</text>
      <view
        v-for="option in item.options"
        :key="option.id"
        :class="['option', (chosen[item.id] ?? []).includes(option.id) ? 'option-on' : '']"
        @click="pick(item.id, option.id, item.multiple)"
      >
        <text class="option-label">{{ option.label }}</text>
        <text v-if="option.description" class="option-desc">{{ option.description }}</text>
      </view>
      <input v-if="item.allowText" v-model="texts[item.id]" class="input" placeholder="其他回答（可选）" />
    </view>
    <view class="actions">
      <button size="mini" class="action" :disabled="busy" @click="emit('dismiss')">跳过</button>
      <button size="mini" class="action action-primary" :disabled="busy" @click="submit">提交</button>
    </view>
  </view>
</template>

<style lang="scss" scoped>
.card { margin: 10px 0; padding: 12px; border: 1px solid #c9d8fb; border-radius: $weyai-radius; background: #f5f8ff; }
.label { display: block; font-size: 12px; color: $weyai-primary; }
.item { margin-top: 8px; }
.text { display: block; font-size: 15px; font-weight: 500; line-height: 1.5; }
.option { margin-top: 6px; padding: 8px 10px; border: 1px solid $weyai-border; border-radius: 8px; background: #fff; }
.option-on { border-color: $weyai-primary; background: $weyai-primary-weak; }
.option-label { display: block; font-size: 14px; }
.option-desc { display: block; margin-top: 2px; font-size: 12px; color: $weyai-text-3; }
.input { height: 40px; margin-top: 6px; padding: 0 10px; border-radius: 8px; background: #fff; font-size: 14px; }
.actions { display: flex; justify-content: flex-end; margin-top: 10px; gap: 8px; }
.action { margin: 0; border-radius: 8px; font-size: 14px; background: #fff; }
.action-primary { background: $weyai-primary; color: #fff; }
</style>
