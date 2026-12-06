import { z } from "zod";

import { instantSchema } from "../../../api/schemas/common";

/** 工作区非文件制品类型。新增制品类型时在此扩展，并在对应预览组件中添加处理分支。 */
export enum WorkspaceNonFileArtifactKindEnum {
  HTML_PAGE = "HTML_PAGE",
}

/** HTML 源码由通用页面工具或图表编译器维护。 */
export enum HtmlPageAuthoringModeEnum {
  SOURCE = "SOURCE",
  DIAGRAM = "DIAGRAM",
}

export const workspaceNonFileArtifactKindSchema = z.nativeEnum(
  WorkspaceNonFileArtifactKindEnum,
);

export type WorkspaceNonFileArtifactKind = z.infer<
  typeof workspaceNonFileArtifactKindSchema
>;

/**
 * 面向前端的工作区非文件制品。
 *
 * 非文件制品不具有 relativePath，不能使用工作区文件预览接口读取；支持预览的类型由后端直接返回
 * 完整 previewUrl，前端仅将 HTTP(S) 协议替换为当前浏览器页面协议，不改写页面资源路径。
 */
export const workspaceNonFileArtifactSchema = z.object({
  /** 制品类型；SDK 类型为开放字符串，这里保持同一口径以便跨层传递。 */
  kind: z.string(),
  /** 统一登记表中的非文件制品 ID。 */
  artifactId: z.number().int(),
  /** 制品标题。 */
  title: z.string(),
  /** 制品说明。 */
  description: z.string(),
  /** 制品最后更新时间；与 SDK 保持一致统一为 Date。 */
  lastUpdateTime: instantSchema.transform((value) => new Date(value)),
  /** HTML 项目的独立 Origin 预览地址；未配置时为 null。 */
  previewUrl: z.string().url().nullable(),
  /** 旧消息缺省为通用页面，只有 DIAGRAM 才开放图表导出权限。 */
  htmlPageAuthoringMode: z.nativeEnum(HtmlPageAuthoringModeEnum).nullish(),
});

export type WorkspaceNonFileArtifact = z.infer<
  typeof workspaceNonFileArtifactSchema
>;
