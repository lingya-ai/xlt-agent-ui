/**
 * 零依赖 RFC 6902 JSON Patch（add / replace / remove）与 RFC 6901 JSON Pointer 实现。
 *
 * 专为前端表单与页面状态增量更新设计：
 * - 严格防护原型链污染（拒绝 `__proto__`、`constructor`、`prototype`）
 * - 不可变更新（仅浅拷贝受影响分支，不原地修改原对象）
 * - 原子执行（任一操作失败则整体回滚并返回详细错误列表）
 */

export type JsonPatchOpType = "add" | "replace" | "remove";

export interface JsonPatchOp {
  op: JsonPatchOpType;
  path: string;
  value?: unknown;
}

export interface JsonPatchError {
  index: number;
  path: string;
  message: string;
}

export interface JsonPatchResult<T> {
  ok: boolean;
  nextState: T;
  appliedPaths: string[];
  previousValues: Record<string, unknown>;
  errors: JsonPatchError[];
}

const FORBIDDEN_SEGMENTS = new Set(["__proto__", "constructor", "prototype"]);

/** 按 RFC 6901 解码 JSON Pointer 片段（先 ~1 后 ~0）。 */
export function decodeJsonPointer(pointer: string): string[] {
  if (pointer === "") return [];
  if (!pointer.startsWith("/")) {
    throw new Error(`非法 JSON Pointer（必须以 '/' 开头）: ${pointer}`);
  }
  return pointer
    .slice(1)
    .split("/")
    .map((segment) => segment.replace(/~1/g, "/").replace(/~0/g, "~"));
}

