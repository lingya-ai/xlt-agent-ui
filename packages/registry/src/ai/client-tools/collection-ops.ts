import { UI_TOOL_ERROR_CODES, type UiToolErrorCode } from "./ui-contract";

/**
 * 零依赖语义化集合增量操作原语（add / update / upsert / remove）。
 *
 * 专为大列表单点微调设计：
 * - 支持 index / matchKey / matchLabel 定位
 * - update 支持精确优先 → 唯一子串匹配；remove 默认禁止子串模糊删除
 * - 歧义绝不猜测，返回脱敏且上限截断（≤ 10）的 ambiguousCandidates
 * - 原子执行：任一 op 失败整体回滚
 */

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const DEFAULT_MAX_CANDIDATES = 10;
const DEFAULT_LABEL_FIELDS = ["label", "name", "title"];

export type CollectionOp<
  TItem extends Record<string, unknown> = Record<string, unknown>,
> =
  | {
      op: "add";
      item: TItem;
      /** 可选插入位置，缺省追加到末尾。 */
      index?: number;
    }
  | {
      op: "update";
      index?: number;
      matchKey?: string | number;
      matchLabel?: string;
      /** 仅部分合并传入属性，未传属性保留当前内存值。 */
      patch: Partial<TItem>;
    }
  | {
      op: "upsert";
      matchKey: string | number;
      item: Partial<TItem>;
    }
  | {
      op: "remove";
      index?: number;
      matchKey?: string | number;
      matchLabel?: string;
    };

export interface CollectionFieldConfig {
  /** 业务唯一键字段名（优先用于定位、细粒度并发冲突与确定性撤销）。 */
  keyField?: string;
  /** 语义标签字段名列表（按顺序匹配，例如 `["label", "detail"]`）。 */
  labelFields?: string[];
  /** 是否允许 `remove` 使用子串模糊匹配，默认 `false`（强制精确匹配防误删）。 */
  allowFuzzyRemove?: boolean;
  /** 上下文内联展示条数上限，默认 `20`。 */
  maxInlineItems?: number;
  /** 超限投影与歧义候选的摘要字段列表。 */
  summaryFields?: string[];
  /** 可选条目完整 JSON Schema（供 `createCollectionOpsSchema` 生成精确入参约束）。 */
  itemSchema?: Record<string, unknown>;
  /** 可选局部更新 patch JSON Schema。 */
  patchSchema?: Record<string, unknown>;
}

export interface AmbiguousCandidate {
  index: number;
  key?: string | number;
  label?: string;
  summary: Record<string, unknown>;
}

export interface CollectionOpError {
  index: number;
  op: string;
  code: UiToolErrorCode | "invalid_op";
  message: string;
  ambiguousCandidates?: AmbiguousCandidate[];
  totalCount?: number;
}

export type CollectionChangeEntry =
  | {
      action: "added";
      key?: string | number;
      index: number;
      appliedItem: Record<string, unknown>;
    }
  | {
      action: "updated";
      key?: string | number;
      index: number;
      previousPatch: Record<string, unknown>;
      appliedPatch: Record<string, unknown>;
      previousExistedKeys: string[];
    }
  | {
      action: "removed";
      key?: string | number;
      index: number;
      previousItem: Record<string, unknown>;
    };

export interface CollectionChangeRecord {
  kind: "collection";
  fieldName: string;
  keyField?: string;
  entries: CollectionChangeEntry[];
  lengthAfterApply: number;
}

export type ApplyCollectionOpsResult<TItem extends Record<string, unknown>> =
  | {
      ok: true;
      nextList: TItem[];
      changedIndices: number[];
      changeRecord: CollectionChangeRecord;
    }
  | {
      ok: false;
      nextList: TItem[];
      error: CollectionOpError;
    };

export interface ApplyCollectionOpsOptions extends CollectionFieldConfig {
  fieldName?: string;
  excludeFields?: readonly string[];
  maxCandidates?: number;
}

export interface CollectionQueryOptions {
  search?: string;
  offset?: number;
  limit?: number;
  excludeFields?: readonly string[];
}

export interface CollectionQueryResult {
  items: Array<{
    index: number;
    key?: string | number;
    item: Record<string, unknown>;
  }>;
  totalCount: number;
  matchedCount: number;
  offset: number;
  limit: number;
  truncated: boolean;
  hasMore: boolean;
}

