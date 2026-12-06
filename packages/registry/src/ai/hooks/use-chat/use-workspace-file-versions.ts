import { useCallback, useEffect } from "react";
import { z } from "zod";

import type { AgentsClient } from "@lingya-ai/agents-sdk/browser";
import {
  usePagedApiRequest,
  type PagedService,
} from "../../../api/hooks/use-paged-api-request";
import {
  nullableInstantSchema,
  pageRespMsgSchema,
} from "../../../api/schemas/common";

/** 工作区文件版本中的变更类型。 */
export enum WorkspaceFileChangeTypeEnum {
  CREATE = "CREATE",
  UPDATE = "UPDATE",
  DELETE = "DELETE",
  REACTIVATE = "REACTIVATE",
}

/**
 * 工作区文件历史版本（WorkspaceFileVersionOutput）
 *
 * 后端：`packages/ai/.../model/output/WorkspaceFileVersionOutput.kt`
 */
export const workspaceFileVersionSchema = z.object({
  /** 该版本文件 ID；删除版本为 null */
  fileId: z.number().int().positive().nullable(),
  /** 所属工作区版本 ID */
  workspaceVersionId: z.string(),
  /** 工作区全局提交序号，跨路径会跳号 */
  versionNumber: z.number().int().nullable(),
  /** 变更类型 */
  changeType: z.nativeEnum(WorkspaceFileChangeTypeEnum),
  /** 文件大小（字节）；删除版本为 null */
  size: z.number().nullable(),
  /** 文件名；删除版本为 null */
  fileName: z.string().nullable(),
  /** 由文件名推断的 MIME 类型 */
  mimeType: z.string().nullable(),
  /** 内容指纹：Base64 编码的 MD5 */
  contentMd5: z.string().nullable(),
  /** 内容 SHA-256（小写 hex） */
  contentSha256: z.string().nullable(),
  /** 版本提交时间 */
  committedTime: nullableInstantSchema,
  /** 来源消息 ID */
  sourceMessageId: z.string(),
  /** 来源会话 ID */
  sourceConversationId: z.string(),
  /** 最后修改该路径的工具调用 ID */
  lastToolCallId: z.string().nullable(),
});

export type WorkspaceFileVersion = z.infer<typeof workspaceFileVersionSchema>;

/** 历史版本查询额外参数。 */
export type WorkspaceFileVersionExtra = {
  path: string;
  includeDeleted: boolean;
};

export const workspaceFileVersionListInputSchema = z.object({
  /** 工作区内相对路径，必填 */
  path: z.string().min(1),
  /** 是否返回删除/重建事件，默认 true */
  includeDeleted: z.boolean().optional(),
  /** 页码（从 0 开始） */
  current: z.number().int().min(0).optional(),
  /** 每页大小 */
  size: z.number().int().min(1).optional(),
});

export type WorkspaceFileVersionListInput = z.infer<
  typeof workspaceFileVersionListInputSchema
>;

export type UseWorkspaceFileVersionsOptions = {
  httpClient: AgentsClient;
  conversationId?: string;
  /** 工作区相对路径；为空时不发起请求 */
  relativePath?: string;
  /** 是否包含删除/重建事件，默认 true */
  includeDeleted?: boolean;
};

/**
 * 分页查询指定工作区路径的历史版本。
 *
 * 调用 `GET /chat/conversations/{conversationId}/workspace/files/versions`；
 * 同一路径翻页时追加，路径变化时由调用方或本 Hook 重置分页。
 */
export function useWorkspaceFileVersions({
  httpClient,
  conversationId,
  relativePath,
  includeDeleted = true,
}: UseWorkspaceFileVersionsOptions) {
  const service: PagedService<WorkspaceFileVersion, WorkspaceFileVersionExtra> =
    useCallback(
      async (input, context) => {
        if (!conversationId) {
          return {
            records: [],
            page: {
              current: input.current ?? 0,
              size: input.size ?? 20,
              total: 0,
            },
          };
        }

        const response = pageRespMsgSchema(workspaceFileVersionSchema).parse(
          await httpClient.workspace.listWorkspaceFileVersions(conversationId, {
            path: input.path,
            includeDeleted: input.includeDeleted,
            current: input.current ?? undefined,
            size: input.size,
          }),
        );

        const canAppend =
          context.prev !== undefined &&
          context.prev.input?.path === input.path &&
          context.prev.input?.includeDeleted === input.includeDeleted &&
          input.current === (context.prev.input?.current ?? -1) + 1;

        if (!canAppend || !context.prev) return response;

        return {
          ...response,
          records: [...context.prev.records, ...response.records],
        };
      },
      [conversationId, httpClient],
    );

  const request = usePagedApiRequest<
    WorkspaceFileVersion,
    WorkspaceFileVersionExtra
  >(service, {
    defaultSize: 20,
    autoCorrectPage: false,
    initialExtra: {
      path: relativePath ?? "",
      includeDeleted,
    },
    ready: Boolean(conversationId && relativePath),
    refreshDeps: [httpClient, conversationId],
    hasMoreDetector: (accumulated, page, lastRecords, size) =>
      lastRecords.length >= size &&
      (page?.total === undefined || accumulated.length < page.total),
  });

  const { resetExtra, extra: currentExtra } = request;
  useEffect(() => {
    if (!conversationId || !relativePath) return;
    if (
      currentExtra.path === relativePath &&
      currentExtra.includeDeleted === includeDeleted
    ) {
      return;
    }
    resetExtra({ path: relativePath, includeDeleted });
  }, [
    conversationId,
    currentExtra.includeDeleted,
    currentExtra.path,
    includeDeleted,
    relativePath,
    resetExtra,
  ]);

  return request;
}
