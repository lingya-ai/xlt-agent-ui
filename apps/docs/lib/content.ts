import {sections} from "../content";

export const version = "0.11.0";
export function registryCommand(item: string) {
  const origin = (process.env.REGISTRY_ORIGIN ?? "http://localhost:4602").replace(/\/$/, "");
  return `pnpm dlx shadcn@4.22.1 add ${origin}/r/${version}/${item}.json`;
}
export const basePath = process.env.NEXT_PUBLIC_DOCS_BASE_PATH ?? "";
export function assetPath(path: string) { return `${basePath}${path}`; }
export type Heading = {id: string; title: string};
export type ContentBlock =
  | {kind: "text"; value: string}
  | {kind: "code"; value: string; language?: string}
  | {kind: "heading"; value: string}
  | {kind: "list"; items: string[]; value: string}
  | {kind: "table"; headers: string[]; rows: string[][]; value: string};
export type Chapter = Heading & {blocks: ContentBlock[]};
export type PageEntry = {href: string; title: string; description: string; group: string; chapters: Chapter[]};

const summaries: Record<string, [string, string, string[]]> = {
  "quick-start": ["开始使用", "把可修改的 Agent 组件源码带进你的 React 项目。", ["准备宿主项目", "安装与客户端配置", "样式与会话身份"]],
  installation: ["开始使用", "按需安装源码条目，控制依赖与集成范围。", ["源码分发方式", "可选能力与组合", "安装与升级", "启用多格式文件预览"]],
  authentication: ["接入指南", "在服务端签名，在浏览器中获取新的单次使用令牌。", ["服务端签名", "令牌与流式传输", "跨域和安全约束"]],
  goal: ["接入指南", "理解目标创建、版本控制和完整生命周期。", ["目标能力", "控制与冲突处理", "组件与历史"]],
  "ag-ui": ["接入指南", "详尽了解 AG-UI 协同交互协议、三层正交架构、大集合增量操作、并发隔离、无损撤销与安全恢复机制。", [
    "双模式定位与协议链路",
    "三层正交架构与安装",
    "自定义工具与共享上下文",
    "L2 通用状态桥接",
    "L3 表单适配与 collectionOps",
    "并发隔离、人机确认与撤销",
    "L1 原语、导航守卫与错误码",
    "安全约束、模式互斥与恢复",
  ]],
  components: ["接入指南", "核对组件能力、安装条目与后端路由。", ["组件与协议边界", "恢复与授权", "契约覆盖"]],
  theme: ["接入指南", "使用宿主语义令牌，适配明暗主题和浏览器。", ["语义主题", "布局与高度", "Chromium 102 兼容"]],
  i18n: ["接入指南", "切换中英文并按需覆盖组件文案。", ["语言与文案覆盖", "字典与插值"]],
  versions: ["维护与升级", "了解版本约束、源码来源和安全升级流程。", ["当前版本", "不可变 Registry 快照", "升级与发布"]],
  maintenance: ["维护与升级", "追溯来源、保留归属，并完成发布前验证。", ["来源记录", "许可与授权", "维护与验证"]],
};
const chapterStarts: Record<string, number[]> = {
  "quick-start": [0, 1, 6], authentication: [0, 4, 6], installation: [0, 2, 5, 8],
  goal: [0, 2, 4], "ag-ui": [0, 7, 14, 20, 28, 37, 46, 53], components: [0, 4, 6], theme: [0, 2, 3], i18n: [0, 2],
  versions: [0, 1, 3], maintenance: [0, 1, 3],
};

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  const cells: string[] = [];
  let current = "";
  let inCode = false;
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i]!;
    if (ch === "\\" && trimmed[i + 1] === "|") {
      current += "|";
      i += 1;
      continue;
    }
    if (ch === "`") {
      inCode = !inCode;
      current += ch;
      continue;
    }
    if (ch === "|" && !inCode) {
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

export function parseBlocks(body: string): ContentBlock[] {
  return body.split(/(```[\s\S]*?```)/g).flatMap<ContentBlock>(part => {
    if (part.startsWith("```")) return [{kind: "code" as const, language: part.match(/^```([^\n]*)/)?.[1]?.trim() ?? "text", value: part.replace(/^```[^\n]*\n/, "").replace(/```$/, "").trimEnd()}];
    return part.split(/\n\s*\n/).filter(value => value.trim()).map((raw): ContentBlock => {
      const value = raw.trim();
      if (value.startsWith("### ")) return {kind: "heading", value: value.slice(4).trim()};
      const lines = value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
      if (lines.length > 0 && lines.every(line => line.startsWith("- "))) {
        return {kind: "list", items: lines.map(line => line.slice(2).trim()), value};
      }
      if (lines.length >= 2 && lines[0]!.startsWith("|") && /^\|[\s:-]+(?:\|[\s:-]+)*\|?$/.test(lines[1]!)) {
        const headers = splitTableRow(lines[0]!);
        const rows = lines.slice(2).map(splitTableRow);
        return {kind: "table", headers, rows, value};
      }
      return {kind: "text", value};
    });
  });
}

export const guides: PageEntry[] = sections.map(section => {
  const [group, description, titles] = summaries[section.slug]!;
  const body = section.body.replaceAll("http://localhost:4602", (process.env.REGISTRY_ORIGIN ?? "http://localhost:4602").replace(/\/$/, ""));
  const blocks = parseBlocks(body);
  // 保持正文原有顺序；标题仅提供阅读结构，不改写接入契约。
  const starts = chapterStarts[section.slug]!;
  const chapters = titles.map((title, index) => ({id: `section-${index + 1}`, title,
    blocks: blocks.slice(starts[index], starts[index + 1] ?? blocks.length)}));
  return {href: `/docs/${section.slug}`, title: section.title, description, group, chapters};
});

export type ComponentDoc = PageEntry & {slug: string; item: string; symbol: string; code: string; props: [string, string, string][]; note: string};
const providerHint = "示例需要放在 AgentProvider 内。先完成快速开始中的客户端、单次令牌和样式配置；外层容器必须有明确高度。";
const definitions = [
  {slug: "chat", title: "聊天", symbol: "AgentChat", item: "agent-chat", path: "blocks/agent-chat", description: "组合消息、输入、流式恢复与审批，快速嵌入完整聊天体验。", props: [["conversationId", "string", "传入会话 ID 恢复已有会话。"], ["readOnly", "boolean", "只读展示，默认 false。"], ["input", "AgentsChatProps[\"input\"]", "可选输入框配置，包括 placeholder 和能力开关。"], ["workspace", "AgentsChatWorkspaceOptions", "工作区布局与打开策略。"]], note: providerHint},
  {slug: "goal", title: "目标", symbol: "AgentGoalBar", item: "agent-goal", path: "ai/agents/agent-goal-bar", description: "显示目标进度，并提供编辑、暂停、恢复和清除入口。", props: [["controller", "AgentGoalController", "必填，由 useAgentGoal 创建，持有目标与控制方法。"]], note: "创建目标通过 goalMode 消息完成。写操作携带 goalId 和 goalRevision；409/410 刷新状态并保留草稿，不自动重放写入。"},
  {slug: "messages", title: "消息", symbol: "AgentsChatMessage", item: "agent-messages", path: "ai/agents/agents-chat-message", description: "展示流式消息、工具调用、引用与历史记录。", props: [["chatList", "ChatItem[]", "必填，已归并的消息列表。"], ["conversationId", "string", "当前会话标识。"], ["onLoadOlderMessages", "() => void", "加载更早历史，配合 hasOlderMessages 使用。"], ["onPlanApproval", "(params) => void", "计划审批回调，参数包含 messageId、approved、feedback。"]], note: "预览使用只读历史组合，展示真实消息组件。独立接入时传入聊天状态层产生的 ChatItem[]；交互审批需提供相应回调。"},
  {slug: "composer", title: "输入框", symbol: "AgentsChatInput", item: "agent-composer", path: "ai/agents/agents-chat-input", description: "多行输入、附件和模型选择，共用统一消息提交回调。", props: [["onSubmit", "AgentsChatInputSubmit", "必填，接收 query、config 和可选 callback。"], ["placeholder", "string", "输入占位文案。"], ["submissionBlocked", "boolean", "阻止提交，保留能力配置入口。"], ["isResponding", "boolean", "控制生成状态，配合 onStop 使用。"], ["showAttachments", "boolean", "控制附件入口，默认显示。"]], note: "预览在聊天上下文中展示输入框，可发送消息验证流式反馈。独立使用时需提供提交回调和所需的聊天配置上下文。"},
  {slug: "conversations", title: "会话", symbol: "ConversationList", item: "agent-conversations", path: "ai/agents/conversation-list", description: "管理会话选择、新建、分组和历史记录。", props: [["activeConversationId", "string", "当前选中会话。"], ["onConversationSelect", "(id: string) => void", "必填，选择会话的回调。"], ["onNewConversation", "(groupId?: number) => void", "必填，开始新会话。"], ["refreshSignal", "number", "变化时刷新列表。"], ["showNewConversationButton", "boolean", "是否显示内置新建按钮。"]], note: "预览使用真实会话列表与模拟客户端；移动端完整工作台隐藏桌面侧栏，此页独立预览仍可操作列表。"},
  {slug: "workspace", title: "工作区", symbol: "AgentChatWorkbench", item: "agent-chat-workbench", path: "blocks/agent-chat-workbench", description: "将会话、聊天和制品预览组合成完整 Agent 工作台。", props: [["initialConversationId", "string", "初始会话 ID。"], ["readOnly", "boolean", "只读模式，默认 false。"], ["className", "string", "容器布局类名。"]], note: "工作台自动启用文件预览和 SQL 图表。点击聊天输入框菜单中的工作区入口查看制品；仅需基础聊天时安装 agent-chat。"},
  {slug: "schedules", title: "定时日程", symbol: "AgentsChatConversationSchedules", item: "agent-schedules", path: "ai/agents/agents-chat-conversation-schedules", description: "查看并管理当前会话的定时日程、暂停与触发记录。", props: [["无 props", "—", "从 AgentProvider 读取会话与渠道配置。"]], note: "需要在 AgentProvider 内渲染。日程控制面由 SDK 的 conversations 分组提供，写操作携带 expectedRevision；到点触发会以内部指令回到会话。"},
  {slug: "voice", title: "语音输入", symbol: "VoiceInputButton", item: "agent-voice", path: "ai/components/voice-input-button", description: "发送位的语音入口，进入录音态后由输入框完成录音与转写。", props: [["label", "string", "必填，无障碍标签与悬浮提示。"], ["disabled", "boolean", "能力未就绪或当前不可执行。"], ["onClick", "() => void", "必填，进入录音态。"]], note: "转写走 SDK 的 transcribeSpeech；需要宿主提供麦克风权限与附件上传能力。完整语音交互见 agent-composer 的 enableSpeech。"},
  {slug: "workspace-history", title: "文件版本历史", symbol: "WorkspaceFileHistorySheet", item: "agent-workspace-history", path: "ai/agents/workspace-file-history-sheet", description: "按路径查看工作区文件的历史版本并打开预览。", props: [["open", "boolean", "必填，抽屉开关。"], ["onOpenChange", "(open: boolean) => void", "必填，开关回调。"], ["conversationId", "string", "所属会话，缺省时不发起请求。"], ["relativePath", "string", "工作区相对路径，缺省时不发起请求。"], ["fileName", "string", "展示用文件名。"], ["onOpenVersion", "(version) => void", "必填，打开某个历史版本。"]] , note: "分页查询走 SDK 的 workspace.listWorkspaceFileVersions。删除版本没有 fileId，不会触发 onOpenVersion。"},
  {slug: "client-tools", title: "AG-UI 客户端工具与填表", symbol: "useAgentFormBridge", item: "agent-client-tools", path: "openapi/client-tools", description: "AG-UI 协同交互核心条目：提供 L1 纯函数原语、L2 useAgentStateBridge、L3 useAgentFormBridge 与底层自定义工具 Hook，支持标量 Merge Patch、大集合 collectionOps、并发隔离与无损单步撤销。", props: [
    ["form", "UseFormReturn<T>", "必填，react-hook-form 实例（非表单受控状态可直接改用 L2 useAgentStateBridge）。"],
    ["formName", "string", "必填，表单业务标识，写入上下文摘要与 composite 修订号前缀。"],
    ["toolPrefix", "string", "可选，工具名前缀，0.5.0 起默认 \"ui_form\"（注册 ui_form_get_state 与 ui_form_patch_fields；传 \"form\" 兼容 0.4.0）。"],
    ["summary", "string", "可选，表单语义说明，写入上下文摘要与工具描述帮助模型理解业务边界。"],
    ["fieldSchema", "Record<string, unknown>", "可选，字段级 JSON Schema（若含 properties 将挂入 fields.properties 辅助模型准确传参）。"],
    ["collectionFields", "Record<string, CollectionFieldConfig>", "可选，大集合字段配置（keyField、labelFields、allowFuzzyRemove、maxInlineItems、summaryFields 等），启用单点 collectionOps、超限摘要投影与内存态分页检索。"],
    ["zodSchema", "ZodTypeAny", "可选，写入前整表 Zod 校验，错误自动以 validationErrors 回传模型纠偏。"],
    ["excludeFields", "string[]", "敏感字段黑名单（支持嵌套路径与 items.*.secret 通配），禁止进入上下文、检索候选与写入。"],
    ["readOnlyFields", "string[]", "只读字段列表，对 AI 可见但禁止修改，mergeMode=\"replace\" 时自动保留原值。"],
    ["allowedFields", "string[]", "可选写入白名单；设置后仅允许修改列表命中的字段路径。"],
    ["initialState", "Partial<T>", "可选，mergeMode=\"replace\" 时的重置基线（缺省自动取 form.formState.defaultValues）。"],
    ["enabled", "boolean", "是否启用上下文与工具注册，默认 true。"],
    ["readOnly", "boolean", "只读模式；为 true 时仅注册只读 ui_form_get_state，严禁注册写工具。"],
    ["authorize / authorizeRead / authorizeWrite", "() => ToolAuthorizationResult", "实时权限判定回调：最小暴露过滤无权工具，并在 ClientToolDispatcher 调度前二次复核防 TOCTOU 越权（撤权时上报 REJECTED + permission_denied）。"],
    ["confirmBeforeApply", "(preview) => boolean | Promise<boolean>", "可选写入前人工确认回调（preview 含 fields、unsetFields、collectionOps、mergeMode、ops、reason、meta），返回 false 时立即上报 REJECTED。"],
  ], note: "推荐放置在 AgentProvider 内（若组件复用到未挂载 AgentProvider / ClientToolProvider 的普通页面，Hook 自动优雅降级为无操作而不抛错；仅 useClientToolRegistry() 严格要求 Provider）。返回 { revision, aiModifiedFields, clearAiHighlights, canUndo, undoLastAiPatch, forceUndoLastAiPatch, history }。默认注册只读 ui_form_get_state 与写入 ui_form_patch_fields，支持 readOnly / authorize / authorizeRead / authorizeWrite 读写分离与防 TOCTOU 复核（撤权上报 REJECTED + permission_denied）、标量 Merge Patch 与大集合 collectionOps 单次原子修改，以及值比对驱动的单步无损撤销。断线重连和页面刷新回放会自动先查询 GET /client-tool/{callId}/status 校验 pending=true；planMode 自动屏蔽写类工具，goalMode 与 STEER 自动省略客户端工具；单次令牌场景可设 options={{ enableStreamProbe: false }} 节省探针签票。完整协议与三层架构说明见 /docs/ag-ui。"},
  {slug: "advisor", title: "嵌入式 AI 顾问", symbol: "RootAdvisorHost", item: "agent-advisor", path: "openapi/advisor", description: "三态悬浮/停靠/移动抽屉 AI 顾问根宿主，内置跨租户作用域隔离、动态 RBAC 导航守卫、脏表单保护与单步撤销横幅。", props: [
    ["appKey", "string", "必填，应用隔离键，用于隔离 localStorage 窗口几何偏好与草稿/工作区作用域。"],
    ["title", "string", "必填，悬浮窗顶栏与无障碍标签展示的顾问标题。"],
    ["systemBootstrap", "AdvisorSystemBootstrap", "可选根级引导配置（enabled / visible / configured / baseUrl / channelId / apiBasePath）。"],
    ["client / createClient", "AgentsClient | (scope, bootstrap) => AgentsClient", "可选直接注入外部 SDK AgentsClient 或作用域工厂；省略时按同源签票端点实时申领一次性 X-OpenAPI-Token。"],
    ["forbiddenRoutePrefixes", "readonly string[]", "可选禁止导航的受保护路由前缀列表，默认 [\"/admin\"]。"],
    ["locale / messages", "AgentLocale / AgentMessageOverrides", "可选中英文语言与双语字典覆盖。"],
    ["renderWorkspaceTools", "(scope: WorkspaceAdvisorScope) => ReactNode", "可选激活态插槽，用于按租户/用户作用域挂载业务客户端工具与桥接适配器。"],
  ], note: "挂载在应用根布局外层，永久保持业务 children 树层级不变；在鉴权工作区布局内渲染 WorkspaceAdvisorSync 上报 productKey / tenantId / userId 后按作用域隔离激活。未登录或后端返回 enabled/visible/configured 为 false 时零 DOM、零签票请求且 --xlt-ai-dock-width 强制归零。同源签票路由可使用 agent-server 的 createAdvisorTokenHandler 快速构建；完整本地模拟演示见 agent-advisor-demo。"},
];
export const componentDocs: ComponentDoc[] = definitions.map(def => {
  const common = `"use client";\nimport {${def.symbol}} from "@/components/xlt-agent/${def.path}";\n`;
  const examples: Record<string, string> = {
    chat: '\nexport function ChatExample() {\n  return <AgentChat input={{placeholder: "有什么可以帮你？"}} />;\n}',
    goal: 'import {useAiChatContext} from "@/components/xlt-agent/ai/agents/context";\nimport {useAiChatAccess} from "@/components/xlt-agent/ai/agents/use-ai-chat-access";\nimport {useAgentGoal} from "@/components/xlt-agent/ai/hooks/use-chat/use-agent-goal";\n\n// 在已确认渠道支持目标模式后渲染，外层需要 AgentProvider。\nexport function GoalExample({conversationId}: {conversationId: string}) {\n  const {httpClient} = useAiChatContext();\n  const access = useAiChatAccess();\n  const controller = useAgentGoal({\n    httpClient, conversationId, enabled: access.canRead,\n    executionActive: false,\n    requireAccess: () => access.requireAccess("execute"),\n  });\n  return <AgentGoalBar controller={controller} />;\n}',
    messages: 'import type {ComponentProps} from "react";\n\nexport function MessagesExample(props: ComponentProps<typeof AgentsChatMessage>) {\n  return <AgentsChatMessage {...props} />;\n}\n// chatList 为聊天状态层产生的 ChatItem[]。',
    composer: 'import type {ComponentProps} from "react";\n\nexport function ComposerExample({onSubmit}: Pick<ComponentProps<typeof AgentsChatInput>, "onSubmit">) {\n  return <AgentsChatInput onSubmit={onSubmit} placeholder="输入你的问题…" />;\n}',
    conversations: 'import {useState} from "react";\n\nexport function ConversationsExample() {\n  const [conversationId, setConversationId] = useState<string>();\n  return <ConversationList\n    activeConversationId={conversationId}\n    onConversationSelect={setConversationId}\n    onNewConversation={() => setConversationId(undefined)}\n  />;\n}',
    workspace: '\nexport function WorkspaceExample() {\n  return <div className="h-screen min-h-0">\n    <AgentChatWorkbench />\n  </div>;\n}',
    schedules: '\nexport function SchedulesExample() {\n  return <div className="h-[520px] min-h-0">\n    <AgentsChatConversationSchedules />\n  </div>;\n}',
    voice: '\nexport function VoiceExample() {\n  const [recording, setRecording] = useState(false);\n  return <VoiceInputButton\n    label={recording ? "结束录音" : "语音输入"}\n    onClick={() => setRecording((value) => !value)}\n  />;\n}',
    "workspace-history": '\nexport function WorkspaceHistoryExample({version}: {version: WorkspaceFileVersion}) {\n  const [open, setOpen] = useState(true);\n  return <WorkspaceFileHistorySheet\n    open={open}\n    onOpenChange={setOpen}\n    conversationId="CONVERSATION"\n    relativePath="reports/summary.xlsx"\n    fileName="summary.xlsx"\n    onOpenVersion={(next) => { setOpen(false); void version; void next; }}\n  />;\n}',
    "client-tools": 'import {useForm} from "react-hook-form";\n\nexport function ExpenseFormAssistant() {\n  const form = useForm({defaultValues: {title: "", amount: 0, items: [{id: "hotel", label: "上海住宿", urgent: false}]}});\n  const {revision, aiModifiedFields, canUndo, undoLastAiPatch} = useAgentFormBridge({\n    form,\n    formName: "expense_claim",\n    readOnlyFields: ["approver"],\n    collectionFields: {items: {keyField: "id", labelFields: ["label"], summaryFields: ["urgent"]}},\n  });\n  return <div>修订号：{revision}，AI 修改字段：{aiModifiedFields.join(", ")}</div>;\n}',
    advisor: 'import {WorkspaceAdvisorSync, AdvisorTriggerButton, PendingNavigationBanner, CanvasUndoBanner} from "@/components/xlt-agent/openapi/advisor";\n\nexport function AppRootLayout({children, user}: {children: React.ReactNode; user?: {tenantId: string; id: string}}) {\n  return (\n    <RootAdvisorHost appKey="my-app" title="智能体 AI 顾问">\n      {user && <WorkspaceAdvisorSync productKey="my-app" tenantId={user.tenantId} userId={user.id} />}\n      <PendingNavigationBanner />\n      <CanvasUndoBanner />\n      <header><AdvisorTriggerButton /></header>\n      {children}\n    </RootAdvisorHost>\n  );\n}',
  };
  const code = common + examples[def.slug];
  const chapterText = [def.description, registryCommand(def.item), `${def.note}\n${code}`, def.props.map(prop => prop.join(" ")).join("\n"), "快速开始 令牌与服务端接入 源码安装与条目"];
  return {...def, props: def.props as [string, string, string][], href: `/components/${def.slug}`, group: "核心组件", chapters: ["交互预览", "安装", "使用", "主要参数", "相关文档"].map((title, index) => ({id: `section-${index + 1}`, title, blocks: [{kind: "text" as const, value: chapterText[index]!}]})), code};
});
export const introduction: PageEntry = {href: "/docs", title: "介绍", description: "可安装、可修改、可组合的 Agent 界面源码，同时支持标准灵通 AI UI 与 AG-UI 协同交互。", group: "开始使用", chapters: [
  {id: "source", title: "你的界面，你的源码", blocks: [{kind: "text", value: "XLT Agent UI 通过 shadcn Registry 分发 React 19 与 Tailwind 4 组件源码。安装后，组件直接进入你的项目，你可以按自己的产品需求调整布局、样式和组合。"}]},
  {id: "modes", title: "标准灵通 AI UI 与 AG-UI 双模式支持", blocks: [
    {kind: "text", value: "除标准的灵通 AI 对话与工作台 UI（AgentChat、AgentChatWorkbench、会话目录、目标模式、审批、定时日程、语音、文件预览与 SQL 图表）外，自 0.4.0 起还原生支持 AG-UI（Agent-User Interaction）协同交互模式。"},
    {kind: "text", value: "借助 agent-client-tools（核心实现收敛于 ai/client-tools 与 ai/lib/json-patch 并通过 openapi/client-tools 保持统一公开导入，包含 L1 纯函数原语、L2 通用状态桥接 useAgentStateBridge 与 L3 表单适配器 useAgentFormBridge），宿主页面可将表单、大列表或筛选状态共享给 Agent，并允许 Agent 单次原子微调标量与集合条目，支持实时鉴权最小暴露与防 TOCTOU 复核（authorize / readOnly）、人机确认、字段级并发冲突隔离、无 Provider 优雅降级与值比对无损单步撤销。该能力基于小灵通 OpenAPI 1.2.0 渠道协议原生实现，直接复用同一套认证与一次性令牌体系，无需额外部署第三方 AG-UI 网关。"},
  ]},
  {id: "start", title: "从这里开始", blocks: [{kind: "text", value: "先阅读快速开始，准备客户端、服务端令牌接口和样式。需要完整对话体验时使用聊天或工作台；已有业务页面需要对话式填表或页面联动时，阅读 AG-UI 协同交互指南并安装 agent-client-tools。"}]},
  {id: "boundary", title: "清晰的集成边界", blocks: [{kind: "text", value: "SDK 负责 OpenAPI 与传输，Provider 管理身份、状态与客户端工具调度，组件负责交互。AK/SK 和 HMAC 签名始终留在服务端；浏览器每次请求（包含客户端工具状态查询与结果回传）均获取新的单次使用令牌。"}]},
]};
export const navigation = [introduction, ...guides.filter(page => page.group === "开始使用").sort((a, b) => a.href === "/docs/quick-start" ? -1 : b.href === "/docs/quick-start" ? 1 : 0), ...componentDocs, ...guides.filter(page => page.group !== "开始使用")];
export const groups = ["开始使用", "核心组件", "接入指南", "维护与升级"];
export const searchIndex = [...navigation, {href: "/components", title: "组件目录", description: "按需选择源码条目", group: "核心组件", chapters: []}, {href: "/examples", title: "交互演示", description: "聊天、工作台、历史、目标模式与 AG-UI 对话填表", group: "示例", chapters: []}].flatMap(page => [
  {href: page.href, title: page.title, group: page.group, text: page.description},
  ...page.chapters.map(chapter => ({href: `${page.href}#${chapter.id}`, title: `${page.title} / ${chapter.title}`, group: page.group, text: chapter.blocks.map(block => block.value).join(" ")})),
]);
export function searchPages(query: string, index = searchIndex) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return index.filter(item => !item.href.includes("#")).slice(0, 8);
  return index.filter(item => terms.every(term => `${item.title} ${item.text}`.toLowerCase().includes(term)))
    .sort((a, b) => Number(b.title.toLowerCase().includes(query.toLowerCase())) - Number(a.title.toLowerCase().includes(query.toLowerCase()))).slice(0, 12);
}
