import { z } from "zod";

import {
  instantSchema,
  nullableInstantSchema,
} from "../../../api/schemas/common";

/** 会话日程类型；与后端 `ConversationScheduleKind` 对齐。 */
export enum ConversationScheduleKind {
  ONCE = "ONCE",
  CRON = "CRON",
}

/** 会话日程状态；只有 ENABLED / PAUSED 属于等待调度，MISSED 为一次性日程的错过终态。 */
export enum ConversationScheduleStatus {
  ENABLED = "ENABLED",
  PAUSED = "PAUSED",
  COMPLETED = "COMPLETED",
  CANCELLED = "CANCELLED",
  MISSED = "MISSED",
}

/** 单次触发的处理状态。 */
export enum ConversationScheduleFireStatus {
  PENDING = "PENDING",
  DELIVERED = "DELIVERED",
  MISSED = "MISSED",
  FAILED = "FAILED",
  CANCELLED = "CANCELLED",
}

/** 内核实际采用的唤醒方式；与后端 `AgentMessageDeliveryMode` 对齐。 */
export enum ConversationScheduleWakeMode {
  PROMPT_REMINDER = "PROMPT_REMINDER",
  IN_CONTEXT = "IN_CONTEXT",
  STANDALONE_TURN = "STANDALONE_TURN",
}

/** 唤醒方式来源：首选计划或兜底升级。 */
export enum ConversationScheduleWakeModeSource {
  INITIAL = "INITIAL",
  FALLBACK = "FALLBACK",
}

/** 日程工具的操作类型；只用于工具卡展示。 */
export enum ConversationScheduleToolOperation {
  CREATE_ONCE = "CREATE_ONCE",
  CREATE_RECURRING = "CREATE_RECURRING",
  LIST = "LIST",
  PAUSE = "PAUSE",
  RESUME = "RESUME",
  EDIT = "EDIT",
  CANCEL = "CANCEL",
}

export const conversationScheduleKindSchema = z.nativeEnum(
  ConversationScheduleKind,
);
export const conversationScheduleStatusSchema = z.nativeEnum(
  ConversationScheduleStatus,
);
export const conversationScheduleFireStatusSchema = z.nativeEnum(
  ConversationScheduleFireStatus,
);
export const conversationScheduleWakeModeSchema = z.nativeEnum(
  ConversationScheduleWakeMode,
);
export const conversationScheduleWakeModeSourceSchema = z.nativeEnum(
  ConversationScheduleWakeModeSource,
);
export const conversationScheduleToolOperationSchema = z.nativeEnum(
  ConversationScheduleToolOperation,
);

/** 单次触发记录。 */
export const conversationScheduleFireSchema = z.object({
  fireUk: z.string().min(1),
  scheduledFireTime: instantSchema,
  wakeMode: conversationScheduleWakeModeSchema.nullish(),
  wakeModeSource: conversationScheduleWakeModeSourceSchema.nullish(),
  wakeDeliveredTime: nullableInstantSchema.nullish(),
  /** 实际延迟秒数；宽限内为 0，补发与错过取实际值。 */
  lateSeconds: z.number().int().nonnegative().default(0),
  status: conversationScheduleFireStatusSchema,
  errorMessage: z.string().nullish(),
  createdTime: instantSchema,
});
export type ConversationScheduleFire = z.infer<
  typeof conversationScheduleFireSchema
>;

/**
 * 日程视图。
 *
 * 时间字段分两类：`nextFireTime` / `lastFireTime` 等为 UTC 时刻，使用
 * `instantSchema`；`fireAt` 是创建时租户本地时间（`yyyy-MM-ddTHH:mm[:ss]`），
 * 不带时区，禁止用 `instantSchema` 二次换算。
 */
export const conversationScheduleSchema = z.object({
  scheduleUk: z.string().min(1),
  kind: conversationScheduleKindSchema,
  status: conversationScheduleStatusSchema,
  title: z.string(),
  prompt: z.string(),
  fireAt: z.string().nullish(),
  cron: z.string().nullish(),
  zone: z.string(),
  nextFireTime: nullableInstantSchema.nullish(),
  lastFireTime: nullableInstantSchema.nullish(),
  pausedTime: nullableInstantSchema.nullish(),
  cancelledTime: nullableInstantSchema.nullish(),
  missedTime: nullableInstantSchema.nullish(),
  revision: z.number().int().nonnegative(),
  createdTime: instantSchema,
  lastUpdateTime: instantSchema,
  lastFire: conversationScheduleFireSchema.nullish(),
});
export type ConversationSchedule = z.infer<typeof conversationScheduleSchema>;