function safeClone<T>(value: T): T {
  if (value === null || typeof value !== "object") return value;
  if (value instanceof Date) return new Date(value.getTime()) as T;
  if (Array.isArray(value)) return value.map((entry) => safeClone(entry)) as T;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (!FORBIDDEN_KEYS.has(k)) {
      out[k] = safeClone(v);
    }
  }
  return out as T;
}

function sanitizeRecordKeys(
  record: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(record)) {
    if (!FORBIDDEN_KEYS.has(k)) {
      out[k] = safeClone(v);
    }
  }
  return out;
}

function isExcludedItemField(
  fieldName: string | undefined,
  key: string,
  excludeFields: readonly string[],
): boolean {
  if (excludeFields.length === 0) return false;
  return excludeFields.some((rule) => {
    if (key === rule || key.startsWith(`${rule}.`)) return true;
    if (!fieldName) return false;
    const direct = `${fieldName}.${key}`;
    const wildcard = `${fieldName}.*.${key}`;
    return (
      direct === rule ||
      direct.startsWith(`${rule}.`) ||
      wildcard === rule ||
      wildcard.startsWith(`${rule}.`) ||
      (rule.startsWith(`${fieldName}.*.`) &&
        key === rule.slice(`${fieldName}.*.`.length))
    );
  });
}

function sanitizeItemForOutput(
  item: Record<string, unknown>,
  fieldName: string | undefined,
  excludeFields: readonly string[],
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(item)) {
    if (FORBIDDEN_KEYS.has(k)) continue;
    if (isExcludedItemField(fieldName, k, excludeFields)) continue;
    out[k] = safeClone(v);
  }
  return out;
}

function normalizeLabel(value: unknown): string {
  if (typeof value === "string") return value.trim().toLowerCase();
  if (typeof value === "number" || typeof value === "boolean")
    return String(value).trim().toLowerCase();
  return "";
}

function extractItemKey(
  item: Record<string, unknown>,
  keyField?: string,
): string | number | undefined {
  if (!keyField) return undefined;
  const val = item[keyField];
  return typeof val === "string" || typeof val === "number" ? val : undefined;
}

function extractItemLabel(
  item: Record<string, unknown>,
  labelFields: readonly string[],
): string | undefined {
  for (const field of labelFields) {
    const val = item[field];
    if (typeof val === "string" && val.trim().length > 0) return val.trim();
    if (typeof val === "number") return String(val);
  }
  return undefined;
}

function buildCandidate(
  item: Record<string, unknown>,
  index: number,
  config: ApplyCollectionOpsOptions,
): AmbiguousCandidate {
  const labelFields =
    config.labelFields && config.labelFields.length > 0
      ? config.labelFields
      : DEFAULT_LABEL_FIELDS;
  const excludeFields = config.excludeFields ?? [];
  const summaryKeys = new Set<string>([
    ...(config.keyField ? [config.keyField] : []),
    ...labelFields,
    ...(config.summaryFields ?? []),
  ]);
  const summary: Record<string, unknown> = {};
  for (const key of summaryKeys) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    if (isExcludedItemField(config.fieldName, key, excludeFields)) continue;
    if (
      Object.prototype.hasOwnProperty.call(item, key) &&
      item[key] !== undefined
    ) {
      summary[key] = safeClone(item[key]);
    }
  }
  return {
    index,
    key: extractItemKey(item, config.keyField),
    label: extractItemLabel(item, labelFields),
    summary,
  };
}

function findMatchesByLabel(
  list: readonly Record<string, unknown>[],
  targetLabel: string,
  labelFields: readonly string[],
): { exact: number[]; substring: number[] } {
  const needle = normalizeLabel(targetLabel);
  if (!needle) return { exact: [], substring: [] };
  const exact: number[] = [];
  const substring: number[] = [];
  for (let i = 0; i < list.length; i += 1) {
    const item = list[i]!;
    let isExact = false;
    let isSubstring = false;
    for (const field of labelFields) {
      const normalized = normalizeLabel(item[field]);
      if (!normalized) continue;
      if (normalized === needle) {
        isExact = true;
        break;
      }
      if (normalized.includes(needle)) {
        isSubstring = true;
      }
    }
    if (isExact) {
      exact.push(i);
    } else if (isSubstring) {
      substring.push(i);
    }
  }
  return { exact, substring };
}

