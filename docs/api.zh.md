# WeyAi 手机接口 v1

手机端（本项目）和电脑上的插件 `@weyai/dsh-remote`（WeyAi-Dsh 仓库 `packages/remote`）之间的约定。

类型定义写在两处，内容必须保持一致：本项目的 `src/core/api/types.ts`，以及插件的 `src/api.ts`。改接口时，两边的类型、本文档、插件实现和测试要一起改。

## 基本约定

- **地址**：所有接口都在 `<base>/weyai/mobile/v1` 下面。`<base>` 是电脑的地址，例如 `http://192.168.0.150:8790`，以后经公网中转时也可能带路径前缀。
- **数据格式**：请求和响应都用 JSON，字段名用 camelCase，时间是毫秒时间戳。
- **鉴权**：除了 `POST /pair`，每个请求都要带上 `Authorization: Bearer <设备令牌>`。令牌无效时返回 401，错误码 `unauthorized`，手机应清除这台电脑并回到配对页。
- **错误**：所有非 2xx 的响应都是 `{ "error": { "code": "...", "message": "..." } }`。

| 错误码 | 含义 |
| --- | --- |
| `unauthorized` | 手机未配对，或已被取消授权 |
| `pair_code_invalid` | 配对码错误或已过期 |
| `too_many_attempts` | 配对尝试太频繁（每个地址每分钟 10 次） |
| `not_found` | 会话不存在，或确认、提问已经被回答 |
| `session_busy` | 会话正忙 |
| `model_unavailable` | 模型不可用 |
| `bad_request` | 参数错误，例如消息为空 |
| `internal` | 电脑出错 |

## 配对链接

电脑显示的二维码内容是：

```
http(s)://<主机>[:端口][/前缀]/m/?pair=<配对码>
```

- **App 和小程序**：扫码后用 `parsePairingLink`（`src/core/pairing.ts`）取出 `<base>` 和配对码。
- **手机相机**：在浏览器里打开这个地址，进入电脑托管的 H5 版，H5 版从地址栏读出配对码并自动配对。
- 配对码一次性有效，5 分钟后过期。

## REST 接口

| 方法和路径 | 请求 | 响应 |
| --- | --- | --- |
| `POST /pair` | `{ code, deviceName }` | `PairResult`：`{ token, device, host }` |
| `GET /me` | — | `{ device, host }` |
| `DELETE /me` | — | 204，取消这台手机的授权 |
| `GET /sessions?cursor=&limit=` | `limit` 为 1–100，默认 30 | `{ items: SessionSummary[], next }`，`next` 为 `null` 表示没有更多 |
| `POST /sessions` | `{ text, images? }` | `SessionSummary`：新建会话并发出第一条消息 |
| `GET /sessions/:id` | — | `{ session, approvals, questions }` |
| `GET /sessions/:id/messages?before=&limit=` | `limit` 为 1–100，默认 40 | `{ items: Message[], before }`：从旧到新排列；`before` 用于读更早的一页，`null` 表示已到开头 |
| `POST /sessions/:id/prompt` | `{ text, images? }` | 204。会话正在运行时，消息会排队，等当前一轮结束后处理 |
| `POST /sessions/:id/cancel` | — | 204，停止当前一轮。排队的消息保留 |
| `POST /sessions/:id/approvals/:approvalId` | `{ optionId }`，取值 `allow` 或 `deny` | 204 |
| `POST /sessions/:id/questions/:questionId` | `{ answers: QuestionAnswer[] }` | 204 |
| `DELETE /sessions/:id/questions/:questionId` | — | 204，跳过这个提问 |
| `GET /models` | — | `{ items: { id, name }[], current }` |
| `GET /images?ref=` | `ref` 取自用户消息的图片部件 | 图片内容 |
| `GET /media?path=` | `path` 取自工具卡片的 `media[].path` | 文件内容（图片、MP4、MP3、WAV 或 Ogg），见下面「生成的图片、视频和音频」 |

### 图片

消息可以带图片：`images` 是 `ImageInput[]`，每项为 `{ mediaType, data, name? }`。

- `mediaType` 为 `image/png`、`image/jpeg`、`image/webp` 或 `image/gif`，`data` 是文件内容的 base64。
- 每条消息最多 4 张图片，每张解码后不超过 8 MB。超出数量返回 400 `too_many_images`，超出大小返回 413 `image_too_large`，格式不对返回 400 `bad_request`。
- 只有图片、没有文字的消息也可以发送。
- 当前模型不能看图，或者图片超出模型的限制时，电脑返回 400 `attachment_invalid`。
- 图片会作为图片内容交给 DSH。历史消息（和实时消息）里，用户消息的图片是 `{ kind: 'image', ref, width, height }` 部件，用 `GET /images?ref=<ref>` 下载：电脑从 DSH 的附件存储读取并核对后返回，返回头允许长期缓存。读不到时返回 404 `not_found`；图片对应的引用读不出来时（很旧的记录），文字里仍然用 `[图片]` 表示。

### 生成的图片、视频和音频

