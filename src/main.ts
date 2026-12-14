import { createSSRApp } from 'vue'
import App from './App.vue'
import { installUniPlatform } from './platform/uni'

installUniPlatform()

export function createApp() {
  const app = createSSRApp(App)
  return { app }
}