function resolveTargetIndex(
  list: readonly Record<string, unknown>[],
  locator: { index?: number; matchKey?: string | number; matchLabel?: string },
  opName: "update" | "remove",
  opIndex: number,
  config: ApplyCollectionOpsOptions,
):
  | { ok: true; targetIndex: number }
  | { ok: false; error: CollectionOpError } {
  const maxCandidates = config.maxCandidates ?? DEFAULT_MAX_CANDIDATES;
  const labelFields =
    config.labelFields && config.labelFields.length > 0
      ? config.labelFields
      : DEFAULT_LABEL_FIELDS;

  if (locator.index !== undefined) {
    if (
      !Number.isInteger(locator.index) ||
      locator.index < 0 ||
      locator.index >= list.length
    ) {
      return {
        ok: false,
        error: {
          index: opIndex,
          op: opName,
          code: UI_TOOL_ERROR_CODES.NOT_FOUND,
          message: `下标 index=${String(locator.index)} 越界（当前共 ${list.length} 条）`,
          totalCount: list.length,
        },
      };
    }
    return { ok: true, targetIndex: locator.index };
  }

  if (locator.matchKey !== undefined) {
    if (!config.keyField) {
      return {
        ok: false,
        error: {
          index: opIndex,
          op: opName,
          code: "invalid_op",
          message: "集合未配置 keyField，无法通过 matchKey 定位",
          totalCount: list.length,
        },
      };
    }
    const matches: number[] = [];
    for (let i = 0; i < list.length; i += 1) {
      if (list[i]?.[config.keyField] === locator.matchKey) {
        matches.push(i);
      }
    }
    if (matches.length === 1) {
      return { ok: true, targetIndex: matches[0]! };
    }
    if (matches.length > 1) {
      return {
        ok: false,
        error: {
          index: opIndex,
          op: opName,
          code: UI_TOOL_ERROR_CODES.AMBIGUOUS_MATCH,
          message: `matchKey="${String(locator.matchKey)}" 命中了 ${matches.length} 条重复记录，请改用 index 精确指定`,
          ambiguousCandidates: matches
            .slice(0, maxCandidates)
            .map((idx) => buildCandidate(list[idx]!, idx, config)),
          totalCount: list.length,
        },
      };
    }
    return {
      ok: false,
      error: {
        index: opIndex,
        op: opName,
        code: UI_TOOL_ERROR_CODES.NOT_FOUND,
        message: `未找到 ${config.keyField}="${String(locator.matchKey)}" 对应的条目（当前共 ${list.length} 条）`,
        totalCount: list.length,
      },
    };
  }

  if (locator.matchLabel !== undefined) {
    const { exact, substring } = findMatchesByLabel(
      list,
      locator.matchLabel,
      labelFields,
    );
    if (exact.length === 1) {
      return { ok: true, targetIndex: exact[0]! };
    }
    if (exact.length > 1) {
      return {
        ok: false,
        error: {
          index: opIndex,
          op: opName,
          code: UI_TOOL_ERROR_CODES.AMBIGUOUS_MATCH,
          message: `matchLabel="${locator.matchLabel}" 精确命中了 ${exact.length} 条记录，请改用 matchKey 或 index 精确指定`,
          ambiguousCandidates: exact
            .slice(0, maxCandidates)
            .map((idx) => buildCandidate(list[idx]!, idx, config)),
          totalCount: list.length,
        },
      };
    }

    const allowFuzzy = opName === "update" || config.allowFuzzyRemove === true;
    if (!allowFuzzy) {
      return {
        ok: false,
        error: {
          index: opIndex,
          op: opName,
          code: UI_TOOL_ERROR_CODES.NOT_FOUND,
          message: `删除操作默认仅支持精确匹配，未精确找到 matchLabel="${locator.matchLabel}"${substring.length > 0 ? `（发现 ${substring.length} 条相近候选，请传入完整名称、matchKey 或 index）` : ""}`,
          ...(substring.length > 0
            ? {
                ambiguousCandidates: substring
                  .slice(0, maxCandidates)
                  .map((idx) => buildCandidate(list[idx]!, idx, config)),
              }
            : {}),
          totalCount: list.length,
        },
      };
    }

    if (substring.length === 1) {
      return { ok: true, targetIndex: substring[0]! };
    }
    if (substring.length > 1) {
      return {
        ok: false,
        error: {
          index: opIndex,
          op: opName,
          code: UI_TOOL_ERROR_CODES.AMBIGUOUS_MATCH,
          message: `matchLabel="${locator.matchLabel}" 模糊命中了 ${substring.length} 条候选，请使用更完整名称、matchKey 或 index 精确指定`,
          ambiguousCandidates: substring
            .slice(0, maxCandidates)
            .map((idx) => buildCandidate(list[idx]!, idx, config)),
          totalCount: list.length,
        },
      };
    }

    return {
      ok: false,
      error: {
        index: opIndex,
        op: opName,
        code: UI_TOOL_ERROR_CODES.NOT_FOUND,
        message: `未找到与 matchLabel="${locator.matchLabel}" 匹配的条目（当前共 ${list.length} 条）`,
        totalCount: list.length,
      },
    };
  }

  return {
    ok: false,
    error: {
      index: opIndex,
      op: opName,
      code: "invalid_op",
      message: `${opName} 操作必须提供 index、matchKey 或 matchLabel 之一`,
      totalCount: list.length,
    },
  };
}

