export const sections = [
  {slug:"quick-start",title:"快速开始",body:`
先在 React 19 + Tailwind 4 的宿主项目中初始化 shadcn，确认 components.json 的 aliases 与 CSS 入口正确。

本地构建 Registry 后启动服务，再在你的项目目录执行：

\`\`\`sh
pnpm dlx shadcn@4.22.1 add http://localhost:4602/r/0.12.1/agent-chat.json
\`\`\`

客户端与类型直接从 @lingya-ai/agents-sdk/browser 导入；Provider 和组件从安装后的源码叶子路径导入。下例的 components 路径由宿主 components.json 决定。

\`\`\`tsx
"use client";
import {useMemo} from "react";
import {AgentsClient, OpenApiTokenFromJSON} from "@lingya-ai/agents-sdk/browser";
import {AgentProvider} from "@/components/xlt-agent/openapi/provider";
import {AgentChat} from "@/components/xlt-agent/blocks/agent-chat";

export function Chat({userId}: {userId: string}) {
  const client = useMemo(() => new AgentsClient({
    baseUrl: "https://api.example.com",
    channelId: "CHANNEL",
    auth: {type: "token", tokenProvider: async ({signal}) => {
      const response = await fetch("/api/agent-token", {method: "POST", signal, cache: "no-store"});
      if (!response.ok) throw new Error("令牌获取失败");
      return OpenApiTokenFromJSON(await response.json()).token;
    }},
  }), [userId]);
  return <div className="h-screen min-h-0">
    <AgentProvider client={client} identityKey={userId}>
      <AgentChat/>
    </AgentProvider>
  </div>;
}
\`\`\`

baseUrl 是部署 API 的来源地址或网关前缀，channelId 单独指定；SDK 会构造 /api/agents/channel/openapi/v1/{channelId}/chat 路径，不传完整聊天地址。

在宿主 CSS 入口引入已安装的 styles/agent.css，并通过 @source 扫描安装目录。Provider 默认使用 SSE。身份与渠道共同组成 identityKey；切换时 Provider 会取消旧请求、卸载旧状态和关闭旧流。渠道地址或令牌函数变化时创建新的客户端。
`},
  {slug:"authentication",title:"令牌与服务端接入",body:`
浏览器只接收短期 token 与 expiresAt。服务端使用 AK/SK 对 POST /chat/presign 签名。外部 userId 必须来自接入方已认证会话，不能接受浏览器任意指定的用户标识。

单独安装 agent-server，放在服务端路由中。示例 authenticate 要替换为接入方真实认证函数。

\`\`\`ts
import {createAgentTokenHandler} from "@/components/xlt-agent/openapi/presign.server";
import {getAuthenticatedUser} from "@/lib/session";

export const POST = createAgentTokenHandler({
  baseUrl: process.env.AGENT_API_URL!,
  channelId: process.env.AGENT_CHANNEL_ID!,
  auth: {
    type: "hmac",
    accessKey: process.env.AGENT_ACCESS_KEY!,
    secretKey: process.env.AGENT_SECRET!,
  },
  authenticate: getAuthenticatedUser,
});
\`\`\`

签名使用原始路径、查询串、UTF-8 用户标识的 base64url、随机 nonce、秒时间戳及空请求体的 SHA-256。请求头为 X-OpenAPI-AK / Timestamp / Nonce / User / Signature；不使用 Bearer 认证。

客户端通过 X-OpenAPI-Token 发送短期令牌，WebSocket 通过 xlt-openapi-token.<token> 子协议发送。令牌不放入 URL，也不持久化到 localStorage。当前后端令牌十分钟内有效且只能消费一次。每次 HTTP 请求、SSE 重新订阅和 WebSocket 握手均调用 tokenProvider 签发新令牌，接入方不得缓存令牌或合并并发请求的令牌值。401 不自动重放可能已经被后端接受的写请求。

WebSocket 显式配置 AgentProvider options={{streamTransport: "ws"}}。默认 SSE 的重连只订阅同一个 messageId，不重新发送用户输入。订阅流与写操作的重试边界必须保留。

跨域接入时，接入方需允许后端实际使用的 X-OpenAPI-* 请求头及 WebSocket 子协议。服务端时钟需要同步。短期令牌接口应使用 no-store，并遵循接入方现有的会话认证与 CSRF 策略。
`},
  {slug:"installation",title:"源码安装与条目",body:`
Registry 源码是唯一实现，文档站直接复用。分发文件只是归集源码、转换安装路径，不生成另一套业务逻辑。普通 shadcn separator 与 skeleton 通过 registryDependencies 安装；带内部交互或兼容改造的 UI 单独移植。

agent-client 直接导出 SDK 的客户端、类型和错误，不再维护另一套响应 Schema 或请求封装；agent-server 使用服务端 SDK 完成签名；agent-session 提供 Provider、状态层与通用接口 Hook。

agent-messages、agent-composer、agent-conversations、agent-interactions、agent-goal、agent-async-tasks、agent-subagents、agent-workspace、agent-workspace-history、agent-schedules、agent-voice、agent-files、agent-citations、agent-sql、AG-UI 协同条目 agent-client-tools 以及嵌入式三态悬浮顾问宿主 agent-advisor 可独立安装。

基础 agent-chat 不安装 PDF、Office、ECharts。安装 agent-files 后，用 integration/file-previews 中的 AgentFilePreviewsProvider 包裹聊天，启用文件预览；安装 agent-sql 后，用 integration/sql-charts 中的 AgentSqlChartsProvider 启用 SQL 图表。两个 Provider 可嵌套。未启用时仍可下载文件和查看 SQL 数据表。完整工作台从 blocks/agent-chat-workbench 导入 AgentChatWorkbench，自动启用两项能力。

agent-chat 为完整聊天组合；agent-chat-workbench 包含会话目录与工作区；agent-history 提供只读消息与事件回放；agent-client-tools 提供 AG-UI 客户端工具与宿主上下文协同能力；agent-advisor 提供三态悬浮/停靠嵌入式 AI 顾问宿主、动态导航守卫与画布协同横幅。agent-demo 为可运行的本地模拟示例；agent-goal-demo 提供独立目标演示；agent-form-demo 提供 AG-UI 对话式填表演示；agent-advisor-demo 提供嵌入式 AI 顾问演示。

\`\`\`sh
pnpm dlx shadcn@4.22.1 add http://localhost:4602/r/0.12.1/agent-chat-workbench.json
\`\`\`

条目使用完整依赖闭包，相同文件在多个条目中内容一致，路径统一落在 @components/xlt-agent。CLI 根据宿主 components.json 解析目录与 alias。升级覆盖前请审查本地修改。

文件预览、SQL 图表会分别引入对应依赖；仅协议客户端不会引入预览器。完整聊天包含工具富结果能力，因此依赖比单独的客户端和输入框多。请用独立条目控制自己的依赖范围。

### 多层懒加载与三种启用方式

文件预览采用三层按需加载：入口层由 \`AgentFilePreviewsProvider\` 通过 \`React.lazy\` 注入；格式路由层在 \`PreviewRouter\` 内将全部 11 类内置预览器（PDF、PPTX、DOCX、Excel、图片、文本、代码、Markdown、HTML、视频、音频）拆分为独立动态 \`import()\`；内部重依赖（\`shiki\`、\`streamdown\`、Excel 解析模块及 PDF / Excel / PPTX Web Worker）也按需加载，不污染宿主首屏包。

| 启用方式 | 适用场景 | 安装条目 | 是否自动注入 Provider |
| --- | --- | --- | --- |
| 方式一：完整工作台 | 直接使用会话列表、聊天与制品工作区 | \`agent-chat-workbench\` | 是（内置 \`AgentRichResultsProvider\`） |
| 方式二：按需包裹聊天/顾问 | 仅安装 \`agent-chat\`、\`agent-history\` 或 \`agent-advisor\`，按需启用预览 | \`agent-files\` | 否，需用 \`AgentFilePreviewsProvider\` 包裹 |
| 方式三：独立预览组件 | 业务页面脱离聊天，直接预览任意 URL / Blob 文件 | \`agent-files\` | 否，直接导入 \`FilePreview\` 即可 |

### 方式一：完整工作台（开箱即用）

安装 \`agent-chat-workbench\` 后直接使用 \`AgentChatWorkbench\`，内部已通过 \`AgentRichResultsProvider\` 自动启用文件预览与 SQL 图表：

\`\`\`tsx
import { AgentProvider } from "@/components/xlt-agent/openapi/provider";
import { AgentChatWorkbench } from "@/components/xlt-agent/blocks/agent-chat-workbench";

export function WorkbenchPage() {
  return (
    <AgentProvider client={client} identityKey="user-1">
      <AgentChatWorkbench />
    </AgentProvider>
  );
}
\`\`\`

### 方式二：配合 \`agent-chat\` / \`agent-history\` / \`agent-advisor\` 按需启用

单独安装 \`agent-files\` 条目，并用 \`AgentFilePreviewsProvider\` 包裹聊天或顾问子树（可与 \`AgentSqlChartsProvider\` 任意嵌套；未包裹时自动退化为文件下载兜底）：

\`\`\`sh
pnpm dlx shadcn@4.22.1 add http://localhost:4602/r/0.12.1/agent-files.json
\`\`\`

\`\`\`tsx
import { AgentProvider } from "@/components/xlt-agent/openapi/provider";
import { AgentChat } from "@/components/xlt-agent/blocks/agent-chat";
import { AgentFilePreviewsProvider } from "@/components/xlt-agent/integration/file-previews";

export function ChatPage() {
  return (
    <AgentProvider client={client} identityKey="user-1">
      <AgentFilePreviewsProvider>
        <AgentChat workspace={{ mode: "auto", defaultOpenWhenFilesAvailable: true }} />
      </AgentFilePreviewsProvider>
    </AgentProvider>
  );
}
\`\`\`

### 方式三：脱离聊天独立使用 \`<FilePreview />\`

安装 \`agent-files\` 后，任意业务页面也可直接导入 \`FilePreview\` 组件，内部 \`PreviewRouter\` 会按 \`fileName\` / \`mimeType\` 自动识别格式并按需加载对应预览器：

\`\`\`tsx
import { FilePreview } from "@/components/xlt-agent/file-preview/components/file-preview";

export function DocumentPreview({ url, name }: { url: string; name: string }) {
  return <FilePreview src={url} fileName={name} className="h-[600px]" />;
}
\`\`\`

- 导入路径前缀 \`@/components/xlt-agent/...\` 取决于宿主 \`components.json\` 中 \`aliases.components\` 的实际配置。
- 宿主全局 CSS 需按快速开始引入 \`styles/agent.css\`；PDF / Excel / PPTX 解析使用标准 \`new URL(..., import.meta.url)\` Web Worker，Vite 与 Next.js 会自动打包，无需手工复制 worker 文件。
`},
  {slug:"goal",title:"目标模式与控制",body:`
目标模式覆盖创建、当前目标、历史分页、编辑、暂停、恢复和清除。安装 agent-goal 获取目标组件与 Hook；agent-goal-demo 提供目标演示及内存模拟客户端。下方演示仅使用本地模拟数据。

目标没有单独的创建接口。向 POST /chat 或 POST /chat/conversations/{conversationId} 发送 query 与 goalMode: true 创建目标，不能同时启用 planMode。渠道配置 goal.supported 决定入口是否可用。

查询使用 GET /conversations/{conversationId}/goal 与 GET /conversations/{conversationId}/goal/history?page=0&size=20。编辑使用 PATCH /conversations/{conversationId}/goal；暂停、恢复、清除分别使用 POST /goal/pause、/goal/resume、/goal/clear（均位于同一会话路径下）。

所有目标写操作携带 goalId、goalRevision，编辑额外携带 objective。409 表示版本冲突，410 表示目标被替换；useAgentGoal 刷新状态，保留编辑草稿，由用户决定后续操作，不自动重放写请求。

AgentGoalBar 提供紧凑状态与快捷操作；AgentGoalDetails 提供编辑、控制和历史；AgentGoalDemo 组合上下文中的客户端与上述组件。清除后当前目标为空，历史保留 CLEARED 墓碑，可创建新目标。历史默认每页 20 条，最大 100 条。

本地模拟以标准 JSON 响应及事件驱动 SDK 客户端与 Hook，记录会话独立的目标、修订版本和历史；它不执行真实 Agent 任务。真实渠道联调仍需要接入方凭据，模拟成功不代表已完成真实联调。
`},
  {slug:"ag-ui",title:"AG-UI 协同交互",body:`
XLT Agent UI 除提供标准的灵通 AI 对话与工作台 UI（\`AgentChat\`、\`AgentChatWorkbench\`、会话目录、目标模式、审批与制品预览）外，还原生支持 **AG-UI（Agent-User Interaction）** 协同交互模式。它让 Agent 不再局限于独立聊天窗，而是可以实时读取外部业务页面的内存状态，并通过受控的前端工具安全地操控表单、大集合、筛选面板、抽屉或页面路由。

| 维度 | 标准灵通 AI UI | AG-UI 协同交互 |
| --- | --- | --- |
| 适用场景 | 独立智能体对话窗、多会话工作台、制品预览、目标控制与定时日程 | 将 Agent 嵌入已有业务页面，对话式填表、微调大列表、联动筛选与执行页面动作 |
| 交互方向 | 用户向服务端发起对话，前端消费流式输出、审批与工作区产物 | 双向协同：前端上报实时 \`clientContext\`，模型通过 \`clientTools\` 反向调用前端执行并回传结果 |
| 核心协议 | OpenAPI 对话流、会话管理、目标/日程/工作区接口 | OpenAPI 1.2.0 \`clientTools\` / \`clientContext\`、\`tool-execution-awaiting-client-action\`、\`/client-tool/{callId}/status\` 与 \`/client-tool/result\` |
| 代表条目 | \`agent-chat\`、\`agent-chat-workbench\`、\`agent-goal\`、\`agent-files\`、\`agent-sql\` | \`agent-client-tools\`、\`agent-form-demo\` |

### 原生覆盖四类 AG-UI 核心范式

该能力基于小灵通 OpenAPI 1.2.0+ 原生协议与 \`@lingya-ai/agents-sdk@1.7.0\` 实现，直接复用同一套渠道地址、服务端 HMAC 签名与一次性 \`X-OpenAPI-Token\` 认证体系，无需额外部署第三方 AG-UI 网关：

- **共享状态（Shared State）**：通过 \`clientContext\` 随消息与工具回执上报脱敏后的页面内存态、脏字段路径、校验错误与单调修订号（\`revision\`），支持多上下文自动聚合为 \`composite\` 快照。
- **前端工具调用（Frontend Tools）**：通过 \`clientTools\` 动态声明页面可用工具及其 JSON Schema；模型触发调用后服务端暂停并下发 \`tool-execution-awaiting-client-action\` 事件，由前端 \`ClientToolDispatcher\` 执行后回传结果，模型立即继续推理。
- **增量状态更新（Merge Patch + 语义化 \`collectionOps\`）**：标量与嵌套字段采用部分合并（\`fields\` + \`unsetFields\`），大列表采用单点语义操作（\`add\` / \`update\` / \`upsert\` / \`remove\`），同时向后兼容 RFC 6902 JSON Patch（\`ops\`）。
- **人机协同（Human-in-the-Loop）**：支持写入前人工确认回调（\`confirmBeforeApply\`）、字段级并发冲突隔离、AI 修改字段高亮与值比对驱动的单步无损撤销（\`undoLastAiPatch\`）。

### 端到端协议时序

| 阶段 | 参与方与契约 | 行为说明 |
| --- | --- | --- |
| 1. 声明与采集 | \`ClientToolRegistry.resolveInteraction()\` → \`POST /chat\` | 发送消息时自动采集当前挂载的 \`clientTools\` 定义与 \`clientContext\` 快照（按模式自动过滤）。 |
| 2. 反向调用 | 服务端 SSE / WS → \`tool-execution-awaiting-client-action\` | 模型决定调用前端工具，下发 \`callId\`、\`toolCallId\`、\`toolName\` 与 \`arguments\`，服务端挂起等待。 |
| 3. 重连校验 | \`ClientToolDispatcher\` → \`GET /client-tool/{callId}/status\` | 仅在断线重连或页面刷新回放（\`isReplayOrReconnect=true\`）时前置校验 \`pending===true\`，过期事件直接跳过。 |
| 4. 本地执行 | 宿主 \`handler(args, meta)\` | 完成权限校验、并发冲突检测、可选人机确认、状态预演与 Zod 校验，返回 \`status\`、\`output\` 与 \`updatedContext\`。 |
| 5. 结果回传 | \`POST /client-tool/result\` | 提交 \`SUCCESS\` / \`ERROR\` / \`REJECTED\` 及最新脱敏快照，唤醒服务端继续流式生成。 |

\`0.5.0\` 将 \`agent-client-tools\` 重构为**三层最小正交架构**，\`0.6.0\` 进一步将核心实现收敛至与上游 \`xiaolingtong-fe/packages/ai\` 对齐的 \`ai/client-tools/*\` 与 \`ai/lib/json-patch.ts\`（同时保留 \`openapi/client-tools\` 作为 100% 向后兼容公开导入入口），宿主可按业务复杂度自由选择接入层级，而不必被特定表单库或路由框架绑定：

| 层级 | 核心导出 | 框架依赖 | 适用场景 |
| --- | --- | --- | --- |
| **L1 纯函数原语** | \`applyMergePatch\`、\`applyCollectionOps\`、\`queryCollectionItems\`、\`applyUndoStep\`、\`StateUndoStack\`、\`evaluateNavigationGuard\`、\`buildUiToolDescription\`、\`guardPayloadBudget\`、\`applyJsonPatch\` | 零 React / RHF / 路由依赖 | 自研复杂表单引擎、自定义 \`ui_*\` 业务工具、多端共享状态逻辑或单元测试 |
| **L2 通用状态桥接** | \`useAgentStateBridge\` | 仅依赖 React | 筛选工作台（\`mergeMode\`）、\`useState\`、Zustand、URL 查询态或任意受控状态 |
| **L3 表单薄适配** | \`useAgentFormBridge\` | React + \`react-hook-form\` | 业务审批单、报销单、配置表单，开箱获得脏字段订阅、逐字段写入与单步撤销 |
| **底层原子 Hook** | \`useAgentClientTool\`、\`useAgentClientContext\` | 仅依赖 React | 注册任意非表单前端动作（切换 Tab、打开抽屉、跳转路由、滚动定位）与轻量上下文 |
| **运行时基础设施** | \`AgentProvider\`、\`ClientToolProvider\`、\`ClientToolRegistry\`、\`ClientToolDispatcher\` | Provider 层内置 | 管理多组件动态挂载/卸载、模式过滤、\`callId\` 幂等去重与回放状态校验 |

### 安装条目与依赖边界

安装轻量条目 \`agent-client-tools\` 即可在已有业务页面中启用全部 AG-UI 能力（受重型依赖门禁守护，不会隐式引入 PDF、Office 或 ECharts）；需要本地可运行的对话填表与筛选示例时可额外安装 \`agent-form-demo\`：

\`\`\`sh
pnpm dlx shadcn@4.22.1 add http://localhost:4602/r/0.12.1/agent-client-tools.json
# 可选：安装本地可运行的 AG-UI 对话填表演示
pnpm dlx shadcn@4.22.1 add http://localhost:4602/r/0.12.1/agent-form-demo.json
\`\`\`

\`AgentProvider\` 已默认挂载 \`ClientToolProvider\`、\`ClientToolRegistry\` 与 \`ClientToolDispatcher\`，业务页面只需将相关组件置于同一个 \`AgentProvider\` 子树下即可自动联通；如需跨子树共享注册表或监听执行审计日志，可向 \`AgentProvider\` 显式传入 \`clientToolRegistry\` 与 \`onClientToolExecution\`：

\`\`\`tsx
<AgentProvider
  client={client}
  identityKey={userId}
  onClientToolExecution={(record) => {
    // record.status: "PENDING" | "SUCCESS" | "ERROR" | "REJECTED" | "SKIPPED_STALE"
    console.info("[AG-UI]", record.toolName, record.callId, record.status, record.summary);
  }}
>
  <YourBusinessPage />
  <AgentChat />
</AgentProvider>
\`\`\`

当业务页面除了填表外，还需要让 Agent 读取页面视角（当前选中项、激活 Tab、当前路由）或触发自定义前端交互（打开详情抽屉、切换视图、跳转路由）时，直接使用 \`useAgentClientContext\` 与 \`useAgentClientTool\`。

### 上下文声明（\`useAgentClientContext\`）

- **稳定挂载与优雅降级**：\`getContext\` 通过 ref 保持最新引用，页面状态变化不会导致频繁反注册与重注册，StrictMode 下通过内部令牌防误删；底层使用 \`useOptionalClientToolRegistry()\`，组件复用在未挂载 \`AgentProvider\` / \`ClientToolProvider\` 的页面时静默跳过而不抛错。
- **字段规范化与 28 KiB 预算**：\`ClientToolRegistry\` 会自动裁剪并校验上下文元数据（\`type\` 匹配 \`/^[a-zA-Z0-9._-]{1,32}$/\` 且不超过 32 字符，\`revision\` 不超过 64 字符，\`summary\` 不超过 1000 字符），并对 \`state\` 自动执行 \`guardPayloadBudget\`（28 KiB UTF-8）兜底。
- **多上下文自动聚合**：同一页面同时挂载多个 \`useAgentClientContext\`（例如同时挂了筛选器、表格选中行与表单）时，注册表自动聚合为 \`type: "composite"\` 快照，并将修订号拼接为 \`ctxId1:rev-2|ctxId2:rev-5\`，确保所有子状态无损送达模型。

### 自定义工具注册（\`useAgentClientTool\`）

- **命名约束**：\`name\` 必须符合 \`CLIENT_TOOL_NAME_REGEX\`（\`/^[a-zA-Z][a-zA-Z0-9_-]{0,55}$/\`，字母开头、长度 1~56），与后端 \`ClientToolNaming\` 严格对齐；推荐使用 \`ui_\` 前缀区分前端工具与服务端工具。\`description\` 需为 1~1024 字符，\`inputSchema\` 根节点必须为 \`type: "object"\`、单工具序列化不超过 16 KiB 且 JSON 容器嵌套深度不超过 24 层（基本类型叶子不计层）。
- **读写标记、实时鉴权与超时**：只读查询工具务必设置 \`readOnly: true\`，以便在 \`planMode\` 计划模式下仍可被模型调用；可通过 \`authorize?: () => boolean | { allowed: boolean; reason?: string }\` 实现最小暴露过滤与调度前二次复核（防 TOCTOU）；\`timeoutSeconds\` 范围为 \`5~300\` 秒，默认 \`60\` 秒。
- **执行元信息与返回值**：\`handler(args, meta)\` 接收 \`callId\`、\`toolCallId\`、\`conversationId\`、\`messageId\` 与 \`signal\`，返回 \`{ status?: "SUCCESS" | "ERROR" | "REJECTED", output?, errorMessage?, updatedContext? }\`。省略 \`updatedContext\` 时调度器自动重新采集当前注册表快照。

\`\`\`tsx
"use client";
import {useAgentClientContext, useAgentClientTool} from "@/components/xlt-agent/openapi/client-tools";

export function OrderWorkbenchTools({
  activeTab,
  selectedOrderId,
  onSwitchTab,
  onOpenDrawer,
}: {
  activeTab: "pending" | "approved" | "all";
  selectedOrderId: string | null;
  onSwitchTab: (tab: "pending" | "approved" | "all") => void;
  onOpenDrawer: (orderId: string) => void;
}) {
  useAgentClientContext({
    id: "order-workbench",
    getContext: () => ({
      type: "workbench",
      revision: \`\${activeTab}:\${selectedOrderId ?? "none"}\`,
      summary: \`订单工作台当前位于 \${activeTab} 标签页\`,
      state: {activeTab, selectedOrderId},
    }),
  });

  useAgentClientTool({
    name: "ui_order_switch_tab",
    description: "切换订单工作台的列表标签页（pending / approved / all），仅更新前端视图，不触发后端写入。",
    readOnly: true,
    inputSchema: {
      type: "object",
      required: ["tab"],
      properties: {
        tab: {type: "string", enum: ["pending", "approved", "all"], description: "目标标签页"},
      },
    },
    handler: ({tab}) => {
      if (tab !== "pending" && tab !== "approved" && tab !== "all") {
        return {status: "ERROR", errorMessage: \`不支持的标签页: \${String(tab)}\`};
      }
      onSwitchTab(tab);
      return {status: "SUCCESS", output: {activeTab: tab}};
    },
  });

  useAgentClientTool({
    name: "ui_order_open_detail",
    description: "打开指定订单的前端详情抽屉。",
    readOnly: false,
    authorize: () => (selectedOrderId ? true : {allowed: false, reason: "请先选中目标订单后再查看详情"}),
    inputSchema: {
      type: "object",
      required: ["orderId"],
      properties: {orderId: {type: "string", description: "订单编号"}},
    },
    handler: ({orderId}) => {
      onOpenDrawer(String(orderId));
      return {status: "SUCCESS", output: {openedOrderId: String(orderId)}};
    },
  });

  return null;
}
\`\`\`

\`useAgentStateBridge\` 是框架无关的 L2 核心 Hook，统一承接 \`useState\`、Zustand、筛选工作台、URL 查询态与任意自定义状态源。调用一次即自动完成五件事：注册脱敏与预算受控的 \`clientContext\`、注册只读查询工具 \`\${toolPrefix}_get_state\`、注册原子写入工具 \`\${toolPrefix}_patch_fields\`、追踪用户编辑并隔离并发冲突、维护值比对无损撤销栈。

### 自动注册的两类标准工具

| 工具名（默认前缀 \`ui_state\`） | \`readOnly\` | 核心入参 | 行为说明 |
| --- | --- | --- | --- |
| \`\${toolPrefix}_get_state\` | \`true\`（计划模式可用） | \`fields?\`、\`collectionField?\`、\`search?\`、\`offset?\`、\`limit?\` | 读取最新前端内存态、脏字段与 \`revision\`；支持按点路径按需摘取字段，或对大集合执行关键字分页搜索（\`limit\` 默认 20、最大 50）。 |
| \`\${toolPrefix}_patch_fields\` | \`false\`（计划模式自动屏蔽） | \`baseRevision\`（必填）、\`reason?\`、\`mergeMode?\`、\`fields?\`、\`unsetFields?\`、\`collectionOps?\`、\`ops?\`（兼容旧版） | 顺序执行互斥校验 → 字段权限守卫 → 并发冲突检测 → 可选人工确认 → 副本原子预演 → Zod 校验 → 写入宿主状态并递增修订号。 |

### 关键设计不变量：避免异步重渲染陈旧回读

在 React \`useState\` 或异步状态库中，调用 \`setState(working)\` 后同步读取组件闭包内的 \`state\` 仍可能是旧值。\`useAgentStateBridge\` 的 \`patchHandler\` 在副本预演并通过全部校验后，**直接基于本次算出的 \`working\` 构造 \`updatedContext\` 并随结果回传**，彻底避免模型收到旧快照而陷入重复修改死循环。

### 合并模式（\`mergeMode\`）与状态源订阅

- **\`merge\`（默认）**：仅部分合并 \`fields\` 中传入的字段并保留其余内存值，删除字段通过 \`unsetFields\` 指定点路径。
- **\`replace\`**：以 \`initialState\`（或 \`getInitialState()\`）为基线重设可写字段，同时自动保留 \`readOnlyFields\` 与 \`excludeFields\` 的当前值，非常适合“清空筛选并重新设置条件”的筛选工作台场景。
- **读写分离与实时鉴权**：支持 \`readOnly\`、\`authorize\`、\`authorizeRead\` 与 \`authorizeWrite\`；只读或无写权时不注册 \`\${toolPrefix}_patch_fields\`，已注册时自动绑定调度前二次复核防 TOCTOU，且调用方传内联数组 \`readOnlyFields\` / \`excludeFields\` 不会引发重复注册抖动。
- **变更追踪**：传入受控 \`state\` 或外部 \`subscribe\`（如 Zustand \`store.subscribe\`）后，Hook 会自动通过引用短路优化的 \`diffStateChanges\` 捕获用户手动编辑，无需业务方手工埋点。

\`\`\`tsx
"use client";
import {useState} from "react";
import {useAgentStateBridge} from "@/components/xlt-agent/openapi/client-tools";

type FilterState = {keyword: string; department: string; onlyUrgent: boolean; minAmount: number};
const INITIAL_FILTERS: FilterState = {keyword: "", department: "all", onlyUrgent: false, minAmount: 0};

export function ExpenseFilterWorkbench() {
  const [filters, setFilters] = useState<FilterState>(INITIAL_FILTERS);

  const bridge = useAgentStateBridge<FilterState>({
    stateName: "expense_filters",
    contextType: "filters",
    toolPrefix: "ui_expense_filters",
    summary: "报销列表筛选条件面板",
    state: filters,
    getState: () => filters,
    applyState: (nextState) => setFilters(nextState),
    initialState: INITIAL_FILTERS,
    defaultMergeMode: "merge",
    fieldSchema: {
      properties: {
        keyword: {type: "string", description: "关键词搜索"},
        department: {type: "string", enum: ["all", "engineering", "sales", "finance"]},
        onlyUrgent: {type: "boolean", description: "仅看加急单据"},
        minAmount: {type: "number", minimum: 0, description: "最低金额（元）"},
      },
    },
  });

  return (
    <div>
      <span>筛选修订号：{bridge.revision}</span>
      {bridge.canUndo && <button type="button" onClick={bridge.undoLastAiPatch}>撤销 AI 筛选</button>}
    </div>
  );
}
\`\`\`

\`useAgentFormBridge\` 是构建在 \`useAgentStateBridge\` 之上的 L3 薄适配层，面向 \`react-hook-form\` v7 表单场景：

- **默认前缀与 0.4.0 兼容**：自 \`0.5.0\` 起默认 \`toolPrefix\` 为 \`"ui_form"\`（注册 \`ui_form_get_state\` 与 \`ui_form_patch_fields\`），与全栈 \`ui_*\` 命名统一；如需兼容 \`0.4.0\` 提示词，显式传入 \`toolPrefix: "form"\` 即可。
- **Proxy 脏字段与错误订阅**：渲染期显式读取 \`form.formState.dirtyFields\`、\`errors\` 与 \`defaultValues\`，确保 RHF v7 持续推送更新，并递归展平 \`dirtyFieldNames\` 与 \`hasUnsavedChanges\` 写入上下文。
- **精准写入与读写分离**：AI 写入与单步撤销均按变更路径逐字段或按集合调用 \`form.setValue(..., { shouldDirty: true, shouldTouch: false, shouldValidate: true })\`，绝不调用整表 \`form.reset\` 冲掉用户后续手改；支持 \`readOnly\` 与 \`authorizeWrite\` / \`authorizeRead\` 强制读写隔离。

### 大集合单点增量操作（\`collectionOps\`）

当表单包含报销明细、多门店地址、招聘要求或商品 SKU 等列表字段时，让模型重传整张数组不仅浪费 Token，还极易丢行或误改其他条目。只需在 \`collectionFields\` 中声明集合配置，模型即可在一次 \`*_patch_fields\` 调用中**原子完成标量 \`fields\` 与多个集合的 \`collectionOps\` 微调**：

| \`CollectionFieldConfig\` 字段 | 类型 | 默认值与作用 |
| --- | --- | --- |
| \`keyField\` | \`string\` | 业务主键字段名（如 \`"id"\`），优先用于精准定位、行级并发冲突隔离与确定性撤销。 |
| \`labelFields\` | \`string[]\` | 语义标签字段列表（默认 \`["label", "name", "title"]\`），用于 \`matchLabel\` 语义匹配与候选项摘要。 |
| \`allowFuzzyRemove\` | \`boolean\` | 默认 \`false\`，强制 \`remove\` 仅接受精确匹配，防止子串模糊命中误删多条记录。 |
| \`maxInlineItems\` | \`number\` | 默认 \`20\`；列表超过该阈值时，\`clientContext\` 自动投影为摘要（总数 + 截断预览），引导模型通过 \`*_get_state\` 分页检索。 |
| \`summaryFields\` | \`string[]\` | 超限摘要投影与歧义候选项 \`ambiguousCandidates\` 中额外保留的业务字段（自动剔除 \`excludeFields\`）。 |
| \`itemSchema\` / \`patchSchema\` | \`Record<string, unknown>\` | 可选条目完整与局部更新 JSON Schema，自动注入 \`collectionOps\` 工具参数定义约束模型传参。 |

### 四种集合操作与匹配规则

| 操作类型 | 定位方式 | 行为与安全边界 |
| --- | --- | --- |
| \`add\` | 可选 \`index\`（缺省追加末尾） | 插入新条目 \`item\`，自动剔除原型污染键。 |
| \`update\` | \`index\` / \`matchKey\` / \`matchLabel\` | 仅合并 \`patch\` 中传入的属性，保留条目其余字段；\`matchLabel\` 采用**精确匹配优先 → 唯一子串匹配**，多命中返回 \`ambiguous_match\`。 |
| \`upsert\` | 必填 \`matchKey\`（需配置 \`keyField\`） | 主键存在时局部合并 \`item\`，不存在时新增条目并自动补齐主键。 |
| \`remove\` | \`index\` / \`matchKey\` / \`matchLabel\` | 删除目标条目；默认禁止子串模糊删除（\`allowFuzzyRemove: false\`），未命中返回 \`not_found\`，多命中返回脱敏且上限截断（≤ 10 条）的 \`ambiguousCandidates\`。 |

单次 \`collectionOps\` 严格满足三条约束：**互斥性**（同一集合字段禁止在 \`fields\` 或 \`ops\` 中与 \`collectionOps\` 同时修改，否则返回 \`exclusive_params\`）、**原子性**（任一操作失败则整批回滚不落盘）与**脱敏性**（检索结果与歧义候选均递归剔除 \`excludeFields\`）。

\`\`\`tsx
"use client";
import {useForm} from "react-hook-form";
import {z} from "zod";
import {useAgentFormBridge} from "@/components/xlt-agent/openapi/client-tools";

const expenseSchema = z.object({
  title: z.string().min(2, "报销标题至少 2 个字"),
  amount: z.number().nonnegative("金额不能为负"),
  approver: z.string(),
  bankAccount: z.string(),
  items: z.array(z.object({id: z.string(), label: z.string(), cost: z.number(), urgent: z.boolean()})),
});

type ExpenseForm = z.infer<typeof expenseSchema>;

export function ExpenseClaimForm() {
  const form = useForm<ExpenseForm>({
    defaultValues: {
      title: "",
      amount: 0,
      approver: "王经理",
      bankAccount: "6222-****-8899",
      items: [{id: "hotel", label: "上海住宿", cost: 680, urgent: false}],
    },
  });

  const bridge = useAgentFormBridge<ExpenseForm>({
    form,
    formName: "expense_claim",
    summary: "员工差旅报销申请单草稿",
    zodSchema: expenseSchema,
    readOnlyFields: ["approver"],
    excludeFields: ["bankAccount"],
    collectionFields: {
      items: {
        keyField: "id",
        labelFields: ["label"],
        summaryFields: ["cost", "urgent"],
        maxInlineItems: 20,
      },
    },
    confirmBeforeApply: async (preview) => {
      // preview 同时包含 fields / unsetFields / collectionOps / mergeMode / ops / reason / meta
      return window.confirm(\`确认应用 AI 修改？\${preview.reason ?? ""}\`);
    },
  });

  return (
    <div>
      <span>修订号：{bridge.revision}</span>
      <span>AI 修改字段：{bridge.aiModifiedFields.join(", ") || "无"}</span>
      <button type="button" disabled={!bridge.canUndo} onClick={bridge.undoLastAiPatch}>
        无损撤销上一步 AI 填表
      </button>
      <button type="button" onClick={bridge.clearAiHighlights}>清除高亮</button>
    </div>
  );
}
\`\`\`

真实业务页面中，用户与 Agent 往往并发操作同一张表单。\`agent-client-tools\` 通过三套协作机制保证“改得准、问得清、撤得回”：

### 1. 字段与行属性级并发冲突隔离

- 每次 AI 写入必须携带读取快照时的 \`baseRevision\`（同时兼容单上下文 \`rev-N\` 与多上下文聚合 \`ctxId:rev-N|...\`）。
- 桥接层通过 \`diffStateChanges\` 细粒度记录用户在每个修订号下修改过的标量字段或集合条目属性（\`collection::key::prop\`）。
- 若模型在推理期间用户修改了无关字段或列表第 1 行，AI 修改其他字段或第 12 行时**不会误触发冲突**；仅当目标写入集合与 \`baseRevision\` 之后的用户手改存在真实交集时，才拒绝本次写入并返回错误码 \`conflict_user_edited\`、\`conflictFields\` 与最新 \`updatedContext\`，引导模型基于最新状态重新确认。

### 2. 写入前人机确认（\`confirmBeforeApply\`）

提供 \`confirmBeforeApply(preview)\` 后，所有写操作在通过权限与冲突检查后、正式落盘前会暂停等待用户决策。\`preview\` 包含 \`fields\`、\`unsetFields\`、\`collectionOps\`、\`mergeMode\`、\`ops\`、\`reason\` 与 \`meta\`；当回调返回 \`false\` 时，桥接层立即向服务端上报 \`status: "REJECTED"\` 与最新快照，模型据此调整方案或终止修改。

### 3. 值比对驱动的确定性单步无损撤销

\`undoLastAiPatch()\`（零参签名，可直接传给 \`<Button onClick={bridge.undoLastAiPatch}>\`）底层由 L1 \`applyUndoStep\` 驱动，严格区分“AI 刚写的值”与“用户随后二次手改的值”：

- **标量与嵌套字段**：使用 \`deepEqual(currentValue, appliedValue)\` 比较（显式兼容 \`Date\` 按时间戳比较与 \`NaN\` 按 \`Object.is\` 比较）。若值仍等于 AI 写入值则精确还原为旧值（新增键则删除）；若已被用户二次手改，则跳过覆盖并记入 \`skippedUserEditedFields\`。
- **集合字段**：单步内包含多条 \`collectionOps\` 时严格按 **LIFO 逆序**回滚；配置了 \`keyField\` 的集合按主键定位还原（逐属性比对、新增项值未改才删、删除项原位插回且防重复插入）；未配置 \`keyField\` 且数组长度已发生结构漂移时拒绝盲猜下标，诚实写入 \`unrevertableFields\`。
- **强制撤销出口**：需要忽略用户二次编辑保护强制回退时，可显式调用 \`forceUndoLastAiPatch()\`（等价于 \`applyUndoStep(state, step, { force: true })\`）。

\`\`\`ts
const result = bridge.undoLastAiPatch();
if (result.skippedUserEditedFields.length > 0) {
  console.info("已保留你后续手动修改的字段：", result.skippedUserEditedFields);
}
if (result.unrevertableFields.length > 0) {
  console.warn("以下无主键集合发生结构变化，未自动回滚：", result.unrevertableFields);
}
\`\`\`

若宿主已存在自定义状态架构（如低代码画布、复杂多页向导或自定义 \`ui_*\` 业务工具），无需受限于 L2/L3 Hook，可直接从 \`openapi/client-tools\` 导入零依赖的 **L1 纯函数原语**：

| 模块文件 | 核心导出 | 职责说明 |
| --- | --- | --- |
| \`state-patch.ts\` | \`applyMergePatch\`、\`validateFieldPermissions\`、\`omitExcludedFields\`、\`projectStateForContext\`、\`guardPayloadBudget\`、\`diffStateChanges\`、\`flattenDirtyFields\`、\`deepEqual\` | 标量部分合并与 \`replace\` 重设、权限规则匹配（含 \`items.*.field\` 通配）、递归脱敏、超限集合摘要投影、**28 KiB UTF-8 字节预算守卫**（低于 SDK 32 KiB 硬上限）与结构化快照 Diff。 |
| \`collection-ops.ts\` | \`applyCollectionOps\`、\`assertExclusiveCollectionInput\`、\`createCollectionOpsSchema\`、\`queryCollectionItems\` | 集合 \`add\` / \`update\` / \`upsert\` / \`remove\` 原子执行器、全量与增量互斥校验、JSON Schema 生成器与内存态分页检索。 |
| \`undo-stack.ts\` | \`applyUndoStep\`、\`StateUndoStack\` | 值比对无损单步撤销引擎与独立撤销历史栈类。 |
| \`ui-contract.ts\` | \`UI_TOOL_ERROR_CODES\`、\`evaluateNavigationGuard\`、\`buildUiToolDescription\` | 标准错误码常量、框架无关脏表单导航守卫与 AG-UI 四要素工具描述构造器。 |
| \`json-patch.ts\` | \`applyJsonPatch\`、\`encodeJsonPointer\`、\`decodeJsonPointer\`、\`getByJsonPointer\`、\`pointerToFieldPath\` | 零依赖 RFC 6902 JSON Patch 与 RFC 6901 JSON Pointer 实现，内置原型链污染防护与原子回滚。 |

### 脏表单导航守卫（\`evaluateNavigationGuard\`）与四要素描述（\`buildUiToolDescription\`）

在同页微调表单草稿时，页面天然处于 \`hasUnsavedChanges: true\` 状态，但**同页微调绝不应被脏表单守卫拦截**；仅当模型试图切换路由或切换编辑模式导致草稿丢失时才需要阻断。\`evaluateNavigationGuard\` 与路由框架无关，明确区分三种决策：\`noop_same_route\`（同页同模式直接放行）、\`allow_navigate\`（无未保存改动允许跳转）与 \`blocked_dirty_form\`（返回 \`dirty_form_active\` 及脏表单/字段清单）。同时，使用 \`buildUiToolDescription\` 生成包含「职责 / 合并语义 / 脏表单边界 / 纠偏闭环」四要素的工具描述，可显著降低模型在脏表单场景下过度保守退缩的概率。

\`\`\`tsx
"use client";
import {
  buildUiToolDescription,
  evaluateNavigationGuard,
  useAgentClientTool,
} from "@/components/xlt-agent/openapi/client-tools";

export function useSafeAgentNavigate({
  currentRoute,
  dirtyFieldNames,
  navigate,
}: {
  currentRoute: string;
  dirtyFieldNames: string[];
  navigate: (path: string) => void;
}) {
  useAgentClientTool({
    name: "ui_navigate",
    description: buildUiToolDescription({
      targetName: "业务页面导航",
      responsibility: "在业务页面之间执行安全跳转；仅修改前端路由，不自动保存当前未提交草稿。",
      extraNotes: "若返回 dirty_form_active，请先提示用户保存或确认后再决定是否跳转。",
    }),
    inputSchema: {
      type: "object",
      required: ["targetRoute"],
      properties: {targetRoute: {type: "string", description: "目标路由路径"}},
    },
    handler: ({targetRoute}) => {
      const guard = evaluateNavigationGuard({
        currentRoute,
        targetRoute: String(targetRoute),
        dirtyFieldNames,
      });
      if (guard.decision === "blocked_dirty_form") {
        return {
          status: "ERROR",
          errorMessage: guard.message,
          output: {code: guard.code, dirtyFieldNames: guard.dirtyFieldNames},
        };
      }
      if (guard.decision === "allow_navigate") {
        navigate(guard.targetRoute);
      }
      return {status: "SUCCESS", output: {decision: guard.decision, route: guard.targetRoute}};
    },
  });
}
\`\`\`

### 标准错误码参考（\`UI_TOOL_ERROR_CODES\`）

| 错误码 | 触发场景 | 结构化返回字段 | 推荐纠偏行为 |
| --- | --- | --- | --- |
| \`dirty_form_active\` | 跨页或跨模式跳转时存在未保存草稿 | \`dirtyForms\`、\`dirtyFieldNames\` | 向用户确认是否保存或放弃草稿，再决定是否跳转；同页微调直接改草稿字段。 |
| \`not_found\` | \`collectionOps\` 或查询未命中目标条目/集合 | \`fieldName\`、\`currentRevision\` | 调用 \`*_get_state\` 分页搜索确认真实主键或标签后重试。 |
| \`ambiguous_match\` | \`matchLabel\` 命中多条集合记录 | \`ambiguousCandidates\`（≤ 10 条脱敏摘要）、\`totalCount\` | 基于候选列表中的 \`key\` / \`index\` 发起二次精确调用，或向用户澄清。 |
| \`conflict_user_edited\` | 目标写入路径与 \`baseRevision\` 后的用户手改相交 | \`conflictFields\`、\`currentRevision\`、最新 \`updatedContext\` | 阅读最新快照，保留用户手改并基于新 \`revision\` 重新提交。 |
| \`exclusive_params\` | 同一集合字段同时在 \`fields\` / \`ops\` 与 \`collectionOps\` 中传入 | \`currentRevision\` | 改用单一方式（推荐仅使用 \`collectionOps\`）重新调用。 |
| \`forbidden_field\` | 尝试写入 \`excludeFields\`、\`readOnlyFields\`、白名单外字段或原型污染键 | \`forbiddenFields\`、\`currentRevision\` | 移除受保护字段，仅提交允许修改的字段。 |
| \`payload_too_large\` | 状态或工具结果序列化超过 28 KiB 字节预算（触发裁剪或拒收） | 截断元数据与提示 | 改用 \`*_get_state\` 指定 \`fields\` 或 \`collectionField\` + \`search\` / \`limit\` 按需检索。 |
| \`permission_denied\` | \`ClientToolDispatcher\` 调度前复核 \`authorize()\` 失败（防 TOCTOU 越权） | \`rejected: true\`、\`toolName\`、\`reason\`（\`status: "REJECTED"\`） | 告知用户当前角色或状态已无执行权限，不重复重试写操作。 |

\`ClientToolDispatcher\` 与 \`ClientToolRegistry\` 内置多道生产级防护，确保复杂网络与多模式切换下的状态一致性与安全性：

### 1. 调度器五条协议不变量

- **同页签 \`callId\` 幂等去重**：维护执行中集合（\`inFlightCallIds\`）与最多 500 条已结算记录（\`settledCallIds\`），同一 \`callId\` 绝不重复执行；网络中断或主动取消时不标记为 settled，允许重连后安全恢复。
- **断线重连与刷新回放前置确认**：当 \`isReplayOrReconnect === true\`（SSE/WS 断线重连、传输切换或刷新页面加载历史事件）时，调度器必先请求 \`GET /client-tool/{callId}/status\` 核验 \`pending === true\`；若服务端已超时或已结算，直接标记 \`SKIPPED_STALE\` 并跳过本地执行，绝不覆盖用户最新输入。
- **调度前二次权限复核（防 TOCTOU）**：在调用 \`handler\` 前按最新权限快照再次执行 \`registered.authorize()\`；若会话期间用户权限已被撤销或鉴权抛错，调度器绝不执行本地副作用，而是立即回传 \`status: "REJECTED"\` 与 \`code: "permission_denied"\`。
- **异常必回传立即唤醒服务端**：工具未注册、所属页面组件已卸载、鉴权拒绝、\`handler\` 抛出异常或用户在 \`confirmBeforeApply\` 中点击取消，调度器一律主动回传 \`ERROR\` 或 \`REJECTED\`，避免服务端白等 60 秒超时。
- **一次性令牌严格隔离与传输解耦**：\`getClientToolStatus\` 与 \`submitClientToolResult\`（或显式注入的 \`fetchStatus\` / \`submitResult\` 回调）每次请求均通过 \`AgentsClient\` 触发 \`tokenProvider\` 签发新的单次 \`X-OpenAPI-Token\`，绝不缓存或复用令牌；对一次性令牌签发成本敏感的页面可在 \`AgentProvider\` 上配置 \`options={{ enableStreamProbe: false }}\` 关闭 SSE 健康探针。

### 2. 对话模式互斥与自动过滤

| 发送模式 | \`clientTools\` 行为 | \`clientContext\` 行为 | 设计原因 |
| --- | --- | --- | --- |
| 普通对话 | 上报全部已注册工具（读 + 写） | 正常上报（单上下文或 \`composite\`） | 完整启用 AG-UI 双向协同能力 |
| \`planMode\`（计划模式） | **自动过滤写类工具**，仅上报 \`readOnly: true\` 工具（如 \`*_get_state\`） | 正常上报 | 允许模型只读勘查页面状态制定计划，防止计划阶段修改页面或触发 400 |
| \`goalMode\`（目标模式） | 自动省略不上报 | 自动省略 | 后端目标模式与客户端工具互斥，避免前端自动携带触发 400 |
| \`STEER\`（插话纠偏） | 自动省略不上报 | 自动省略 | 保持纠偏指令轻量，不重发全量工具定义 |

### 3. 字段级安全边界与脱敏

- **\`excludeFields\`（敏感黑名单）**：支持顶层字段、嵌套路径与集合通配规则（如 \`"bankAccount"\`、\`"company.taxId"\`、\`"items.*.secret"\`）。命中字段既不会出现在 \`clientContext\`、\`*_get_state\` 查询结果和 \`ambiguousCandidates\` 候选中，也在写入时直接以 \`forbidden_field\` 拒绝。
- **\`readOnlyFields\`（只读字段）**：允许进入上下文供模型参考（例如审批人、单据编号），但任何写入或 \`unsetFields\` 均被拒绝，并在 \`mergeMode: "replace"\` 时自动保留当前值。
- **\`allowedFields\`（写入白名单）**：配置后仅允许修改白名单命中的字段路径，适合高敏业务页面的最小权限开放。
- **原型链污染防护**：\`state-patch\`、\`collection-ops\` 与 \`json-patch\` 均在入口显式拦截 \`__proto__\`、\`constructor\` 与 \`prototype\`。

### 4. OpenAPI 1.2.0 协议体量、Schema 嵌套深度与熔断限额

| 约束维度 | 服务端硬上限（\`ClientToolNaming\`） | 前端应对策略 |
| --- | --- | --- |
| \`clientTools\` 数量与总大小 | 单回合最多 \`20\` 个工具，序列化合计 \`<= 128 KiB\` | 按当前页面动态挂载/卸载工具；避免在单页同时注册过多冗余工具 |
| 单工具 \`description\` / \`timeoutSeconds\` | \`description\` \`1~1024\` 字符；\`timeoutSeconds\` \`5~300\` 秒（默认 \`60\`） | 使用 \`buildUiToolDescription\` 控制精炼描述，避免超长提示词 |
| 单工具 \`inputSchema\` 体积与嵌套深度 | 根节点 \`type: "object"\`，单工具 \`<= 16 KiB\`；**JSON 容器（Object/Array）最大嵌套深度 \`<= 24\` 层（基本类型叶子值不计为嵌套层）** | 已原生放行包含 \`collectionOps\` + 嵌套 \`itemSchema\` + \`enum\` 与多层嵌套 \`fields\` 的完整 Schema，无需业务方做临时深度压缩 |
| \`clientContext\` 快照体积 | 整包序列化 \`<= 64 KiB\`（\`type\` 1~32、\`revision\` \`<= 64\`、\`summary\` \`<= 1000\`） | \`useAgentStateBridge\` 对大集合默认超 \`20\` 条自动摘要投影，并叠加 \`28 KiB\` UTF-8 预算守卫 |
| 回执 \`output\` / \`arguments\` / \`errorMessage\` | \`output\` \`<= 32 KiB\`、\`arguments\` \`<= 32 KiB\`、\`errorMessage\` \`<= 2000\` 字符 | \`guardPayloadBudget\` 默认按 \`28 KiB\` 兜底裁剪，留出安全余量 |
| 连续超时熔断 | 同一回合连续 \`2\` 次客户端工具超时触发 \`[CLIENT_TOOL_CIRCUIT_OPEN]\` 短路 | 异常、未注册或用户取消务必立即回传 \`ERROR\` / \`REJECTED\`，避免触发超时熔断 |

下方为本地模拟的 AG-UI 对话式填表与筛选交互演示（展示共享状态、\`ui_form_patch_fields\`、大集合 \`collectionOps\`、并发冲突与单步无损撤销）；真实渠道接入仍需配置对应的服务端令牌接口与 OpenAPI 凭据。
`},
  {slug:"components",title:"组件与契约",body:`
AgentProvider 注入 client、identityKey、locale、messages 和 options。AgentChat 接受当前 conversationId、readOnly、input、workspace、emptyState 与消息展示选项。AgentChatWorkbench 负责会话目录与聊天组合。

独立组件沿用移植来源的公开 Props，包括 AgentsChatMessage、ConversationList、PlanApprovalBlock、AgentGoalBar、WorkspaceController、SqlQueryResult 等。具体类型与依赖位于安装后的同名叶子文件中。

用户交互由组件和专门 Hook 覆盖；统计、同步、查询直接调用 SDK，useOpenApiOperation 仅负责 React 请求状态。

\`\`\`ts
const page = await client.conversations.listConversations({current: 0, size: 30});
const goal = await client.chat.getGoal("conversation-id");
\`\`\`

HTTP 返回类型与解码由 SDK 提供，UI 不添加响应转换层。列表使用 records，分页使用 page.current / size / total，页码从 0 开始。无返回值的控制操作允许空响应；错误直接使用 SDK ApiError，读取 kind、status、code、fields 和 requestId。

目标通过发送消息的目标模式创建；暂停、恢复、编辑和清除使用带版本的控制接口。旧版本冲突刷新权威状态，保留用户输入且不自动重试写入。授权始终由后端执行，前端 accessPolicies 只控制交互入口。

下方覆盖表从后端 Controller 快照生成。SSE、WebSocket 和探针由 SDK 管理传输生命周期，UI 负责显示归并与恢复策略，下载使用 SDK 元数据接口，presign 只在服务端调用。渠道管理、发布和 AK/SK 管理不属于聊天 Registry。
`},
  {slug:"theme",title:"主题与兼容性",body:`
组件使用宿主 shadcn 语义令牌：background、foreground、primary、primary-foreground、muted、muted-foreground、accent、border、input、ring、popover、destructive。附带 agent.css 仅提供移植组件的别名，不携带 Studio 品牌字体或全局主题。

\`\`\`css
@import "tailwindcss";
@import "./components/xlt-agent/styles/agent.css";
@source "./components/xlt-agent";
@custom-variant dark (&:where(.dark, .dark *));
\`\`\`

宿主仍需使用 shadcn 初始化生成的 @theme 映射。提供的 Next.js 与 Vite 应用演示完整配置。长消息列表需要明确的高度链：外层固定或 h-full，Flex 子层 min-h-0，滚动区 flex-1。

Chromium 102 不支持 :has、容器查询、field-sizing、动态视口单位、oklch 和 color-mix。移植组件使用显式布局、textarea 自动伸高与 focus-within 焦点降级。Tailwind 4 本身面向较新浏览器，附带 postcss-chromium102.cjs 用于生成 @property 初始值和语义混色降级。宿主需要启用同一后处理，或提供自己经过验证的兼容管线。

为 Chromium 102 配置主题时使用十六进制或 rgb/hsl，不要仅提供 oklch 变量。混色降级保留基础语义色，旧浏览器的透明度可能与现代浏览器略有不同。不能将最新版 Chrome 的测试结论当作 Chromium 102 验收。
`},
  {slug:"i18n",title:"中英文与文案",body:`
AgentProvider 默认中文。locale 使用 AgentLocale.Zh / AgentLocale.En。messages 支持按 dictionary key 的带类型局部覆盖，并继承未覆盖的默认文本。

\`\`\`tsx
import {AgentLocale} from "@/components/xlt-agent/i18n/runtime";
<AgentProvider client={client} identityKey={identityKey}
  locale={AgentLocale.En} messages={{
    "agents-chat": {startConversation: "Restoring conversation"},
  }}>
  <AgentChat/>
</AgentProvider>
\`\`\`

移植后的 useAgentMessages 返回可直接渲染的文本节点，并以 .value 读取纯字符串。插值条目保留参数签名；覆盖内容使用 {{parameter}} 占位符。无需安装 Intlayer 或注入私有租户空间 Provider。
`},
  {slug:"versions",title:"版本与升级",body:`
当前版本 0.12.1，使用 npm SDK 1.7.0 / 契约 1.7.0。安装无需本地 SDK 压缩包。同步来源记录在 provenance/upstream.json，包含上游路径、目标路径与双向 SHA-256；SDK 与契约来源由 scripts/capture-sdk.mjs 从公开契约仓库重建。漂移检测使用 pnpm check:upstream。0.12.1 在全仓 tsconfig 正式启用 noImplicitOverride: true 严格编译门禁并补齐 ApiError 与 ErrorBoundary 子类 override 修饰符（消除严格宿主项目 TS4114 编译错误，无需下游安装后修补），迁移说明见仓库 docs/migration-0.12.1.md；0.12.0 同步上游 xiaolingtong-fe master@92fcef7e（升级 @lingya-ai/agents-sdk@1.7.0 契约、单卡多题提问交互、计划可视化面板与断线/超时续接、统一用户消息气泡与上下文轨道、单轮技能与页面元素批注、末条消息置顶渐进渲染、Mermaid Excalidraw 手绘视觉升级与对话中止所有权交接），迁移说明见仓库 docs/migration-0.12.0.md；0.11.0 同步上游 xiaolingtong-fe master 3.3.5（升级 @lingya-ai/agents-sdk@1.6.0 与 ChartSpec V2 契约、新增面积图/箱线图/漏斗图/热力图/雷达图/桑基图/散点图 7 类扩展图表及构建引擎、灵渠只读 SQL 核验卡与兜底标题、等待首事件思考占位、Tooltip 与请求取消类型收口），迁移说明见仓库 docs/migration-0.11.0.md；0.10.1 同步上游 xiaolingtong-fe master 3.3.1～3.3.4（新增灵渠只读 SQL 核验图卡、工具状态色阶统一、会话列表复制 ID 与运行/确认/未读态无障碍增强、呼吸脉冲与列表锚点精修、RadioGroup 圆点居中修复）并补充多格式文件预览三层懒加载与三种启用方式文档，迁移说明见仓库 docs/migration-0.10.1.md；0.10.0 将全部底层 UI 原语从 @radix-ui/* 与 cmdk 全面迁移至 @base-ui/react@1.10.0（零 Radix 与 cmdk 依赖，原生适配 base-nova / base-vega 宿主项目并补齐 Chromium 102 状态变体与定位降级），迁移说明见仓库 docs/migration-0.10.0.md；0.9.1 将底层 SDK 与契约升级对齐至 @lingya-ai/agents-sdk@1.4.0（原生采用 AiChatEndBriefEvent 知识引用白名单字段与 KnowledgeEndCitationItem，移除废弃 SubchunkMatch 导出），迁移说明见仓库 docs/migration-0.9.1.md；0.9.0 正式纳入嵌入式 AI 顾问标准体系（agent-advisor 与 agent-advisor-demo）；0.8.0 同步上游 3.2.5～3.2.14 等待交互 409 门禁与 UserInputDock、知识库引用白名单与 Gemini 思考配置；0.7.0 升级至 SDK 1.3.0 并同步统一模型思考选择器；0.6.0 将 AG-UI 核心引擎收敛至 ai/client-tools 并新增实时鉴权防 TOCTOU 复核。

发布地址使用 /r/<version>/<item>.json。发布后不得覆盖同版本内容。构建器校验已有快照，文件变化时要求版本递增；REGISTRY_DEV=1 仅用于尚未发布的本地候选版本重建。

相同版本内所有条目使用同一份源码闭包，不依赖可漂移的内部 latest 条目。checksums.json 记录每个条目的 SHA-256，第三方基础 UI 由 shadcn 官方 Registry 提供。

展示组件位于 ai/agents、ai/components、ui、file-preview 和 charts；协议与状态文件位于 openapi、api、ai/hooks/use-chat、ai/lib 与 i18n。升级时同一版本涉及的协议、Schema、状态与展示条目必须一起审查，不能只覆盖消息组件。

先检查迁移说明与后端兼容性，再对比本地源码修改、安装新条目、执行类型与应用构建、用真实渠道验证关键操作。新项目独立维护，不建立自动同步，也不会反向修改内部 packages/ai。

0.12.1 安装路径为 /r/0.12.1/（历史 0.12.0、0.11.0、0.10.1、0.10.0、0.9.1、0.9.0、0.8.0、0.7.0、0.6.0、0.5.1、0.5.0、0.4.0 与 0.3.0 快照保持冻结不变）。真实渠道验收和源码许可确认仍需在对应环境单独完成；没有凭据时只能记录未完成，不能用模拟测试代替。
`},
  {slug:"maintenance",title:"来源、许可与维护",body:`
provenance/source.json 保存迁移来源、提交与源文件哈希；provenance/contracts.json 保存每个后端路由的位置；provenance/backend 保存用于契约核对的 Controller 快照。

第三方依赖和许可证清单通过 pnpm licenses list 生成，归属说明见 THIRD_PARTY_NOTICES.md。shadcn/ui 与 AI Elements 来源的注释和作者信息在源码中保留。依赖的许可证不自动授予上游业务源码的开源权利。

原业务仓库未发现明确的开源许可证，项目保持 private，源码授权标记为待权利人确认。对外发布前需由权利人确认业务源码和后端契约快照的分发许可，并检查依赖归属与许可证要求。本地构建、移植与验证不等同于已经完成公开授权。

维护命令：pnpm check:upstream、pnpm contracts:check、pnpm test、pnpm check、pnpm registry:build、pnpm verify:install、pnpm build:docs、pnpm build:vite 与 pnpm check:browser。验证报告位于 artifacts；开发时使用 pnpm dev 与 pnpm --filter @xlt/vite-example dev。
`},
] as const;
