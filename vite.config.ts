import { defineConfig } from 'vite'
import uni from '@dcloudio/vite-plugin-uni'

export default defineConfig({
  // H5 is also served by @weyai/dsh-remote under /m/, so build with relative asset paths.
  base: './',
  plugins: [uni()],
})