/**
 * 原子应用一组集合增量操作；任一步失败均保持原数组不变并返回结构化错误与候选列表。
 */
export function applyCollectionOps<TItem extends Record<string, unknown>>(
  currentList: readonly TItem[],
  ops: readonly CollectionOp<TItem>[],
  config: ApplyCollectionOpsOptions = {},
): ApplyCollectionOpsResult<TItem> {
  if (!Array.isArray(ops) || ops.length === 0) {
    return {
      ok: false,
      nextList: [...currentList],
      error: {
        index: 0,
        op: "unknown",
        code: "invalid_op",
        message: "collectionOps 必须是非空操作数组",
        totalCount: currentList.length,
      },
    };
  }

  const working: Record<string, unknown>[] = currentList.map((item) =>
    item && typeof item === "object" ? safeClone(item) : {},
  );
  const changedIndices = new Set<number>();
  const entries: CollectionChangeEntry[] = [];

  for (let i = 0; i < ops.length; i += 1) {
    const op = ops[i]!;
    if (op.op === "add") {
      if (!op.item || typeof op.item !== "object" || Array.isArray(op.item)) {
        return {
          ok: false,
          nextList: [...currentList],
          error: {
            index: i,
            op: "add",
            code: "invalid_op",
            message: "add 操作的 item 必须是对象",
            totalCount: working.length,
          },
        };
      }
      const insertIndex = op.index ?? working.length;
      if (
        !Number.isInteger(insertIndex) ||
        insertIndex < 0 ||
        insertIndex > working.length
      ) {
        return {
          ok: false,
          nextList: [...currentList],
          error: {
            index: i,
            op: "add",
            code: UI_TOOL_ERROR_CODES.NOT_FOUND,
            message: `add 插入下标 index=${String(insertIndex)} 越界（允许 0..${working.length}）`,
            totalCount: working.length,
          },
        };
      }
      const cleanItem = sanitizeRecordKeys(op.item);
      working.splice(insertIndex, 0, cleanItem);
      changedIndices.add(insertIndex);
      entries.push({
        action: "added",
        key: extractItemKey(cleanItem, config.keyField),
        index: insertIndex,
        appliedItem: safeClone(cleanItem),
      });
      continue;
    }

    if (op.op === "update") {
      if (
        !op.patch ||
        typeof op.patch !== "object" ||
        Array.isArray(op.patch)
      ) {
        return {
          ok: false,
          nextList: [...currentList],
          error: {
            index: i,
            op: "update",
            code: "invalid_op",
            message: "update 操作的 patch 必须是对象",
            totalCount: working.length,
          },
        };
      }
      const resolved = resolveTargetIndex(working, op, "update", i, config);
      if (!resolved.ok) {
        return { ok: false, nextList: [...currentList], error: resolved.error };
      }
      const target = working[resolved.targetIndex]!;
      const cleanPatch = sanitizeRecordKeys(op.patch);
      const previousPatch: Record<string, unknown> = {};
      const previousExistedKeys: string[] = [];
      for (const [k, v] of Object.entries(cleanPatch)) {
        if (Object.prototype.hasOwnProperty.call(target, k)) {
          previousExistedKeys.push(k);
          previousPatch[k] = safeClone(target[k]);
        }
        target[k] = safeClone(v);
      }
      changedIndices.add(resolved.targetIndex);
      entries.push({
        action: "updated",
        key: extractItemKey(target, config.keyField),
        index: resolved.targetIndex,
        previousPatch,
        appliedPatch: safeClone(cleanPatch),
        previousExistedKeys,
      });
      continue;
    }

    if (op.op === "upsert") {
      if (!config.keyField) {
        return {
          ok: false,
          nextList: [...currentList],
          error: {
            index: i,
            op: "upsert",
            code: "invalid_op",
            message: "upsert 操作要求集合配置 keyField",
            totalCount: working.length,
          },
        };
      }
      if (!op.item || typeof op.item !== "object" || Array.isArray(op.item)) {
        return {
          ok: false,
          nextList: [...currentList],
          error: {
            index: i,
            op: "upsert",
            code: "invalid_op",
            message: "upsert 操作的 item 必须是对象",
            totalCount: working.length,
          },
        };
      }
      const matchIdx = working.findIndex(
        (item) => item[config.keyField!] === op.matchKey,
      );
      const cleanItem = sanitizeRecordKeys(op.item);
      if (matchIdx >= 0) {
        const target = working[matchIdx]!;
        const previousPatch: Record<string, unknown> = {};
        const previousExistedKeys: string[] = [];
        for (const [k, v] of Object.entries(cleanItem)) {
          if (Object.prototype.hasOwnProperty.call(target, k)) {
            previousExistedKeys.push(k);
            previousPatch[k] = safeClone(target[k]);
          }
          target[k] = safeClone(v);
        }
        changedIndices.add(matchIdx);
        entries.push({
          action: "updated",
          key: op.matchKey,
          index: matchIdx,
          previousPatch,
          appliedPatch: safeClone(cleanItem),
          previousExistedKeys,
        });
      } else {
        const nextItem: Record<string, unknown> = {
          [config.keyField]: op.matchKey,
          ...cleanItem,
        };
        const insertIndex = working.length;
        working.push(nextItem);
        changedIndices.add(insertIndex);
        entries.push({
          action: "added",
          key: op.matchKey,
          index: insertIndex,
          appliedItem: safeClone(nextItem),
        });
      }
      continue;
    }

    if (op.op === "remove") {
      const resolved = resolveTargetIndex(working, op, "remove", i, config);
      if (!resolved.ok) {
        return { ok: false, nextList: [...currentList], error: resolved.error };
      }
      const [removed] = working.splice(resolved.targetIndex, 1);
      changedIndices.add(resolved.targetIndex);
      entries.push({
        action: "removed",
        key: extractItemKey(removed!, config.keyField),
        index: resolved.targetIndex,
        previousItem: safeClone(removed!),
      });
      continue;
    }

    return {
      ok: false,
      nextList: [...currentList],
      error: {
        index: i,
        op: String((op as { op?: unknown }).op ?? "unknown"),
        code: "invalid_op",
        message: `不支持的集合操作类型: ${String((op as { op?: unknown }).op)}`,
        totalCount: working.length,
      },
    };
  }

  return {
    ok: true,
    nextList: working as TItem[],
    changedIndices: Array.from(changedIndices).sort((a, b) => a - b),
    changeRecord: {
      kind: "collection",
      fieldName: config.fieldName ?? "collection",
      keyField: config.keyField,
      entries,
      lengthAfterApply: working.length,
    },
  };
}