/** 控制面分页结构是 `{items,page,size,hasNext}`，不是 `{records}`。 */
export const conversationSchedulePageSchema = z.object({
  items: z.array(conversationScheduleSchema),
  page: z.number().int().nonnegative(),
  size: z.number().int().positive(),
  hasNext: z.boolean(),
});
export type ConversationSchedulePage = z.infer<
  typeof conversationSchedulePageSchema
>;

export const conversationScheduleFirePageSchema = z.object({
  items: z.array(conversationScheduleFireSchema),
  page: z.number().int().nonnegative(),
  size: z.number().int().positive(),
  hasNext: z.boolean(),
});
export type ConversationScheduleFirePage = z.infer<
  typeof conversationScheduleFirePageSchema
>;

/** 列表查询参数。 */
export const conversationScheduleListInputSchema = z.object({
  page: z.number().int().nonnegative().optional(),
  size: z.number().int().positive().max(100).optional(),
  includeTerminal: z.boolean().optional(),
});
export type ConversationScheduleListInput = z.infer<
  typeof conversationScheduleListInputSchema
>;

export const conversationScheduleFiresInputSchema = z.object({
  page: z.number().int().nonnegative().optional(),
  size: z.number().int().positive().max(100).optional(),
});
export type ConversationScheduleFiresInput = z.infer<
  typeof conversationScheduleFiresInputSchema
>;

/** 写操作共用的乐观并发围栏。 */
export const conversationScheduleRevisionInputSchema = z.object({
  expectedRevision: z.number().int().nonnegative().optional(),
});
export type ConversationScheduleRevisionInput = z.infer<
  typeof conversationScheduleRevisionInputSchema
>;

export const pauseConversationScheduleInputSchema =
  conversationScheduleRevisionInputSchema.extend({
    reason: z.string().max(200).optional(),
  });
export type PauseConversationScheduleInput = z.infer<
  typeof pauseConversationScheduleInputSchema
>;

export const resumeConversationScheduleInputSchema =
  conversationScheduleRevisionInputSchema;
export type ResumeConversationScheduleInput = z.infer<
  typeof resumeConversationScheduleInputSchema
>;

export const cancelConversationScheduleInputSchema =
  conversationScheduleRevisionInputSchema.extend({
    reason: z.string().max(200).optional(),
  });
export type CancelConversationScheduleInput = z.infer<
  typeof cancelConversationScheduleInputSchema
>;

/** 租户本地时间 `yyyy-MM-ddTHH:mm` 或带秒。 */
const localDateTimeSchema = z
  .string()
  .trim()
  .regex(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/,
    "必须是本地时间 yyyy-MM-ddTHH:mm",
  );

export const updateConversationScheduleInputSchema = z
  .object({
    expectedRevision: z.number().int().nonnegative().optional(),
    title: z.string().trim().min(1).max(80).optional(),
    prompt: z.string().trim().min(1).max(2000).optional(),
    fireAt: localDateTimeSchema.optional(),
    cron: z.string().trim().min(1).max(255).optional(),
  })
  .superRefine((value, context) => {
    const changed =
      value.title !== undefined ||
      value.prompt !== undefined ||
      value.fireAt !== undefined ||
      value.cron !== undefined;
    if (!changed)
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "至少需要修改标题、正文或时间中的一项",
      });
  });
export type UpdateConversationScheduleInput = z.infer<
  typeof updateConversationScheduleInputSchema
>;

/**
 * 工具扩展中的日程快照。
 *
 * 后端只回传展示需要的字段，因此不复用完整的 `conversationScheduleSchema`；
 * 时间同样区分本地时间与 UTC 时刻。
 */
export const conversationScheduleToolItemSchema = z.object({
  scheduleUk: z.string().min(1),
  kind: conversationScheduleKindSchema,
  status: conversationScheduleStatusSchema,
  title: z.string(),
  fireAt: z.string().nullish(),
  cron: z.string().nullish(),
  zone: z.string(),
  nextFireTime: nullableInstantSchema.nullish(),
  lastFireTime: nullableInstantSchema.nullish(),
  revision: z.number().int().nonnegative(),
});
export type ConversationScheduleToolItem = z.infer<
  typeof conversationScheduleToolItemSchema
>;

/** `conversationSchedule` 工具扩展内容。 */
export const conversationScheduleToolContentSchema = z.object({
  operation: conversationScheduleToolOperationSchema,
  schedule: conversationScheduleToolItemSchema.nullish(),
  schedules: z.array(conversationScheduleToolItemSchema).default([]),
  hasNext: z.boolean().default(false),
});
export type ConversationScheduleToolContent = z.infer<
  typeof conversationScheduleToolContentSchema
>;

/** 会话配置中的能力位；未提供时前端隐藏所有入口。 */
export const conversationScheduleConfigSchema = z.object({
  supported: z.boolean(),
});
export type ConversationScheduleConfig = z.infer<
  typeof conversationScheduleConfigSchema
>;