import { z } from "zod";

import type { AgentsClient } from "@lingya-ai/agents-sdk/browser";
import { instantSchema, respMsgSchema } from "../../../api/schemas/common";

/**
 * 单条用户消息引用的会话。
 *
 * `title` 由服务端权威填充；越权、不存在或自引用的目标只返回 `id`，
 * 因此缺失标题属于正常态，展示时回退到 `id`。
 */
export const conversationReferenceSchema = z.object({
  id: z.string(),
  title: z.string().optional().nullable(),
});

export type ConversationReference = z.infer<typeof conversationReferenceSchema>;

/** 后端单条消息最多保留的引用数量，超出部分会被服务端截断。 */
export const MAX_CONVERSATION_REFERENCES = 5;

/** 候选接口默认返回条数。 */
export const DEFAULT_CONVERSATION_REFERENCE_CANDIDATE_LIMIT = 20;

/** 候选接口允许的最大返回条数。 */
export const MAX_CONVERSATION_REFERENCE_CANDIDATE_LIMIT = 50;

/** 可引用会话候选；排序由服务端决定，前端不得重排。 */
export const conversationReferenceCandidateSchema = z.object({
  conversationId: z.string(),
  title: z.string(),
  messageCount: z.number().int(),
  lastUpdateTime: instantSchema,
});

export type ConversationReferenceCandidate = z.infer<
  typeof conversationReferenceCandidateSchema
>;

/** 候选查询入参；全部可选。 */
export const conversationReferenceCandidateInputSchema = z.object({
  currentConversationId: z.string().optional(),
  query: z.string().optional(),
  limit: z
    .number()
    .int()
    .min(1)
    .max(MAX_CONVERSATION_REFERENCE_CANDIDATE_LIMIT)
    .optional(),
});

export type ConversationReferenceCandidateInput = z.infer<
  typeof conversationReferenceCandidateInputSchema
>;

/**
 * 获取当前身份可见的可引用会话候选。
 *
 * `httpClient` 的 baseURL 必须已指向具体聊天父级（与 `POST /chat`、
 * `GET /chat/config` 同一层级），Portal 与 Studio 因此共用同一份实现。
 */
export async function fetchConversationReferenceCandidates(
  client: AgentsClient,
  input: ConversationReferenceCandidateInput = {},
) {
  const response = await client.conversations.listConversationReferenceCandidates(
    conversationReferenceCandidateInputSchema.parse(input),
  );
  return respMsgSchema(conversationReferenceCandidateSchema).parse(response);
}

/**
 * 归一化引用会话列表。
 *
 * 与后端 `buildUserMessage` 规则对齐：去除首尾空白、忽略空 ID、
 * 按首次出现去重、截断到 {@link MAX_CONVERSATION_REFERENCES} 个。
 */
export function normalizeConversationReferences(
  references: readonly ConversationReference[] | null | undefined,
): ConversationReference[] {
  const normalized: ConversationReference[] = [];
  const seenIds = new Set<string>();

  for (const reference of references ?? []) {
    const id = reference.id?.trim();
    if (!id || seenIds.has(id)) continue;

    seenIds.add(id);
    const title = reference.title?.trim();
    normalized.push(title ? { id, title } : { id });

    if (normalized.length >= MAX_CONVERSATION_REFERENCES) break;
  }

  return normalized;
}

/** 把候选会话转换为提交与回显共用的引用对象。 */
export function toConversationReference(
  candidate: ConversationReferenceCandidate,
): ConversationReference {
  const title = candidate.title?.trim();
  const id = candidate.conversationId;
  return title ? { id, title } : { id };
}

/** 引用在界面上的展示文案：标题优先，缺失时回退会话 ID。 */
export function getConversationReferenceLabel(
  reference: ConversationReference,
): string {
  const title = reference.title?.trim();
  return title || reference.id;
}

/**
 * 从未知来源（请求体、缓存等）还原引用列表。
 *
 * 结构非法时一律返回空数组：引用只影响提示与展示，不能阻断消息链路。
 */
export function readConversationReferences(
  value: unknown,
): ConversationReference[] {
  const parsed = conversationReferenceSchema.array().safeParse(value);
  return parsed.success ? normalizeConversationReferences(parsed.data) : [];
}
