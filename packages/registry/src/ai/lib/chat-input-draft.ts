import { z } from "zod";
import {
  imageEditIntentModeSchema,
  normalizedMaskBoxSchema,
} from "../hooks/use-chat/schema";

/**
 * 会话输入框草稿的浏览器本地缓存。
 *
 * 一个会话对应一条记录：正文、附件引用，以及宿主通过扩展写入的附加状态
 * （例如 Portal 当前绑定的能力）。切换会话或刷新页面后一起恢复；发送成功后整条失效。
 * 缓存是尽力而为的能力：隐私模式、配额超限或存储被策略禁用时静默降级为不缓存，
 * 不影响输入框本身的可用性。
 */

/** 草稿存储键前缀，按会话标识隔离。 */
export const CHAT_INPUT_DRAFT_STORAGE_PREFIX = "xiaolingtong:ai-chat-input-draft:";
/** 输入停顿多久后写盘，单位毫秒。 */
export const CHAT_INPUT_DRAFT_WRITE_DELAY_MS = 400;
/** 超过该长度的内容不写盘，避免长文本占满存储配额。 */
export const CHAT_INPUT_DRAFT_MAX_LENGTH = 20_000;
/** 单条草稿最多记录的附件数量，与输入框附件上限保持同一量级。 */
export const CHAT_INPUT_DRAFT_MAX_ATTACHMENTS = 20;
/** 草稿有效期；浏览器恢复会话后仍能取回，超期自动丢弃。 */
export const CHAT_INPUT_DRAFT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** 单条草稿最多记录的图片编辑意图数量，与后端单轮上限对齐。 */
export const CHAT_INPUT_DRAFT_MAX_IMAGE_EDIT_INTENTS = 16;

const chatInputDraftAttachmentSchema = z.object({
  fileId: z.number().int().nonnegative(),
  filename: z.string(),
  mediaType: z.string(),
});

/** 草稿中轻量化持久化的图片编辑意图元数据（严禁存入 base64/Blob）。 */
export const chatInputDraftImageEditIntentSchema = z.object({
  id: z.string().min(1),
  sourcePath: z.string().min(1).optional(),
  sourceFileId: z.number().int().positive().optional(),
  previewFileId: z.number().int().positive(),
  fileName: z.string(),
  editMode: imageEditIntentModeSchema,
  maskBoxes: z.array(normalizedMaskBoxSchema).optional(),
  maskFileId: z.number().int().positive().optional(),
});

const chatInputDraftRecordSchema = z.object({
  text: z.string().default(""),
  // 旧版本只写正文；补默认值后升级不会丢掉已有草稿
  attachments: z.array(chatInputDraftAttachmentSchema).default([]),
  imageEditIntents: z.array(chatInputDraftImageEditIntentSchema).default([]),
  /**
   * 宿主扩展状态，键由宿主定义（例如 `composition`）。
   *
   * 共享包不解释这里的内容；读取方必须用自己的 schema 校验后再使用。
   */
  extensions: z.record(z.string(), z.unknown()).default({}),
  updatedAt: z.number().int().nonnegative(),
});

/** 草稿中记录的附件引用；只保存服务端文件标识，不保存文件内容。 */
export type ChatInputDraftAttachment = z.infer<
  typeof chatInputDraftAttachmentSchema
>;

/** 草稿中记录的图片编辑意图元数据。 */
export type ChatInputDraftImageEditIntent = z.infer<
  typeof chatInputDraftImageEditIntentSchema
>;

/** 从存储读出的草稿内容：正文、附件引用、图片编辑意图与宿主扩展。 */
export type ChatInputDraftEntry = {
  text: string;
  attachments: ChatInputDraftAttachment[];
  imageEditIntents: ChatInputDraftImageEditIntent[];
  extensions: Record<string, unknown>;
};

/** 单条草稿记录；存储中的内容一律视为外部数据，读取时重新校验。 */
export type ChatInputDraftRecord = z.infer<typeof chatInputDraftRecordSchema>;

