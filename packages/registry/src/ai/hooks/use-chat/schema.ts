/** UI 直接采用 SDK 协议类型；本文件只保留展示状态常量。 */
export type {
  ChatModelSpec as ModelConfig,
  MediaAttachment,
  ArtifactInfo as Artifacts,
  AiChatSubmission as AiChatBaseResponse,
  AiChatUserQueryBriefEvent as AiChatUserQueryEvent,
  AiChatUserSteerBriefEvent as AiChatUserSteerEvent,
  AiChatStartBriefEvent as AiChatStartEvent,
  AiChatCompressorContextStartBriefEvent as AiChatCompressorContextStartEvent,
  AiChatCompressorContextEndBriefEvent as AiChatCompressorContextEndEvent,
  AiChatCompactorWarningBriefEvent as AiChatCompactorWarningEvent,
  AiChatManualInterruptBriefEvent as AiChatManualInterruptEvent,
  AiChatErrorBriefEvent as AiChatErrorEvent,
  AiChatMessageBriefEvent as AiChatMessageEvent,
  AiChatThinkBriefEvent as AiChatThinkEvent,
  AiChatEndBriefEvent as AiChatEndEvent,
  KnowledgeEndCitationItem,
  ReturnedReference as KnowledgeCitation,
  KnowledgeCitation as KnowledgeCitationItem,
  UnknownKnowledgeCitation,
  NormalizedMaskBox,
  ImageEditIntent,
  ImageEditIntentInput,
  ImageEditIntentEditModeEnum as ImageEditIntentMode,
  ElementAnnotation,
  ElementAnnotationFrame,
  ElementAnnotationInstance,
  ElementAnnotationInput,
  ElementAnnotationFrameInput,
  ElementAnnotationInstanceInput,
  PlanApprovalResumeInput,
  SelectedSkillInput,
  SelectedSkillView,
  ImageToolsetFrontendCapabilities,
  ImageToolsetFrontendCapabilitiesRegionEditStrategyEnum as RegionEditStrategy,
  GeneratedImageItemInfo as GeneratedImageItem,
  ConversationScheduleExtensionContent,
  ConversationScheduleExtensionItem,
  SqlQueryExtensionContent as SqlQueryContent,
  SqlResultColumnSchema as SqlResultColumn,
  ChartNumberFormat,
  ChartSeries,
  ChartBoxplotColumns,
  ChartSpec,
  ChartSpec as ChartSpecV1,
  ChartQualitySummary,
  ChartTimeContext,
  SqlQueryResultExtensionContent as SqlQueryResultContent,
  SqlChartResultExtensionContent as SqlChartResultContent,
  ChartColumnData as ExcelSqlChartColumn,
  SqlChartDataset as ExcelSqlChartDataset,
  SqlQueryResultRow,
  SqlQueryResultPage,
  VariableBinding as MathVariableBinding,
  MathFormulaExtensionContent as MathFormulaContent,
  MathResultExtensionContent as MathResultContent,
  JsRunScriptExtensionContent as JsRunScriptContent,
  JsRunScriptResultExtensionContent as JsRunScriptResultContent,
  ImageGenerationExtensionContent as ImageGenerationContent,
  PlanApprovalExtensionContent as PlanApprovalContent,
  AskUserQuestionExtensionContent as AskUserQuestionContent,
  SkillResourceExtensionContent as SkillResourceContent,
  TaskSummary,
  TaskProgressExtensionContent as TaskProgressContent,
  AiChatToolExecutionBriefEvent as AiChatToolExecutionEvent,
  AiChatSubAgentCallBriefEvent as AiChatToolExecutionSubAgentCallEvent,
  AskUserQuestionOption,
  AskUserQuestionItem,
  AskUserQuestionItemAnswer,
  AiChatAwaitingInputBriefEvent as AiChatToolExecutionAwaitingUserInputEvent,
  AiChatAwaitingClientActionBriefEvent as AiChatToolExecutionAwaitingClientActionEvent,
  ClientToolExecutionExtensionContent as ClientToolExecutionContent,
  ClientToolDefinitionInput,
  ClientContextInput,
  ClientToolCallStatusOutput,
  ClientToolResultInput,
  ClientToolResultOutput,
  AiChatBriefEvent as AiChatEvent,
  ToolExtension as ToolExtensionInfo
} from "@lingya-ai/agents-sdk/browser";
import {z} from "zod";
import type {
  AskUserQuestionItem,
  AskUserQuestionOption,
  ChartSpec,
  ChartNumberFormat,
  ChartSeries,
  KnowledgeCitation as SdkKnowledgeCitationItem,
  SqlResultColumnSchema,
  ToolExtension,
  UnknownToolExtension,
} from "@lingya-ai/agents-sdk/browser";

