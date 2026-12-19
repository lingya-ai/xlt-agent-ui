import type { CollectionFieldConfig } from "./collection-ops";
import { UI_TOOL_ERROR_CODES } from "./ui-contract";

/**
 * 零依赖状态合并（Merge Patch）、权限守卫、递归脱敏、28 KiB 预算兜底与结构化快照 Diff。
 */

const FORBIDDEN_SEGMENTS = new Set(["__proto__", "constructor", "prototype"]);
const DEFAULT_MAX_INLINE_ITEMS = 20;
export const DEFAULT_MAX_OUTPUT_BYTES = 28 * 1024;
export const DEFAULT_MAX_CONTEXT_STRING_LENGTH = 320;
const DEFAULT_LABEL_FIELDS = ["label", "name", "title"];

export interface ProjectStateForContextOptions {
  /** 上下文快照中单条字符串最大内联字符数（默认 320）；设为 `<= 0` 或 `Infinity` 时不做长度截断。 */
  maxContextStringLength?: number;
  /** 上下文快照中按路径折叠长正文的点路径规则（支持 `*` 通配，如 `systemPromptConfig.sections.*.content`）。 */
  contextOmitContentPaths?: readonly string[];
}

export interface FieldPermissionRules {
  excludeFields?: readonly string[];
  readOnlyFields?: readonly string[];
  allowedFields?: readonly string[];
}

export interface FieldChangeRecord {
  kind: "field";
  path: string;
  previousValue: unknown;
  appliedValue: unknown;
  existedBefore: boolean;
}

export interface ApplyMergePatchOptions<T extends Record<string, unknown>>
  extends FieldPermissionRules {
  fields?: Record<string, unknown>;
  unsetFields?: readonly string[];
  mergeMode?: "merge" | "replace";
  initialState?: Partial<T>;
}

export type ApplyMergePatchResult<T extends Record<string, unknown>> =
  | {
      ok: true;
      nextState: T;
      appliedPaths: string[];
      fieldChanges: FieldChangeRecord[];
    }
  | {
      ok: false;
      nextState: T;
      code: typeof UI_TOOL_ERROR_CODES.FORBIDDEN_FIELD | "invalid_patch";
      message: string;
      forbiddenFields?: string[];
    };

export function isPlainObject(
  value: unknown,
): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    return false;
  if (value instanceof Date) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function deepClone<T>(value: T): T {
  if (value === null || typeof value !== "object") return value;
  if (value instanceof Date) return new Date(value.getTime()) as T;
  if (Array.isArray(value)) return value.map((item) => deepClone(item)) as T;
  const result: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (!FORBIDDEN_SEGMENTS.has(key)) {
      result[key] = deepClone(entry);
    }
  }
  return result as T;
}

/**
 * 值相等深度比较：显式兼容 `Date`（按时间戳）与 `NaN`（按 `Object.is`）。
 */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (
    a === null ||
    b === null ||
    typeof a !== "object" ||
    typeof b !== "object"
  ) {
    return false;
  }
  if (a instanceof Date && b instanceof Date) {
    return Object.is(a.getTime(), b.getTime());
  }
  if (a instanceof Date || b instanceof Date) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length)
      return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  const recA = a as Record<string, unknown>;
  const recB = b as Record<string, unknown>;
  const keysA = Object.keys(recA).filter((k) => recA[k] !== undefined);
  const keysB = Object.keys(recB).filter((k) => recB[k] !== undefined);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(recB, key)) return false;
    if (!deepEqual(recA[key], recB[key])) return false;
  }
  return true;
}

/**
 * 判断字段路径是否命中权限规则：
 * - 精确匹配或前缀匹配（如 `company` 命中 `company.name`）
 * - 支持数组通配规则（如 `items.*.approver` 命中 `items.0.approver` 与 `items.approver`）
 */
export function matchesFieldRule(fieldPath: string, rule: string): boolean {
  if (fieldPath === rule || fieldPath.startsWith(`${rule}.`)) return true;
  if (!rule.includes(".*")) return false;
  const ruleSegs = rule.split(".");
  const pathSegs = fieldPath.split(".");
  if (pathSegs.length < ruleSegs.length) {
    const compactRule = ruleSegs.filter((seg) => seg !== "*").join(".");
    return fieldPath === compactRule || fieldPath.startsWith(`${compactRule}.`);
  }
  for (let i = 0; i < ruleSegs.length; i += 1) {
    const r = ruleSegs[i]!;
    if (r !== "*" && r !== pathSegs[i]) return false;
  }
  return true;
}

