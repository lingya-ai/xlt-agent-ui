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
import type { ZodTypeAny } from "zod";

import {
  applyJsonPatch,
  getByJsonPointer,
  pointerToFieldPath,
  type JsonPatchOp,
} from "../lib/json-patch";
import { ClientToolRegistry } from "./client-tool-registry";
import {
  applyCollectionOps,
  assertExclusiveCollectionInput,
  createCollectionOpsSchema,
  queryCollectionItems,
  type CollectionFieldConfig,
  type CollectionOp,
} from "./collection-ops";
import {
  applyMergePatch,
  collectLeafPaths,
  deepClone,
  diffStateChanges,
  getByFieldPath,
  guardPayloadBudget,
  isPlainObject,
  matchesFieldRule,
  omitExcludedFields,
  projectStateForContext,
  validateFieldPermissions,
  type FieldChangeRecord,
} from "./state-patch";
import {
  normalizeToolAuthorization,
  type ClientContextInput,
  type ClientToolExecutionMeta,
  type ClientToolHandlerResult,
  type RegisteredClientTool,
  type ToolAuthorizationResult,
} from "./types";
import { buildUiToolDescription, UI_TOOL_ERROR_CODES } from "./ui-contract";
import {
  applyUndoStep,
  type StateChangeRecord,
  type UndoStepRecord,
  type UndoStepResult,
} from "./undo-stack";

const ClientToolRegistryContext = createContext<ClientToolRegistry | null>(
  null,
);

export interface ClientToolProviderProps {
  registry?: ClientToolRegistry;
  children: ReactNode;
}

