"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { FieldValues, Path, PathValue, UseFormReturn } from "react-hook-form";
import type { ClientContextInput } from "@lingya-ai/agents-sdk/browser";
import type { ZodTypeAny } from "zod";
import {
  applyJsonPatch,
  getByJsonPointer,
  pointerToFieldPath,
  type JsonPatchOp,
} from "./json-patch";
import {
  ClientToolRegistry,
  type ClientToolExecutionMeta,
  type ClientToolHandlerResult,
  type RegisteredClientTool,
} from "./client-tool-registry";

const ClientToolRegistryContext = createContext<ClientToolRegistry | null>(null);

export interface ClientToolProviderProps {
  registry?: ClientToolRegistry;
  children: ReactNode;
}

/** 独立或嵌套提供页面级客户端工具注册表（`AgentProvider` 已内置挂载）。 */
export function ClientToolProvider({ registry, children }: ClientToolProviderProps) {
  const internalRegistry = useMemo(() => registry ?? new ClientToolRegistry(), [registry]);
  return (
    <ClientToolRegistryContext.Provider value={internalRegistry}>
      {children}
    </ClientToolRegistryContext.Provider>
  );
}

/** 读取当前作用域的客户端工具注册表；未在 Provider 内使用时抛出明确错误。 */
export function useClientToolRegistry(): ClientToolRegistry {
  const registry = useContext(ClientToolRegistryContext);
  if (!registry) {
    throw new Error("useClientToolRegistry 必须在 AgentProvider 或 ClientToolProvider 内使用");
  }
  return registry;
}

/** 读取可选客户端工具注册表。 */
export function useOptionalClientToolRegistry(): ClientToolRegistry | null {
  return useContext(ClientToolRegistryContext);
}

export interface UseAgentClientContextOptions {
  /** 可选上下文 ID，缺省时按组件实例生成稳定 ID。 */
  id?: string;
  /** 是否启用注册，默认 true。 */
  enabled?: boolean;
  /** 返回当前宿主状态快照的函数；发送消息和提交工具结果时实时调用。 */
  getContext: () => ClientContextInput | null;
}

/**
 * 向当前 `AgentProvider` 声明宿主状态快照（如表单值、页面筛选器或表格选中项）。
 *
 * `getContext` 通过 ref 保持最新，不会因为状态变化导致频繁反注册/重注册。
 */
export function useAgentClientContext({
  id,
  enabled = true,
  getContext,
}: UseAgentClientContextOptions): void {
  const registry = useClientToolRegistry();
  const autoId = useId();
  const contextId = id ?? `ctx-${autoId}`;
  const getterRef = useRef(getContext);
  getterRef.current = getContext;

  useEffect(() => {
    if (!enabled) return;
    return registry.registerContext({
      id: contextId,
      getContext: () => getterRef.current(),
    });
  }, [registry, contextId, enabled]);
}

export interface UseAgentClientToolOptions {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  readOnly?: boolean;
  timeoutSeconds?: number;
  enabled?: boolean;
  handler: RegisteredClientTool["handler"];
}

/**
 * 向当前 `AgentProvider` 注册一个页面级客户端工具，组件卸载时自动注销。
 */
export function useAgentClientTool({
  name,
  description,
  inputSchema,
  readOnly = false,
  timeoutSeconds = 60,
  enabled = true,
  handler,
}: UseAgentClientToolOptions): void {
  const registry = useClientToolRegistry();
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  const schemaKey = useMemo(() => JSON.stringify(inputSchema), [inputSchema]);

  useEffect(() => {
    if (!enabled) return;
    return registry.registerTool({
      name,
      description,
      inputSchema,
      readOnly,
      timeoutSeconds,
      handler: (args, meta) => handlerRef.current(args, meta),
    });
  }, [registry, name, description, schemaKey, readOnly, timeoutSeconds, enabled]);
}