/** 附件引用的稳定指纹，用于比较两份草稿是否等价。 */
export function createChatInputDraftAttachmentSignature(
  attachments: readonly ChatInputDraftAttachment[],
): string {
  return attachments
    .map((item) => `${item.fileId}\u0001${item.filename}\u0001${item.mediaType}`)
    .join("\u0002");
}

/** 图片编辑意图的稳定指纹，用于比较两份草稿是否等价。 */
export function createChatInputDraftImageEditIntentsSignature(
  intents: readonly ChatInputDraftImageEditIntent[],
): string {
  return intents
    .map((item) => {
      const boxes = item.maskBoxes
        ? item.maskBoxes
            .map((box) => `${box.x},${box.y},${box.width},${box.height}`)
            .join(";")
        : "";
      return [
        item.id,
        item.sourcePath ?? "",
        item.sourceFileId ?? "",
        item.previewFileId,
        item.fileName,
        item.editMode,
        boxes,
        item.maskFileId ?? "",
      ].join("\u0001");
    })
    .join("\u0002");
}

/** 草稿内容指纹；正文、附件与图片编辑意图均参与比较，供 Hook 跳过重复写入。 */
export function createChatInputDraftSignature(
  text: string,
  attachments: readonly ChatInputDraftAttachment[],
  imageEditIntents: readonly ChatInputDraftImageEditIntent[] = [],
): string {
  const intentsSig = createChatInputDraftImageEditIntentsSignature(imageEditIntents);
  const base = `${text}\u0000${createChatInputDraftAttachmentSignature(attachments)}`;
  return intentsSig ? `${base}\u0000${intentsSig}` : base;
}

/** 读取浏览器会话存储；SSR、隐私模式或存储被禁用时返回 undefined。 */
function resolveStorage(): Storage | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    // 会话存储随标签页关闭释放，符合“临时缓存”的语义，也不会串到其他标签页。
    return window.sessionStorage ?? undefined;
  } catch {
    // 部分浏览器禁用存储时访问属性即抛错，此时按无缓存处理
    return undefined;
  }
}

/** 由会话标识生成存储键。 */
export function createChatInputDraftKey(conversationId: string): string {
  return `${CHAT_INPUT_DRAFT_STORAGE_PREFIX}${conversationId}`;
}

/**
 * 由宿主作用域生成新会话草稿键。
 *
 * 新会话还没有会话标识，同一个 origin 下可能有多个入口（主聊天、技能助手、Agent 预览），
 * 因此必须由宿主提供作用域，避免不同入口共用同一个槽位。
 */
export function createNewConversationDraftKey(scope: string): string {
  return `${CHAT_INPUT_DRAFT_STORAGE_PREFIX}new:${scope}`;
}

function isChatInputDraftKey(key: string): boolean {
  return key.startsWith(CHAT_INPUT_DRAFT_STORAGE_PREFIX);
}

/** 删除指定草稿。 */
export function removeChatInputDraft(key: string): void {
  const storage = resolveStorage();
  if (!storage) return;
  try {
    storage.removeItem(key);
  } catch {
    // 删除被拒绝时交由后续写入覆盖或超期淘汰
  }
}

/** 读取并校验单条记录，损坏或过期时顺手清理。 */
function readChatInputDraftRecord(
  key: string,
  now: number,
): ChatInputDraftRecord | undefined {
  const storage = resolveStorage();
  if (!storage) return undefined;
  let raw: string | null = null;
  try {
    raw = storage.getItem(key);
  } catch {
    // 读取被拒绝时按无草稿处理
    return undefined;
  }
  if (!raw) return undefined;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    removeChatInputDraft(key);
    return undefined;
  }

  const record = chatInputDraftRecordSchema.safeParse(parsed);
  if (
    !record.success ||
    now - record.data.updatedAt > CHAT_INPUT_DRAFT_TTL_MS
  ) {
    removeChatInputDraft(key);
    return undefined;
  }
  return record.data;
}

