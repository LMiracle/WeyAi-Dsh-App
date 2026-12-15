/** REST calls of the WeyAi mobile API v1 (docs/api.zh.md). */

import { platform } from '../platform'
import type {
  ApiErrorBody,
  ImageInput,
  MeResult,
  MessagePage,
  ModelInfo,
  Page,
  PairResult,
  QuestionAnswer,
  SessionDetail,
  SessionSummary,
} from './types'

const TIMEOUT_MS = 20_000

/** A non-2xx answer, or an answer that is not the expected JSON. */
export class ApiError extends Error {
  readonly status: number
  readonly code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

/** No answer at all: offline, timeout, wrong address. */
export class NetworkError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'NetworkError'
  }
}

const enc = encodeURIComponent

function query(values: Record<string, string | number | undefined | null>): string {
  const parts = Object.entries(values)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `${enc(key)}=${enc(String(value))}`)
  return parts.length === 0 ? '' : `?${parts.join('&')}`
}

/** An error body: the computer's `{ error: { code, message } }`, or the relay's own `{ code, message }`. */
function readError(status: number, body: string): ApiError {
  try {
    const parsed = JSON.parse(body) as Partial<ApiErrorBody> & { code?: unknown; message?: unknown }
    if (parsed.error !== undefined && typeof parsed.error.code === 'string') {
      return new ApiError(status, parsed.error.code, parsed.error.message ?? parsed.error.code)
    }
    if (typeof parsed.code === 'string') {
      return new ApiError(status, parsed.code, typeof parsed.message === 'string' ? parsed.message : parsed.code)
    }
  } catch {
    // not JSON
  }
  return new ApiError(status, `http_${status}`, `HTTP ${status}`)
}

export class MobileApi {
  readonly baseUrl: string
  private token: string | null
  /** Sent with every request (the relay token and device header of a public connection). */
  private readonly extraHeaders: Record<string, string>

  constructor(baseUrl: string, token: string | null = null, extraHeaders: Record<string, string> = {}) {
    this.baseUrl = baseUrl
    this.token = token
    this.extraHeaders = extraHeaders
  }

  private async call<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = { accept: 'application/json', ...this.extraHeaders }
    if (this.token !== null && this.token !== '') headers.authorization = `Bearer ${this.token}`
    if (body !== undefined) headers['content-type'] = 'application/json'
    let response
    try {
      response = await platform().http({
        url: `${this.baseUrl}/weyai/mobile/v1${path}`,
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        timeoutMs: TIMEOUT_MS,
      })
    } catch (error) {
      throw new NetworkError(error instanceof Error ? error.message : String(error))
    }
    if (response.status < 200 || response.status >= 300) throw readError(response.status, response.body)
    if (response.status === 204 || response.body === '') return undefined as T
    try {
      return JSON.parse(response.body) as T
    } catch {
      throw new ApiError(response.status, 'bad_response', 'The computer sent an unreadable answer')
    }
  }

  /** Trade the one-time code from the QR code for a device token. */
  async pair(code: string, deviceName: string): Promise<PairResult> {
    const result = await this.call<PairResult>('POST', '/pair', { code, deviceName })
    this.token = result.token
    return result
  }

  me(): Promise<MeResult> {
    return this.call('GET', '/me')
  }

  /** Forget this phone on the computer (sign out). */
  unpair(): Promise<void> {
    return this.call('DELETE', '/me')
  }

  listSessions(cursor?: string | null, limit = 30): Promise<Page<SessionSummary>> {
    return this.call('GET', `/sessions${query({ cursor, limit })}`)
  }

  /** New conversation, started with its first message (text and/or images). */
  createSession(text: string, images: ImageInput[] = []): Promise<SessionSummary> {
    return this.call('POST', '/sessions', { text, ...(images.length === 0 ? {} : { images }) })
  }

  getSession(id: string): Promise<SessionDetail> {
    return this.call('GET', `/sessions/${enc(id)}`)
  }

  messages(id: string, before?: string | null, limit = 40): Promise<MessagePage> {
    return this.call('GET', `/sessions/${enc(id)}/messages${query({ before, limit })}`)
  }

  prompt(id: string, text: string, images: ImageInput[] = []): Promise<void> {
    return this.call('POST', `/sessions/${enc(id)}/prompt`, { text, ...(images.length === 0 ? {} : { images }) })
  }

  cancel(id: string): Promise<void> {
    return this.call('POST', `/sessions/${enc(id)}/cancel`)
  }

  answerApproval(sessionId: string, approvalId: string, optionId: string): Promise<void> {
    return this.call('POST', `/sessions/${enc(sessionId)}/approvals/${enc(approvalId)}`, { optionId })
  }

  answerQuestion(sessionId: string, questionId: string, answers: QuestionAnswer[]): Promise<void> {
    return this.call('POST', `/sessions/${enc(sessionId)}/questions/${enc(questionId)}`, { answers })
  }

  /** Dismiss a question without answering. */
  dismissQuestion(sessionId: string, questionId: string): Promise<void> {
    return this.call('DELETE', `/sessions/${enc(sessionId)}/questions/${enc(questionId)}`)
  }

  /**
   * Where to download a generated file of a tool card (`ToolPart.media`) and the headers it needs. Files are binary,
   * so the page fetches them with the platform's downloader instead of {@link call}.
   */
  mediaRequest(path: string): { url: string; headers: Record<string, string> } {
    const headers: Record<string, string> = { ...this.extraHeaders }
    if (this.token !== null && this.token !== '') headers.authorization = `Bearer ${this.token}`
    return { url: `${this.baseUrl}/weyai/mobile/v1/media${query({ path })}`, headers }
  }

  /** Where to download a picture of a user message (`ImagePart.ref`), and the headers it needs. */
  imageRequest(ref: string): { url: string; headers: Record<string, string> } {
    const headers: Record<string, string> = { ...this.extraHeaders }
    if (this.token !== null && this.token !== '') headers.authorization = `Bearer ${this.token}`
    return { url: `${this.baseUrl}/weyai/mobile/v1/images${query({ ref })}`, headers }
  }

  models(): Promise<{ items: ModelInfo[]; current: string | null }> {
    return this.call('GET', '/models')
  }
}
