# XLT Agent UI

[在线文档](https://lingya-ai.github.io/xlt-agent-ui/) · [组件目录](https://lingya-ai.github.io/xlt-agent-ui/components/) · [交互演示](https://lingya-ai.github.io/xlt-agent-ui/examples/)

## 一句话生成 Agent 项目

将下面这段话交给你使用的 AI 编程助手，即可按统一的[项目创建提示词](./docs/create-agent-project-prompt.md)完成接入：

```text
请根据当前网络可访问性，自行选择读取项目创建提示词：GitHub 地址 https://github.com/lingya-ai/xlt-agent-ui/blob/HEAD/docs/create-agent-project-prompt.md ，国内网络可优先使用 Gitee 原文地址 https://gitee.com/lingya-ai/xlt-agent-ui/raw/main/docs/create-agent-project-prompt.md ；任一地址无法读取时自动尝试另一个，无需让我选择。读取后按照其中的要求执行：引导我使用 https://lingya.cloud/ 或提供私有化平台地址，在平台上发布智能体并配置 OpenAPI 渠道；确认接入参数后，在我指定的目录通过本项目 shadcn Registry 和官方 SDK 创建独立 Next.js 对话项目，完成真实对话与历史恢复验证。缺少参数时集中询问，AK/SK 由我在本机服务端 .env.local 中填写，不在聊天中提供。请直接实施，完成后给出项目路径、启动命令和验证结果。
```

### 开始前准备

1. 登录[灵涯 SaaS 平台](https://lingya.cloud/)，或准备可访问的私有化部署平台地址。
2. 创建或选择智能体，完成调试并发布，再配置对应的 OpenAPI 渠道。
3. 准备平台提供的 **OpenAPI 网关地址、渠道 ID**，并在本机服务端配置 AK/SK。平台控制台地址与 API 网关地址可能不同。
4. 告诉 AI 编程助手项目的目标目录、项目名称，以及可用的 Registry 和 SDK 安装来源；具体参数见[完整提示词](./docs/create-agent-project-prompt.md)。

### 在不同 AI 编程工具中使用

这份提示词不依赖特定工具。选择能够读取文件、安装依赖和执行命令的编程助手，并让它可以访问目标项目目录。

| AI 编程工具 | 如何提供任务上下文 |
| --- | --- |
| Cursor、Windsurf、VS Code 中的 GitHub Copilot 等 IDE 助手 | 打开目标工作目录，把上面的提示词交给助手；如果已下载本仓库，同时将 `docs/create-agent-project-prompt.md` 加入上下文。 |
| Claude Code、Gemini CLI 等终端助手 | 在目标父目录启动工具，粘贴上面的提示词，并明确新项目的目录名称；已有本地仓库时提供提示词文件的绝对路径。 |
| 其他本地或云端编程助手 | 提供提示词全文及目标目录。云端环境还需能访问所选平台、Registry 和 SDK 安装来源，私有化地址需从执行环境可达。 |

如果工具无法读取 GitHub 链接，先尝试提示词中的 Gitee 原文地址；仍无法读取时，直接复制[完整提示词](./docs/create-agent-project-prompt.md)的内容并填写参数。如果工具没有浏览器验证能力，生成项目后需在可用的浏览器环境中补做真实对话验证；仅生成代码或通过构建不能视为联调完成。

生成流程为：**平台发布智能体 → 配置 OpenAPI 渠道 → 安装 Registry 与 SDK → 配置服务端认证 → 验证真实对话**。平台发布由你在所选平台完成，AI 编程助手负责前端项目接入；默认只创建和验证本地项目，不执行远程部署。

## 项目简介

面向小灵通 OpenAPI 渠道的独立 React 组件源码 Registry。采用 shadcn CLI 分发，安装后源码归接入项目维护。

本项目同时支持两类接入形态：

- **标准灵通 AI UI**：开箱即用的对话与工作台组件（`AgentChat`、`AgentChatWorkbench`、会话目录、流式消息与工具过程、计划审批、目标模式、定时日程、语音输入、子代理、异步任务、文件预览、SQL 图表与知识引用等）。
- **AG-UI 协同交互（Agent-User Interaction）**：基于小灵通 OpenAPI 1.2.0 的客户端工具（`clientTools`）、宿主上下文快照（`clientContext`）与 `tool-execution-awaiting-client-action` 反向调用机制，原生提供 AG-UI 风格的共享状态、前端工具调用、Merge Patch + 语义化 `collectionOps` 单点增量微调、值比对无损单步撤销与受控状态/表单桥接（`agent-client-tools` / `agent-form-demo`），让 Agent 可以感知并安全操控外部业务页面。该能力直接复用 OpenAPI 渠道与一次性令牌认证体系，无需额外部署第三方 AG-UI 网关，完整协议、三层架构、错误码与安全说明见 [docs/ag-ui.md](./docs/ag-ui.md) 及文档站 `/docs/ag-ui`、`/components/client-tools`。

| 能力形态 | 适用场景 | 核心条目与 API |
| --- | --- | --- |
| **标准灵通 AI UI** | 独立智能体对话窗、全功能工作台、历史回放与目标控制 | `agent-chat`、`agent-chat-workbench`、`agent-history`、`agent-goal`、`agent-files`、`agent-sql` 等 |
| **AG-UI 协同交互** | 将 Agent 嵌入已有业务系统，实时读取页面上下文、反向调用前端工具、原子微调受控表单/大集合/筛选面板并支持无损撤销 | `agent-client-tools`（L1 `applyMergePatch` / `applyCollectionOps` / `applyUndoStep` / `evaluateNavigationGuard`、L2 `useAgentStateBridge`、L3 `useAgentFormBridge`）、`agent-form-demo` |
| **嵌入式 AI 顾问** | 根布局常驻三态悬浮/停靠/移动抽屉顾问，支持跨租户作用域隔离、动态 RBAC 导航守卫、脏表单保护与单步撤销横幅 | `agent-advisor`（`RootAdvisorHost`、`WorkspaceAdvisorSync`、`AdvisorRuntimeProvider`、`FloatingAdvisorWindow`、`PendingNavigationBanner`、`CanvasUndoBanner`、`AdvisorDiagnoseButton`）、`agent-advisor-demo` |

文档站通过 GitHub Pages 部署，地址为 https://lingya-ai.github.io/xlt-agent-ui/。当前 Registry 版本为 `0.12.1`。本项目采用 [MIT 许可证](./LICENSE)；真实渠道联调需要测试地址与凭据，模拟演示不代表真实验收。

## 本地运行

需要 Node.js 22+ 与 pnpm 10.30.2。SDK 固定使用 npm `@lingya-ai/agents-sdk@1.7.0`，直接执行 `pnpm install --frozen-lockfile`，无需本地 SDK 压缩包。升级变化见 docs/migration-0.12.1.md。

```sh
pnpm install
pnpm registry:build
pnpm registry:serve
```

另一个终端启动中文文档与演示：

```sh
pnpm dev
```

文档站默认 `http://localhost:4600`，Registry 为 `http://localhost:4602/r/0.12.1/registry.json`，Vite 示例通过 `pnpm --filter @xlt/vite-example dev` 在 4601 端口启动。

文档入口为 `/docs`，核心组件目录为 `/components`，完整交互演示为 `/examples`。站点支持本地全文搜索（Ctrl/Cmd K）、明暗主题与移动导航；品牌资源复制自小灵通前端，独立构建不依赖兄弟仓库。

在已初始化 shadcn 的 React 19 + Tailwind 4 宿主中安装：

```sh
pnpm dlx shadcn@4.22.1 add http://localhost:4602/r/0.12.1/agent-chat.json
```

完整组合为 `agent-chat-workbench.json`；`0.5.0` 将 AG-UI 客户端工具升级为三层正交架构（L1 纯函数原语 `state-patch` / `collection-ops` / `undo-stack` / `ui-contract`、L2 `useAgentStateBridge`、L3 `useAgentFormBridge` 默认 `ui_form_*` 前缀），支持标量 Merge Patch + 集合 `collectionOps` 原子微调与值比对单步无损撤销。协议、会话、消息、输入框、审批、目标、子任务、工作区、预览、引用、SQL 等独立条目见文档站安装页。条目使用完整源码依赖闭包，基础 UI 通过固定版本的 Registry 依赖引入。

## 接入与主题

直接使用 `@lingya-ai/agents-sdk/browser` 的 `AgentsClient`，传入 API 来源或网关前缀 `baseUrl`、`channelId`、异步 `auth.tokenProvider` 和可选 Fetch；SDK 负责构造渠道聊天路径。浏览器仅接收 `{token, expiresAt}`；当前后端令牌只能使用一次，`tokenProvider()` 每次必须签发新令牌，不能缓存或合并令牌值。默认 SSE，显式配置可使用 WebSocket。`agent-server` 提供仅服务端使用的 HMAC 签名及令牌 Handler。

`AgentProvider` 接收 `client`、`identityKey`、`locale` 与带类型的 `messages`。身份或渠道切换时更新 `identityKey`，渠道地址或令牌函数变化时更换客户端。Provider 自动释放旧作用域请求与缓存。

宿主引入安装后的 `styles/agent.css` 并使用 Tailwind `@source` 扫描源码。组件不携带品牌字体、Studio 主题或私有 Provider。Chromium 102 需要启用附带的 `styles/postcss-chromium102.cjs` 后处理并提供十六进制 / RGB / HSL 主题变量，配置示例见文档站。

## 项目结构

- `packages/registry/src`：唯一实现，文档与示例直接复用
- `apps/docs`：Next.js 中文文档与本地模拟演示
- `apps/vite-example`：独立 Vite 接入示例
- `scripts`：归集、路径转换、契约检查、源码安装及浏览器验证
- `provenance`：前后端来源提交、文件哈希、接口快照、依赖许可证
- `docs/ag-ui.md`：AG-UI 协同交互完整能力说明（协议时序、三层正交架构、`collectionOps`、并发隔离、无损撤销、导航守卫与错误码）
- `docs/contracts.md`：81 个 HTTP 操作与 WebSocket 的覆盖表
- `docs/migration-0.12.1.md`：全仓启用 `noImplicitOverride: true` 严格编译门禁并补齐 `override` 修饰符（零补丁兼容严格 TypeScript 宿主）升级说明
- `docs/migration-0.12.0.md`：升级 `@lingya-ai/agents-sdk@1.7.0` 并同步上游 3.3.6～3.3.8+（单卡多题提问、计划可视化与断线续接、统一用户消息气泡、单轮技能与元素批注、末条消息置顶渐进渲染、Mermaid Excalidraw 手绘升级与中止所有权交接）升级说明
- `docs/migration-0.11.0.md`：升级 `@lingya-ai/agents-sdk@1.6.0` 并同步上游 3.3.5（ChartSpec V2、7 类扩展图表组件及引擎、灵渠核验卡增强与消息/Tooltip 收口）升级说明
- `docs/migration-0.10.1.md`：同步上游 3.3.1～3.3.4（灵渠 SQL 核验卡、工具状态色阶、会话列表增强、呼吸脉冲与列表锚点精修）及文件预览启用文档补充说明
- `docs/migration-0.10.0.md`：全量迁移底层 UI 原语至 `@base-ui/react@1.10.0` 并移除全部 `@radix-ui/*` 与 `cmdk` 依赖及 0.10.0 升级说明
- `docs/migration-0.9.1.md`：升级对齐 `@lingya-ai/agents-sdk@1.4.0`（OpenAPI 契约 1.4.0）并移除废弃 `SubchunkMatch` 导出及 0.9.1 升级说明
- `docs/migration-0.9.0.md`：正式纳入嵌入式 AI 顾问标准体系（`agent-advisor` / `agent-advisor-demo` / `createAdvisorTokenHandler`）及 0.9.0 升级说明
- `docs/migration-0.8.0.md`：同步上游 3.2.5～3.2.14 等待交互 409 门禁与 UserInputDock、知识库引用白名单与墓碑卡片、Gemini 思考配置、协作只读锁及 0.8.0 升级说明
- `docs/migration-0.7.0.md`：升级 SDK 1.3.0、同步上游 3.2.3 统一模型思考选择器与客户端工具上下文瘦身/局部校验及 0.7.0 升级说明
- `docs/migration-0.6.0.md`：AG-UI 源码向 `ai/client-tools` 单一真源收敛、最小暴露与防 TOCTOU 实时鉴权（`authorize`/`readOnly`）及 0.6.0 升级说明
- `docs/migration-0.5.0.md`：AG-UI 三层重构、`useAgentStateBridge`、`collectionOps`、`ui_form_*` 默认前缀与 0.5.0 升级说明
- `docs/migration-0.4.0.md`：SDK 1.2.0、客户端工具/表单协同与 0.4.0 变更说明
- `docs/migration-0.3.0.md`：上游同步、SDK 1.1.0 与 0.3.0 破坏性变更
- `docs/verification.md`：本地验收结果、证据路径与待完成项
- `artifacts`：本地验证报告与截图，不进入源码分发

## 验证

```sh
pnpm contracts:check
pnpm check
pnpm lint
pnpm test
pnpm registry:build
pnpm verify:install
pnpm build:docs
pnpm build:vite
pnpm check:browser
pnpm check:docs-browser
```

`verify:install` 需要 Registry 服务已启动，会在 `.cache/consumers` 创建独立 Next.js、Vite 宿主，通过真正的 shadcn CLI 安装并验证类型和构建。两者使用不同 alias 与自定义组件目录。

`check:browser` 需要文档站已启动，默认 4600。通过 `BROWSER_TEST_URL` 指向其他演示应用，`CHROMIUM102_PATH` 指向真实 Chromium 102 可执行文件。脚本同时运行现代 Chrome 与 Chromium 102；缺少浏览器将失败，不会降级为通过。自动化驱动固定为 Playwright 1.50.1，以支持旧内核的定位与可见性检查。

`check:docs-browser` 验证文档搜索、主题持久化、复制、组件预览和移动导航，并输出桌面、平板、手机的明暗主题截图至 `artifacts/docs-redesign`。可设置 `DOCS_TEST_URL`；验证子路径静态部署时另设置 `DOCS_TEST_BASE_PATH`，结果写入 `artifacts/docs-prefixed`。

## GitHub Actions

`.github/workflows/ci.yml` 在推送、Pull Request 和手动触发时，从 npm 获取 `@lingya-ai/agents-sdk` 的 `latest` 版本，执行类型、Lint、API 契约、测试、Registry 及两个示例应用构建。实际 SDK 版本显示在日志和任务摘要中；不再执行锁定 SDK 版本的 CI，也不需要 SDK 压缩包下载地址变量。

CI 和 Pages 仅在 runner 内将 SDK 依赖及本地 override 替换为本次查询的最新版本，再安装依赖，不回写仓库依赖或锁文件。npm 包不可访问或最新 SDK 与代码、契约快照不兼容时，工作流会失败。本地开发及 `pnpm verify:install` 仍按迁移文档使用本地 SDK 包。

浏览器兼容性检查仍按上面的本地命令执行，需要额外提供真实 Chromium 102 环境。

### 文档部署到 GitHub Pages

在仓库 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**。默认分支推送或在默认分支手动运行 `Deploy documentation to GitHub Pages` 后，工作流会构建 Registry、静态导出文档并部署。默认地址为 `https://lingya-ai.github.io/xlt-agent-ui/`，实际域名及子路径从 Pages 配置读取。

部署产物包含 `/r/<version>/` 下的 Registry，文档安装命令也会使用部署地址。页面保留模拟交互；真实渠道认证仍需要外部服务端令牌接口，GitHub Pages 不运行 Node.js 服务。

本地验证静态导出时，设置 `GITHUB_PAGES=true`、`PAGES_BASE_PATH=/xlt-agent-ui` 和 `REGISTRY_ORIGIN=https://lingya-ai.github.io/xlt-agent-ui`，再执行 `pnpm registry:build` 与 `pnpm build:docs`。本地已有未发布快照需重建时可设置 `REGISTRY_DEV=1`。

## 发布与维护

发布使用不可变 `/r/<version>/` 路径与 `checksums.json`。构建器拒绝覆盖不同内容的同版本快照。`REGISTRY_DEV=1` 只用于尚未发布候选版本的本地重建，公开发布后必须递增版本。

`REGISTRY_ORIGIN` 设置未来 Registry 的公开根地址；固定关联条目和基础 UI 快照都指向同一版本。npm 直接依赖从当前 lockfile 安装结果记录为确切版本。提交迁移说明并一起审查 SDK 版本、协议状态与展示组件。

本项目从指定前端版本一次性移植，独立维护，没有自动同步。内部前后端仓库未因本项目而修改。许可证与归属信息见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。

目标系列：文档 `/docs/goal`，首页组合示例选择“目标模式”。`agent-goal` 提供目标组件与 Hook，`agent-goal-demo` 提供生命周期演示与内存模拟。创建目标通过聊天 `goalMode: true`，清除后保留历史；真实任务执行需由宿主项目完成渠道接入。