export interface FormPatchHistoryEntry {
  id: string;
  revisionBefore: string;
  revisionAfter: string;
  appliedPaths: string[];
  previousSnapshot: Record<string, unknown>;
  reason?: string;
  timestamp: number;
}

export interface UseAgentFormBridgeOptions<TFieldValues extends FieldValues> {
  /** `react-hook-form` 实例。 */
  form: UseFormReturn<TFieldValues>;
  /** 表单名称/标识，用于上下文摘要和默认工具前缀。 */
  formName: string;
  /** 工具名前缀，默认 `form`（注册 `form_patch_fields` 与 `form_get_state`）。 */
  toolPrefix?: string;
  /** 表单语义说明，写入上下文摘要与工具描述，帮助模型准确理解业务含义。 */
  summary?: string;
  /** 可选字段级 JSON Schema 描述（写入 `form_patch_fields` 描述，便于模型了解枚举和类型）。 */
  fieldSchema?: Record<string, unknown>;
  /** 可选 Zod 校验 Schema，用于在应用 Patch 前校验整张表单并把精准字段错误回传给模型。 */
  zodSchema?: ZodTypeAny;
  /** 敏感字段黑名单（如 `password`、`secretToken`）：既不进入上下文快照，也禁止 AI 写入。 */
  excludeFields?: string[];
  /** 只读字段列表：对 AI 可见但禁止通过 `patch_fields` 修改。 */
  readOnlyFields?: string[];
  /** 可选可写字段白名单：设置后仅允许修改列表内的字段。 */
  allowedFields?: string[];
  /** 是否启用注册，默认 true。 */
  enabled?: boolean;
  /** 写入前确认回调；返回 false 时向后端提交 REJECTED。 */
  confirmBeforeApply?: (preview: {
    ops: JsonPatchOp[];
    reason?: string;
    meta: ClientToolExecutionMeta;
  }) => Promise<boolean> | boolean;
}

export interface UseAgentFormBridgeResult {
  /** 当前表单单调递增修订号（如 `rev-1`）。 */
  revision: string;
  /** 最近被 AI 修改过的字段点路径集合（用于表单高亮提示）。 */
  aiModifiedFields: string[];
  /** 清除 AI 修改高亮标记。 */
  clearAiHighlights: () => void;
  /** 是否存在可撤销的 AI 填表记录。 */
  canUndo: boolean;
  /** 一键撤销最近一次 AI 填表操作。 */
  undoLastAiPatch: () => void;
  /** AI 填表历史栈（最新在末尾）。 */
  history: FormPatchHistoryEntry[];
}

function parseRevisionNumber(rev: string | undefined): number {
  if (!rev) return 0;
  const match = /^rev-(\d+)$/.exec(rev.trim());
  return match ? Number(match[1]) : 0;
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

function matchesFieldRule(fieldPath: string, rule: string): boolean {
  return fieldPath === rule || fieldPath.startsWith(`${rule}.`);
}

function omitExcludedFields(
  values: Record<string, unknown>,
  excludeFields: readonly string[],
  prefix = "",
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(values)) {
    const fieldPath = prefix ? `${prefix}.${key}` : key;
    if (excludeFields.some((rule) => matchesFieldRule(fieldPath, rule))) {
      continue;
    }
    if (val !== null && typeof val === "object" && !Array.isArray(val) && !(val instanceof Date)) {
      result[key] = omitExcludedFields(val as Record<string, unknown>, excludeFields, fieldPath);
    } else {
      result[key] = val;
    }
  }
  return result;
}

/**
 * 面向 `react-hook-form` 的开箱即用对话式填表桥接 Hook。
 *
 * 自动完成：
 * 1. 注册 `clientContext`（脱敏表单值 + 修订号 + 校验错误 + 只读字段声明）
 * 2. 注册 `${toolPrefix}_patch_fields`（RFC 6902 增量修改 + 并发冲突保护 + Zod/RHF 校验回传）
 * 3. 注册 `${toolPrefix}_get_state`（只读快照，计划模式亦可安全使用）
 * 4. 暴露 AI 修改高亮字段集合与一键撤销栈
 */