export function validateFieldPermissions(
  targetPaths: readonly string[],
  rules: FieldPermissionRules,
):
  | { ok: true }
  | {
      ok: false;
      code: typeof UI_TOOL_ERROR_CODES.FORBIDDEN_FIELD;
      forbiddenFields: string[];
      message: string;
    } {
  const excludeFields = rules.excludeFields ?? [];
  const readOnlyFields = rules.readOnlyFields ?? [];
  const allowedFields = rules.allowedFields;
  const forbidden: string[] = [];

  for (const fieldPath of targetPaths) {
    const segments = fieldPath.split(".");
    if (segments.some((seg) => FORBIDDEN_SEGMENTS.has(seg))) {
      forbidden.push(fieldPath);
      continue;
    }
    const isExcluded = excludeFields.some((rule) =>
      matchesFieldRule(fieldPath, rule),
    );
    const isReadOnly = readOnlyFields.some((rule) =>
      matchesFieldRule(fieldPath, rule),
    );
    const isDisallowed =
      allowedFields !== undefined &&
      !allowedFields.some((rule) => matchesFieldRule(fieldPath, rule));
    if (isExcluded || isReadOnly || isDisallowed) {
      forbidden.push(fieldPath);
    }
  }

  if (forbidden.length > 0) {
    const unique = Array.from(new Set(forbidden));
    return {
      ok: false,
      code: UI_TOOL_ERROR_CODES.FORBIDDEN_FIELD,
      forbiddenFields: unique,
      message: `包含禁止修改的只读或受保护字段: ${unique.join(", ")}`,
    };
  }
  return { ok: true };
}

/** 递归展开嵌套对象的所有叶子点路径（数组与 Date 视为叶子节点）。 */
export function collectLeafPaths(
  value: Record<string, unknown>,
  prefix = "",
): string[] {
  const paths: string[] = [];
  for (const [key, entry] of Object.entries(value)) {
    const fullPath = prefix ? `${prefix}.${key}` : key;
    if (isPlainObject(entry) && Object.keys(entry).length > 0) {
      paths.push(...collectLeafPaths(entry, fullPath));
    } else {
      paths.push(fullPath);
    }
  }
  return paths;
}

export function getByFieldPath(
  target: unknown,
  fieldPath: string,
): { exists: boolean; value: unknown } {
  if (!fieldPath) return { exists: true, value: target };
  const segments = fieldPath.split(".");
  let cursor: unknown = target;
  for (const seg of segments) {
    if (FORBIDDEN_SEGMENTS.has(seg)) return { exists: false, value: undefined };
    if (
      cursor === null ||
      cursor === undefined ||
      typeof cursor !== "object"
    ) {
      return { exists: false, value: undefined };
    }
    if (Array.isArray(cursor)) {
      const idx = Number(seg);
      if (!Number.isInteger(idx) || idx < 0 || idx >= cursor.length) {
        return { exists: false, value: undefined };
      }
      cursor = cursor[idx];
    } else {
      const rec = cursor as Record<string, unknown>;
      if (!Object.prototype.hasOwnProperty.call(rec, seg)) {
        return { exists: false, value: undefined };
      }
      cursor = rec[seg];
    }
  }
  return { exists: true, value: cursor };
}

export function setByFieldPath(
  root: Record<string, unknown>,
  fieldPath: string,
  value: unknown,
): boolean {
  const segments = fieldPath.split(".");
  if (
    segments.length === 0 ||
    segments.some((seg) => !seg || FORBIDDEN_SEGMENTS.has(seg))
  ) {
    return false;
  }
  let cursor: Record<string, unknown> = root;
  for (let i = 0; i < segments.length - 1; i += 1) {
    const seg = segments[i]!;
    const existing = cursor[seg];
    if (!isPlainObject(existing)) {
      cursor[seg] = {};
    }
    cursor = cursor[seg] as Record<string, unknown>;
  }
  cursor[segments[segments.length - 1]!] = deepClone(value);
  return true;
}

