# WeyAi-Dsh-App

WeyAi 3.x 的手机端和网页端。用 uni-app（Vue 3 + TypeScript）写，同一套代码生成：App（Android/iOS）、微信小程序和 H5。H5 在电脑浏览器里（宽度 ≥ 768px）就是网页端：左边是对话列表，右边是聊天。

手机本身不保存对话，也不运行智能体。它连到用户自己电脑上的 WeyAi，在手机上查看和操作那里的对话。电脑端由 WeyAi-Dsh 仓库的插件 `@weyai/dsh-remote`（「设置 → 手机访问」）提供接口，契约见 [docs/api.zh.md](docs/api.zh.md)。

## 功能

- **局域网连接（仅 H5）**：扫描电脑上的二维码配对。H5 版可以直接用手机相机扫码打开；也可以手动输入地址和配对码。一部手机可以配对多台电脑。App 和小程序不提供局域网配对，只经 WeyAi 账号（公网访问）连接电脑。
- **公网访问**：在 App 或小程序里登录 WeyAi 账号，「我的电脑」列出这个账号下打开了公网访问的电脑，点击即可连接，在外面也能用。手机浏览器也可以直接打开电脑的公网地址。WeyAi 2.x 的电脑会显示出来，但不能连接。
- **对话列表**：按最近活动排序，下拉刷新、上拉加载；显示正在运行和「待你确认」的会话。
- **聊天**：新建对话，发消息，流式显示回复。支持 Markdown、思考过程、工具卡片（可展开看输入和输出），可以停止运行。
- **生成的图片、视频和音频**：电脑上的生成工具（图片生成等）做出的文件显示在工具卡片下面。图片点开可以放大，视频和音频可以直接播放。
- **图片**：每条消息最多 4 张（每张不超过 8 MB），需要电脑上的模型支持看图。手机端从相册或相机选图；网页端还可以直接拖进页面，或者粘贴。
- **确认和提问**：在手机上允许或拒绝工具调用，回答智能体的提问。
- **设置**：查看当前电脑，切换电脑，断开并取消授权。
- **网页端**：同一个 H5 构建，在宽屏上自动切换成两栏布局；Enter 发送，Shift+Enter 换行。电脑插件在 `/m/` 下托管它，所以不需要另外部署：局域网里打开 `http://<电脑地址>:8790/m/`，在外面打开 `https://<电脑编号>.remote.weytoken.com/m/`（先登录 WeyAi 账号）。

公网访问经 WeyAi 公网中转（WeyAi 2.x 的中转服务），协议见 [docs/api.zh.md](docs/api.zh.md) 的「经公网中转访问」一节。微信小程序只能走公网访问，因为小程序要求 HTTPS 和已备案的域名。小程序上线前，要在小程序后台登记以下域名：

- request 和 socket 合法域名：`my.remote.weytoken.com`、`mp.remote.weytoken.com`；
- downloadFile 合法域名：`mp.remote.weytoken.com`（下载生成的图片、视频和音频）；
- 业务域名（web-view 用）：`my.remote.weytoken.com`，同时登记 monkey-ai 的登录页域名。

这些服务还没有部署，部署步骤见 WeyAi 2.x 的 `docs/fork/14`、`docs/fork/17`。

## 开发

需要 Node `^24.22.3 || >=26.13.1` 和 pnpm 11。

```sh
pnpm install
pnpm dev:h5            # H5 开发服务器
pnpm dev:mp-weixin     # 生成 dist/dev/mp-weixin，用微信开发者工具导入（调试时关闭「校验合法域名」）
pnpm dev:app           # 生成 App 资源，用 HBuilderX 运行或打包
pnpm build:h5 | build:mp-weixin | build:app
pnpm test              # 核心层单元测试（vitest）
pnpm typecheck         # vue-tsc
```

### 联调

需要一台打开了「手机访问」的电脑。可以用 WeyAi 3.x 的内测版，也可以在 WeyAi-Dsh 仓库里启动端到端测试用的 Host。后者会托管本项目的 H5 版，并打印一个配对链接：

```sh
# 在 WeyAi-Dsh 仓库里执行（需要先构建好上游源码）
node packages/remote/e2e/phone.mjs .work/up .work --h5 ../WeyAi-Dsh-App/dist/build/h5 --keep
```

## 目录

| 目录 | 内容 |
| --- | --- |
| `src/core/` | 纯 TypeScript 核心，三端共用，不直接使用 uni 或浏览器的全局对象：接口客户端、实时连接（自动重连和续订）、配对链接解析、聊天状态合并、Markdown 转换（安全转义后交给 `rich-text`）、已连接电脑的保存、中转登录和「我的电脑」（`relay.ts`，自带 SHA-256 用于 PKCE） |
| `src/platform/uni.ts` | 用 uni 的接口实现核心层所需的平台能力：请求、WebSocket、存储、定时器 |
| `src/app/` | 应用全局状态（当前电脑、连接状态、会话列表）、宽屏布局（`layout.ts`）和显示用的工具函数 |
| `src/pages/` | 页面：连接电脑 `index`、对话列表 `sessions`、聊天 `chat`、设置 `settings`、中转登录 `auth/signin` 和小程序登录回调 `auth/relay-callback`（路径由中转固定，不能改） |
| `src/components/` | 消息、确认卡片、提问卡片、对话列表 `SessionList`（手机列表页和网页端侧栏共用）、网页端侧栏 `Sidebar` |
| `tests/` | 核心层测试，用假平台运行 |
| `docs/api.zh.md` | 手机接口契约 |