export function useAgentFormBridge<TFieldValues extends FieldValues>({
  form,
  formName,
  toolPrefix = "form",
  summary,
  fieldSchema,
  zodSchema,
  excludeFields = [],
  readOnlyFields = [],
  allowedFields,
  enabled = true,
  confirmBeforeApply,
}: UseAgentFormBridgeOptions<TFieldValues>): UseAgentFormBridgeResult {
  const revisionNumRef = useRef(1);
  const [revision, setRevision] = useState("rev-1");
  const isApplyingAiPatchRef = useRef(false);
  const userTouchedAtRevRef = useRef<Map<string, number>>(new Map());
  const [aiModifiedFields, setAiModifiedFields] = useState<string[]>([]);
  const [history, setHistory] = useState<FormPatchHistoryEntry[]>([]);

  const excludeKey = excludeFields.join(",");
  const readOnlyKey = readOnlyFields.join(",");
  const allowedKey = allowedFields?.join(",") ?? "";

  const bumpRevision = useCallback(() => {
    revisionNumRef.current += 1;
    const next = `rev-${revisionNumRef.current}`;
    setRevision(next);
    return next;
  }, []);

  // 监听用户在表单中的人工编辑，递增修订号并记录最后人工修改版本以防止 AI 覆盖
  useEffect(() => {
    const subscription = form.watch((_values, info) => {
      if (isApplyingAiPatchRef.current) return;
      if (info.name) {
        const nextNum = revisionNumRef.current + 1;
        revisionNumRef.current = nextNum;
        setRevision(`rev-${nextNum}`);
        userTouchedAtRevRef.current.set(info.name, nextNum);
      }
    });
    return () => subscription.unsubscribe();
  }, [form]);

  const buildSanitizedContext = useCallback((): ClientContextInput => {
    const rawValues = form.getValues() as Record<string, unknown>;
    const sanitizedValues = omitExcludedFields(rawValues, excludeFields);
    const errors = flattenFormErrors(form.formState.errors as Record<string, unknown>);
    const dirtyFields = Object.keys(form.formState.dirtyFields ?? {});
    return {
      type: "form",
      revision: `rev-${revisionNumRef.current}`,
      summary: summary ?? `表单「${formName}」当前草稿状态`,
      state: {
        formName,
        values: sanitizedValues,
        errors,
        dirtyFields,
        ...(readOnlyFields.length > 0 ? { readOnlyFields } : {}),
        ...(fieldSchema ? { fieldSchema } : {}),
      },
    };
  }, [form, formName, summary, fieldSchema, excludeKey, readOnlyKey]);

  useAgentClientContext({
    id: `form:${formName}`,
    enabled,
    getContext: buildSanitizedContext,
  });

  const patchInputSchema = useMemo(
    () => ({
      type: "object",
      required: ["baseRevision", "ops"],
      properties: {
        baseRevision: {
          type: "string",
          description: "基于当前上下文中的 revision 修订号，用于防止覆盖用户刚刚手动修改的字段。",
        },
        reason: {
          type: "string",
          description: "本次修改的简短业务说明，供前端展示或审批确认。",
        },
        ops: {
          type: "array",
          minItems: 1,
          items: {
            type: "object",
            required: ["op", "path"],
            properties: {
              op: { type: "string", enum: ["add", "replace", "remove"] },
              path: {
                type: "string",
                description: "RFC 6901 JSON Pointer 路径，例如 /amount 或 /items/0/price",
              },
              value: { description: "add 或 replace 时的目标值" },
            },
          },
        },
      },
    }),
    [],
  );

  const patchHandler = useCallback(
    async (
      args: Record<string, unknown>,
      meta: ClientToolExecutionMeta,
    ): Promise<ClientToolHandlerResult> => {
      const baseRevision = typeof args.baseRevision === "string" ? args.baseRevision : undefined;
      const reason = typeof args.reason === "string" ? args.reason : undefined;
      const rawOps = Array.isArray(args.ops) ? (args.ops as JsonPatchOp[]) : null;
      if (!rawOps || rawOps.length === 0) {
        return {
          status: "ERROR",
          errorMessage: "参数 ops 必须是非空 JSON Patch 操作数组",
          updatedContext: buildSanitizedContext(),
        };
      }

      // 1. 字段白名单 / 黑名单 / 只读守卫
      const forbiddenFields: string[] = [];
      const targetFieldPaths: string[] = [];
      for (const op of rawOps) {
        let fieldPath: string;
        try {
          fieldPath = pointerToFieldPath(op.path);
        } catch {
          return {
            status: "ERROR",
            errorMessage: `非法 JSON Pointer 路径: ${String(op.path)}`,
            updatedContext: buildSanitizedContext(),
          };
        }
        targetFieldPaths.push(fieldPath);
        if (
          excludeFields.some((rule) => matchesFieldRule(fieldPath, rule)) ||
          readOnlyFields.some((rule) => matchesFieldRule(fieldPath, rule)) ||
          (allowedFields && !allowedFields.some((rule) => matchesFieldRule(fieldPath, rule)))
        ) {
          forbiddenFields.push(fieldPath);
        }
      }
      if (forbiddenFields.length > 0) {
        return {
          status: "ERROR",
          errorMessage: `包含禁止修改的只读或受保护字段: ${forbiddenFields.join(", ")}`,
          output: { forbiddenFields, currentRevision: `rev-${revisionNumRef.current}` },
          updatedContext: buildSanitizedContext(),
        };
      }

      // 2. 乐观并发冲突检测：若用户在 baseRevision 之后手动编辑过目标字段，拒绝覆盖并返回最新上下文
      const baseRevNum = parseRevisionNumber(baseRevision);
      const conflictFields = targetFieldPaths.filter((fieldPath) => {
        for (const [touchedField, touchedRev] of userTouchedAtRevRef.current.entries()) {
          if (
            touchedRev > baseRevNum &&
            (matchesFieldRule(fieldPath, touchedField) || matchesFieldRule(touchedField, fieldPath))
          ) {
            return true;
          }
        }
        return false;
      });
      if (conflictFields.length > 0) {
        return {
          status: "ERROR",
          errorMessage: `用户在最新修订中已手动修改字段（${conflictFields.join(", ")}），请基于最新表单快照重新确认后再提交`,
          output: {
            conflictFields,
            currentRevision: `rev-${revisionNumRef.current}`,
          },
          updatedContext: buildSanitizedContext(),
        };
      }

      // 3. 可选前端审批确认
      if (confirmBeforeApply) {
        const confirmed = await confirmBeforeApply({ ops: rawOps, reason, meta });
        if (!confirmed) {
          return {
            status: "REJECTED",
            errorMessage: "用户取消了本次表单填写操作",
            output: { rejected: true, currentRevision: `rev-${revisionNumRef.current}` },
            updatedContext: buildSanitizedContext(),
          };
        }
      }

      // 4. 在副本上预演 JSON Patch 与 Zod 校验
      const previousSnapshot = form.getValues() as Record<string, unknown>;
      const patchResult = applyJsonPatch(previousSnapshot, rawOps);
      if (!patchResult.ok) {
        return {
          status: "ERROR",
          errorMessage: patchResult.errors.map((e) => `${e.path}: ${e.message}`).join("；"),
          output: {
            patchErrors: patchResult.errors,
            currentRevision: `rev-${revisionNumRef.current}`,
          },
          updatedContext: buildSanitizedContext(),
        };
      }

      if (zodSchema) {
        const parsed = zodSchema.safeParse(patchResult.nextState);
        if (!parsed.success) {
          const validationErrors = parsed.error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          }));
          return {
            status: "ERROR",
            errorMessage: validationErrors.map((e) => `${e.path || "form"}: ${e.message}`).join("；"),
            output: {
              validationErrors,
              currentRevision: `rev-${revisionNumRef.current}`,
            },
            updatedContext: buildSanitizedContext(),
          };
        }
      }

      // 5. 正式写入 react-hook-form（屏蔽 watch 人工编辑标记），并触发 RHF 字段校验
      const revisionBefore = `rev-${revisionNumRef.current}`;
      isApplyingAiPatchRef.current = true;
      try {
        for (const op of rawOps) {
          const fieldPath = pointerToFieldPath(op.path) as Path<TFieldValues>;
          const nextValue =
            op.op === "remove" ? undefined : getByJsonPointer(patchResult.nextState, op.path);
          form.setValue(fieldPath, nextValue as PathValue<TFieldValues, Path<TFieldValues>>, {
            shouldDirty: true,
            shouldTouch: false,
            shouldValidate: true,
          });
        }
      } finally {
        isApplyingAiPatchRef.current = false;
      }

      const revisionAfter = bumpRevision();
      setAiModifiedFields((prev) => Array.from(new Set([...prev, ...targetFieldPaths])));
      setHistory((prev) => [
        ...prev,
        {
          id: meta.callId,
          revisionBefore,
          revisionAfter,
          appliedPaths: patchResult.appliedPaths,
          previousSnapshot: JSON.parse(JSON.stringify(previousSnapshot)) as Record<string, unknown>,
          reason,
          timestamp: Date.now(),
        },
      ]);

      const updatedContext = buildSanitizedContext();
      return {
        status: "SUCCESS",
        output: {
          applied: patchResult.appliedPaths,
          currentRevision: revisionAfter,
        },
        updatedContext,
      };
    },
    [form, zodSchema, confirmBeforeApply, buildSanitizedContext, bumpRevision, excludeKey, readOnlyKey, allowedKey],
  );

  useAgentClientTool({
    name: `${toolPrefix}_patch_fields`,
    description: `以 RFC 6902 JSON Patch 增量修改表单「${formName}」字段。每次修改必须携带当前上下文中的 baseRevision；若返回 validationErrors 或 conflictFields，请根据最新状态自行纠偏。`,
    inputSchema: patchInputSchema,
    readOnly: false,
    enabled,
    handler: patchHandler,
  });

  const getStateSchema = useMemo(
    () => ({
      type: "object",
      properties: {},
    }),
    [],
  );

  useAgentClientTool({
    name: `${toolPrefix}_get_state`,
    description: `只读获取表单「${formName}」当前的字段值、校验错误和最新修订号（revision）。`,
    inputSchema: getStateSchema,
    readOnly: true,
    enabled,
    handler: () => {
      const ctx = buildSanitizedContext();
      return {
        status: "SUCCESS",
        output: {
          revision: ctx.revision,
          ...(ctx.state ?? {}),
        },
        updatedContext: ctx,
      };
    },
  });

  const clearAiHighlights = useCallback(() => {
    setAiModifiedFields([]);
  }, []);

  const undoLastAiPatch = useCallback(() => {
    setHistory((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1]!;
      isApplyingAiPatchRef.current = true;
      try {
        form.reset(last.previousSnapshot as TFieldValues, {
          keepErrors: false,
        });
      } finally {
        isApplyingAiPatchRef.current = false;
      }
      bumpRevision();
      setAiModifiedFields([]);
      return prev.slice(0, -1);
    });
  }, [form, bumpRevision]);

  return {
    revision,
    aiModifiedFields,
    clearAiHighlights,
    canUndo: history.length > 0,
    undoLastAiPatch,
    history,
  };
}
