import type { CollectionChangeRecord } from "./collection-ops";
import {
  deepClone,
  deepEqual,
  deleteByFieldPath,
  getByFieldPath,
  setByFieldPath,
  type FieldChangeRecord,
} from "./state-patch";

/**
 * 值比对驱动的确定性单步无损撤销引擎。
 *
 * - 标量/嵌套字段：比对 `deepEqual(currentValue, appliedValue)`，用户二次编辑过的字段跳过不覆盖；
 * - 集合字段：单步多 Op 按 LIFO 逆序回滚；有 `keyField` 按主键确定性还原，无 `keyField` 发生结构漂移时诚实报告 `unrevertableFields`；
 * - 零 React / RHF 依赖，可供自定义业务宿主直接复用。
 */

export type StateChangeRecord = FieldChangeRecord | CollectionChangeRecord;

export interface UndoStepRecord {
  id: string;
  revisionBefore: string;
  revisionAfter: string;
  appliedPaths: string[];
  previousSnapshot: Record<string, unknown>;
  changes: StateChangeRecord[];
  reason?: string;
  timestamp: number;
}

export interface UndoStepResult<TState> {
  undone: boolean;
  nextState: TState;
  revertedPaths: string[];
  /** AI 写入后已被用户或外部二次修改，已跳过覆盖以保护手改。 */
  skippedUserEditedFields: string[];
  /** 无 keyField 且数组已发生结构漂移，无法确定性还原的集合字段。 */
  unrevertableFields: string[];
}

export interface ApplyUndoStepOptions {
  /** 强制覆盖回滚（忽略用户二次编辑保护）。默认 `false`。 */
  force?: boolean;
}

function undoCollectionRecord(
  working: Record<string, unknown>,
  record: CollectionChangeRecord,
  force: boolean,
  revertedPaths: string[],
  skippedUserEditedFields: string[],
  unrevertableFields: string[],
): void {
  const currentRaw = working[record.fieldName];
  if (!Array.isArray(currentRaw)) {
    unrevertableFields.push(record.fieldName);
    return;
  }

  const list = currentRaw.map((item) => (item && typeof item === "object" ? deepClone(item) : item)) as Record<
    string,
    unknown
  >[];

  // 无 keyField 时，若当前数组长度偏离写入后的快照且非强制模式，拒绝猜测下标
  if (!record.keyField && !force && list.length !== record.lengthAfterApply) {
    unrevertableFields.push(record.fieldName);
    return;
  }

  let collectionMutated = false;

  // 单步多 Op 严格按 LIFO 逆序回滚
  for (let i = record.entries.length - 1; i >= 0; i -= 1) {
    const entry = record.entries[i]!;

    if (entry.action === "updated") {
      const targetIdx =
        record.keyField && entry.key !== undefined
          ? list.findIndex((item) => item?.[record.keyField!] === entry.key)
          : entry.index;

      const labelId = entry.key !== undefined ? String(entry.key) : String(entry.index);
      if (targetIdx < 0 || targetIdx >= list.length) {
        skippedUserEditedFields.push(`${record.fieldName}.${labelId}`);
        continue;
      }

      const target = list[targetIdx]!;
      const existedSet = new Set(entry.previousExistedKeys);
      let entryReverted = false;
      for (const [prop, appliedVal] of Object.entries(entry.appliedPatch)) {
        if (!force && !deepEqual(target[prop], appliedVal)) {
          skippedUserEditedFields.push(`${record.fieldName}.${labelId}.${prop}`);
          continue;
        }
        if (existedSet.has(prop)) {
          target[prop] = deepClone(entry.previousPatch[prop]);
        } else {
          delete target[prop];
        }
        entryReverted = true;
      }
      if (entryReverted) {
        collectionMutated = true;
        revertedPaths.push(`${record.fieldName}.${labelId}`);
      }
      continue;
    }

    if (entry.action === "added") {
      const targetIdx =
        record.keyField && entry.key !== undefined
          ? list.findIndex((item) => item?.[record.keyField!] === entry.key)
          : entry.index;
      const labelId = entry.key !== undefined ? String(entry.key) : String(entry.index);

      if (targetIdx < 0 || targetIdx >= list.length) {
        skippedUserEditedFields.push(`${record.fieldName}.${labelId}`);
        continue;
      }

      if (!force && !deepEqual(list[targetIdx], entry.appliedItem)) {
        skippedUserEditedFields.push(`${record.fieldName}.${labelId}`);
        continue;
      }

      list.splice(targetIdx, 1);
      collectionMutated = true;
      revertedPaths.push(`${record.fieldName}.${labelId}`);
      continue;
    }

    if (entry.action === "removed") {
      const labelId = entry.key !== undefined ? String(entry.key) : String(entry.index);
      if (
        !force &&
        record.keyField &&
        entry.key !== undefined &&
        list.some((item) => item?.[record.keyField!] === entry.key)
      ) {
        // 用户已手工重新添加同主键记录，不重复插入
        skippedUserEditedFields.push(`${record.fieldName}.${labelId}`);
        continue;
      }
      const insertAt = Math.max(0, Math.min(entry.index, list.length));
      list.splice(insertAt, 0, deepClone(entry.previousItem));
      collectionMutated = true;
      revertedPaths.push(`${record.fieldName}.${labelId}`);
    }
  }

  if (collectionMutated) {
    working[record.fieldName] = list;
  }
}

