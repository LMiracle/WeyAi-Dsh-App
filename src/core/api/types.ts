/**
 * WeyAi mobile API v1: the contract between this app and the @weyai/dsh-remote Host plugin.
 * docs/api.zh.md is the reference; keep both in step. Every path is under `<base>/weyai/mobile/v1`.
 */

export const API_VERSION = 1

/** The computer the phone is paired with. */
export type HostInfo = {
  /** Computer name shown to the user. */
  name: string
  /** WeyAi version of the computer. */
  version: string
  apiVersion: number
}

/** This phone as the computer knows it. */
export type DeviceInfo = {
  id: string
  name: string
  createdAt: number
}

/** `POST /pair` answer. */
export type PairResult = {
  /** Device token: `Authorization: Bearer <token>` on every later call. */
  token: string
  device: DeviceInfo
  host: HostInfo
}

/** `GET /me` answer. */
export type MeResult = {
  device: DeviceInfo
  host: HostInfo
}

/** One conversation in the list. */
export type SessionSummary = {
  id: string
  title: string
  /** Last activity, epoch milliseconds. */
  updatedAt: number
  /** A turn is running now. */
  running: boolean
  /** Approvals and questions waiting for the user. */
  pending: number
  /** Workspace folder name (not the full path). */
  workspace?: string
  /** Model display name. */
  model?: string
}

export type Page<T> = {
  items: T[]
  /** Pass as `cursor` for the next page; `null` when there is none. */
  next: string | null
}

export type ToolStatus = 'running' | 'done' | 'error' | 'cancelled'

export type TextPart = { kind: 'text'; text: string }
export type ReasoningPart = { kind: 'reasoning'; text: string }
export type ToolPart = {
  kind: 'tool'
  callId: string
  /** Tool name, e.g. `bash`. */
  name: string
  /** One-line summary shown on the card, e.g. the command or the file path. */
  title: string
  status: ToolStatus
  /** Short input preview (already shortened by the computer). */
  input?: string
  /** Short output preview (already shortened by the computer). */
  output?: string
  /** Files the tool made (pictures, videos, sounds of the WeyAi media tools); read each with `GET /media?path=`. */
  media?: ToolMedia[]
}
export type ToolMedia = {
  kind: 'image' | 'video' | 'audio'
  /** Absolute path on the computer, inside a `weyai-media` directory. */
  path: string
}
/**
 * A picture of a user message. `ref` names the stored picture for `GET /images?ref=`; it is opaque to the phone.
 * `width` and `height` keep the room before the picture arrives.
 */
export type ImagePart = { kind: 'image'; ref: string; width: number; height: number }
export type Part = TextPart | ReasoningPart | ToolPart | ImagePart

export type Role = 'user' | 'assistant' | 'system'

export type Message = {
  id: string
  role: Role
  parts: Part[]
  createdAt: number
  /** Set when the turn that produced the message failed. */
  error?: string
}

export type ApprovalOption = {
  id: string
  label: string
  kind: 'allow' | 'allow_always' | 'deny'
}

/** A tool waiting for permission. */
export type Approval = {
  id: string
  sessionId: string
  /** What the agent wants to do, e.g. `Run: npm test`. */
  title: string
  /** Longer detail (command, diff summary). */
  detail?: string
  tool?: string
  options: ApprovalOption[]
}

export type QuestionItem = {
  id: string
  text: string
  options: { id: string; label: string; description?: string }[]
  multiple: boolean
  /** A free-text answer is accepted. */
  allowText: boolean
}

/** The agent asks the user. */
export type Question = {
  id: string
  sessionId: string
  items: QuestionItem[]
}

/** Answer to one question item: chosen option ids and/or free text. */
export type QuestionAnswer = {
  itemId: string
  optionIds: string[]
  text?: string
}

/** An image sent with a message (`POST /sessions`, `POST /sessions/:id/prompt`): the file's bytes in base64. */
export type ImageInput = {
  mediaType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif'
  data: string
  name?: string
}

/** Images per message, and bytes per image (before base64). */
export const MAX_IMAGES = 4
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024
export const IMAGE_TYPES: readonly ImageInput['mediaType'][] = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']

export type ModelInfo = {
  id: string
  name: string
}

/** `GET /sessions/:id` answer. */
export type SessionDetail = {
  session: SessionSummary
  approvals: Approval[]
  questions: Question[]
}

/** `GET /sessions/:id/messages` answer: oldest first. */
export type MessagePage = {
  items: Message[]
  /** Pass as `before` to read older messages; `null` at the beginning. */
  before: string | null
}

/** Error body of every non-2xx answer. */
export type ApiErrorBody = {
  error: { code: string; message: string }
}

/** Frames the computer sends on `/events`. */
export type ServerEvent =
  | { type: 'ready'; host: HostInfo }
  | { type: 'session'; session: SessionSummary }
  | { type: 'session.removed'; sessionId: string }
  /**
   * Whole message, new or changed. `replaces`: the id of the streaming message this one finalizes
   * (drop it); the final message gets its own id.
   */
  | { type: 'message'; sessionId: string; message: Message; replaces?: string }
  /** A streaming message that never became final (the attempt was abandoned). */
  | { type: 'message.removed'; sessionId: string; messageId: string }
  /** Text appended to part `part` of message `messageId` (a text or reasoning part). */
  | { type: 'delta'; sessionId: string; messageId: string; part: number; kind: 'text' | 'reasoning'; text: string }
  | { type: 'turn'; sessionId: string; running: boolean; error?: string }
  | { type: 'approval'; approval: Approval }
  | { type: 'question'; question: Question }
  /** An approval or question was answered or withdrawn. */
  | { type: 'resolved'; sessionId: string; id: string }
  | { type: 'pong' }
  | { type: 'error'; code: string; message: string }

/** Frames the phone sends on `/events`. The first frame must be `auth`. */
export type ClientEvent =
  | { type: 'auth'; token: string }
  /** Receive messages of this session (others send only `session` updates); `null` stops. */
  | { type: 'watch'; sessionId: string | null }
  | { type: 'ping' }