电脑上的 WeyAi 生成工具（`weyai_generate_image`、`weyai_generate_video`、`weyai_generate_audio`，插件 `@weyai/dsh-media`）把结果存到会话工作目录的 `weyai-media/` 里。工具卡片的 `media` 列出这些文件，手机用 `GET /media?path=<path>` 下载后显示。

- 和其他接口一样要带设备令牌（经中转时带中转请求头）。`<image src>` 不能带请求头，所以手机先用下载接口把文件存到本地再显示。
- 只提供直接放在名为 `weyai-media` 的目录里、扩展名为 `.png`、`.jpg`、`.jpeg`、`.webp`、`.gif`、`.mp4`、`.mp3`、`.wav`、`.ogg` 的文件。其他路径、文件不存在，都返回 404 `not_found`。
- 工具调用失败时没有 `media`。

### 主要类型

- **`SessionSummary`**：`{ id, title, updatedAt, running, pending, workspace?, model? }`。
  - `pending` 是等待用户处理的确认和提问数量。
  - `title` 可能为空字符串，此时手机显示「新对话」。
- **`Message`**：`{ id, role: 'user' | 'assistant' | 'system', parts, createdAt, error? }`。
  - id 由电脑根据事件序号生成：用户消息 `u<序号>`，助手消息 `a<序号>`，通知 `s<序号>`，流式中的临时消息 `t<尝试 id>`。
  - `role: 'system'` 表示一轮结束时的通知，例如「已停止」；如果这一轮出错，错误写在 `error` 里。
- **`Part`**，消息由多个 part 组成，有三种：
  - `{ kind: 'text', text }`：正文，Markdown 格式。
  - `{ kind: 'reasoning', text }`：思考过程。
  - `{ kind: 'tool', callId, name, title, status, input?, output?, media? }`：工具调用。`status` 取 `running`、`done`、`error` 或 `cancelled`；`input` 和 `output` 是电脑截短后的预览，最多约 2000 字；`media` 是工具生成的文件 `{ kind: 'image' | 'video' | 'audio', path }[]`。
- **`Approval`**：`{ id, sessionId, title, detail?, tool?, options }`。目前 `options` 固定为「允许」（`allow`）和「拒绝」（`deny`）两项。
- **`Question`**：`{ id, sessionId, items }`。
  - 每个 item 是 `{ id, text, options, multiple, allowText }`。
  - 回答时按 item 提交 `{ itemId, optionIds, text? }`。选项的 id 就是选项的文字。

## 实时事件 `/events`

WebSocket 地址：`ws(s)://<base 的主机部分>/weyai/mobile/v1/events`。

1. 连接后，第一帧必须是 `{ "type": "auth", "token": "<设备令牌>" }`。电脑校验通过后回 `{ type: 'ready', host }`；校验不通过就回 `{ type: 'error', code: 'unauthorized' }`，并以关闭码 4401 断开。10 秒内没有发送 auth 帧，同样断开。
2. 手机用 `{ type: 'watch', sessionId }` 指定正在看的会话，用 `sessionId: null` 取消。只有正在看的会话，电脑才推送 `message` 和 `delta`。
3. 每 25 秒发一次 `{ type: 'ping' }`，电脑回 `{ type: 'pong' }`。
4. 断线后要重连，每次收到 `ready` 后重新拉取列表和当前会话。断线期间的事件不会补发。

### 电脑推送的帧

| type | 字段 | 说明 |
| --- | --- | --- |
| `session` | `session: SessionSummary` | 列表中某一行有变化，推送给所有手机 |
| `session.removed` | `sessionId` | 会话已从列表中消失 |
| `message` | `sessionId, message, replaces?` | 整条消息，新增或更新。带 `replaces` 时，先删掉那条临时消息 |
| `message.removed` | `sessionId, messageId` | 流式输出的尝试最终没有落库，删掉对应的临时消息 |
| `delta` | `sessionId, messageId, part, kind, text` | 往临时消息的第 `part` 段追加文字，`kind` 为 `text` 或 `reasoning` |
| `turn` | `sessionId, running, error?` | 一轮开始或结束，推送给所有手机 |
| `approval` / `question` | `approval` / `question` | 出现新的确认或提问，推送给所有手机 |
| `resolved` | `sessionId, id` | 确认或提问已经处理完：可能是手机回答的，也可能是电脑回答的，或者请求被撤回 |
| `pong` / `error` | — | — |

### 流式回复的过程

1. 电脑推送若干 `delta` 帧，`messageId` 是 `t<尝试 id>`。
2. 回复落库后，电脑推送 `message`，id 为 `a<序号>`，并带上 `replaces: "t<尝试 id>"`。手机删掉临时消息，换成这条正式消息。
3. 如果这次尝试失败，电脑推送 `message.removed`，手机删掉临时消息。

### 确认和提问

有手机在线时，确认和提问会同时出现在手机和电脑上，谁先回答算谁的。

- 手机先回答：电脑上的卡片会自动撤回。
- 电脑先回答：手机会收到 `resolved`。

## 经公网中转访问（第二期）

