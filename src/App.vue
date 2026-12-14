<script setup lang="ts">
import { onShow } from '@dcloudio/uni-app'
import { wake } from './app/store'

// Back in the foreground: reconnect at once instead of waiting for the retry timer.
onShow(() => wake())
</script>

<style lang="scss">
page {
  background-color: $weyai-bg;
  color: $weyai-text;
  font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', 'Helvetica Neue', sans-serif;
  font-size: 15px;
}
</style>