/** 去重并按上限截断附件引用；非法条目直接丢弃。 */
function normalizeDraftAttachments(
  attachments: readonly ChatInputDraftAttachment[],
): ChatInputDraftAttachment[] {
  const normalized: ChatInputDraftAttachment[] = [];
  const seen = new Set<number>();
  for (const attachment of attachments) {
    if (!Number.isInteger(attachment.fileId) || attachment.fileId < 0) continue;
    if (seen.has(attachment.fileId)) continue;
    seen.add(attachment.fileId);
    normalized.push(attachment);
    if (normalized.length >= CHAT_INPUT_DRAFT_MAX_ATTACHMENTS) break;
  }
  return normalized;
}

/** 去重并按上限截断图片编辑意图；非法条目直接丢弃。 */
function normalizeDraftImageEditIntents(
  intents: readonly ChatInputDraftImageEditIntent[],
): ChatInputDraftImageEditIntent[] {
  const normalized: ChatInputDraftImageEditIntent[] = [];
  const seen = new Set<string>();
  for (const intent of intents) {
    if (!intent.id || seen.has(intent.id)) continue;
    const hasPath = Boolean(intent.sourcePath?.trim());
    const hasFileId =
      typeof intent.sourceFileId === "number" &&
      Number.isInteger(intent.sourceFileId) &&
      intent.sourceFileId > 0;
    if (hasPath === hasFileId) continue;
    if (!Number.isInteger(intent.previewFileId) || intent.previewFileId <= 0) continue;
    seen.add(intent.id);
    normalized.push(intent);
    if (normalized.length >= CHAT_INPUT_DRAFT_MAX_IMAGE_EDIT_INTENTS) break;
  }
  return normalized;
}

/**
 * 读取草稿正文、附件引用、图片编辑意图与宿主扩展。
 *
 * 四者同时为空、记录损坏或已过期时返回 undefined。
 */
export function readChatInputDraftEntry(
  key: string,
  now = Date.now(),
): ChatInputDraftEntry | undefined {
  const record = readChatInputDraftRecord(key, now);
  if (!record) return undefined;
  const text = record.text.trim() ? record.text : "";
  const attachments = normalizeDraftAttachments(record.attachments);
  const imageEditIntents = normalizeDraftImageEditIntents(record.imageEditIntents);
  const extensions = record.extensions;
  if (
    !text &&
    attachments.length === 0 &&
    imageEditIntents.length === 0 &&
    Object.keys(extensions).length === 0
  ) {
    return undefined;
  }
  return { text, attachments, imageEditIntents, extensions };
}

/** 读取草稿文本；不存在、已损坏、已过期或只有空白字符时返回 undefined。 */
export function readChatInputDraft(
  key: string,
  now = Date.now(),
): string | undefined {
  const entry = readChatInputDraftEntry(key, now);
  if (!entry?.text) return undefined;
  return entry.text;
}

/** 读取草稿中的附件引用；没有正文时同样可以恢复。 */
export function readChatInputDraftAttachments(
  key: string,
  now = Date.now(),
): ChatInputDraftAttachment[] {
  return readChatInputDraftEntry(key, now)?.attachments ?? [];
}

/**
 * 写入草稿正文与附件引用。
 *
 * 正文与附件引用都为空时，若记录里还有宿主扩展则保留扩展，否则删除整条记录；
 * 正文超长时只丢弃正文，附件引用继续保留。
 */
export function writeChatInputDraft(
  key: string,
  text: string,
  attachments: readonly ChatInputDraftAttachment[] = [],
  now = Date.now(),
  imageEditIntents: readonly ChatInputDraftImageEditIntent[] = [],
): void {
  const normalizedText =
    text.length > CHAT_INPUT_DRAFT_MAX_LENGTH ? "" : text.trim() ? text : "";
  const normalizedAttachments = normalizeDraftAttachments(attachments);
  const normalizedIntents = normalizeDraftImageEditIntents(imageEditIntents);
  const storage = resolveStorage();
  if (!storage) return;
  // 正文、附件、图片编辑意图与宿主扩展共用一条记录：写输入内容时不能覆盖其他字段
  const extensions = readChatInputDraftRecord(key, now)?.extensions ?? {};
  if (
    !normalizedText &&
    normalizedAttachments.length === 0 &&
    normalizedIntents.length === 0 &&
    Object.keys(extensions).length === 0
  ) {
    removeChatInputDraft(key);
    return;
  }
  try {
    const record: ChatInputDraftRecord = {
      text: normalizedText,
      attachments: normalizedAttachments,
      imageEditIntents: normalizedIntents,
      extensions,
      updatedAt: now,
    };
    storage.setItem(key, JSON.stringify(record));
  } catch {
    // 配额超限或写入被拒绝时放弃本次缓存，输入内容仍保留在内存中
  }
}