电脑在「设置 → 手机访问」打开「公网访问」后，会登记到 WeyAi 公网中转（WeyAi 2.x 的中转服务，正式域名 `remote.weytoken.com`，下文记作 `D`）。中转的协议见 WeyAi 2.x 的 `docs/fork/13`，本节只写手机端需要的部分。

### 登录中转（WeyAi 账号）

1. 手机生成 PKCE 参数：`verifier` 是 32 个随机字节的 base64url，`challenge = base64url(SHA-256(verifier))`，`app_state` 是 16–64 个字符的随机串。
2. 打开 `https://my.D/sso/start?app=<mobile|mp>&app_challenge=<challenge>&app_state=<state>`；要切换账号时再加 `&prompt=select`。
3. 登录完成后，中转把登录结果交回手机：
   - **App**（`app=mobile`）：中转跳到 `weyai-mobile://auth/relay-callback?code&app_state`。本 App 在自己的内置网页里拦截这个地址，不需要在系统里注册 URL scheme。
   - **小程序**（`app=mp`）：中转页面调用 `wx.miniProgram.redirectTo('/pages/auth/relay-callback?code&app_state')`。
   - 登录失败时，参数里带的是 `error`，没有 `code`。
4. `POST https://my.D/v1/mobile/token {code, code_verifier}` 返回 `{token, expires_at}`。这个令牌就是中转令牌，有效期 7 天，每次使用会自动顺延，不需要刷新。
5. 退出登录：`POST https://my.D/v1/mobile/logout`。

### 我的电脑

`GET https://my.D/v1/devices`（带 `X-WeyAi-Relay-Token`）返回：

```
{ devices: [{ relay_id, name, platform, online, last_seen_at, url }], account: { display_name } | null, limit }
```

- **区分 3.x 和 2.x 电脑**：`platform` 以 `weyai3-` 开头的是 WeyAi 3.x 电脑，可以用本 App 连接。其余是 WeyAi 2.x 电脑，不支持本接口。
- **令牌失效**：返回 401 时，说明中转令牌已失效，需要重新登录。

### 访问一台电脑

- **App**：`<base>` 是 `https://<relay_id>.D`，每个请求带 `X-WeyAi-Relay-Token`。
- **小程序**：`<base>` 是 `https://mp.D`，每个请求带 `X-WeyAi-Relay-Token` 和 `X-WeyAi-Relay-Device: <relay_id>`。小程序只能访问事先登记过的域名，所以统一走 `mp.` 入口，用请求头指定电脑。
- **其余与局域网相同**：之后的手机接口、`/events` 和 `/m/` 都和局域网一样。经中转的请求不需要设备令牌，也不能配对：`POST /pair` 返回 404。
- **WebSocket**：中转请求头放在握手请求里。`auth` 帧照常发送，令牌内容不再检查。
- **浏览器**：在手机浏览器打开 `https://<relay_id>.D/m/`，中转会先让浏览器登录 WeyAi 账号，然后跳到 `/_weyai/session`，电脑再把它转到 `/m/`。H5 版发现不带令牌也能调用 `/me`，就直接使用这台电脑。

### 扫码登录并连接（公网访问二维码）

电脑上「设置 → 手机访问 → 公网访问」连接成功后，会显示一个二维码，内容就是这台电脑的公网地址 `https://<relay_id>.D`。做法与 WeyAi 2.x 的「在任何网络访问」二维码相同。

- **二维码里没有密钥**：只有地址，没有配对码、密码或登录凭证；路径和查询参数都会被忽略。只有登录同一个 WeyAi 账号的手机才能连上，中转会核对手机账号是不是这台电脑的账号。
- **App 和小程序扫码**：
  - 已登录：在「我的电脑」里找到这台电脑并连接；不在当前账号下时提示换账号。
  - 未登录：先记下这台电脑（15 分钟内有效），走上面的「登录中转」，登录完成回到首页后自动连接。
- **手机相机扫码**：在浏览器里打开地址，按上面「浏览器」的方式先登录、再进入 `/m/`。
- **手动输入**：在「手动连接」的地址框里粘贴这个地址，效果和扫码一样。

### 中转自己的错误

中转返回的错误格式是 `{ code, message, ... }`，和电脑的 `{ error: { code, message } }` 不同，手机端两种都要识别。

| 状态码 | code | 含义 |
| --- | --- | --- |
| 401 | `UNAUTHENTICATED` | 中转令牌失效，需要重新登录 |
| 404 | `DEVICE_NOT_FOUND` | 电脑不存在，或者不属于这个账号 |
| 503 | `DEVICE_OFFLINE` | 电脑不在线，带 `last_seen_at` |
| 503 | `DEVICE_BUSY` | 电脑忙，稍后重试 |
| 429 | `RATE_LIMITED` / `TOO_MANY_CONNECTIONS` | 请求太频繁 |
| 502 | `DEVICE_UNREACHABLE` | 电脑没有正常响应 |
| 403 | `REMOTE_DISABLED` | 这个账号没有开通公网访问 |