/**
 * 知识引用白名单校验状态枚举（与后端 KnowledgeCitationValidationStatus 对齐）
 */
export enum KnowledgeCitationValidationStatusEnum {
  PASSED = "PASSED",
  NORMALIZED = "NORMALIZED",
  SANITIZED = "SANITIZED",
}

export const knowledgeCitationValidationStatusSchema = z.nativeEnum(
  KnowledgeCitationValidationStatusEnum,
);

/**
 * 回合终态事件携带的权威知识引用白名单项校验 Schema（类型直接复用 SDK 1.4.0 `KnowledgeEndCitationItem`）
 */
export const knowledgeEndCitationItemSchema = z.object({
  type: z.string(),
  referenceId: z.number(),
  documentId: z.number().nullable().optional(),
  knowledgeBaseId: z.number().nullable().optional(),
  versionId: z.number().nullable().optional(),
});

/** 知识引用详情（在 SDK 多态结构上兼容文档名、章节路径与多跳溯源扩展字段）。 */
export type KnowledgeCitationDetail =
  | (Extract<SdkKnowledgeCitationItem, { type: "CHUNK" }> & {
      documentName?: string | null;
      headingPath?: string | null;
      hop?: number | null;
      triggerTerm?: string | null;
    })
  | Exclude<SdkKnowledgeCitationItem, { type: "CHUNK" }>;

export const normalizedMaskBoxSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  width: z.number().positive().max(1),
  height: z.number().positive().max(1),
});

export const imageEditIntentModeSchema = z.enum([
  "REPAINT_SELECTED",
  "LOCK_SELECTED",
  "REFERENCE_EDIT",
]);

/** 用户消息的单轮显式模式回执（与 SDK `UserMessageTurnMode` 值域完全一致）。 */
export const UserMessageTurnMode = {
  PLAN: "PLAN",
  GOAL: "GOAL",
} as const;
export type UserMessageTurnMode =
  (typeof UserMessageTurnMode)[keyof typeof UserMessageTurnMode];

export const userMessageTurnModeSchema = z.enum([
  UserMessageTurnMode.PLAN,
  UserMessageTurnMode.GOAL,
]);

/**
 * 询问用户问题单题回答 Schema（与后端 AskUserQuestionItemAnswer 对齐）。
 */
export const askUserQuestionItemAnswerSchema = z.object({
  question: z.string().optional().default(""),
  selectedOptions: z.array(z.string().min(1)).optional().default([]),
  customInput: z.string().trim().min(1).optional().nullable(),
}).transform(({question, selectedOptions, customInput}) => ({
  question,
  selectedOptions,
  customInput: customInput ?? null,
}));

/**
 * 将事件或状态响应中的单题/多题载荷归一化为非空问题列表。
 */
export function normalizeAskUserQuestions(payload: {
  question: string;
  questionDetails?: string | null;
  options: readonly (AskUserQuestionOption | string)[];
  multiple?: boolean | null;
  questions?: readonly AskUserQuestionItem[] | null;
}): AskUserQuestionItem[] {
  if (payload.questions && payload.questions.length > 0) {
    return [...payload.questions];
  }
  return [
    {
      question: payload.question,
      questionDetails: payload.questionDetails ?? "",
      options: payload.options.map((option) =>
        typeof option === "string"
          ? { text: option, recommended: false }
          : option,
      ),
      multiple: Boolean(payload.multiple),
    },
  ];
}
export type ChartType = ChartSpec['type'];
export type ChartCategoryType = NonNullable<ChartSpec['categoryType']>;
export type SqlChartOrientation = ChartSpec['orientation'];
export type ChartRenderType = ChartSeries['renderType'];
export type SqlChartAxis = ChartSeries['axis'];
export type ChartNumberFormatType = ChartNumberFormat['type'];
export type ChartValueScale = ChartNumberFormat['valueScale'];
export type SqlChartDataZoom = ChartSpec['dataZoom'];
export type ChartNullPolicy = ChartSpec['nullPolicy'];
export type ChartScatterXAxisType = NonNullable<ChartSpec['xAxisType']>;
export type ChartBoxplotMode = NonNullable<ChartSpec['boxplotMode']>;
export type ChartFunnelSort = NonNullable<ChartSpec['funnelSort']>;
export type SqlColumnType = SqlResultColumnSchema['type'];
export type KnownToolExtensionInfo = Exclude<ToolExtension, UnknownToolExtension>;
export enum AiChatEventTypeEnum {

