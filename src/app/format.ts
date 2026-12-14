/** Display helpers shared by pages. */

import { ApiError, NetworkError } from '@/core/api/client'

export function relativeTime(at: number, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - at) / 1000))
  if (seconds < 60) return '刚刚'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} 分钟前`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} 小时前`
  const date = new Date(at)
  const today = new Date(now)
  const sameYear = date.getFullYear() === today.getFullYear()
  const md = `${date.getMonth() + 1}月${date.getDate()}日`
  return sameYear ? md : `${date.getFullYear()}年${md}`
}

/** A sentence for a failed call. */
export function errorText(error: unknown): string {
  if (error instanceof NetworkError) return '连不上电脑。请确认手机和电脑在同一网络，且电脑上的 WeyAi 已打开手机访问。'
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'pair_code_invalid': return '配对码无效或已过期，请在电脑上重新生成二维码。'
      case 'unauthorized': return '这台电脑已不再信任此手机，请重新配对。'
      case 'session_busy': return '这个会话正在运行，请等它结束或先停止。'
      case 'not_found': return '内容不存在或已被删除。'
      case 'attachment_invalid': return '当前模型不能看图，或者图片超出了模型的限制。请在电脑上换一个支持图片的模型后再试。'
      case 'too_many_images': return '每条消息最多带 4 张图片。'
      case 'image_too_large': return '图片太大，每张不能超过 8 MB。'
      // The relay's own answers (public access).
      case 'DEVICE_OFFLINE': return '这台电脑现在不在线。请确认电脑开着、WeyAi 在运行，并打开了「公网访问」。'
      case 'DEVICE_NOT_FOUND': return '找不到这台电脑。它可能已被移除，或者不属于当前登录的账号。'
      case 'DEVICE_BUSY': case 'RATE_LIMITED': case 'TOO_MANY_CONNECTIONS': return '电脑暂时忙不过来，请稍后再试。'
      case 'DEVICE_UNREACHABLE': return '电脑没有正常响应，请稍后再试。'
      case 'UNAUTHENTICATED': return 'WeyAi 账号登录已过期，请重新登录。'
      case 'REMOTE_DISABLED': return '这个账号没有开通公网访问。'
      default: return error.message
    }
  }
  return error instanceof Error ? error.message : String(error)
}

export function toast(text: string): void {
  uni.showToast({ title: text, icon: 'none', duration: 2500 })
}