/**
 * 校验同一集合字段不能同时传入全量数组与增量 Ops，防止模型混用导致覆盖用户手改。
 */
export function assertExclusiveCollectionInput(
  fullValue: unknown,
  ops: unknown,
  fieldName: string,
):
  | { ok: true }
  | {
      ok: false;
      code: typeof UI_TOOL_ERROR_CODES.EXCLUSIVE_PARAMS;
      message: string;
    } {
  const hasFull = fullValue !== undefined;
  const hasOps = Array.isArray(ops) && ops.length > 0;
  if (hasFull && hasOps) {
    return {
      ok: false,
      code: UI_TOOL_ERROR_CODES.EXCLUSIVE_PARAMS,
      message: `字段 "${fieldName}" 不能同时传入全量数组与增量 Ops，请二选一（编辑微调请优先使用增量 Ops）`,
    };
  }
  return { ok: true };
}

/**
 * 生成集合增量操作 JSON Schema，供自定义业务工具与状态桥接复用。
 */
export function createCollectionOpsSchema(
  config: CollectionFieldConfig & {
    fieldName?: string;
    description?: string;
  } = {},
): Record<string, unknown> {
  const locatorHints: string[] = ["index（0 基下标）"];
  if (config.keyField) locatorHints.push(`matchKey（匹配 ${config.keyField}）`);
  const labelFields =
    config.labelFields && config.labelFields.length > 0
      ? config.labelFields
      : DEFAULT_LABEL_FIELDS;
  locatorHints.push(`matchLabel（匹配 ${labelFields.join("/")}）`);

  return {
    type: "array",
    minItems: 1,
    description:
      config.description ??
      `集合「${config.fieldName ?? "items"}」的增量操作数组（add/update/upsert/remove）。定位支持 ${locatorHints.join("、")}；remove 默认仅精确匹配。`,
    items: {
      type: "object",
      required: ["op"],
      properties: {
        op: {
          type: "string",
          enum: config.keyField
            ? ["add", "update", "upsert", "remove"]
            : ["add", "update", "remove"],
        },
        index: {
          type: "integer",
          minimum: 0,
          description:
            "精确 0 基下标（add 时可选插入位置，update/remove 时定位目标项）",
        },
        ...(config.keyField
          ? {
              matchKey: {
                description: `按唯一键 ${config.keyField} 精确匹配条目`,
              },
            }
          : {}),
        matchLabel: {
          type: "string",
          description: `按语义标签（${labelFields.join("/")}）匹配条目；update 支持精确优先/唯一子串，remove 默认仅精确匹配`,
        },
        patch: config.patchSchema ?? {
          type: "object",
          description: "update 时的局部修改字段对象，仅传需修改的属性",
        },
        item: config.itemSchema ?? {
          type: "object",
          description: "add / upsert 时的条目对象",
        },
      },
    },
  };
}