export function deleteByFieldPath(
  root: Record<string, unknown>,
  fieldPath: string,
): boolean {
  const segments = fieldPath.split(".");
  if (
    segments.length === 0 ||
    segments.some((seg) => !seg || FORBIDDEN_SEGMENTS.has(seg))
  ) {
    return false;
  }
  let cursor: Record<string, unknown> = root;
  for (let i = 0; i < segments.length - 1; i += 1) {
    const seg = segments[i]!;
    const existing = cursor[seg];
    if (!isPlainObject(existing)) return false;
    cursor = existing;
  }
  const leaf = segments[segments.length - 1]!;
  if (!Object.prototype.hasOwnProperty.call(cursor, leaf)) return false;
  delete cursor[leaf];
  return true;
}

/**
 * 递归脱敏：移除匹配 `excludeFields` 的字段（同时支持嵌套对象与数组内对象）。
 */
export function omitExcludedFields<T>(
  value: T,
  excludeFields: readonly string[],
  prefix = "",
): T {
  if (
    excludeFields.length === 0 ||
    value === null ||
    typeof value !== "object"
  ) {
    return deepClone(value);
  }
  if (value instanceof Date) return new Date(value.getTime()) as T;
  if (Array.isArray(value)) {
    return value.map((item, idx) =>
      omitExcludedFields(
        item,
        excludeFields,
        prefix ? `${prefix}.${idx}` : String(idx),
      ),
    ) as T;
  }
  const result: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_SEGMENTS.has(key)) continue;
    const fieldPath = prefix ? `${prefix}.${key}` : key;
    if (excludeFields.some((rule) => matchesFieldRule(fieldPath, rule))) {
      continue;
    }
    result[key] = omitExcludedFields(val, excludeFields, fieldPath);
  }
  return result as T;
}

function preserveProtectedPaths(
  target: Record<string, unknown>,
  source: Record<string, unknown>,
  protectedRules: readonly string[],
  prefix = "",
): void {
  if (protectedRules.length === 0) return;
  for (const [key, val] of Object.entries(source)) {
    if (FORBIDDEN_SEGMENTS.has(key)) continue;
    const fieldPath = prefix ? `${prefix}.${key}` : key;
    if (protectedRules.some((rule) => matchesFieldRule(fieldPath, rule))) {
      setByFieldPath(target, fieldPath, val);
      continue;
    }
    if (isPlainObject(val)) {
      preserveProtectedPaths(target, val, protectedRules, fieldPath);
    }
  }
}

/**
 * 原子执行 Merge Patch（`fields` 部分合并 + `unsetFields` 删除 + `mergeMode: "merge" | "replace"`）。
 *
 * - `replace` 模式以 `initialState`（缺省为 `{}`）打底，并自动保留 `readOnlyFields` 与 `excludeFields` 当前值。
 * - 返回精确的 `FieldChangeRecord[]` 供确定性单步撤销使用。
 */
export function applyMergePatch<T extends Record<string, unknown>>(
  state: T,
  options: ApplyMergePatchOptions<T>,
): ApplyMergePatchResult<T> {
  const mergeMode = options.mergeMode ?? "merge";
  const fields = options.fields;
  const unsetFields = options.unsetFields ?? [];

  if (fields !== undefined && !isPlainObject(fields)) {
    return {
      ok: false,
      nextState: state,
      code: "invalid_patch",
      message: "参数 fields 必须是普通对象",
    };
  }

  const fieldPaths = fields ? collectLeafPaths(fields) : [];
  const allTargetPaths = [...fieldPaths, ...unsetFields];
  const perm = validateFieldPermissions(allTargetPaths, options);
  if (!perm.ok) {
    return {
      ok: false,
      nextState: state,
      code: perm.code,
      message: perm.message,
      forbiddenFields: perm.forbiddenFields,
    };
  }

  const protectedRules = [
    ...(options.excludeFields ?? []),
    ...(options.readOnlyFields ?? []),
  ];
  const working: Record<string, unknown> =
    mergeMode === "replace"
      ? deepClone((options.initialState ?? {}) as Record<string, unknown>)
      : deepClone(state);

  if (mergeMode === "replace") {
    preserveProtectedPaths(working, state, protectedRules);
  }

  for (const path of fieldPaths) {
    const incoming = getByFieldPath(fields, path);
    if (!setByFieldPath(working, path, incoming.value)) {
      return {
        ok: false,
        nextState: state,
        code: "invalid_patch",
        message: `非法字段路径: ${path}`,
      };
    }
  }

  for (const path of unsetFields) {
    const segments = path.split(".");
    if (segments.some((seg) => !seg || FORBIDDEN_SEGMENTS.has(seg))) {
      return {
        ok: false,
        nextState: state,
        code: "invalid_patch",
        message: `非法删除字段路径: ${path}`,
      };
    }
    deleteByFieldPath(working, path);
  }

  const candidatePaths = new Set<string>(allTargetPaths);
  if (mergeMode === "replace") {
    for (const oldPath of collectLeafPaths(state)) {
      if (!protectedRules.some((rule) => matchesFieldRule(oldPath, rule))) {
        candidatePaths.add(oldPath);
      }
    }
    for (const newPath of collectLeafPaths(working)) {
      if (!protectedRules.some((rule) => matchesFieldRule(newPath, rule))) {
        candidatePaths.add(newPath);
      }
    }
  }

  const fieldChanges: FieldChangeRecord[] = [];
  const appliedPaths: string[] = [];
  for (const path of candidatePaths) {
    const before = getByFieldPath(state, path);
    const after = getByFieldPath(working, path);
    if (
      before.exists === after.exists &&
      deepEqual(before.value, after.value)
    ) {
      continue;
    }
    appliedPaths.push(path);
    fieldChanges.push({
      kind: "field",
      path,
      previousValue: deepClone(before.value),
      appliedValue: deepClone(after.value),
      existedBefore: before.exists,
    });
  }

  return {
    ok: true,
    nextState: working as T,
    appliedPaths,
    fieldChanges,
  };
}

