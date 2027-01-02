"use client";

import { createContext, useContext, useMemo, useRef } from "react";
import type { CitationMetadata as SdkCitationMetadata } from "@lingya-ai/agents-sdk/browser";

import { splitCitationText } from "../../lib/citation-utils";
import {
  type AiChatEndEvent,
  AiChatEventTypeEnum,
  type KnowledgeCitation,
  type KnowledgeCitationDetail,
  KnowledgeCitationType,
  type KnowledgeCitationValidationStatusEnum,
  type KnowledgeEndCitationItem,
  TOOL_EXTENSION_CATEGORY,
} from "./schema";
import type { AssistantChatMessage } from "./types";

/**
 * 引用 key 格式："chunk:123"、"entity:456" 等
 */
export type CitationKey = `${Lowercase<KnowledgeCitationType>}:${number}`;

/**
 * 根据 KnowledgeCitationDetail 生成唯一 key
 */
function buildCitationKey(citation: KnowledgeCitationDetail): CitationKey {
  switch (citation.type) {
    case "CHUNK":
      return `chunk:${citation.chunkId}`;
    case "ENTITY":
      return `entity:${citation.entityId}`;
    case "COMMUNITY":
      return `community:${citation.communityId}`;
    case "CLAIM":
      return `claim:${citation.claimId}`;
  }
}

/**
 * 将终态白名单引用项转换为标准 CitationKey。
 */
export function endCitationToKey(
  item: KnowledgeEndCitationItem,
): CitationKey | null {
  const normalizedType = item.type.toUpperCase();
  if (
    !Object.values(KnowledgeCitationType).includes(
      normalizedType as KnowledgeCitationType,
    )
  ) {
    return null;
  }
  return `${normalizedType.toLowerCase()}:${item.referenceId}` as CitationKey;
}

/**
 * 将引用 key 转换为元数据接口所需的引用参数。
 */
export function citationKeyToReference(key: CitationKey): KnowledgeCitation {
  const [type, referenceId] = key.split(":");
  return { citationType: type!.toUpperCase(), referenceId: Number(referenceId) };
}

/** 引用元数据；在 SDK 公开结构上补充墓碑与溯源扩展字段。 */
export type CitationMetadata = SdkCitationMetadata & {
  /** 来源知识库已软删除，只能展示不可用占位。 */
  sourceDeleted?: boolean;
  /** 是否为历史重构归档墓碑引用 */
  tombstone?: boolean;
  /** 引用目标是否已被删除 */
  deleted?: boolean;
  /** 文档名（CHUNK 扩展） */
  documentName?: string | null;
  /** 章节路径面包屑（CHUNK 扩展） */
  headingPath?: string | null;
  /** 多跳搜索命中跳数（可选） */
  hop?: number | null;
  /** 多跳搜索触发桥接词（可选） */
  triggerTerm?: string | null;
};

export interface CitationContextType {
  /** "chunk:123" → KnowledgeCitationDetail */
  citationMap: Map<CitationKey, KnowledgeCitationDetail>;
  /** 引用在当前助手回复中的稳定展示编号 */
  citationNumberMap: Map<CitationKey, number>;
  /**
   * 回合终态权威引用白名单（方案 A）。
   *
   * - 非 null（含空集合）：后端已下发权威白名单，仅白名单内的引用可渲染角标；
   * - null：流式阶段或未下发白名单的历史消息，按阶段回退。
   */
  authoritativeKeys?: ReadonlySet<CitationKey> | null;
  /** 当前助手回复是否仍处于流式输出阶段 */
  isStreaming?: boolean;
  /** 回合终态引用白名单校验状态 */
  citationValidationStatus?: KnowledgeCitationValidationStatusEnum | string | null;
  /** 本轮过滤的非法/幻觉引用数 */
  invalidCitationCount?: number | null;
  /** 打开当前助手回复的引用列表，并标记本处引用 */
  openCitationSheet: (keys: CitationKey[]) => void;
  /** 从后端批量获取引用元数据（由使用方注入实现） */
  fetchMetadata: (
    references: KnowledgeCitation[],
  ) => Promise<CitationMetadata[]>;
}

/**
 * 知识库引用数据 Context
 *
 * 提供引用数据的增量累积与方案 A 终态白名单状态，
 * 供 CitationMessageResponse、KnowledgeCitationBadge 和 KnowledgeCitationSheet 使用。
 *
 * @author 思追(shaco)
 */
export const CitationContext = createContext<CitationContextType>({
  citationMap: new Map(),
  citationNumberMap: new Map(),
  authoritativeKeys: null,
  isStreaming: false,
  citationValidationStatus: null,
  invalidCitationCount: null,
  openCitationSheet: () => undefined,
  fetchMetadata: async () => [],
});

export function useCitationContext(): CitationContextType {
  return useContext(CitationContext);
}

export interface UseCitationDataOptions {
  /** 当前助手回复是否仍在流式输出中 */
  isStreaming?: boolean;
}