/**
 * 检索前端当前内存态大集合（支持关键字过滤、分页硬上限 limit<=50 与敏感字段脱敏）。
 */
export function queryCollectionItems(
  list: readonly Record<string, unknown>[],
  config: CollectionFieldConfig & { fieldName?: string } = {},
  options: CollectionQueryOptions = {},
): CollectionQueryResult {
  const excludeFields = options.excludeFields ?? [];
  const rawLimit = options.limit ?? 20;
  const limit = Math.max(1, Math.min(50, Math.floor(rawLimit)));
  const offset = Math.max(0, Math.floor(options.offset ?? 0));
  const needle = normalizeLabel(options.search ?? "");
  const labelFields =
    config.labelFields && config.labelFields.length > 0
      ? config.labelFields
      : DEFAULT_LABEL_FIELDS;

  const matched: Array<{
    index: number;
    key?: string | number;
    item: Record<string, unknown>;
  }> = [];
  for (let i = 0; i < list.length; i += 1) {
    const raw = list[i];
    if (!raw || typeof raw !== "object") continue;
    const sanitized = sanitizeItemForOutput(
      raw,
      config.fieldName,
      excludeFields,
    );
    if (needle) {
      const searchFields = new Set<string>([
        ...(config.keyField ? [config.keyField] : []),
        ...labelFields,
        ...(config.summaryFields ?? []),
        ...Object.keys(sanitized),
      ]);
      let hit = false;
      for (const key of searchFields) {
        const normalized = normalizeLabel(sanitized[key]);
        if (normalized && normalized.includes(needle)) {
          hit = true;
          break;
        }
      }
      if (!hit) continue;
    }
    matched.push({
      index: i,
      key: extractItemKey(sanitized, config.keyField),
      item: sanitized,
    });
  }

  const pageItems = matched.slice(offset, offset + limit);
  const hasMore = offset + pageItems.length < matched.length;
  return {
    items: pageItems,
    totalCount: list.length,
    matchedCount: matched.length,
    offset,
    limit,
    truncated: hasMore || offset > 0,
    hasMore,
  };
}
