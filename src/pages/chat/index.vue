<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref } from 'vue'
import { onLoad, onUnload } from '@dcloudio/uni-app'
import MessageItem from '@/components/MessageItem.vue'
import ApprovalCard from '@/components/ApprovalCard.vue'
import QuestionCard from '@/components/QuestionCard.vue'
import { applyEvent, emptyChat, mergePage, type ChatState } from '@/core/chat'
import type { ApprovalOption, Question, QuestionAnswer } from '@/core/api/types'
import { currentApi, handleAuthError, onEvent, onResync, resume, store, watchSession } from '@/app/store'
import { errorText, toast } from '@/app/format'
import Sidebar from '@/components/Sidebar.vue'
import { useWide } from '@/app/layout'
import { fromFiles, pickImages, toInputs, type PickedImage } from '@/app/images'
import { MAX_IMAGES } from '@/core/api/types'

// The web edition shows the conversation list beside this page.
const wide = useWide()

const chat = ref<ChatState>(emptyChat(''))
const draft = ref('')
const images = ref<PickedImage[]>([])
/** H5: a file is being dragged over the page. */
const dragging = ref(false)
const sending = ref(false)
const answering = ref(false)
const loadingOlder = ref(false)
const anchor = ref('')
let unsubscribe: (() => void)[] = []

function scrollToEnd(): void {
  void nextTick(() => {
    anchor.value = ''
    void nextTick(() => {
      anchor.value = 'chat-end'
    })
  })
}

function setTitle(): void {
  const title = chat.value.session?.title
  uni.setNavigationBarTitle({ title: title !== undefined && title !== '' ? title : '新对话' })
}

async function load(): Promise<void> {
  const id = chat.value.sessionId
  if (id === '') return
  try {
    const api = currentApi()
    const [detail, page] = await Promise.all([api.getSession(id), api.messages(id)])
    if (chat.value.sessionId !== id) return
    chat.value = {
      ...mergePage(chat.value, page.items, page.before, false),
      session: detail.session,
      running: detail.session.running,
      approvals: detail.approvals,
      questions: detail.questions,
    }
    setTitle()
    scrollToEnd()
  } catch (error) {
    try {
      handleAuthError(error)
    } catch {
      toast(errorText(error))
    }
  }
}

async function loadOlder(): Promise<void> {
  const { sessionId, before } = chat.value
  if (sessionId === '' || before === null || loadingOlder.value) return
  loadingOlder.value = true
  try {
    const page = await currentApi().messages(sessionId, before)
    chat.value = mergePage(chat.value, page.items, page.before, true)
  } catch (error) {
    toast(errorText(error))
  } finally {
    loadingOlder.value = false
  }
}

onLoad(query => {
  if (!resume()) {
    uni.reLaunch({ url: '/pages/index/index' })
    return
  }
  const id = typeof query?.id === 'string' ? decodeURIComponent(query.id) : ''
  chat.value = emptyChat(id)
  store.activeSessionId = id === '' ? null : id
  setTitle()
  unsubscribe = [
    onEvent(event => {
      const before = chat.value
      chat.value = applyEvent(chat.value, event)
      if (chat.value !== before) {
        if (event.type === 'session') setTitle()
        if (event.type === 'delta' || event.type === 'message' || event.type === 'approval' || event.type === 'question') scrollToEnd()
      }
    }),
    onResync(() => void load()),
  ]
  if (id !== '') {
    watchSession(id)
    void load()
  }
})

onUnload(() => {
  for (const off of unsubscribe) off()
  unsubscribe = []
  watchSession(null)
  if (store.activeSessionId === chat.value.sessionId) store.activeSessionId = null
})

async function addImages(next: Promise<PickedImage[]>): Promise<void> {
  try {
    const added = await next
    images.value = [...images.value, ...added].slice(0, MAX_IMAGES)
  } catch (error) {
    toast(error instanceof Error ? error.message : String(error))
  }
}

function pick(): void {
  const room = MAX_IMAGES - images.value.length
  if (room <= 0) {
    toast(`每条消息最多带 ${MAX_IMAGES} 张图片。`)
    return
  }
  void addImages(pickImages(room))
}

function removeImage(index: number): void {
  images.value = images.value.filter((_, at) => at !== index)
}

async function send(): Promise<void> {
  const text = draft.value.trim()
  const attached = images.value
  if ((text === '' && attached.length === 0) || sending.value) return
  sending.value = true
  try {
    const api = currentApi()
    if (chat.value.sessionId === '') {
      const session = await api.createSession(text, toInputs(attached))
      chat.value = { ...emptyChat(session.id), session, running: session.running }
      store.activeSessionId = session.id
      watchSession(session.id)
      setTitle()
      draft.value = ''
      images.value = []
      void load()
    } else {
      await api.prompt(chat.value.sessionId, text, toInputs(attached))
      draft.value = ''
      images.value = []
      chat.value = { ...chat.value, running: true, error: null }
    }
    scrollToEnd()
  } catch (error) {
    toast(errorText(error))
  } finally {
    sending.value = false
  }
}