/**
 * 针对当前最新状态执行单步无损撤销。
 */
export function applyUndoStep<TState extends Record<string, unknown>>(
  currentState: TState,
  step: UndoStepRecord,
  options: ApplyUndoStepOptions = {},
): UndoStepResult<TState> {
  const force = options.force === true;
  const working = deepClone(currentState) as Record<string, unknown>;
  const revertedPaths: string[] = [];
  const skippedUserEditedFields: string[] = [];
  const unrevertableFields: string[] = [];

  // 严格按 LIFO 逆序回滚单步内所有变更记录
  for (let i = step.changes.length - 1; i >= 0; i -= 1) {
    const change = step.changes[i]!;
    if (change.kind === "collection") {
      undoCollectionRecord(
        working,
        change,
        force,
        revertedPaths,
        skippedUserEditedFields,
        unrevertableFields,
      );
      continue;
    }

    const current = getByFieldPath(working, change.path);
    const currentValue = current.exists ? current.value : undefined;
    if (!force && !deepEqual(currentValue, change.appliedValue)) {
      skippedUserEditedFields.push(change.path);
      continue;
    }

    if (change.existedBefore) {
      setByFieldPath(working, change.path, change.previousValue);
    } else {
      deleteByFieldPath(working, change.path);
    }
    revertedPaths.push(change.path);
  }

  return {
    undone: revertedPaths.length > 0,
    nextState: working as TState,
    revertedPaths: Array.from(new Set(revertedPaths)),
    skippedUserEditedFields: Array.from(new Set(skippedUserEditedFields)),
    unrevertableFields: Array.from(new Set(unrevertableFields)),
  };
}

/**
 * 框架无关的单步撤销栈，可供自定义业务宿主直接管理多轮 AI 修改历史。
 */
export class StateUndoStack<TState extends Record<string, unknown>> {
  private readonly stack: UndoStepRecord[] = [];

  public constructor(private readonly maxSize = 50) {}

  public push(record: UndoStepRecord): void {
    this.stack.push(record);
    while (this.stack.length > this.maxSize) {
      this.stack.shift();
    }
  }

  public get canUndo(): boolean {
    return this.stack.length > 0;
  }

  public get entries(): readonly UndoStepRecord[] {
    return this.stack;
  }

  public clear(): void {
    this.stack.length = 0;
  }

  public undo(currentState: TState, options?: ApplyUndoStepOptions): UndoStepResult<TState> {
    const last = this.stack.pop();
    if (!last) {
      return {
        undone: false,
        nextState: currentState,
        revertedPaths: [],
        skippedUserEditedFields: [],
        unrevertableFields: [],
      };
    }
    return applyUndoStep(currentState, last, options);
  }
}