/** 独立或嵌套提供页面级客户端工具注册表（`AgentProvider` 已内置挂载）。 */
export function ClientToolProvider({
  registry,
  children,
}: ClientToolProviderProps) {
  const internalRegistry = useMemo(
    () => registry ?? new ClientToolRegistry(),
    [registry],
  );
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
    throw new Error(
      "useClientToolRegistry 必须在 AgentProvider 或 ClientToolProvider 内使用",
    );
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
 * 向当前 `ClientToolRegistry` 声明宿主状态快照（如表单值、页面筛选器或表格选中项）。
 *
 * `getContext` 通过 ref 保持最新，不会因为状态变化导致频繁反注册/重注册。
 */
export function useAgentClientContext({
  id,
  enabled = true,
  getContext,
}: UseAgentClientContextOptions): void {
  const registry = useOptionalClientToolRegistry();
  const autoId = useId();
  const contextId = id ?? `ctx-${autoId}`;
  const getterRef = useRef(getContext);
  getterRef.current = getContext;

  useEffect(() => {
    if (!enabled || !registry) return;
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
  /** 可选实时权限判定回调（组装请求与调度执行前均会复核）。 */
  authorize?: () => ToolAuthorizationResult;
  handler: RegisteredClientTool["handler"];
}

/**
 * 向当前 `ClientToolRegistry` 注册一个页面级客户端工具，组件卸载时自动注销。
 */
export function useAgentClientTool({
  name,
  description,
  inputSchema,
  readOnly = false,
  timeoutSeconds = 60,
  enabled = true,
  authorize,
  handler,
}: UseAgentClientToolOptions): void {
  const registry = useOptionalClientToolRegistry();
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  const authorizeRef = useRef(authorize);
  authorizeRef.current = authorize;
  const inputSchemaRef = useRef(inputSchema);
  inputSchemaRef.current = inputSchema;

  const hasAuthorize = authorize !== undefined;
  const schemaKey = useMemo(() => JSON.stringify(inputSchema), [inputSchema]);

  useEffect(() => {
    if (!enabled || !registry) return;
    return registry.registerTool({
      name,
      description,
      inputSchema: inputSchemaRef.current,
      readOnly,
      timeoutSeconds,
      ...(hasAuthorize
        ? {
            authorize: () =>
              authorizeRef.current ? authorizeRef.current() : false,
          }
        : {}),
      handler: (args, meta) => handlerRef.current(args, meta),
    });
  }, [
    registry,
    name,
    description,
    schemaKey,
    readOnly,
    timeoutSeconds,
    enabled,
    hasAuthorize,
  ]);
}

export interface StatePatchConfirmPreview {
  /** 兼容 RFC 6902：走 Merge Patch / collectionOps 时为空数组 `[]`。 */
  ops: JsonPatchOp[];
  fields?: Record<string, unknown>;
  unsetFields?: string[];
  collectionOps?: Record<string, CollectionOp[]>;
  mergeMode?: "merge" | "replace";
  reason?: string;
  meta: ClientToolExecutionMeta;
}

export interface UseAgentStateBridgeOptions<
  TState extends Record<string, unknown>,
> {
  /** 状态/表单/筛选器标识名称。 */
  stateName: string;
  /** 上下文类型标识，默认 `"state"`（表单适配器传入 `"form"`）。 */
  contextType?: string;
  /** 工具名前缀，默认 `"ui_state"`（注册 `${toolPrefix}_get_state` 与 `${toolPrefix}_patch_fields`）。 */
  toolPrefix?: string;
  /** 可选受控状态值（适用于 `useState` / 外部 props，变化时自动通过 `diffStateChanges` 追踪用户编辑）。 */
  state?: TState;
  /** 读取当前最新状态快照。 */
  getState: () => TState;
  /** 将校验通过的新状态写回宿主状态源。 */
  applyState: (
    nextState: TState,
    meta: {
      changedPaths: string[];
      changes: StateChangeRecord[];
      mergeMode: "merge" | "replace";
      reason?: string;
      isUndo: boolean;
    },
  ) => void;
  /** 可选外部状态订阅器（如 Zustand `store.subscribe` 或 RHF `form.watch`）。 */
  subscribe?: (listener: () => void) => () => void;
  /** `mergeMode: "replace"` 时的强类型重置基线。 */
  initialState?: Partial<TState>;
  /** 动态获取 `replace` 重置基线（优先级低于显式 `initialState`）。 */
  getInitialState?: () => Partial<TState>;
  /** 默认合并模式，默认 `"merge"`。 */
  defaultMergeMode?: "merge" | "replace";
  /** 状态业务说明，写入上下文摘要与工具描述。 */
  summary?: string;
  /** 可选字段级 JSON Schema 描述（若含 `properties`，将以全部可选形式挂入 `fields.properties`）。 */
  fieldSchema?: Record<string, unknown>;
  /** 可选大集合字段配置（启用 `collectionOps` 单点增删改、大列表摘要投影与内存态分页检索）。 */
  collectionFields?: Record<string, CollectionFieldConfig>;
  /** 可选 Zod 校验 Schema。 */
  zodSchema?: ZodTypeAny;
  /**
   * 仅校验本次补丁涉及字段（默认 `false` 保持向后兼容）：
   * - `true` 时，草稿中其他无关未填字段或数组内未被触及的历史半成品条目不阻断本次合法修改；
   * - `mergeMode === "replace"`、跨字段根路径错误（`issue.path.length === 0`）及集合级约束（`issue.path.length === 1`）仍始终拦截。
   */
  validatePatchedFieldsOnly?: boolean;
  /** 敏感字段黑名单：既不进入上下文/检索/候选，也禁止写入。 */
  excludeFields?: string[];
  /** 只读字段列表：对 AI 可见但禁止修改。 */
  readOnlyFields?: string[];
  /** 可选可写字段白名单。 */
  allowedFields?: string[];
  /** 上下文快照中单条字符串最大内联字符数（默认 320）；长文本可通过 `get_state` 精准按路径读取原文。 */
  maxContextStringLength?: number;
  /** 上下文快照中按路径折叠正文的规则列表（支持 `*` 通配，如 `systemPromptConfig.sections.*.content`）。 */
  contextOmitContentPaths?: string[];
  /** 可选外部脏字段路径读取器（递归展平路径）。 */
  getDirtyFieldNames?: () => string[];
  /** 可选顶层脏字段名读取器（向后兼容 `dirtyFields`）。 */
  getTopLevelDirtyFields?: () => string[];
  /** 可选校验错误读取器。 */
  getErrors?: () => Record<string, string>;
  /** 是否启用注册，默认 `true`。 */
  enabled?: boolean;
  /** 只读模式：为 `true` 时仅注册 `${toolPrefix}_get_state`，严禁注册写工具 `${toolPrefix}_patch_fields`。 */
  readOnly?: boolean;
  /** 写操作权限判定回调（便捷别名，等价于 `authorizeWrite`）；无权时不注册且拒绝执行写工具。 */
  authorize?: () => ToolAuthorizationResult;
  /** 读操作权限判定回调（控制 `${toolPrefix}_get_state` 暴露与执行）。 */
  authorizeRead?: () => ToolAuthorizationResult;
  /** 写操作权限判定回调（控制 `${toolPrefix}_patch_fields` 暴露与执行；缺写权时不注册写工具）。 */
  authorizeWrite?: () => ToolAuthorizationResult;
  /** 写入前确认回调；返回 `false` 时上报 `REJECTED`。 */
  confirmBeforeApply?: (
    preview: StatePatchConfirmPreview,
  ) => Promise<boolean> | boolean;
}

export interface UseAgentStateBridgeResult<
  TState extends Record<string, unknown>,
> {
  /** 当前状态单调递增修订号（如 `rev-1`）。 */
  revision: string;
  /** 最近被 AI 修改过的字段点路径集合。 */
  aiModifiedFields: string[];
  /** 清除 AI 修改高亮标记。 */
  clearAiHighlights: () => void;
  /** 是否存在可撤销的 AI 修改记录。 */
  canUndo: boolean;
  /** 零参单步无损撤销最近一次 AI 修改（直接兼容 React `onClick={bridge.undoLastAiPatch}`）。 */
  undoLastAiPatch: () => UndoStepResult<TState>;
  /** 强制覆盖式单步撤销（忽略用户二次编辑保护）。 */
  forceUndoLastAiPatch: () => UndoStepResult<TState>;
  /** AI 修改历史栈（最新在末尾）。 */
  history: UndoStepRecord[];
}

function parseRevisionNumber(
  rev: string | undefined,
  contextId?: string,
): number {
  if (!rev) return 0;
  const trimmed = rev.trim();
  const direct = /^rev-(\d+)$/.exec(trimmed);
  if (direct) return Number(direct[1]);
  if (contextId) {
    for (const part of trimmed.split("|")) {
      if (part.startsWith(`${contextId}:`)) {
        const sub = /^rev-(\d+)$/.exec(part.slice(contextId.length + 1).trim());
        if (sub) return Number(sub[1]);
      }
    }
  }
  return 0;
}

function evaluateAuthSafely(
  authorize: (() => ToolAuthorizationResult) | undefined,
): boolean {
  if (!authorize) return true;
  try {
    return normalizeToolAuthorization(authorize()).allowed;
  } catch {
    return false;
  }
}

function extractCollectionOpTargetPaths(
  colName: string,
  ops: readonly CollectionOp[],
): string[] {
  const paths: string[] = [];
  for (const op of ops) {
    if (op.op === "update" && op.patch && typeof op.patch === "object") {
      for (const k of Object.keys(op.patch)) {
        paths.push(`${colName}.${k}`);
      }
    } else if (
      (op.op === "add" || op.op === "upsert") &&
      op.item &&
      typeof op.item === "object"
    ) {
      for (const k of Object.keys(op.item)) {
        paths.push(`${colName}.${k}`);
      }
    } else if (op.op === "remove") {
      paths.push(colName);
    }
  }
  return paths;
}

function findCollectionOpConflicts(
  colName: string,
  ops: readonly CollectionOp[],
  currentList: readonly Record<string, unknown>[],
  colConfig: CollectionFieldConfig | undefined,
  touchedAtRev: Map<string, number>,
  baseRevNum: number,
): string[] {
  const conflicts: string[] = [];
  const keyField = colConfig?.keyField;
  const labelFields =
    colConfig?.labelFields && colConfig.labelFields.length > 0
      ? colConfig.labelFields
      : ["label", "name", "title"];

  const hasTouchedAfterBase = (key: string): boolean =>
    (touchedAtRev.get(key) ?? 0) > baseRevNum;
  const hasAnyTouchedWithPrefix = (prefix: string): boolean => {
    for (const [k, rev] of touchedAtRev.entries()) {
      if (rev > baseRevNum && k.startsWith(prefix)) return true;
    }
    return false;
  };

  if (hasTouchedAfterBase(colName)) {
    return [colName];
  }

  for (const op of ops) {
    if (op.op === "add") {
      if (
        !keyField &&
        op.index !== undefined &&
        hasTouchedAfterBase(`${colName}::structure`)
      ) {
        conflicts.push(colName);
      }
      continue;
    }

    let resolvedIndex = -1;
    let resolvedKey: string | number | undefined;
    if (op.op === "upsert") {
      resolvedKey = op.matchKey;
      if (keyField) {
        resolvedIndex = currentList.findIndex(
          (item) => item?.[keyField] === op.matchKey,
        );
      }
    } else if (
      op.index !== undefined &&
      op.index >= 0 &&
      op.index < currentList.length
    ) {
      resolvedIndex = op.index;
      if (keyField) {
        const k = currentList[resolvedIndex]?.[keyField];
        if (typeof k === "string" || typeof k === "number") resolvedKey = k;
      }
    } else if (op.matchKey !== undefined && keyField) {
      resolvedKey = op.matchKey;
      resolvedIndex = currentList.findIndex(
        (item) => item?.[keyField] === op.matchKey,
      );
    } else if (op.matchLabel !== undefined) {
      const needle = op.matchLabel.trim().toLowerCase();
      const idx = currentList.findIndex((item) =>
        labelFields.some((f) => {
          const val = item?.[f];
          return (
            typeof val === "string" &&
            val.trim().toLowerCase().includes(needle)
          );
        }),
      );
      if (idx >= 0) {
        resolvedIndex = idx;
        if (keyField) {
          const k = currentList[idx]?.[keyField];
          if (typeof k === "string" || typeof k === "number") resolvedKey = k;
        }
      }
    }

    if (resolvedIndex < 0) continue;

    if (op.op === "remove") {
      if (keyField && resolvedKey !== undefined) {
        if (hasAnyTouchedWithPrefix(`${colName}::${String(resolvedKey)}::`)) {
          conflicts.push(`${colName}.${String(resolvedKey)}`);
        }
      } else if (
        hasTouchedAfterBase(`${colName}::structure`) ||
        hasAnyTouchedWithPrefix(`${colName}::index:${resolvedIndex}::`)
      ) {
        conflicts.push(`${colName}.${resolvedIndex}`);
      }
      continue;
    }

    const patchObj = op.op === "update" ? op.patch : op.item;
    const props =
      patchObj && typeof patchObj === "object" ? Object.keys(patchObj) : [];
    for (const prop of props) {
      if (keyField && resolvedKey !== undefined) {
        if (
          hasTouchedAfterBase(`${colName}::${String(resolvedKey)}::${prop}`) ||
          hasTouchedAfterBase(`${colName}::${String(resolvedKey)}::__item`)
        ) {
          conflicts.push(`${colName}.${String(resolvedKey)}.${prop}`);
        }
      } else if (
        hasTouchedAfterBase(`${colName}::index:${resolvedIndex}::${prop}`) ||
        hasTouchedAfterBase(`${colName}.${resolvedIndex}`)
      ) {
        conflicts.push(`${colName}.${resolvedIndex}.${prop}`);
      }
    }
  }

  return Array.from(new Set(conflicts));
}

const EMPTY_STRING_LIST: string[] = [];

/**
 * L2 通用状态桥接 Hook（框架无关，通吃 RHF 表单、筛选工作台、`useState`、Zustand 等受控状态）。
 *
 * 自动完成：
 * 1. 注册脱敏与 28 KiB 投影守卫的 `clientContext`
 * 2. 注册 `${toolPrefix}_get_state`（只读内存态查询 + 大集合分页搜索，计划模式可用）
 * 3. 在具备写权且非只读模式下注册 `${toolPrefix}_patch_fields`（Merge Patch + `unsetFields` + `collectionOps` 单次原子写入，兼容旧 RFC 6902 `ops`）
 * 4. 通过 `diffStateChanges` 细粒度追踪用户编辑，精准隔离推理期竞态冲突与会话前未保存改动
 * 5. 提供值比对驱动的单步无损撤销（`undoLastAiPatch` / `forceUndoLastAiPatch`）
 */
export function useAgentStateBridge<TState extends Record<string, unknown>>({
  stateName,
  contextType = "state",
  toolPrefix = "ui_state",
  state: controlledState,
  getState,
  applyState,
  subscribe,
  initialState,
  getInitialState,
  defaultMergeMode = "merge",
  summary,
  fieldSchema,
  collectionFields,
  zodSchema,
  validatePatchedFieldsOnly = false,
  excludeFields = EMPTY_STRING_LIST,
  readOnlyFields = EMPTY_STRING_LIST,
  allowedFields,
  maxContextStringLength,
  contextOmitContentPaths = EMPTY_STRING_LIST,
  getDirtyFieldNames,
  getTopLevelDirtyFields,
  getErrors,
  enabled = true,
  readOnly = false,
  authorize,
  authorizeRead,
  authorizeWrite,
  confirmBeforeApply,
}: UseAgentStateBridgeOptions<TState>): UseAgentStateBridgeResult<TState> {
  const revisionNumRef = useRef(1);
  const [revision, setRevision] = useState("rev-1");
  const isApplyingAiRef = useRef(false);
  const touchedAtRevRef = useRef<Map<string, number>>(new Map());
  const lastCommittedSnapshotRef = useRef<Record<string, unknown>>(
    deepClone(getState()),
  );
  const [aiModifiedFields, setAiModifiedFields] = useState<string[]>([]);
  const [history, setHistory] = useState<UndoStepRecord[]>([]);
  const historyRef = useRef<UndoStepRecord[]>([]);

  const getStateRef = useRef(getState);
  getStateRef.current = getState;
  const applyStateRef = useRef(applyState);
  applyStateRef.current = applyState;
  const initialStateRef = useRef(initialState);
  initialStateRef.current = initialState;
  const getInitialStateRef = useRef(getInitialState);
  getInitialStateRef.current = getInitialState;
  const collectionFieldsRef = useRef(collectionFields);
  collectionFieldsRef.current = collectionFields;
  const fieldSchemaRef = useRef(fieldSchema);
  fieldSchemaRef.current = fieldSchema;
  const excludeFieldsRef = useRef(excludeFields);
  excludeFieldsRef.current = excludeFields;
  const readOnlyFieldsRef = useRef(readOnlyFields);
  readOnlyFieldsRef.current = readOnlyFields;
  const allowedFieldsRef = useRef(allowedFields);
  allowedFieldsRef.current = allowedFields;
  const maxContextStringLengthRef = useRef(maxContextStringLength);
  maxContextStringLengthRef.current = maxContextStringLength;
  const contextOmitContentPathsRef = useRef(contextOmitContentPaths);
  contextOmitContentPathsRef.current = contextOmitContentPaths;
  const getDirtyFieldNamesRef = useRef(getDirtyFieldNames);
  getDirtyFieldNamesRef.current = getDirtyFieldNames;
  const getTopLevelDirtyFieldsRef = useRef(getTopLevelDirtyFields);
  getTopLevelDirtyFieldsRef.current = getTopLevelDirtyFields;
  const getErrorsRef = useRef(getErrors);
  getErrorsRef.current = getErrors;
  const confirmBeforeApplyRef = useRef(confirmBeforeApply);
  confirmBeforeApplyRef.current = confirmBeforeApply;
  const zodSchemaRef = useRef(zodSchema);
  zodSchemaRef.current = zodSchema;
  const validatePatchedFieldsOnlyRef = useRef(validatePatchedFieldsOnly);
  validatePatchedFieldsOnlyRef.current = validatePatchedFieldsOnly;

  const registry = useOptionalClientToolRegistry();
  const contextId = `${contextType}:${stateName}`;

  const effectiveWriteAuthorize = authorizeWrite ?? authorize;
  const hasWriteAccess = !readOnly && evaluateAuthSafely(effectiveWriteAuthorize);
  const hasReadAccess = evaluateAuthSafely(authorizeRead);
  const writeToolEnabledRef = useRef(enabled && hasWriteAccess);
  writeToolEnabledRef.current = enabled && hasWriteAccess;

  const bumpRevision = useCallback(() => {
    revisionNumRef.current += 1;
    const next = `rev-${revisionNumRef.current}`;
    setRevision(next);
    return next;
  }, []);

  /** 对比上次已提交快照与当前状态，自动捕获用户编辑并精确记录 `touchedAtRev`。 */
  const syncExternalUserChanges = useCallback(() => {
    if (isApplyingAiRef.current) return;
    const current = getStateRef.current() as Record<string, unknown>;
    const changed = diffStateChanges(
      lastCommittedSnapshotRef.current,
      current,
      collectionFieldsRef.current,
    );
    if (changed.length === 0) return;

    const nextNum = revisionNumRef.current + 1;
    revisionNumRef.current = nextNum;
    setRevision(`rev-${nextNum}`);
    lastCommittedSnapshotRef.current = deepClone(current);
    for (const key of changed) {
      touchedAtRevRef.current.set(key, nextNum);
    }
  }, []);

  useEffect(() => {
    if (controlledState === undefined) return;
    syncExternalUserChanges();
  }, [controlledState, syncExternalUserChanges]);

  useEffect(() => {
    if (!subscribe) return;
    return subscribe(() => {
      syncExternalUserChanges();
    });
  }, [subscribe, syncExternalUserChanges]);

  const resolveInitialBaseline = useCallback((): Partial<TState> => {
    if (initialStateRef.current !== undefined) return initialStateRef.current;
    if (getInitialStateRef.current) return getInitialStateRef.current();
    return {};
  }, []);

  const buildSanitizedContextFromState = useCallback(
    (
      sourceState: Record<string, unknown>,
      revisionText: string,
    ): ClientContextInput => {
      const currentExclude = excludeFieldsRef.current;
      const currentReadOnly = readOnlyFieldsRef.current;
      const currentFieldSchema = fieldSchemaRef.current;
      const projectedValues = projectStateForContext(
        sourceState,
        collectionFieldsRef.current,
        currentExclude,
        {
          maxContextStringLength: maxContextStringLengthRef.current,
          contextOmitContentPaths: contextOmitContentPathsRef.current,
        },
      );
      const errors = getErrorsRef.current?.() ?? {};
      const dirtyFieldNames =
        getDirtyFieldNamesRef.current?.() ??
        (initialStateRef.current || getInitialStateRef.current
          ? diffStateChanges(
              resolveInitialBaseline() as Record<string, unknown>,
              sourceState,
              collectionFieldsRef.current,
            )
          : Array.from(touchedAtRevRef.current.keys()));
      const dirtyFields =
        getTopLevelDirtyFieldsRef.current?.() ??
        Array.from(
          new Set(dirtyFieldNames.map((p) => p.split(/\.|::/)[0] ?? p)),
        );

      const statePayload = guardPayloadBudget({
        dataBoundary: "EDITING_TARGET_DATA_ONLY",
        formName: stateName,
        stateName,
        values: projectedValues,
        errors,
        dirtyFields,
        dirtyFieldNames,
        hasUnsavedChanges: dirtyFieldNames.length > 0,
        ...(currentReadOnly.length > 0
          ? { readOnlyFields: currentReadOnly }
          : {}),
        // 写工具已启用时，fieldSchema 已挂入 `${toolPrefix}_patch_fields.inputSchema`，避免在 `<client-context>` 中双份重复传输
        ...(currentFieldSchema && !writeToolEnabledRef.current
          ? { fieldSchema: currentFieldSchema }
          : {}),
      });

      return {
        type: contextType,
        revision: revisionText,
        summary: summary ?? `「${stateName}」当前前端状态快照`,
        state: statePayload,
      };
    },
    [stateName, contextType, summary, resolveInitialBaseline],
  );

  const resolveMergedContext = useCallback(
    (slice: ClientContextInput): ClientContextInput => {
      if (!registry) return slice;
      return registry.resolveContext({ [contextId]: slice }) ?? slice;
    },
    [registry, contextId],
  );

  const buildCurrentContext = useCallback((): ClientContextInput => {
    syncExternalUserChanges();
    return buildSanitizedContextFromState(
      getStateRef.current() as Record<string, unknown>,
      `rev-${revisionNumRef.current}`,
    );
  }, [syncExternalUserChanges, buildSanitizedContextFromState]);

  useAgentClientContext({
    id: contextId,
    enabled: enabled && hasReadAccess,
    getContext: buildCurrentContext,
  });

  const collectionNames = useMemo(
    () => (collectionFields ? Object.keys(collectionFields) : []),
    [collectionFields],
  );

  const patchInputSchema = useMemo(() => {
    const fieldProps =
      fieldSchema && isPlainObject(fieldSchema.properties)
        ? (fieldSchema.properties as Record<string, unknown>)
        : undefined;

    const properties: Record<string, unknown> = {
      baseRevision: {
        type: "string",
        description:
          "基于当前上下文中的 revision 修订号，用于防止覆盖推理期间用户并发手改的字段。",
      },
      reason: {
        type: "string",
        description: "本次修改的简短业务说明，供前端展示或审批确认。",
      },
      mergeMode: {
        type: "string",
        enum: ["merge", "replace"],
        description:
          '合并模式：默认 "merge" 仅更新传入字段并保留其他值；"replace" 基于初始状态重设可写字段（保留只读与敏感字段）。',
      },
      fields: {
        type: "object",
        description:
          "需要部分合并的标量或嵌套对象字段（仅传需修改的字段，未传字段保持当前值）。",
        ...(fieldProps ? { properties: fieldProps } : {}),
        additionalProperties: true,
      },
      unsetFields: {
        type: "array",
        items: { type: "string" },
        description: '需要删除/清空的字段点路径列表（如 ["city"]）。',
      },
    };

    if (collectionFields && collectionNames.length > 0) {
      const colOpsProps: Record<string, unknown> = {};
      for (const name of collectionNames) {
        colOpsProps[name] = createCollectionOpsSchema({
          ...collectionFields[name],
          fieldName: name,
        });
      }
      properties.collectionOps = {
        type: "object",
        description: `按主键/标签对已声明集合（${collectionNames.join("、")}）执行单点增量增删改，与在 fields 中传全量数组互斥。`,
        properties: colOpsProps,
        additionalProperties: false,
      };
    }

    return {
      type: "object",
      required: ["baseRevision"],
      properties,
    };
  }, [fieldSchema, collectionFields, collectionNames]);

  const patchDescription = useMemo(
    () =>
      buildUiToolDescription({
        targetName: stateName,
        supportsCollectionOps: collectionNames.length > 0,
        collectionFieldNames: collectionNames,
        supportsMergeMode: true,
        extraNotes: summary,
      }),
    [stateName, collectionNames, summary],
  );

  const patchHandler = useCallback(
    async (
      args: Record<string, unknown>,
      meta: ClientToolExecutionMeta,
    ): Promise<ClientToolHandlerResult> => {
      syncExternalUserChanges();
      const currentSnapshot = getStateRef.current() as Record<string, unknown>;
      const currentRevision = `rev-${revisionNumRef.current}`;
      const currentExclude = excludeFieldsRef.current;
      const currentReadOnly = readOnlyFieldsRef.current;
      const currentAllowed = allowedFieldsRef.current;

      const baseRevision =
        typeof args.baseRevision === "string" ? args.baseRevision : undefined;
      const reason = typeof args.reason === "string" ? args.reason : undefined;
      const mergeMode: "merge" | "replace" =
        args.mergeMode === "replace" || args.mergeMode === "merge"
          ? args.mergeMode
          : defaultMergeMode;
      const fields = isPlainObject(args.fields) ? args.fields : undefined;
      const unsetFields = Array.isArray(args.unsetFields)
        ? args.unsetFields.filter(
            (item): item is string =>
              typeof item === "string" && item.length > 0,
          )
        : undefined;
      const collectionOpsMap = isPlainObject(args.collectionOps)
        ? (args.collectionOps as Record<string, CollectionOp[]>)
        : undefined;
      const legacyOps = Array.isArray(args.ops)
        ? (args.ops as JsonPatchOp[])
        : undefined;

      const hasFields = fields !== undefined && Object.keys(fields).length > 0;
      const hasUnset = unsetFields !== undefined && unsetFields.length > 0;
      const hasCollectionOps =
        collectionOpsMap !== undefined &&
        Object.keys(collectionOpsMap).length > 0;
      const hasLegacyOps = legacyOps !== undefined && legacyOps.length > 0;

      if (
        !hasFields &&
        !hasUnset &&
        !hasCollectionOps &&
        !hasLegacyOps &&
        mergeMode !== "replace"
      ) {
        return {
          status: "ERROR",
          errorMessage:
            '必须提供 fields、unsetFields、collectionOps 或 ops 之一（或使用 mergeMode: "replace"）',
          updatedContext: resolveMergedContext(
            buildSanitizedContextFromState(currentSnapshot, currentRevision),
          ),
        };
      }

      const legacyTargetPaths: string[] = [];
      if (hasLegacyOps) {
        for (const op of legacyOps!) {
          try {
            legacyTargetPaths.push(pointerToFieldPath(op.path));
          } catch {
            return {
              status: "ERROR",
              errorMessage: `非法 JSON Pointer 路径: ${String(op.path)}`,
              updatedContext: resolveMergedContext(
                buildSanitizedContextFromState(currentSnapshot, currentRevision),
              ),
            };
          }
        }
      }

      if (hasCollectionOps) {
        for (const [colName, opsList] of Object.entries(collectionOpsMap!)) {
          const excl = assertExclusiveCollectionInput(
            fields?.[colName],
            opsList,
            colName,
          );
          if (!excl.ok) {
            return {
              status: "ERROR",
              errorMessage: excl.message,
              output: { code: excl.code, currentRevision },
              updatedContext: resolveMergedContext(
                buildSanitizedContextFromState(currentSnapshot, currentRevision),
              ),
            };
          }
          if (
            legacyTargetPaths.some(
              (p) => p === colName || p.startsWith(`${colName}.`),
            )
          ) {
            return {
              status: "ERROR",
              errorMessage: `字段 "${colName}" 不能同时在 ops 与 collectionOps 中修改`,
              output: {
                code: UI_TOOL_ERROR_CODES.EXCLUSIVE_PARAMS,
                currentRevision,
              },
              updatedContext: resolveMergedContext(
                buildSanitizedContextFromState(currentSnapshot, currentRevision),
              ),
            };
          }
        }
      }

      const fieldLeafPaths = hasFields ? collectLeafPaths(fields!) : [];
      const collectionTargetPaths = hasCollectionOps
        ? Object.entries(collectionOpsMap!).flatMap(([colName, opsList]) =>
            Array.isArray(opsList)
              ? extractCollectionOpTargetPaths(colName, opsList)
              : [colName],
          )
        : [];
      const allPermissionPaths = [
        ...fieldLeafPaths,
        ...(unsetFields ?? []),
        ...collectionTargetPaths,
        ...legacyTargetPaths,
      ];

      const permCheck = validateFieldPermissions(allPermissionPaths, {
        excludeFields: currentExclude,
        readOnlyFields: currentReadOnly,
        allowedFields: currentAllowed,
      });
      if (!permCheck.ok) {
        return {
          status: "ERROR",
          errorMessage: permCheck.message,
          output: {
            code: permCheck.code,
            forbiddenFields: permCheck.forbiddenFields,
            currentRevision,
          },
          updatedContext: resolveMergedContext(
            buildSanitizedContextFromState(currentSnapshot, currentRevision),
          ),
        };
      }

      // 精细并发冲突检测：仅拦截 baseRevision 之后的推理期并发手改交集
      const baseRevNum = parseRevisionNumber(
        baseRevision,
        `${contextType}:${stateName}`,
      );
      const conflictFields: string[] = [];
      const scalarTargets = [
        ...fieldLeafPaths,
        ...(unsetFields ?? []),
        ...legacyTargetPaths,
      ];
      for (const targetPath of scalarTargets) {
        for (const [touchedKey, touchedRev] of touchedAtRevRef.current.entries()) {
          if (touchedRev <= baseRevNum) continue;
          if (touchedKey.includes("::")) {
            const touchedCol = touchedKey.split("::")[0]!;
            if (targetPath === touchedCol) {
              conflictFields.push(targetPath);
              break;
            }
          } else if (
            matchesFieldRule(targetPath, touchedKey) ||
            matchesFieldRule(touchedKey, targetPath)
          ) {
            conflictFields.push(targetPath);
            break;
          }
        }
      }

      if (hasCollectionOps) {
        for (const [colName, opsList] of Object.entries(collectionOpsMap!)) {
          if (!Array.isArray(opsList)) continue;
          const rawList = currentSnapshot[colName];
          const list = Array.isArray(rawList)
            ? (rawList as Record<string, unknown>[])
            : [];
          conflictFields.push(
            ...findCollectionOpConflicts(
              colName,
              opsList,
              list,
              collectionFieldsRef.current?.[colName],
              touchedAtRevRef.current,
              baseRevNum,
            ),
          );
        }
      }

      if (conflictFields.length > 0) {
        const uniqueConflicts = Array.from(new Set(conflictFields));
        return {
          status: "ERROR",
          errorMessage: `用户在最新修订中已手动修改字段（${uniqueConflicts.join(", ")}），请基于最新快照重新确认后再提交`,
          output: {
            code: UI_TOOL_ERROR_CODES.CONFLICT_USER_EDITED,
            conflictFields: uniqueConflicts,
            currentRevision,
          },
          updatedContext: resolveMergedContext(
            buildSanitizedContextFromState(currentSnapshot, currentRevision),
          ),
        };
      }

      if (confirmBeforeApplyRef.current) {
        const confirmed = await confirmBeforeApplyRef.current({
          ops: legacyOps ?? [],
          fields,
          unsetFields,
          collectionOps: collectionOpsMap,
          mergeMode,
          reason,
          meta,
        });
        if (!confirmed) {
          return {
            status: "REJECTED",
            errorMessage: "用户取消了本次修改操作",
            output: { rejected: true, currentRevision },
            updatedContext: resolveMergedContext(
              buildSanitizedContextFromState(currentSnapshot, currentRevision),
            ),
          };
        }
      }

      let working: Record<string, unknown> = deepClone(currentSnapshot);
      const changes: StateChangeRecord[] = [];
      const appliedPaths: string[] = [];

      if (hasFields || hasUnset || mergeMode === "replace") {
        const mergeRes = applyMergePatch(working, {
          fields,
          unsetFields,
          mergeMode,
          initialState: resolveInitialBaseline() as Partial<
            Record<string, unknown>
          >,
          excludeFields: currentExclude,
          readOnlyFields: currentReadOnly,
          allowedFields: currentAllowed,
        });
        if (!mergeRes.ok) {
          return {
            status: "ERROR",
            errorMessage: mergeRes.message,
            output: { code: mergeRes.code, currentRevision },
            updatedContext: resolveMergedContext(
              buildSanitizedContextFromState(currentSnapshot, currentRevision),
            ),
          };
        }
        working = mergeRes.nextState;
        appliedPaths.push(...mergeRes.appliedPaths);
        changes.push(...mergeRes.fieldChanges);
      }

      if (hasLegacyOps) {
        const beforeLegacy = working;
        const jpRes = applyJsonPatch(beforeLegacy, legacyOps!);
        if (!jpRes.ok) {
          return {
            status: "ERROR",
            errorMessage: jpRes.errors
              .map((e) => `${e.path}: ${e.message}`)
              .join("；"),
            output: { patchErrors: jpRes.errors, currentRevision },
            updatedContext: resolveMergedContext(
              buildSanitizedContextFromState(currentSnapshot, currentRevision),
            ),
          };
        }
        working = jpRes.nextState;
        for (const op of legacyOps!) {
          const fieldPath = pointerToFieldPath(op.path);
          const before = getByFieldPath(beforeLegacy, fieldPath);
          const afterVal =
            op.op === "remove"
              ? undefined
              : getByJsonPointer(working, op.path);
          appliedPaths.push(op.path);
          changes.push({
            kind: "field",
            path: fieldPath,
            previousValue: deepClone(before.value),
            appliedValue: deepClone(afterVal),
            existedBefore: before.exists,
          } satisfies FieldChangeRecord);
        }
      }

      const collectionSummaries: Record<
        string,
        { changedIndices: number[]; length: number }
      > = {};
      if (hasCollectionOps) {
        for (const [colName, opsList] of Object.entries(collectionOpsMap!)) {
          const rawList = working[colName];
          if (rawList !== undefined && !Array.isArray(rawList)) {
            return {
              status: "ERROR",
              errorMessage: `字段 "${colName}" 不是数组集合，无法执行 collectionOps`,
              output: { currentRevision },
              updatedContext: resolveMergedContext(
                buildSanitizedContextFromState(currentSnapshot, currentRevision),
              ),
            };
          }
          const colConfig = collectionFieldsRef.current?.[colName];
          const colRes = applyCollectionOps(
            (rawList as Record<string, unknown>[] | undefined) ?? [],
            opsList,
            {
              ...colConfig,
              fieldName: colName,
              excludeFields: currentExclude,
            },
          );
          if (!colRes.ok) {
            return {
              status: "ERROR",
              errorMessage: colRes.error.message,
              output: guardPayloadBudget({
                code: colRes.error.code,
                fieldName: colName,
                ...(colRes.error.ambiguousCandidates
                  ? { ambiguousCandidates: colRes.error.ambiguousCandidates }
                  : {}),
                ...(colRes.error.totalCount !== undefined
                  ? { totalCount: colRes.error.totalCount }
                  : {}),
                currentRevision,
              }),
              updatedContext: resolveMergedContext(
                buildSanitizedContextFromState(currentSnapshot, currentRevision),
              ),
            };
          }
          working[colName] = colRes.nextList;
          appliedPaths.push(colName);
          changes.push(colRes.changeRecord);
          collectionSummaries[colName] = {
            changedIndices: colRes.changedIndices,
            length: colRes.nextList.length,
          };
        }
      }

      const ignoredUnrelatedValidationErrors: Array<{
        path: string;
        message: string;
      }> = [];
      if (zodSchemaRef.current) {
        const parsed = zodSchemaRef.current.safeParse(working);
        if (!parsed.success) {
          const shouldFilterPatchedOnly =
            validatePatchedFieldsOnlyRef.current && mergeMode !== "replace";
          const blockingErrors: Array<{ path: string; message: string }> = [];

          for (const issue of parsed.error.issues) {
            const issuePath = issue.path.map(String).join(".");
            const formatted = {
              path: issuePath,
              message: issue.message,
            };
            if (!shouldFilterPatchedOnly) {
              blockingErrors.push(formatted);
              continue;
            }
            if (issue.path.length === 0) {
              blockingErrors.push(formatted);
              continue;
            }
            const hitsScalarTarget = scalarTargets.some(
              (target) =>
                matchesFieldRule(issuePath, target) ||
                matchesFieldRule(target, issuePath),
            );
            if (hitsScalarTarget) {
              blockingErrors.push(formatted);
              continue;
            }
            const rootKey = String(issue.path[0]);
            const colSummary = collectionSummaries[rootKey];
            if (colSummary) {
              if (issue.path.length === 1) {
                blockingErrors.push(formatted);
                continue;
              }
              const idx =
                typeof issue.path[1] === "number"
                  ? issue.path[1]
                  : Number(issue.path[1]);
              if (
                Number.isInteger(idx) &&
                colSummary.changedIndices.includes(idx)
              ) {
                blockingErrors.push(formatted);
                continue;
              }
            }
            const isExcludedSensitive = currentExclude.some(
              (rule) =>
                matchesFieldRule(issuePath, rule) ||
                matchesFieldRule(rule, issuePath),
            );
            if (!isExcludedSensitive) {
              ignoredUnrelatedValidationErrors.push(formatted);
            }
          }

          if (blockingErrors.length > 0) {
            return {
              status: "ERROR",
              errorMessage: blockingErrors
                .map((e) => `${e.path || "state"}: ${e.message}`)
                .join("；"),
              output: { validationErrors: blockingErrors, currentRevision },
              updatedContext: resolveMergedContext(
                buildSanitizedContextFromState(currentSnapshot, currentRevision),
              ),
            };
          }
        }
      }

      const revisionBefore = currentRevision;
      const highlightPaths = Array.from(
        new Set(
          changes.flatMap((c) =>
            c.kind === "field" ? [c.path] : [c.fieldName],
          ),
        ),
      );

      isApplyingAiRef.current = true;
      try {
        lastCommittedSnapshotRef.current = deepClone(working);
        applyStateRef.current(working as TState, {
          changedPaths: highlightPaths,
          changes,
          mergeMode,
          reason,
          isUndo: false,
        });
      } finally {
        isApplyingAiRef.current = false;
      }

      const revisionAfter = bumpRevision();
      setAiModifiedFields((prev) =>
        Array.from(new Set([...prev, ...highlightPaths])),
      );

      const stepRecord: UndoStepRecord = {
        id: meta.callId,
        revisionBefore,
        revisionAfter,
        appliedPaths: Array.from(new Set(appliedPaths)),
        previousSnapshot: deepClone(currentSnapshot),
        changes,
        reason,
        timestamp: Date.now(),
      };
      historyRef.current = [...historyRef.current, stepRecord];
      setHistory(historyRef.current);

      // 关键不变量：直接基于本次算出的 `working` 构造切片，再经注册表合成完整上下文（保留兄弟节点且绝不回读陈旧异步 useState）
      const updatedContext = resolveMergedContext(
        buildSanitizedContextFromState(working, revisionAfter),
      );

      return {
        status: "SUCCESS",
        output: guardPayloadBudget({
          applied: Array.from(new Set(appliedPaths)),
          ...(Object.keys(collectionSummaries).length > 0
            ? { collections: collectionSummaries }
            : {}),
          ...(ignoredUnrelatedValidationErrors.length > 0
            ? { ignoredUnrelatedValidationErrors }
            : {}),
          currentRevision: revisionAfter,
        }),
        updatedContext,
      };
    },
    [
      syncExternalUserChanges,
      contextType,
      stateName,
      defaultMergeMode,
      resolveInitialBaseline,
      bumpRevision,
      buildSanitizedContextFromState,
      resolveMergedContext,
    ],
  );

  // 读写分离强制边界：只读模式或缺少写权限时不注册写工具，且在已注册时绑定实时 authorize 防 TOCTOU
  useAgentClientTool({
    name: `${toolPrefix}_patch_fields`,
    description: patchDescription,
    inputSchema: patchInputSchema,
    readOnly: false,
    enabled: enabled && hasWriteAccess,
    authorize: effectiveWriteAuthorize,
    handler: patchHandler,
  });

  const getStateSchema = useMemo(
    () => ({
      type: "object",
      properties: {
        fields: {
          type: "array",
          items: { type: "string" },
          description:
            '可选，仅返回指定点路径字段的完整原始值（可用于按需展开上下文中被折叠或截断的长文本，如 ["systemPromptConfig.sections.0.content"]）。',
        },
        ...(collectionNames.length > 0
          ? {
              collectionField: {
                type: "string",
                enum: collectionNames,
                description:
                  "可选，按需检索某个大集合字段在前端内存中的当前条目。",
              },
              search: {
                type: "string",
                description: "可选关键字，过滤 collectionField 对应条目。",
              },
              offset: {
                type: "integer",
                minimum: 0,
                description: "分页起始偏移，默认 0。",
              },
              limit: {
                type: "integer",
                minimum: 1,
                maximum: 50,
                description: "单次返回条数上限（默认 20，最大 50）。",
              },
            }
          : {}),
      },
    }),
    [collectionNames],
  );

  useAgentClientTool({
    name: `${toolPrefix}_get_state`,
    description: `只读获取「${stateName}」当前前端内存态、脏字段路径和最新修订号（revision）${collectionNames.length > 0 ? `；支持对大集合（${collectionNames.join("、")}）按关键字分页检索前端最新未保存条目` : ""}。计划模式亦可安全使用。`,
    inputSchema: getStateSchema,
    readOnly: true,
    enabled: enabled && hasReadAccess,
    authorize: authorizeRead,
    handler: (args) => {
      syncExternalUserChanges();
      const currentSnapshot = getStateRef.current() as Record<string, unknown>;
      const currentRevision = `rev-${revisionNumRef.current}`;
      const currentExclude = excludeFieldsRef.current;
      const ctx = buildSanitizedContextFromState(
        currentSnapshot,
        currentRevision,
      );
      const mergedCtx = resolveMergedContext(ctx);

      const collectionField =
        typeof args.collectionField === "string" &&
        args.collectionField.length > 0
          ? args.collectionField
          : undefined;

      if (collectionField) {
        const rawList = currentSnapshot[collectionField];
        if (!Array.isArray(rawList)) {
          return {
            status: "ERROR",
            errorMessage: `字段 "${collectionField}" 不是数组集合`,
            output: { code: UI_TOOL_ERROR_CODES.NOT_FOUND, currentRevision },
            updatedContext: mergedCtx,
          };
        }
        const queryRes = queryCollectionItems(
          rawList as Record<string, unknown>[],
          {
            ...collectionFieldsRef.current?.[collectionField],
            fieldName: collectionField,
          },
          {
            search: typeof args.search === "string" ? args.search : undefined,
            offset: typeof args.offset === "number" ? args.offset : undefined,
            limit: typeof args.limit === "number" ? args.limit : undefined,
            excludeFields: currentExclude,
          },
        );
        return {
          status: "SUCCESS",
          output: guardPayloadBudget({
            revision: currentRevision,
            collectionField,
            ...queryRes,
          }),
          updatedContext: mergedCtx,
        };
      }

      const rawRequestedFields = Array.isArray(args.fields)
        ? args.fields
        : Array.isArray(args.fieldPaths)
          ? args.fieldPaths
          : undefined;
      const requestedFields = rawRequestedFields
        ? rawRequestedFields.filter(
            (f): f is string => typeof f === "string" && f.length > 0,
          )
        : undefined;

      if (requestedFields && requestedFields.length > 0) {
        const sanitizedFull = omitExcludedFields(
          currentSnapshot,
          currentExclude,
        );
        const picked: Record<string, unknown> = {};
        for (const path of requestedFields) {
          const found = getByFieldPath(sanitizedFull, path);
          if (found.exists) {
            picked[path] = found.value;
          }
        }
        return {
          status: "SUCCESS",
          output: guardPayloadBudget({
            revision: currentRevision,
            fields: picked,
            dirtyFieldNames: (ctx.state as Record<string, unknown>)
              .dirtyFieldNames,
            hasUnsavedChanges: (ctx.state as Record<string, unknown>)
              .hasUnsavedChanges,
          }),
          updatedContext: mergedCtx,
        };
      }

      return {
        status: "SUCCESS",
        output: guardPayloadBudget({
          revision: ctx.revision,
          ...(ctx.state ?? {}),
        }),
        updatedContext: mergedCtx,
      };
    },
  });

  const clearAiHighlights = useCallback(() => {
    setAiModifiedFields([]);
  }, []);

  const performUndo = useCallback(
    (force: boolean): UndoStepResult<TState> => {
      syncExternalUserChanges();
      const current = getStateRef.current();
      const currentStack = historyRef.current;
      if (currentStack.length === 0) {
        return {
          undone: false,
          nextState: current,
          revertedPaths: [],
          skippedUserEditedFields: [],
          unrevertableFields: [],
        };
      }

      const last = currentStack[currentStack.length - 1]!;
      const nextStack = currentStack.slice(0, -1);
      historyRef.current = nextStack;
      setHistory(nextStack);

      const result = applyUndoStep(current, last, { force });
      if (result.undone) {
        isApplyingAiRef.current = true;
        try {
          lastCommittedSnapshotRef.current = deepClone(result.nextState);
          applyStateRef.current(result.nextState, {
            changedPaths: result.revertedPaths,
            changes: last.changes,
            mergeMode: "merge",
            reason: "撤销最近一次 AI 修改",
            isUndo: true,
          });
        } finally {
          isApplyingAiRef.current = false;
        }
        bumpRevision();
        const revertedRoots = new Set(
          result.revertedPaths.flatMap((p) => [p, p.split(".")[0] ?? p]),
        );
        setAiModifiedFields((prev) =>
          prev.filter((field) => !revertedRoots.has(field)),
        );
      }
      return result;
    },
    [syncExternalUserChanges, bumpRevision],
  );

  const undoLastAiPatch = useCallback((): UndoStepResult<TState> => {
    return performUndo(false);
  }, [performUndo]);

  const forceUndoLastAiPatch = useCallback((): UndoStepResult<TState> => {
    return performUndo(true);
  }, [performUndo]);

  return {
    revision,
    aiModifiedFields,
    clearAiHighlights,
    canUndo: history.length > 0,
    undoLastAiPatch,
    forceUndoLastAiPatch,
    history,
  };
}
