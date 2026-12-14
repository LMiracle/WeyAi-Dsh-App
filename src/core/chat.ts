/** One open conversation's state, fed by REST pages and `/events` frames. Pure: no platform calls. */

import type { Approval, Message, Question, ServerEvent, SessionSummary } from './api/types'

export type ChatState = {
  sessionId: string
  session: SessionSummary | null
  /** Oldest first. */
  messages: Message[]
  approvals: Approval[]
  questions: Question[]
  running: boolean
  /** Last turn error, cleared when a new turn starts. */
  error: string | null
  /** Cursor for older messages; `null` when the beginning is loaded. */
  before: string | null
}

export function emptyChat(sessionId: string): ChatState {
  return { sessionId, session: null, messages: [], approvals: [], questions: [], running: false, error: null, before: null }
}

function upsert(messages: Message[], message: Message): Message[] {
  const index = messages.findIndex(item => item.id === message.id)
  if (index === -1) return [...messages, message]
  const next = messages.slice()
  next[index] = message
  return next
}

/**
 * Merge a message page. `older`: prepend a page read with `before`. Otherwise the page is the
 * latest one (first load or a resync after reconnecting): it replaces the list, keeping only live
 * messages newer than the page.
 */
export function mergePage(state: ChatState, page: Message[], before: string | null, older: boolean): ChatState {
  const ids = new Set(page.map(item => item.id))
  if (older) {
    return { ...state, messages: [...page, ...state.messages.filter(item => !ids.has(item.id))], before }
  }
  const last = page.length === 0 ? -Infinity : page[page.length - 1].createdAt
  const live = state.messages.filter(item => !ids.has(item.id) && item.createdAt > last)
  return { ...state, messages: [...page, ...live], before }
}

/** Apply one `/events` frame; frames of other sessions leave the state unchanged. */
export function applyEvent(state: ChatState, event: ServerEvent): ChatState {
  switch (event.type) {
    case 'session':
      if (event.session.id !== state.sessionId) return state
      return { ...state, session: event.session, running: event.session.running }
    case 'message': {
      if (event.sessionId !== state.sessionId) return state
      const replaced = event.replaces
      const kept = replaced === undefined ? state.messages : state.messages.filter(item => item.id !== replaced)
      return { ...state, messages: upsert(kept, event.message) }
    }
    case 'message.removed':
      if (event.sessionId !== state.sessionId) return state
      return { ...state, messages: state.messages.filter(item => item.id !== event.messageId) }
    case 'delta': {
      if (event.sessionId !== state.sessionId) return state
      const index = state.messages.findIndex(item => item.id === event.messageId)
      const base: Message = index === -1
        ? { id: event.messageId, role: 'assistant', parts: [], createdAt: Number.MAX_SAFE_INTEGER }
        : state.messages[index]
      const parts = base.parts.slice()
      while (parts.length <= event.part) parts.push({ kind: event.kind, text: '' })
      const part = parts[event.part]
      parts[event.part] = part.kind === 'text' || part.kind === 'reasoning'
        ? { ...part, text: part.text + event.text }
        : { kind: event.kind, text: event.text }
      return { ...state, running: true, messages: upsert(state.messages, { ...base, parts }) }
    }
    case 'turn':
      if (event.sessionId !== state.sessionId) return state
      return { ...state, running: event.running, error: event.running ? null : event.error ?? null }
    case 'approval':
      if (event.approval.sessionId !== state.sessionId) return state
      return { ...state, approvals: [...state.approvals.filter(item => item.id !== event.approval.id), event.approval] }
    case 'question':
      if (event.question.sessionId !== state.sessionId) return state
      return { ...state, questions: [...state.questions.filter(item => item.id !== event.question.id), event.question] }
    case 'resolved':
      if (event.sessionId !== state.sessionId) return state
      return {
        ...state,
        approvals: state.approvals.filter(item => item.id !== event.id),
        questions: state.questions.filter(item => item.id !== event.id),
      }
    default:
      return state
  }
}

/** Keep a session list in step with `session` / `session.removed` frames, newest first. */
export function applyToList(list: SessionSummary[], event: ServerEvent): SessionSummary[] {
  if (event.type === 'session.removed') return list.filter(item => item.id !== event.sessionId)
  if (event.type !== 'session') return list
  const next = list.filter(item => item.id !== event.session.id)
  next.push(event.session)
  return next.sort((a, b) => b.updatedAt - a.updatedAt)
}
