/**
 * Wide screens (the web edition: H5 in a computer browser) show the conversation list beside the chat and settings
 * pages (components/Sidebar.vue); phones keep one page at a time. Same pages, same logic.
 */
import { onUnmounted, ref, type Ref } from 'vue'

/** Width from which the list sits beside the page; keep in step with the pages' `@media (min-width: 768px)`. */
export const WIDE_MIN_WIDTH = 768

export function isWide(): boolean {
  let wide = false
  // #ifdef H5
  wide = typeof window !== 'undefined' && window.matchMedia(`(min-width: ${WIDE_MIN_WIDTH}px)`).matches
  // #endif
  return wide
}

/** `isWide()` that follows the window size (call in a component's setup). */
export function useWide(): Ref<boolean> {
  const wide = ref(isWide())
  // #ifdef H5
  const update = (): void => { wide.value = isWide() }
  window.addEventListener('resize', update)
  onUnmounted(() => window.removeEventListener('resize', update))
  // #endif
  return wide
}

/** Open a conversation (or a new one). On wide screens the page beside the list is replaced, not stacked. */
export function openChat(sessionId?: string): void {
  const url = sessionId === undefined ? '/pages/chat/index' : `/pages/chat/index?id=${encodeURIComponent(sessionId)}`
  if (isWide()) uni.redirectTo({ url })
  else uni.navigateTo({ url })
}

export function openSettings(): void {
  if (isWide()) uni.redirectTo({ url: '/pages/settings/index' })
  else uni.navigateTo({ url: '/pages/settings/index' })
}