  /** 用户查询 */
  UserQuery = "user-query",

  /** 用户插入当前执行（steer） */
  UserSteer = "user-steer",

  /** 压缩上下文开始 */
  CompressorContextStart = "compressor-context-start",

  /** 压缩上下文结束 */
  CompressorContextEnd = "compressor-context-end",

  /** 压缩器警告 */
  CompactorWarning = "compactor-warning",

  /** 手动中断 */
  ManualInterrupt = "manual-interrupt",

  /** 执行错误 */
  Error = "error",

  /** 开始 */
  Start = "start",

  /** 思考 */
  Think = "think",

  /** 消息 */
  Message = "message",

  /** 工具执行（统一事件，通过 status 区分 Running/Completed/Error/Blocked/Skipped） */
  ToolExecution = "tool-execution",

  /** 工具执行子智能体调用（仅当工具内部调用子智能体时发布） */
  ToolExecutionSubAgentCall = "tool-execution-sub-agent-call",

  /** 工具等待用户输入 */
  ToolExecutionAwaitingUserInput = "tool-execution-awaiting-user-input",

  /** 工具等待外部客户端执行动作 */
  ToolExecutionAwaitingClientAction = "tool-execution-awaiting-client-action",

  /** 结束 */
  End = "end"
}

export enum ChatMessageType {
  SYSTEM = "SYSTEM",
  ASSISTANT = "ASSISTANT",
  USER = "USER",
  TOOL = "TOOL"
}

export enum StepExecStatusEnum {
  NOT_STARTED = "NOT_STARTED",
  IN_PROGRESS = "IN_PROGRESS",
  COMPLETED = "COMPLETED",
  FAILED = "FAILED"
}

export enum ToolCallStatusEnum {

  /** 待处理 */
  Pending = "Pending",

  /** 运行中 */
  Running = "Running",

  /** 等待批准 */
  AwaitingApproval = "AwaitingApproval",

  /** 已拒绝 */
  ApprovalDenied = "ApprovalDenied",

  /** 已回应 */
  ApprovalResponded = "ApprovalResponded",

  /** 已成功 */
  Success = "Success",

  /** 无结果 */
  NoResult = "NoResult",

  /** 被阻止 */
  Blocked = "Blocked",

  /** 被跳过 */
  Skipped = "Skipped",

  /** 执行错误 */
  Error = "Error",

  /** 执行超时 */
  Timeout = "Timeout",

  /** 已中断 */
  Interrupted = "Interrupted",
}

export enum ToolAction {

  /** 默认 */
  DEFAULT = "DEFAULT",

  /** 搜索 */
  SEARCH = "SEARCH",

  /** 读取 */
  READ = "READ",

  /** 写入 */
  WRITE = "WRITE",

  /** 更新 */
  UPDATE = "UPDATE",

  /** 删除 */
  DELETE = "DELETE",

  /** 执行 */
  EXECUTE = "EXECUTE",

  /** 交互 */
  INTERACT = "INTERACT",

  /** 委托 */
  DELEGATE = "DELEGATE",
}

export enum AgentMessageDispatchDisposition {
  STARTED = "STARTED",
  QUEUED = "QUEUED",
  /** 已插入当前执行（steer）。 */
  STEERED = "STEERED",
}

export enum CompactorWarningLevelEnum {
  /** 降级通知：compactCoefficient 正在自动调低 */
  DEGRADE = "DEGRADE",
  /** 锁死通知：compactCoefficient 已达最小值，自动压缩已暂停 */
  LOCKED = "LOCKED",
}

export enum SearchSourceTypeEnum {
  VECTOR = "VECTOR",
  FULLTEXT = "FULLTEXT",
  HYBRID = "HYBRID",
  GRAPH = "GRAPH",
  TRAJECTORY = "TRAJECTORY",
  DIRECT = "DIRECT",
  MULTI_HOP = "MULTI_HOP",
}

export enum SubchunkTypeEnum {
  KEYWORD = "KEYWORD",
  TRANSLATION = "TRANSLATION",
  QUESTION = "QUESTION",
  CUSTOM = "CUSTOM",
}

export enum KnowledgeCitationType {
  CHUNK = "CHUNK",
  ENTITY = "ENTITY",
  COMMUNITY = "COMMUNITY",
  CLAIM = "CLAIM",
}

