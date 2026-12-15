<script setup lang="ts">
/** One generated picture, video or sound below its tool card (images of `weyai_generate_image` and the like). */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { ToolMedia } from '@/core/api/types'
import { fileName, mediaSource } from '@/app/media'

const props = defineProps<{ media: ToolMedia }>()

const src = ref('')
const failure = ref('')
const playing = ref(false)
let audio: UniApp.InnerAudioContext | null = null

async function load(): Promise<void> {
  failure.value = ''
  try {
    src.value = await mediaSource(props.media.path)
  } catch (error) {
    failure.value = error instanceof Error ? error.message : String(error)
  }
}

function preview(): void {
  if (src.value !== '') uni.previewImage({ urls: [src.value], current: src.value })
}

function toggleAudio(): void {
  if (src.value === '') return
  if (audio === null) {
    audio = uni.createInnerAudioContext()
    audio.src = src.value
    audio.onEnded(() => { playing.value = false })
    audio.onError(() => { playing.value = false })
  }
  if (playing.value) audio.pause()
  else audio.play()
  playing.value = !playing.value
}

onMounted(() => { void load() })
onBeforeUnmount(() => { audio?.destroy() })
</script>

<template>
  <view class="media" @click.stop>
    <view v-if="failure" class="placeholder" @click="load">{{ failure }}，点击重试</view>
    <view v-else-if="src === ''" class="placeholder">正在加载{{ media.kind === 'image' ? '图片' : media.kind === 'video' ? '视频' : '音频' }}…</view>
    <image v-else-if="media.kind === 'image'" class="image" :src="src" mode="widthFix" @click="preview" />
    <video v-else-if="media.kind === 'video'" class="video" :src="src" controls />
    <view v-else class="audio" @click="toggleAudio">
      <text class="audio-button">{{ playing ? '❚❚' : '▶' }}</text>
      <text class="audio-name">{{ fileName(media.path) }}</text>
    </view>
  </view>
</template>

<style lang="scss" scoped>
.media { margin-top: 8px; }
.placeholder { padding: 24px 12px; border-radius: 8px; background: #f7f8fa; text-align: center; font-size: 13px; color: $weyai-text-3; }
.image { display: block; width: 100%; max-width: 360px; border-radius: 8px; background: #f7f8fa; }
.video { display: block; width: 100%; max-width: 360px; border-radius: 8px; }
.audio { display: flex; align-items: center; padding: 10px 12px; border-radius: 8px; background: #f7f8fa; }
.audio-button { width: 28px; color: $weyai-primary; font-size: 16px; }
.audio-name { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 13px; color: $weyai-text-2; }
</style>