/**
 * 从助手事件数组中提取引用数据与方案 A 终态权威白名单。
 *
 * - 工具步元数据用 useRef 增量累积；
 * - 回合结束且 `End.knowledgeCitations != null` 时，以该白名单作为唯一权威集合；
 * - 流式阶段仅对工具步已确认的引用编号，避免将未确认或幻觉引用渲染为 `[?]`；
 * - 历史消息 `knowledgeCitations == null` 时向后兼容既有行为。
 *
 * @param assistant - 助手消息事件列表
 * @param fetchMetadata - 从后端获取引用元数据的回调
 * @param openCitationSheet - 打开引用列表的回调
 * @param options - 流式状态选项
 * @returns CitationContextType
 */
export function useCitationData(
  assistant: AssistantChatMessage[],
  fetchMetadata: CitationContextType["fetchMetadata"],
  openCitationSheet: CitationContextType["openCitationSheet"],
  options?: UseCitationDataOptions,
): CitationContextType {
  const citationMapRef = useRef<Map<CitationKey, KnowledgeCitationDetail>>(
    new Map(),
  );
  const citationMapVersionRef = useRef(0);
  const lastProcessedIndexRef = useRef(0);

  // 若事件数组被重置（如切换会话/消息），同步重置增量游标避免脏数据残留。
  if (assistant.length < lastProcessedIndexRef.current) {
    citationMapRef.current = new Map();
    citationMapVersionRef.current += 1;
    lastProcessedIndexRef.current = 0;
  }

  for (let i = lastProcessedIndexRef.current; i < assistant.length; i++) {
    const event = assistant[i];
    if (
      event &&
      !("rawJson" in event) &&
      event.type === AiChatEventTypeEnum.ToolExecution
    ) {
      const extension = event.extension;
      if (
        extension != null &&
        !("rawJson" in extension) &&
        extension.category === TOOL_EXTENSION_CATEGORY.KNOWLEDGE_CITATION
      ) {
        for (const citation of extension.content) {
          const detail = citation as KnowledgeCitationDetail;
          const key = buildCitationKey(detail);
          if (!citationMapRef.current.has(key)) {
            citationMapRef.current = new Map(citationMapRef.current);
            citationMapRef.current.set(key, detail);
            citationMapVersionRef.current += 1;
          }
        }
      }
    }
  }
  lastProcessedIndexRef.current = assistant.length;
  const citationMap = citationMapRef.current;
  const citationMapVersion = citationMapVersionRef.current;

  let endEvent: AiChatEndEvent | undefined;
  for (let i = assistant.length - 1; i >= 0; i -= 1) {
    const candidate = assistant[i];
    if (
      candidate &&
      !("rawJson" in candidate) &&
      candidate.type === AiChatEventTypeEnum.End
    ) {
      endEvent = candidate;
      break;
    }
  }

  const authoritativeKeys = useMemo<Set<CitationKey> | null>(() => {
    if (!endEvent || endEvent.knowledgeCitations == null) return null;
    const keys = new Set<CitationKey>();
    for (const item of endEvent.knowledgeCitations) {
      const key = endCitationToKey(item);
      if (key != null) {
        keys.add(key);
      }
    }
    return keys;
  }, [endEvent]);

  const isStreaming = Boolean(options?.isStreaming && !endEvent);

  // 仅拼接 Message 正文作为缓存签名，使纯 Think 思考增量与工具状态流式期完全跳过 splitCitationText。
  let combinedMessageText = "";
  for (const event of assistant) {
    if ("rawJson" in event || event.type !== AiChatEventTypeEnum.Message) {
      continue;
    }
    combinedMessageText +=
      combinedMessageText.length > 0 ? `\n${event.message}` : event.message;
  }

  const citationNumberMap = useMemo<Map<CitationKey, number>>(() => {
    const numberMap = new Map<CitationKey, number>();
    if (!combinedMessageText) return numberMap;

    for (const part of splitCitationText(combinedMessageText)) {
      if (part.kind !== "citation") {
        continue;
      }

      for (const key of part.keys as CitationKey[]) {
        if (authoritativeKeys !== null) {
          if (!authoritativeKeys.has(key)) {
            continue;
          }
        } else if (isStreaming) {
          if (!citationMap.has(key)) {
            continue;
          }
        }

        if (!numberMap.has(key)) {
          numberMap.set(key, numberMap.size + 1);
        }
      }
    }
    return numberMap;
    // citationMapVersion 追踪 citationMap 增量演进，确保新工具引用到达时重算编号
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authoritativeKeys, citationMap, citationMapVersion, combinedMessageText, isStreaming]);

  const citationValidationStatus = endEvent?.citationValidationStatus ?? null;
  const invalidCitationCount = endEvent?.invalidCitationCount ?? null;

  return useMemo(
    () => ({
      citationMap,
      citationNumberMap,
      authoritativeKeys,
      isStreaming,
      citationValidationStatus,
      invalidCitationCount,
      openCitationSheet,
      fetchMetadata,
    }),
    [
      authoritativeKeys,
      citationMap,
      citationNumberMap,
      citationValidationStatus,
      fetchMetadata,
      invalidCitationCount,
      isStreaming,
      openCitationSheet,
    ],
  );
}