export const TOOL_EXTENSION_CATEGORY = {
  /** 知识库引用 */
  KNOWLEDGE_CITATION: "knowledgeCitation",
  /** 文生图结果 */
  IMAGE_GENERATION: "imageGeneration",
  /** 计划审批 */
  PLAN_APPROVAL: "planApproval",
  /** 询问用户问题 */
  ASK_USER_QUESTION: "askUserQuestion",
  /** 技能资源变动（创建/更新/替换） */
  SKILL_RESOURCE: "skillResource",
  /** 任务进度（task-write 整表替换成功后推送） */
  TASK_PROGRESS: "taskProgress",
  /** SQL 查询语句 */
  SQL_QUERY: "sqlQuery",
  /** SQL 查询结果 */
  SQL_QUERY_RESULT: "sqlQueryResult",
  /** SQL 图表结果 */
  SQL_CHART_RESULT: "sqlChartResult",
  /** 数学公式 */
  MATH_FORMULA: "mathFormula",
  /** 数学计算结果 */
  MATH_RESULT: "mathResult",
  /** JavaScript 脚本执行 */
  JS_RUN_SCRIPT: "jsRunScript",
  /** JavaScript 脚本执行结果 */
  JS_RUN_SCRIPT_RESULT: "jsRunScriptResult",
  /** 会话定时日程工具结果 */
  CONVERSATION_SCHEDULE: "conversationSchedule",
  /** 灵渠只读 SQL 核验图卡（宿主在灵渠查询/抽样成功时 Fail-Open 提取） */
  LINGQU_QUERY_CARD: "lingquQueryCard",
  /** 外部客户端工具执行终态摘要 */
  CLIENT_TOOL_EXECUTION: "clientToolExecution",
} as const;

/**
 * 灵渠只读 SQL 核验图卡扩展内容 Schema（与后端 LingquQueryCardExtensionContent 对齐）
 */
export const lingquQueryCardContentSchema = z.object({
  /** 原始灵渠只读工具名（run_readonly_query / sample_table_rows） */
  toolName: z.string().min(1),
  /** 本次执行的只读 SQL（抽样工具时可为空） */
  sql: z.string().nullable().optional(),
  /** 本次抽样的目标表名（查询工具时可为空） */
  table: z.string().nullable().optional(),
  /** 灵渠审计追踪 ID */
  auditId: z.string().min(1),
  /** 结果列名清单 */
  columns: z.array(z.string()),
  /** 列数据库类型清单 */
  columnTypes: z.array(z.string()).default([]),
  /** 有界预览二维数据行（最多 50 行，SQL NULL 为 null） */
  rows: z.array(z.array(z.string().nullable())),
  /** 卡片预览行数 */
  rowCount: z.number().int().nonnegative(),
  /** 灵渠本次返回总行数 */
  totalReturnedRows: z.number().int().nonnegative(),
  /** 查询耗时（毫秒） */
  durationMs: z.number().nonnegative(),
  /** 结果是否因返回上限或预览上限截断 */
  truncated: z.boolean().default(false),
  /** 是否为 0 行空结果 */
  empty: z.boolean().default(false),
});
export type LingquQueryCardContent = z.infer<typeof lingquQueryCardContentSchema>;

export enum SkillResourceOperationTypeEnum {
  /** 新建资源（create_skill_resource） */
  CREATE = "CREATE",
  /** 修改既有资源（update_skill_resource / replace_skill_resource） */
  UPDATE = "UPDATE",
  /** 删除资源（delete_skill_resource） */
  DELETE = "DELETE",
}

export enum TASK_STATUS {
  /** 待处理 */
  PENDING = "PENDING",
  /** 进行中 */
  IN_PROGRESS = "IN_PROGRESS",
  /** 已完成 */
  COMPLETED = "COMPLETED",
}

export enum UnknownToolExtensionCategory {
  UNKNOWN = "unknown",
}

/** 仅用于选择已有专用渲染器，不修改 SDK 扩展对象 */
export function isKnownToolExtensionInfo(extension: ToolExtension): extension is KnownToolExtensionInfo {
  if ("rawJson" in extension) return false;
  return [
    "planApproval",
    "askUserQuestion",
    "imageGeneration",
    "sqlQuery",
    "sqlQueryResult",
    "sqlChartResult",
    "mathFormula",
    "mathResult",
    "jsRunScript",
    "jsRunScriptResult",
    "skillResource",
    "taskProgress",
    "conversationSchedule",
    "knowledgeCitation",
    "lingquQueryCard",
    "clientToolExecution",
  ].includes(extension.category);
}
