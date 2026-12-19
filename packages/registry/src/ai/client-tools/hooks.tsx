"use client";

import { useCallback, useRef } from "react";
import type {
  FieldValues,
  Path,
  PathValue,
  UseFormReturn,
} from "react-hook-form";
import type { ZodTypeAny } from "zod";

import type { CollectionFieldConfig } from "./collection-ops";
import {
  ClientToolProvider,
  useAgentClientContext,
  useAgentClientTool,
  useAgentStateBridge,
  useClientToolRegistry,
  useOptionalClientToolRegistry,
  type ClientToolProviderProps,
  type StatePatchConfirmPreview,
  type UseAgentClientContextOptions,
  type UseAgentClientToolOptions,
} from "./state-bridge";
import { flattenDirtyFields, getByFieldPath } from "./state-patch";
import type { ToolAuthorizationResult } from "./types";
import type { UndoStepRecord, UndoStepResult } from "./undo-stack";

export {
  ClientToolProvider,
  useAgentClientContext,
  useAgentClientTool,
  useClientToolRegistry,
  useOptionalClientToolRegistry,
  type ClientToolProviderProps,
  type StatePatchConfirmPreview,
  type UseAgentClientContextOptions,
  type UseAgentClientToolOptions,
};

/** 表单撤销历史项类型（兼容历史导出并包含 `changes`）。 */
export type FormPatchHistoryEntry = UndoStepRecord;

export interface UseAgentFormBridgeOptions<TFieldValues extends FieldValues> {
  /** `react-hook-form` 实例。 */
  form: UseFormReturn<TFieldValues>;
  /** 表单名称/标识，用于上下文摘要。 */
  formName: string;
  /** 工具名前缀，默认 `"ui_form"`（注册 `ui_form_get_state` 与 `ui_form_patch_fields`；需兼容旧约定可显式传 `"form"`）。 */
  toolPrefix?: string;
  /** 表单语义说明，写入上下文摘要与工具描述，帮助模型准确理解业务含义。 */
  summary?: string;
  /** 可选字段级 JSON Schema 描述（若含 `properties`，挂入 `fields.properties` 辅助模型准确传参）。 */
  fieldSchema?: Record<string, unknown>;
  /** 可选大集合字段配置（支持单点 `collectionOps`、超限摘要投影与 `get_state` 内存态分页搜索）。 */
  collectionFields?: Record<string, CollectionFieldConfig>;
  /** 可选 Zod 校验 Schema，用于在应用 Patch 前校验整张表单并把精准字段错误回传给模型。 */
  zodSchema?: ZodTypeAny;
  /** 仅校验本次补丁涉及的字段及集合变更索引，不因无关未填草稿字段阻断写入（默认 `false`）。 */
  validatePatchedFieldsOnly?: boolean;
  /** 敏感字段黑名单（如 `password`、`secretToken`）：既不进入上下文快照，也禁止 AI 写入。 */
  excludeFields?: string[];
  /** 只读字段列表：对 AI 可见但禁止修改。 */
  readOnlyFields?: string[];
  /** 可选可写字段白名单：设置后仅允许修改列表内的字段。 */
  allowedFields?: string[];
  /** 上下文快照中单条字符串最大内联字符数（默认 320）。 */
  maxContextStringLength?: number;
  /** 上下文快照中按路径折叠正文的规则列表（支持 `*` 通配，如 `systemPromptConfig.sections.*.content`）。 */
  contextOmitContentPaths?: string[];
  /** `mergeMode: "replace"` 时的重置基线（缺省自动取 `form.formState.defaultValues`）。 */
  initialState?: Partial<TFieldValues>;
  /** 是否启用注册，默认 true。 */
  enabled?: boolean;
  /** 只读模式：为 `true` 时仅注册 `${toolPrefix}_get_state`，严禁注册写工具。 */
  readOnly?: boolean;
  /** 写权限判定回调（缺写权时不注册写工具并在调度前拦截 TOCTOU）。 */
  authorize?: () => ToolAuthorizationResult;
  /** 读权限判定回调（控制 `${toolPrefix}_get_state` 暴露与执行）。 */
  authorizeRead?: () => ToolAuthorizationResult;
  /** 写权限判定回调（显式名称，优先级高于 `authorize`）。 */
  authorizeWrite?: () => ToolAuthorizationResult;
  /** 写入前确认回调；返回 false 时向后端提交 REJECTED。 */
  confirmBeforeApply?: (
    preview: StatePatchConfirmPreview,
  ) => Promise<boolean> | boolean;
}

export interface UseAgentFormBridgeResult<
  TFieldValues extends FieldValues = FieldValues,
> {
  /** 当前表单单调递增修订号（如 `rev-1`）。 */
  revision: string;
  /** 最近被 AI 修改过的字段点路径集合（用于表单高亮提示）。 */
  aiModifiedFields: string[];
  /** 清除 AI 修改高亮标记。 */
  clearAiHighlights: () => void;
  /** 是否存在可撤销的 AI 填表记录。 */
  canUndo: boolean;
  /** 零参单步无损撤销最近一次 AI 填表操作（跳过用户二次手改字段，直接兼容 `onClick={bridge.undoLastAiPatch}`）。 */
  undoLastAiPatch: () => UndoStepResult<TFieldValues>;
  /** 强制覆盖式单步撤销。 */
  forceUndoLastAiPatch: () => UndoStepResult<TFieldValues>;
  /** AI 填表历史栈（最新在末尾）。 */
  history: FormPatchHistoryEntry[];
}