/**
 * 读取宿主扩展。
 *
 * 扩展缺失或未通过宿主的 schema 校验时返回 undefined；校验失败会顺手删除该扩展，
 * 避免损坏数据反复参与校验。
 */
export function readChatInputDraftExtension<T>(
  key: string,
  extensionKey: string,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  now = Date.now(),
): T | undefined {
  const value = readChatInputDraftRecord(key, now)?.extensions[extensionKey];
  if (value === undefined) return undefined;
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    removeChatInputDraftExtension(key, extensionKey, now);
    return undefined;
  }
  return parsed.data;
}

/**
 * 写入宿主扩展，保留同一记录里的正文与附件引用。
 *
 * `value` 传 undefined 等价于删除该扩展；记录中再无其他内容时整条移除。
 */
export function writeChatInputDraftExtension(
  key: string,
  extensionKey: string,
  value: unknown,
  now = Date.now(),
): void {
  const storage = resolveStorage();
  if (!storage) return;
  const record = readChatInputDraftRecord(key, now);
  const text = record?.text ?? "";
  const attachments = record?.attachments ?? [];
  const imageEditIntents = record?.imageEditIntents ?? [];
  const extensions: Record<string, unknown> = { ...(record?.extensions ?? {}) };
  if (value === undefined) {
    delete extensions[extensionKey];
  } else {
    extensions[extensionKey] = value;
  }
  if (
    !text.trim() &&
    attachments.length === 0 &&
    imageEditIntents.length === 0 &&
    Object.keys(extensions).length === 0
  ) {
    removeChatInputDraft(key);
    return;
  }
  try {
    const next: ChatInputDraftRecord = {
      text,
      attachments,
      imageEditIntents,
      extensions,
      updatedAt: now,
    };
    storage.setItem(key, JSON.stringify(next));
  } catch {
    // 配额超限或写入被拒绝时放弃本次缓存，当前页面内仍保留选择
  }
}

/** 删除单个宿主扩展，保留正文与附件引用。 */
export function removeChatInputDraftExtension(
  key: string,
  extensionKey: string,
  now = Date.now(),
): void {
  writeChatInputDraftExtension(key, extensionKey, undefined, now);
}

/** 清理过期草稿；在会话切换时调用一次，避免长期累积。 */
export function pruneExpiredChatInputDrafts(now = Date.now()): void {
  const storage = resolveStorage();
  if (!storage) return;
  const keys = collectChatInputDraftKeys(storage);
  if (!keys) return;
  for (const key of keys) readChatInputDraftRecord(key, now);
}

/** 枚举全部草稿键；存储不可枚举时返回 undefined。 */
function collectChatInputDraftKeys(storage: Storage): string[] | undefined {
  const keys: string[] = [];
  try {
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key && isChatInputDraftKey(key)) keys.push(key);
    }
  } catch {
    // 无法枚举存储时跳过清理
    return undefined;
  }
  return keys;
}

/**
 * 清空当前标签页的全部输入草稿。
 *
 * 每条记录包含正文、附件与宿主扩展（例如 Portal 已绑定能力）；切换身份或退出登录时
 * 调用，避免把上一个账号未发送的内容带给下一个账号。
 */
export function clearChatInputDrafts(): void {
  const storage = resolveStorage();
  if (!storage) return;
  const keys = collectChatInputDraftKeys(storage);
  if (!keys) return;
  for (const key of keys) removeChatInputDraft(key);
}
