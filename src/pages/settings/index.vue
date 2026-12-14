<script setup lang="ts">
import { onLoad } from '@dcloudio/uni-app'
import { currentApi, disconnect, resume, store } from '@/app/store'
import { removeConnection } from '@/core/connections'
import { errorText, toast } from '@/app/format'
import Sidebar from '@/components/Sidebar.vue'
import { useWide } from '@/app/layout'

// The web edition shows the conversation list beside this page.
const wide = useWide()

onLoad(() => {
  if (!resume()) uni.reLaunch({ url: '/pages/index/index' })
})

function switchComputer(): void {
  disconnect()
  uni.reLaunch({ url: '/pages/index/index?reason=switch' })
}

const via = (): string => {
  const kind = store.connection?.kind ?? 'lan'
  return kind === 'lan' ? '局域网' : 'WeyAi 公网中转'
}

function unpair(): void {
  const connection = store.connection
  if (connection === null) return
  if (connection.kind === 'relay' || connection.kind === 'browser') {
    // Access through the relay comes with the account: only forget it on this phone.
    removeConnection(connection.id)
    disconnect()
    uni.reLaunch({ url: '/pages/index/index?reason=switch' })
    return
  }
  uni.showModal({
    title: '断开这台电脑？',
    content: '电脑会取消对这台手机的授权，之后需要重新扫码连接。',
    confirmColor: '#e5484d',
    success: async result => {
      if (!result.confirm) return
      const api = currentApi()
      // Stop the live link first: the computer ends it with an "unpaired" notice we do not need.
      disconnect()
      try {
        await api.unpair()
      } catch (error) {
        // Forget it locally anyway: the user asked to disconnect.
        toast(errorText(error))
      }
      removeConnection(connection.id)
      uni.reLaunch({ url: '/pages/index/index?reason=switch' })
    },
  })
}
</script>

<template>
  <view class="shell">
    <Sidebar v-if="wide" />
    <view class="page">
      <view v-if="store.connection" class="card">
        <text class="card-title">当前电脑</text>
        <view class="row"><text class="key">名称</text><text class="value">{{ store.connection.host.name }}</text></view>
        <view class="row"><text class="key">连接方式</text><text class="value">{{ via() }}</text></view>
        <view v-if="store.connection.kind !== 'relay'" class="row"><text class="key">地址</text><text class="value">{{ store.connection.baseUrl }}</text></view>
        <view class="row"><text class="key">WeyAi 版本</text><text class="value">{{ store.connection.host.version }}</text></view>
        <view class="row"><text class="key">连接状态</text><text class="value">{{ store.link === 'open' ? '已连接' : store.link === 'connecting' ? '连接中' : '未连接' }}</text></view>
      </view>
      <button v-if="store.connection?.kind !== 'browser'" class="secondary" @click="switchComputer">切换电脑</button>
      <button v-if="store.connection?.kind === 'relay'" class="danger" @click="unpair">从这台手机移除</button>
      <button v-else-if="store.connection?.kind !== 'browser'" class="danger" @click="unpair">断开并取消授权</button>
      <text class="foot">这里只是显示和操作电脑上的 WeyAi，对话和文件都保存在电脑上。</text>
    </view>
  </view>
</template>

<style lang="scss" scoped>
.shell { display: flex; height: calc(100vh - var(--window-top, 0px)); }
.page { flex: 1; min-width: 0; overflow-y: auto; box-sizing: border-box; padding: 16px; }
@media (min-width: 768px) { .page { max-width: 640px; margin: 0 auto; padding: 32px; } }
.card { margin-bottom: 16px; padding: 14px; border-radius: $weyai-radius; background: $weyai-card; }
.card-title { display: block; margin-bottom: 6px; font-size: 13px; color: $weyai-text-3; }
.row { display: flex; padding: 8px 0; border-top: 0.5px solid $weyai-border; font-size: 15px; }
.row:first-of-type { border-top: 0; }
.key { flex: none; width: 96px; color: $weyai-text-2; }
.value { flex: 1; min-width: 0; word-break: break-all; text-align: right; }
.secondary { margin-bottom: 12px; border-radius: 10px; background: $weyai-card; font-size: 16px; }
.danger { margin-bottom: 12px; border-radius: 10px; background: $weyai-card; color: $weyai-danger; font-size: 16px; }
.foot { display: block; margin-top: 8px; font-size: 12px; color: $weyai-text-3; text-align: center; line-height: 1.6; }
</style>