function flattenFormErrors(
  errors: Record<string, unknown>,
  prefix = "",
  out: Record<string, string> = {},
): Record<string, string> {
  for (const [key, value] of Object.entries(errors)) {
    if (!value || typeof value !== "object") continue;
    const fieldPath = prefix ? `${prefix}.${key}` : key;
    const record = value as Record<string, unknown>;
    if (typeof record.message === "string" && record.message) {
      out[fieldPath] = record.message;
    } else {
      flattenFormErrors(record, fieldPath, out);
    }
  }
  return out;
}

/**
 * L3 面向 `react-hook-form` 的薄适配 Hook（基于 L2 `useAgentStateBridge`）。
 *
 * - 默认注册 `ui_form_get_state` 与 `ui_form_patch_fields`（支持显式传 `toolPrefix: "form"` 兼容）
 * - 渲染期显式订阅 RHF `formState.dirtyFields` / `errors`，递归展平 `dirtyFieldNames`
 * - 逐字段与集合级精准 `form.setValue`，单步撤销绝不整表 `form.reset` 冲掉用户后续手改
 * - 读写分离强制边界：只读模式或无写权时不注册写工具
 */
export function useAgentFormBridge<TFieldValues extends FieldValues>({
  form,
  formName,
  toolPrefix = "ui_form",
  summary,
  fieldSchema,
  collectionFields,
  zodSchema,
  validatePatchedFieldsOnly = false,
  excludeFields = [],
  readOnlyFields = [],
  allowedFields,
  maxContextStringLength,
  contextOmitContentPaths,
  initialState,
  enabled = true,
  readOnly = false,
  authorize,
  authorizeRead,
  authorizeWrite,
  confirmBeforeApply,
}: UseAgentFormBridgeOptions<TFieldValues>): UseAgentFormBridgeResult<TFieldValues> {
  // 渲染期显式读取 RHF Proxy 属性，确保 react-hook-form v7 持续订阅脏字段与校验错误更新
  const { dirtyFields, errors, defaultValues } = form.formState;
  const dirtyFieldsRef = useRef(dirtyFields);
  dirtyFieldsRef.current = dirtyFields;
  const errorsRef = useRef(errors);
  errorsRef.current = errors;
  const defaultValuesRef = useRef(defaultValues);
  defaultValuesRef.current = defaultValues;

  const getState = useCallback(() => form.getValues() as TFieldValues, [form]);

  const subscribe = useCallback(
    (listener: () => void) => {
      const subscription = form.watch(() => {
        listener();
      });
      return () => subscription.unsubscribe();
    },
    [form],
  );

  const applyState = useCallback(
    (
      nextState: TFieldValues,
      meta: {
        changedPaths: string[];
        changes: UndoStepRecord["changes"];
        mergeMode: "merge" | "replace";
        isUndo: boolean;
      },
    ) => {
      const collectionSet = new Set(Object.keys(collectionFields ?? {}));
      const appliedCollections = new Set<string>();

      for (const change of meta.changes) {
        if (change.kind === "collection") {
          appliedCollections.add(change.fieldName);
          form.setValue(
            change.fieldName as Path<TFieldValues>,
            nextState[change.fieldName] as PathValue<
              TFieldValues,
              Path<TFieldValues>
            >,
            { shouldDirty: true, shouldTouch: false, shouldValidate: true },
          );
        }
      }

      for (const fieldPath of meta.changedPaths) {
        const rootField = fieldPath.split(".")[0] ?? fieldPath;
        if (appliedCollections.has(rootField)) continue;
        if (collectionSet.has(rootField)) {
          appliedCollections.add(rootField);
          form.setValue(
            rootField as Path<TFieldValues>,
            nextState[rootField] as PathValue<
              TFieldValues,
              Path<TFieldValues>
            >,
            { shouldDirty: true, shouldTouch: false, shouldValidate: true },
          );
          continue;
        }
        const found = getByFieldPath(nextState, fieldPath);
        form.setValue(
          fieldPath as Path<TFieldValues>,
          (found.exists ? found.value : undefined) as PathValue<
            TFieldValues,
            Path<TFieldValues>
          >,
          { shouldDirty: true, shouldTouch: false, shouldValidate: true },
        );
      }
    },
    [form, collectionFields],
  );

  const getDirtyFieldNames = useCallback(
    () =>
      flattenDirtyFields(
        (dirtyFieldsRef.current ?? {}) as Record<string, unknown>,
      ),
    [],
  );

  const getTopLevelDirtyFields = useCallback(
    () => Object.keys((dirtyFieldsRef.current ?? {}) as Record<string, unknown>),
    [],
  );

  const getErrors = useCallback(
    () =>
      flattenFormErrors((errorsRef.current ?? {}) as Record<string, unknown>),
    [],
  );

  const getInitialState = useCallback(
    () => (defaultValuesRef.current ?? {}) as Partial<TFieldValues>,
    [],
  );

  return useAgentStateBridge<TFieldValues>({
    stateName: formName,
    contextType: "form",
    toolPrefix,
    getState,
    applyState,
    subscribe,
    initialState,
    getInitialState,
    defaultMergeMode: "merge",
    summary: summary ?? `表单「${formName}」当前草稿状态`,
    fieldSchema,
    collectionFields,
    zodSchema,
    validatePatchedFieldsOnly,
    excludeFields,
    readOnlyFields,
    allowedFields,
    maxContextStringLength,
    contextOmitContentPaths,
    getDirtyFieldNames,
    getTopLevelDirtyFields,
    getErrors,
    enabled,
    readOnly,
    authorize,
    authorizeRead,
    authorizeWrite,
    confirmBeforeApply,
  });
}