// #ifdef H5
// The web edition: Enter sends (Shift+Enter for a new line), images can be pasted or dropped onto the page.
const onKeydown = (event: KeyboardEvent): void => {
  const target = event.target as HTMLElement | null
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing || target?.tagName !== 'TEXTAREA' || target.closest('.composer') === null) return
  event.preventDefault()
  void send()
}
const onPaste = (event: ClipboardEvent): void => {
  const files = Array.from(event.clipboardData?.files ?? []).filter(file => file.type.startsWith('image/'))
  if (files.length === 0) return
  event.preventDefault()
  void addImages(fromFiles(files, MAX_IMAGES - images.value.length))
}
const hasFiles = (event: DragEvent): boolean => Array.from(event.dataTransfer?.types ?? []).includes('Files')
const onDragOver = (event: DragEvent): void => {
  if (!hasFiles(event)) return
  event.preventDefault()
  dragging.value = true
}
const onDragLeave = (event: DragEvent): void => {
  if (event.relatedTarget === null) dragging.value = false
}
const onDrop = (event: DragEvent): void => {
  if (!hasFiles(event)) return
  event.preventDefault()
  dragging.value = false
  void addImages(fromFiles(event.dataTransfer?.files ?? [], MAX_IMAGES - images.value.length))
}
onMounted(() => {
  document.addEventListener('keydown', onKeydown)
  document.addEventListener('paste', onPaste)
  document.addEventListener('dragover', onDragOver)
  document.addEventListener('dragleave', onDragLeave)
  document.addEventListener('drop', onDrop)
})
onUnmounted(() => {
  document.removeEventListener('keydown', onKeydown)
  document.removeEventListener('paste', onPaste)
  document.removeEventListener('dragover', onDragOver)
  document.removeEventListener('dragleave', onDragLeave)
  document.removeEventListener('drop', onDrop)
})
// #endif

async function stop(): Promise<void> {
  try {
    await currentApi().cancel(chat.value.sessionId)
  } catch (error) {
    toast(errorText(error))
  }
}

async function answerApproval(approvalId: string, option: ApprovalOption): Promise<void> {
  answering.value = true
  try {
    await currentApi().answerApproval(chat.value.sessionId, approvalId, option.id)
    chat.value = applyEvent(chat.value, { type: 'resolved', sessionId: chat.value.sessionId, id: approvalId })
  } catch (error) {
    toast(errorText(error))
  } finally {
    answering.value = false
  }
}

async function answerQuestion(question: Question, answers: QuestionAnswer[] | null): Promise<void> {
  answering.value = true
  try {
    const api = currentApi()
    if (answers === null) await api.dismissQuestion(question.sessionId, question.id)
    else await api.answerQuestion(question.sessionId, question.id, answers)
    chat.value = applyEvent(chat.value, { type: 'resolved', sessionId: question.sessionId, id: question.id })
  } catch (error) {
    toast(errorText(error))
  } finally {
    answering.value = false
  }
}
</script>

