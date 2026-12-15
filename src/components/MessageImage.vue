<script setup lang="ts">
/** One picture of a user message, downloaded from the computer; tap to view all pictures of the message. */
import { computed, onMounted, ref } from 'vue'
import type { ImagePart } from '@/core/api/types'
import { imageSource } from '@/app/media'

const props = defineProps<{ image: ImagePart; all: ImagePart[] }>()

const src = ref('')
const failed = ref(false)
// Room kept before the picture arrives: at most 160 px wide and 200 px high, in the picture's own proportions.
const box = computed(() => {
  const { width, height } = props.image
  if (!(width > 0 && height > 0)) return { width: '120px', height: '120px' }
  const scale = Math.min(160 / width, 200 / height, 1)
  return { width: `${Math.round(width * scale)}px`, height: `${Math.round(height * scale)}px` }
})

async function load(): Promise<void> {
  failed.value = false
  try {
    src.value = await imageSource(props.image.ref)
  } catch {
    failed.value = true
  }
}

async function preview(): Promise<void> {
  if (src.value === '') return
  const urls = await Promise.all(props.all.map(image => imageSource(image.ref).catch(() => '')))
  uni.previewImage({ urls: urls.filter(url => url !== ''), current: src.value })
}

onMounted(() => { void load() })
</script>

<template>
  <view class="picture" :style="box">
    <view v-if="failed" class="placeholder" @click="load">图片加载失败，点击重试</view>
    <view v-else-if="src === ''" class="placeholder">图片加载中…</view>
    <image v-else class="image" :src="src" mode="aspectFill" @click="preview" />
  </view>
</template>

<style lang="scss" scoped>
.picture { overflow: hidden; border-radius: 10px; background: #f2f3f5; }
.image { display: block; width: 100%; height: 100%; }
.placeholder { display: flex; align-items: center; justify-content: center; height: 100%; padding: 0 8px; font-size: 12px; text-align: center; color: $weyai-text-3; }
</style>