/** 按 RFC 6901 将路径段编码为 JSON Pointer。 */
export function encodeJsonPointer(segments: readonly (string | number)[]): string {
  if (segments.length === 0) return "";
  return (
    "/" +
    segments
      .map((segment) => String(segment).replace(/~/g, "~0").replace(/\//g, "~1"))
      .join("/")
  );
}

/** 将 JSON Pointer（如 `/items/0/amount`）转为 react-hook-form 点路径（如 `items.0.amount`）。 */
export function pointerToFieldPath(pointer: string): string {
  return decodeJsonPointer(pointer).join(".");
}

/** 读取 JSON Pointer 指向的当前值；路径不存在时返回 undefined。 */
export function getByJsonPointer(target: unknown, pointer: string): unknown {
  const segments = decodeJsonPointer(pointer);
  let cursor: unknown = target;
  for (const segment of segments) {
    if (FORBIDDEN_SEGMENTS.has(segment)) return undefined;
    if (cursor === null || cursor === undefined || typeof cursor !== "object") {
      return undefined;
    }
    if (Array.isArray(cursor)) {
      const idx = parseArrayIndex(segment);
      if (idx === null || idx < 0 || idx >= cursor.length) return undefined;
      cursor = cursor[idx];
    } else {
      const record = cursor as Record<string, unknown>;
      if (!Object.prototype.hasOwnProperty.call(record, segment)) return undefined;
      cursor = record[segment];
    }
  }
  return cursor;
}

function parseArrayIndex(segment: string): number | null {
  if (!/^(0|[1-9][0-9]*)$/.test(segment)) return null;
  const num = Number(segment);
  return Number.isSafeInteger(num) ? num : null;
}

function deepClone<T>(value: T): T {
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

function validateSegments(segments: string[], path: string): string | null {
  if (segments.length === 0) {
    return `不支持直接替换根节点: ${path}`;
  }
  for (const segment of segments) {
    if (FORBIDDEN_SEGMENTS.has(segment)) {
      return `禁止访问受保护属性段 '${segment}': ${path}`;
    }
  }
  return null;
}

function applySingleOp(
  root: Record<string, unknown>,
  op: JsonPatchOp,
): { error?: string; previousValue?: unknown } {
  if (op.op !== "add" && op.op !== "replace" && op.op !== "remove") {
    return { error: `不支持的 JSON Patch 操作类型: ${String(op.op)}` };
  }
  let segments: string[];
  try {
    segments = decodeJsonPointer(op.path);
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
  const segError = validateSegments(segments, op.path);
  if (segError) return { error: segError };

  let parent: unknown = root;
  for (let i = 0; i < segments.length - 1; i += 1) {
    const segment = segments[i]!;
    if (parent === null || parent === undefined || typeof parent !== "object") {
      return { error: `父路径不存在或非容器对象: ${op.path}` };
    }
    if (Array.isArray(parent)) {
      const idx = parseArrayIndex(segment);
      if (idx === null || idx >= parent.length) {
        return { error: `数组索引越界 '${segment}': ${op.path}` };
      }
      parent = parent[idx];
    } else {
      const record = parent as Record<string, unknown>;
      if (!Object.prototype.hasOwnProperty.call(record, segment)) {
        if (op.op === "add") {
          // 为嵌套表单对象自动补齐中间对象，提升 AI 填表容错性
          const nextSegment = segments[i + 1]!;
          const isNextArray = nextSegment === "-" || parseArrayIndex(nextSegment) !== null;
          record[segment] = isNextArray ? [] : {};
        } else {
          return { error: `父路径字段不存在 '${segment}': ${op.path}` };
        }
      }
      parent = record[segment];
    }
  }

  if (parent === null || parent === undefined || typeof parent !== "object") {
    return { error: `目标父节点不是对象或数组: ${op.path}` };
  }

  const leaf = segments[segments.length - 1]!;
  if (Array.isArray(parent)) {
    if (op.op === "add") {
      if (leaf === "-") {
        parent.push(deepClone(op.value));
        return { previousValue: undefined };
      }
      const idx = parseArrayIndex(leaf);
      if (idx === null || idx > parent.length) {
        return { error: `数组插入索引非法 '${leaf}': ${op.path}` };
      }
      parent.splice(idx, 0, deepClone(op.value));
      return { previousValue: undefined };
    }
    const idx = parseArrayIndex(leaf);
    if (idx === null || idx >= parent.length) {
      return { error: `数组索引越界 '${leaf}': ${op.path}` };
    }
    const previousValue = deepClone(parent[idx]);
    if (op.op === "replace") {
      parent[idx] = deepClone(op.value);
    } else {
      parent.splice(idx, 1);
    }
    return { previousValue };
  }

  const record = parent as Record<string, unknown>;
  const exists = Object.prototype.hasOwnProperty.call(record, leaf);
  const previousValue = exists ? deepClone(record[leaf]) : undefined;
  if (op.op === "replace" && !exists) {
    // 若表单字段尚未初始化（如可选字段为 undefined），允许作为赋值处理但仍记录原值为 undefined
    record[leaf] = deepClone(op.value);
    return { previousValue: undefined };
  }
  if (op.op === "remove") {
    if (!exists) {
      return { error: `待删除字段不存在: ${op.path}` };
    }
    delete record[leaf];
    return { previousValue };
  }
  record[leaf] = deepClone(op.value);
  return { previousValue };
}

/**
 * 原子应用一组 RFC 6902 Patch 操作；若任何一项失败则保持原对象不变并返回错误列表。
 */
export function applyJsonPatch<T extends Record<string, unknown>>(
  state: T,
  ops: readonly JsonPatchOp[],
): JsonPatchResult<T> {
  const working = deepClone(state);
  const appliedPaths: string[] = [];
  const previousValues: Record<string, unknown> = {};
  const errors: JsonPatchError[] = [];

  for (let i = 0; i < ops.length; i += 1) {
    const op = ops[i]!;
    const res = applySingleOp(working, op);
    if (res.error) {
      errors.push({ index: i, path: op.path, message: res.error });
    } else {
      appliedPaths.push(op.path);
      if (!(op.path in previousValues)) {
        previousValues[op.path] = res.previousValue;
      }
    }
  }

  if (errors.length > 0) {
    return {
      ok: false,
      nextState: state,
      appliedPaths: [],
      previousValues: {},
      errors,
    };
  }

  return {
    ok: true,
    nextState: working,
    appliedPaths,
    previousValues,
    errors: [],
  };
}
