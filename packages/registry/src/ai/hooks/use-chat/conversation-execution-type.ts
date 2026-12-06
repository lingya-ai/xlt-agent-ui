/**
 * 会话消息执行类型。
 *
 * 与后端 `AgentExecutionType` 完全对齐；`userMessage.type` 只表示消息以用户消息通道进入 Agent，
 * 真正的来源语义由本枚举承载。
 */
export enum ConversationExecutionType {
  /** 用户直接发起的消息执行。 */
  UserMessage = "USER_MESSAGE",

  /** 异步任务进入终态后自动唤醒根会话的内部消息。 */
  AsyncTaskNotification = "ASYNC_TASK_NOTIFICATION",

  /** 可从持久队列恢复的独立子智能体执行。 */
  SubagentAsyncExecution = "SUBAGENT_ASYNC_EXECUTION",

  /** 子智能体为完成父智能体委派任务而触发的执行。 */
  Subagent = "SUBAGENT",

  /** 为缩减会话上下文而触发的内部压缩执行。 */
  ContextCompression = "CONTEXT_COMPRESSION",

  /** 旧版上下文用量检查使用的执行类型。 */
  ContextInspection = "CONTEXT_INSPECTION",

  /** 可续聊子会话的持久消息执行轮。 */
  CollaborationTurn = "COLLABORATION_TURN",

  /** 可续聊子会话的安全点纠偏消息。 */
  CollaborationSteer = "COLLABORATION_STEER",

  /** 协作子会话结果唤醒直接父会话的内部通知轮。 */
  CollaborationNotification = "COLLABORATION_NOTIFICATION",

  /** 目标驱动续跑排入的自动目标轮。 */
  GoalContinuation = "GOAL_CONTINUATION",

  /** 会话内定时调度到点唤醒本会话的内部执行。 */
  ScheduleWakeup = "SCHEDULE_WAKEUP",
}

/** 消息项的渲染形态。 */
export type ExecutionSurface =
  /** 真实用户输入，渲染为用户气泡。 */
  | "user-bubble"
  /** 一行小字提示（图标 + 说明），隐藏正文；不可点击、不可展开。 */
  | "inline-note";

/** 当前聊天视图的会话角色；协作消息在根会话与子会话中的方向相反。 */
export type ConversationExecutionContext = "root" | "child";

/** 内部触发来源的提示标签。 */
export type ExecutionOriginLabel =
  | "async-followup"
  | "goal-continuation"
  | "subagent-task"
  | "subagent-async"
  | "collaboration"
  | "subagent-reply"
  | "subagent-steer"
  | "context-compression"
  | "schedule-wakeup";

/** 子会话气泡上的来源徽标：父级指令。 */
export type ExecutionSourceBadge = "parent-turn" | "parent-steer";

/** 单个执行类型的展示描述。 */
export type ExecutionPresentation = {
  surface: ExecutionSurface;
  /** 原文是否作为可见输入展示；false 时只允许出现在事件行的折叠详情里。 */
  showInstruction: boolean;
  /** 是否进入输入区排队列表并允许取消。 */
  queueable: boolean;
  /** 是否属于异步通知类，供同步接口白名单使用。 */
  notification: boolean;
  /** 内部触发来源的提示标签；用户气泡为空。 */
  label?: ExecutionOriginLabel;
  /** 子会话气泡上的来源徽标。 */
  badge?: ExecutionSourceBadge;
};