function foldStringsForContext(
  value: unknown,
  path: string,
  maxStringLength: number,
  omitContentPaths: readonly string[],
): unknown {
  if (typeof value === "string") {
    if (
      path &&
      value.length > 0 &&
      omitContentPaths.some((rule) => matchesFieldRule(path, rule))
    ) {
      return {
        __omitted: true,
        length: value.length,
        preview: value.length > 80 ? `${value.slice(0, 80)}…` : value,
        hint: `正文已折叠，如需阅读完整原文请调用 get_state 并传入 fields: ["${path}"]`,
      };
    }
    if (
      maxStringLength > 0 &&
      Number.isFinite(maxStringLength) &&
      value.length > maxStringLength
    ) {
      const readHint = path
        ? `；如需原文请调用 get_state 并传入 fields: ["${path}"]`
        : "";
      return `${value.slice(0, maxStringLength)}…[已截断，共 ${value.length} 字符${readHint}]`;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item, idx) =>
      foldStringsForContext(
        item,
        path ? `${path}.${idx}` : String(idx),
        maxStringLength,
        omitContentPaths,
      ),
    );
  }
  if (isPlainObject(value)) {
    // 已由集合摘要投影生成的哨兵节点保留原结构，只对内部条目应用字符串折叠
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      const nextPath = path ? `${path}.${k}` : k;
      out[k] = foldStringsForContext(
        v,
        nextPath,
        maxStringLength,
        omitContentPaths,
      );
    }
    return out;
  }
  return value;
}

/**
 * 脱敏、按 `collectionFields` 对大集合执行摘要投影（默认超 20 条裁剪），并对长文本与显式折叠路径做上下文瘦身。
 */
export function projectStateForContext(
  state: Record<string, unknown>,
  collectionFields?: Record<string, CollectionFieldConfig>,
  excludeFields: readonly string[] = [],
  options?: ProjectStateForContextOptions,
): Record<string, unknown> {
  const sanitized = omitExcludedFields(state, excludeFields);

  if (collectionFields) {
    for (const [fieldName, config] of Object.entries(collectionFields)) {
      const raw = sanitized[fieldName];
      if (!Array.isArray(raw)) continue;
      const maxInline = config.maxInlineItems ?? DEFAULT_MAX_INLINE_ITEMS;
      if (raw.length <= maxInline) continue;

      const labelFields =
        config.labelFields && config.labelFields.length > 0
          ? config.labelFields
          : DEFAULT_LABEL_FIELDS;
      const summaryKeys = new Set<string>([
        ...(config.keyField ? [config.keyField] : []),
        ...labelFields,
        ...(config.summaryFields ?? []),
      ]);

      sanitized[fieldName] = {
        __projected: true,
        totalCount: raw.length,
        shownCount: maxInline,
        truncated: true,
        items: raw.slice(0, maxInline).map((entry, idx) => {
          if (!entry || typeof entry !== "object") {
            return { index: idx, value: entry };
          }
          const record = entry as Record<string, unknown>;
          const projectedItem: Record<string, unknown> = { index: idx };
          for (const key of summaryKeys) {
            if (
              Object.prototype.hasOwnProperty.call(record, key) &&
              record[key] !== undefined
            ) {
              projectedItem[key] = record[key];
            }
          }
          return projectedItem;
        }),
      };
    }
  }

  const maxStringLength =
    options?.maxContextStringLength ?? DEFAULT_MAX_CONTEXT_STRING_LENGTH;
  const omitContentPaths = options?.contextOmitContentPaths ?? [];
  return foldStringsForContext(
    sanitized,
    "",
    maxStringLength,
    omitContentPaths,
  ) as Record<string, unknown>;
}