<template>
  <view class="shell">
    <Sidebar v-if="wide" />
    <view class="page">
      <view v-if="dragging" class="drop">松开以添加图片</view>
      <view v-if="store.link !== 'open'" class="link">{{ store.link === 'connecting' ? '正在连接电脑…' : '未连接电脑' }}</view>
      <scroll-view class="list" scroll-y :scroll-into-view="anchor" :scroll-with-animation="false" @scrolltoupper="loadOlder">
        <view class="inner">
          <view v-if="chat.before" class="older" @click="loadOlder">{{ loadingOlder ? '加载中…' : '查看更早的消息' }}</view>
          <view v-if="chat.sessionId === ''" class="empty">
            <text class="empty-title">有什么可以帮你？</text>
            <text class="empty-sub">消息会发到电脑上的 WeyAi，在电脑上新建的对话目录里运行。</text>
          </view>
          <MessageItem v-for="message in chat.messages" :key="message.id" :message="message" />
          <ApprovalCard
            v-for="approval in chat.approvals"
            :key="approval.id"
            :approval="approval"
            :busy="answering"
            @answer="option => answerApproval(approval.id, option)"
          />
          <QuestionCard
            v-for="question in chat.questions"
            :key="question.id"
            :question="question"
            :busy="answering"
            @answer="answers => answerQuestion(question, answers)"
            @dismiss="answerQuestion(question, null)"
          />
          <view v-if="chat.running && chat.approvals.length === 0 && chat.questions.length === 0" class="running">WeyAi 正在处理…</view>
          <view v-if="chat.error" class="error">{{ chat.error }}</view>
          <view id="chat-end" class="end" />
        </view>
      </scroll-view>

      <view v-if="images.length > 0" class="attachments">
        <view v-for="(image, index) in images" :key="image.preview" class="thumb">
          <image class="thumb-image" :src="image.preview" mode="aspectFill" />
          <text class="thumb-remove" @click="removeImage(index)">×</text>
        </view>
      </view>
      <view class="composer">
        <view class="attach" @click="pick">＋</view>
        <textarea
          v-model="draft"
          class="input"
          auto-height
          :maxlength="-1"
          :show-confirm-bar="false"
          :adjust-position="true"
          :cursor-spacing="16"
          placeholder="发消息给 WeyAi"
          :disabled="sending"
        />
        <view v-if="chat.running && draft.trim() === '' && images.length === 0" class="button button-stop" @click="stop">停止</view>
        <view v-else :class="['button', (draft.trim() === '' && images.length === 0) || sending ? 'button-off' : '']" @click="send">发送</view>
      </view>
    </view>
  </view>
</template>

<style lang="scss" scoped>
/* H5 draws its own navigation bar (--window-top); the App and the mini program report 0. */
.shell { display: flex; height: calc(100vh - var(--window-top, 0px)); }
.page { position: relative; flex: 1; min-width: 0; display: flex; flex-direction: column; height: 100%; }
.link { flex: none; padding: 6px 12px; background: $weyai-primary-weak; color: $weyai-primary; font-size: 13px; text-align: center; }
.list { flex: 1; min-height: 0; }
.inner { padding: 8px 14px 16px; }
.older { padding: 8px; text-align: center; font-size: 13px; color: $weyai-primary; }
.empty { display: flex; flex-direction: column; align-items: center; padding: 96px 24px 0; }
.empty-title { font-size: 20px; font-weight: 600; }
.empty-sub { margin-top: 8px; font-size: 13px; color: $weyai-text-3; text-align: center; line-height: 1.6; }
.running { margin: 8px 0; font-size: 13px; color: $weyai-text-3; }
.error { margin: 8px 0; padding: 8px 10px; border-radius: 8px; background: #fff3f3; color: #a10c0c; font-size: 13px; }
.end { height: 1px; }
.composer { flex: none; display: flex; align-items: flex-end; padding: 8px 10px calc(8px + env(safe-area-inset-bottom)); border-top: 0.5px solid $weyai-border; background: $weyai-card; }
.input { flex: 1; min-height: 22px; max-height: 140px; padding: 9px 12px; border-radius: 18px; background: $weyai-bg; font-size: 15px; line-height: 22px; width: auto; }
.button { flex: none; margin-left: 8px; padding: 0 16px; height: 40px; line-height: 40px; border-radius: 20px; background: $weyai-primary; color: #fff; font-size: 15px; }
.button-off { opacity: 0.4; }
.button-stop { background: $weyai-danger; }
.attach { flex: none; width: 40px; height: 40px; line-height: 40px; margin-right: 8px; border-radius: 20px; background: $weyai-bg; color: $weyai-text-2; font-size: 22px; text-align: center; cursor: pointer; }
.attachments { flex: none; display: flex; gap: 8px; padding: 8px 12px 0; background: $weyai-card; border-top: 0.5px solid $weyai-border; }
.thumb { position: relative; width: 64px; height: 64px; }
.thumb-image { width: 64px; height: 64px; border-radius: 8px; background: $weyai-bg; }
.thumb-remove { position: absolute; top: -6px; right: -6px; width: 20px; height: 20px; line-height: 18px; border-radius: 10px; background: rgba(0, 0, 0, 0.6); color: #fff; font-size: 14px; text-align: center; cursor: pointer; }
.drop { position: absolute; inset: 0; z-index: 10; display: flex; align-items: center; justify-content: center; margin: 12px; border: 2px dashed $weyai-primary; border-radius: 16px; background: rgba(234, 240, 253, 0.85); color: $weyai-primary; font-size: 16px; pointer-events: none; }
/* Web edition: a readable column beside the conversation list. */
@media (min-width: 768px) {
  .inner { max-width: 860px; margin: 0 auto; padding: 16px 32px 24px; }
  .composer, .attachments { padding-left: max(16px, calc((100% - 860px) / 2 + 16px)); padding-right: max(16px, calc((100% - 860px) / 2 + 16px)); }
}
</style>