const PRESENTATION: Record<ConversationExecutionType, ExecutionPresentation> = {
  [ConversationExecutionType.UserMessage]: {
    surface: "user-bubble",
    showInstruction: true,
    queueable: true,
    notification: false,
  },
  [ConversationExecutionType.AsyncTaskNotification]: {
    surface: "inline-note",
    showInstruction: false,
    queueable: false,
    notification: true,
    label: "async-followup",
  },
  [ConversationExecutionType.SubagentAsyncExecution]: {
    surface: "inline-note",
    showInstruction: false,
    queueable: false,
    notification: true,
    label: "subagent-async",
  },
  [ConversationExecutionType.Subagent]: {
    surface: "inline-note",
    showInstruction: false,
    queueable: false,
    notification: false,
    label: "subagent-task",
  },
  [ConversationExecutionType.ContextCompression]: {
    surface: "inline-note",
    showInstruction: false,
    queueable: false,
    notification: false,
    // 后端 `visibleInConversation = false`，消息列表、单条与增量同步都不会下发；
    // 保留该策略用于后端放开可见性时的兜底，勿删。
    label: "context-compression",
  },
  [ConversationExecutionType.ContextInspection]: {
    surface: "inline-note",
    showInstruction: false,
    queueable: false,
    notification: false,
    // 与压缩共用同一提示文案，避免向用户暴露内部维护细节。
    label: "context-compression",
  },
  [ConversationExecutionType.CollaborationTurn]: {
    surface: "user-bubble",
    showInstruction: true,
    queueable: false,
    notification: false,
    badge: "parent-turn",
  },
  [ConversationExecutionType.CollaborationSteer]: {
    surface: "user-bubble",
    showInstruction: true,
    queueable: false,
    notification: false,
    badge: "parent-steer",
  },
  [ConversationExecutionType.CollaborationNotification]: {
    surface: "inline-note",
    showInstruction: false,
    queueable: false,
    notification: true,
    // 只展示“执行轮已结束”，原文不渲染。
    label: "collaboration",
  },
  [ConversationExecutionType.GoalContinuation]: {
    surface: "inline-note",
    showInstruction: false,
    queueable: false,
    notification: false,
    label: "goal-continuation",
  },
  [ConversationExecutionType.ScheduleWakeup]: {
    surface: "inline-note",
    showInstruction: false,
    queueable: false,
    notification: false,
    // 与异步任务、子智能体一致：只暴露来源文案，不展示标题、时间或状态。
    label: "schedule-wakeup",
  },
};

/** 未知或缺失类型按普通用户消息处理，保证未来新增值不会吞掉正文。 */
const FALLBACK_PRESENTATION: ExecutionPresentation = {
  surface: "user-bubble",
  showInstruction: true,
  queueable: true,
  notification: false,
};

const KNOWN_TYPES = new Set<string>(Object.values(ConversationExecutionType));

/**
 * 根会话中的协作消息。
 *
 * 后端 `COLLABORATION_TURN` / `COLLABORATION_STEER` 同时用于父→子和子→父两个方向，
 * 只能由当前视图的会话角色判定方向：根会话里是子智能体的回复，只展示来源说明。
 */
const ROOT_COLLABORATION_PRESENTATION: Partial<
  Record<ConversationExecutionType, ExecutionPresentation>
> = {
  [ConversationExecutionType.CollaborationTurn]: {
    surface: "inline-note",
    showInstruction: false,
    queueable: false,
    notification: false,
    label: "subagent-reply",
  },
  [ConversationExecutionType.CollaborationSteer]: {
    surface: "inline-note",
    showInstruction: false,
    queueable: false,
    notification: false,
    label: "subagent-steer",
  },
};

/** 从消息内容优先读取执行类型，兼容仅有外层类型的旧记录和本地用户消息。 */
export function resolveConversationExecutionType(
  userMessage: {executionType?: string} | undefined,
  executionType?: string,
): string {
  return userMessage?.executionType ?? executionType ?? "USER_MESSAGE";
}

/** 将线缆上的字符串收窄为已知执行类型；未知值返回 undefined。 */
export function normalizeExecutionType(
  raw?: string | null,
): ConversationExecutionType | undefined {
  if (!raw) return undefined;
  return KNOWN_TYPES.has(raw) ? (raw as ConversationExecutionType) : undefined;
}

/**
 * 解析消息的展示描述；未知类型走“按用户消息渲染”的兜底。
 *
 * @param context 当前聊天视图的会话角色。默认 `root`（主聊天）；子会话视图必须显式传 `child`，
 *   否则协作消息会被误判方向。
 */
export function describeExecution(
  userMessage: {executionType?: string} | undefined,
  executionType?: string,
  context: ConversationExecutionContext = "root",
): ExecutionPresentation {
  const known = normalizeExecutionType(
    resolveConversationExecutionType(userMessage, executionType),
  );
  if (!known) return FALLBACK_PRESENTATION;
  if (context === "root") {
    const peerPresentation = ROOT_COLLABORATION_PRESENTATION[known];
    if (peerPresentation) return peerPresentation;
  }
  return PRESENTATION[known];
}

/** 是否为异步通知类执行，供异步任务通道的白名单校验使用。 */
export function isNotificationExecutionType(executionType?: string): boolean {
  return describeExecution(undefined, executionType).notification;
}

/**
 * 是否为机器生成的指令消息。
 *
 * 这类消息的正文只用于折叠详情，不应作为用户提问出现在消息导航、复制或导出中。
 */
export function isMachineInstruction(
  userMessage: {executionType?: string} | undefined,
  executionType?: string,
): boolean {
  return describeExecution(userMessage, executionType).surface !== "user-bubble";
}