const utf8Encoder = new TextEncoder();

export function measureUtf8Bytes(value: unknown): number {
  return utf8Encoder.encode(JSON.stringify(value)).byteLength;
}

function truncateStringsDeep(value: unknown, maxLen: number): unknown {
  if (typeof value === "string") {
    return value.length > maxLen
      ? `${value.slice(0, maxLen)}…[truncated]`
      : value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => truncateStringsDeep(item, maxLen));
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = truncateStringsDeep(v, maxLen);
    }
    return out;
  }
  return value;
}

function shrinkArraysDeep(value: unknown): boolean {
  let shrunk = false;
  if (Array.isArray(value)) {
    if (value.length > 1) {
      value.length = Math.max(1, Math.floor(value.length / 2));
      shrunk = true;
    }
    for (const item of value) {
      if (shrinkArraysDeep(item)) shrunk = true;
    }
    return shrunk;
  }
  if (isPlainObject(value)) {
    for (const entry of Object.values(value)) {
      if (shrinkArraysDeep(entry)) shrunk = true;
    }
  }
  return shrunk;
}

/**
 * UTF-8 字节级响应体积兜底（默认 28 KiB，低于服务端 `ClientToolResultInput.output` 32 KiB 硬上限），
 * 防止单条超长富文本导致 `POST /chat/client-tool/result` 400 阻塞服务端。
 */
export function guardPayloadBudget<T extends Record<string, unknown>>(
  payload: T,
  maxOutputBytes = DEFAULT_MAX_OUTPUT_BYTES,
): T & { truncated?: boolean; budgetExceeded?: boolean } {
  if (measureUtf8Bytes(payload) <= maxOutputBytes) {
    return payload;
  }

  let working = deepClone(payload) as Record<string, unknown>;
  working.truncated = true;
  working.budgetExceeded = true;

  for (const strLimit of [512, 160, 64]) {
    working = truncateStringsDeep(working, strLimit) as Record<string, unknown>;
    working.truncated = true;
    working.budgetExceeded = true;
    if (measureUtf8Bytes(working) <= maxOutputBytes) {
      return working as T & { truncated?: boolean; budgetExceeded?: boolean };
    }
  }

  for (let round = 0; round < 10; round += 1) {
    const changed = shrinkArraysDeep(working);
    if (measureUtf8Bytes(working) <= maxOutputBytes) {
      return working as T & { truncated?: boolean; budgetExceeded?: boolean };
    }
    if (!changed) break;
  }

  return {
    truncated: true,
    budgetExceeded: true,
    code: UI_TOOL_ERROR_CODES.PAYLOAD_TOO_LARGE,
    message:
      "返回结果超出单次传输体积预算，请使用 fields 或 collectionField + search/limit 分页读取指定内容。",
  } as unknown as T & { truncated?: boolean; budgetExceeded?: boolean };
}

/** 递归展平 react-hook-form 的嵌套 `dirtyFields` 为点路径列表（如 `headers.0.key`）。 */
export function flattenDirtyFields(
  dirtyFields: Record<string, unknown>,
  prefix = "",
  out: string[] = [],
): string[] {
  for (const [key, value] of Object.entries(dirtyFields)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value === true) {
      out.push(path);
    } else if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i += 1) {
        const entry = value[i];
        const itemPath = `${path}.${i}`;
        if (entry === true) {
          out.push(itemPath);
        } else if (entry && typeof entry === "object") {
          flattenDirtyFields(entry as Record<string, unknown>, itemPath, out);
        }
      }
    } else if (value && typeof value === "object") {
      flattenDirtyFields(value as Record<string, unknown>, path, out);
    }
  }
  return out;
}

/**
 * 对比前后两次状态快照，提取精确变更路径（带引用相等 `===` 短路以保障大集合高频输入性能）：
 * - 标量/嵌套对象：`title`、`company.name`
 * - 有 `keyField` 的集合：`${field}::${key}::${prop}` / `${field}::${key}::__item`
 * - 无 `keyField` 的集合：`${field}::index:${i}::${prop}` / `${field}::structure`
 */
export function diffStateChanges(
  prevState: Record<string, unknown>,
  nextState: Record<string, unknown>,
  collectionFields?: Record<string, CollectionFieldConfig>,
  prefix = "",
): string[] {
  if (prevState === nextState) return [];
  const changes: string[] = [];
  const keys = new Set<string>([
    ...Object.keys(prevState),
    ...Object.keys(nextState),
  ]);

  for (const key of keys) {
    if (FORBIDDEN_SEGMENTS.has(key)) continue;
    const prevVal = prevState[key];
    const nextVal = nextState[key];
    if (Object.is(prevVal, nextVal)) continue;

    const fullPath = prefix ? `${prefix}.${key}` : key;

    if (Array.isArray(prevVal) && Array.isArray(nextVal)) {
      const colConfig = !prefix ? collectionFields?.[key] : undefined;
      if (colConfig?.keyField) {
        const keyField = colConfig.keyField;
        const prevByKey = new Map<string | number, Record<string, unknown>>();
        const nextByKey = new Map<string | number, Record<string, unknown>>();
        for (const item of prevVal) {
          if (item && typeof item === "object") {
            const k = (item as Record<string, unknown>)[keyField];
            if (typeof k === "string" || typeof k === "number") {
              prevByKey.set(k, item as Record<string, unknown>);
            }
          }
        }
        for (const item of nextVal) {
          if (item && typeof item === "object") {
            const k = (item as Record<string, unknown>)[keyField];
            if (typeof k === "string" || typeof k === "number") {
              nextByKey.set(k, item as Record<string, unknown>);
            }
          }
        }
        const allItemKeys = new Set<string | number>([
          ...prevByKey.keys(),
          ...nextByKey.keys(),
        ]);
        let structureChanged = prevVal.length !== nextVal.length;
        for (const itemKey of allItemKeys) {
          const pItem = prevByKey.get(itemKey);
          const nItem = nextByKey.get(itemKey);
          if (pItem === nItem) continue;
          if (!pItem || !nItem) {
            structureChanged = true;
            changes.push(`${fullPath}::${String(itemKey)}::__item`);
            continue;
          }
          const propKeys = new Set<string>([
            ...Object.keys(pItem),
            ...Object.keys(nItem),
          ]);
          for (const prop of propKeys) {
            if (Object.is(pItem[prop], nItem[prop])) continue;
            if (!deepEqual(pItem[prop], nItem[prop])) {
              changes.push(`${fullPath}::${String(itemKey)}::${prop}`);
            }
          }
        }
        if (structureChanged) {
          changes.push(`${fullPath}::structure`);
        }
        continue;
      }

      const maxLen = Math.max(prevVal.length, nextVal.length);
      if (prevVal.length !== nextVal.length) {
        changes.push(`${fullPath}::structure`);
      }
      for (let i = 0; i < maxLen; i += 1) {
        const pItem = prevVal[i];
        const nItem = nextVal[i];
        if (Object.is(pItem, nItem)) continue;
        if (isPlainObject(pItem) && isPlainObject(nItem)) {
          const propKeys = new Set<string>([
            ...Object.keys(pItem),
            ...Object.keys(nItem),
          ]);
          for (const prop of propKeys) {
            if (Object.is(pItem[prop], nItem[prop])) continue;
            if (!deepEqual(pItem[prop], nItem[prop])) {
              changes.push(`${fullPath}::index:${i}::${prop}`);
            }
          }
        } else if (!deepEqual(pItem, nItem)) {
          changes.push(`${fullPath}.${i}`);
        }
      }
      continue;
    }

    if (isPlainObject(prevVal) && isPlainObject(nextVal)) {
      changes.push(...diffStateChanges(prevVal, nextVal, undefined, fullPath));
      continue;
    }

    if (!deepEqual(prevVal, nextVal)) {
      changes.push(fullPath);
    }
  }

  return changes;
}
