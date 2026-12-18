/**
 * AG-UI / `ui_*` 客户端工具统一契约规范、标准错误码与框架无关的脏表单导航守卫。
 *
 * 零 React / 路由框架依赖，可直接复用于 Next.js、Vite、React Router 或自定义业务工具。
 */

export const UI_TOOL_ERROR_CODES = {
  DIRTY_FORM_ACTIVE: "dirty_form_active",
  NOT_FOUND: "not_found",
  AMBIGUOUS_MATCH: "ambiguous_match",
  CONFLICT_USER_EDITED: "conflict_user_edited",
  EXCLUSIVE_PARAMS: "exclusive_params",
  FORBIDDEN_FIELD: "forbidden_field",
  PAYLOAD_TOO_LARGE: "payload_too_large",
} as const;

export type UiToolErrorCode = (typeof UI_TOOL_ERROR_CODES)[keyof typeof UI_TOOL_ERROR_CODES];

export interface NavigationGuardInput {
  /** 当前页面路径（例如 `/requirements/84/edit`）。 */
  currentRoute: string;
  /** 目标页面路径。 */
  targetRoute: string;
  /** 当前编辑/视图模式（可选，例如 `"quick"` / `"detailed"`）。 */
  currentMode?: string | null;
  /** 目标编辑/视图模式（可选）。 */
  targetMode?: string | null;
  /** 当前存在未保存改动的表单标识列表。 */
  dirtyForms?: readonly string[];
  /** 当前存在未保存改动的具体字段路径列表。 */
  dirtyFieldNames?: readonly string[];
  /** 显式未保存标记（缺省时由 dirtyForms / dirtyFieldNames 推导）。 */
  hasUnsavedChanges?: boolean;
}

export type NavigationGuardResult =
  | {
      decision: "noop_same_route";
      currentRoute: string;
      targetRoute: string;
    }
  | {
      decision: "allow_navigate";
      currentRoute: string;
      targetRoute: string;
    }
  | {
      decision: "blocked_dirty_form";
      code: typeof UI_TOOL_ERROR_CODES.DIRTY_FORM_ACTIVE;
      message: string;
      currentRoute: string;
      targetRoute: string;
      currentMode: string | null;
      targetMode: string | null;
      dirtyForms: string[];
      dirtyFieldNames: string[];
    };

function normalizeRoute(route: string): string {
  const trimmed = route.trim();
  if (trimmed === "" || trimmed === "/") return "/";
  return trimmed.replace(/\/+$/, "");
}

/**
 * 评估跨页/跨模式跳转是否应被脏表单守卫拦截。
 *
 * - 同页同模式返回 `noop_same_route`（放行同页局部微调，绝不因脏表单拦截）；
 * - 跨页或跨模式且无未保存改动返回 `allow_navigate`；
 * - 跨页或跨模式且存在未保存改动返回 `blocked_dirty_form` 与标准错误码 `dirty_form_active`。
 */
export function evaluateNavigationGuard(input: NavigationGuardInput): NavigationGuardResult {
  const currentRoute = normalizeRoute(input.currentRoute);
  const targetRoute = normalizeRoute(input.targetRoute);
  const currentMode = input.currentMode ?? null;
  const targetMode = input.targetMode ?? null;

  const sameRoute = currentRoute === targetRoute;
  const sameMode = targetMode === null || currentMode === targetMode;

  if (sameRoute && sameMode) {
    return {
      decision: "noop_same_route",
      currentRoute,
      targetRoute,
    };
  }

  const dirtyForms = [...(input.dirtyForms ?? [])];
  const dirtyFieldNames = [...(input.dirtyFieldNames ?? [])];
  const isDirty =
    input.hasUnsavedChanges === true || dirtyForms.length > 0 || dirtyFieldNames.length > 0;

  if (!isDirty) {
    return {
      decision: "allow_navigate",
      currentRoute,
      targetRoute,
    };
  }

  return {
    decision: "blocked_dirty_form",
    code: UI_TOOL_ERROR_CODES.DIRTY_FORM_ACTIVE,
    message: "当前表单存在未保存修改，切换页面或模式可能导致草稿丢失，请先保存或由用户确认后再跳转。",
    currentRoute,
    targetRoute,
    currentMode,
    targetMode,
    dirtyForms,
    dirtyFieldNames,
  };
}

export interface BuildUiToolDescriptionOptions {
  /** 业务对象或表单/状态名称（例如 `差旅报销单`、`岗位编辑表单`）。 */
  targetName: string;
  /** 职责描述覆盖（缺省使用标准草稿微调口径）。 */
  responsibility?: string;
  /** 是否启用了集合增量操作（collectionOps / *Ops）。 */
  supportsCollectionOps?: boolean;
  /** 集合操作字段名列表（如 `["workAddressOps", "itemOps"]` 或 `["items"]`）。 */
  collectionFieldNames?: readonly string[];
  /** 是否支持 `mergeMode: "merge" | "replace"`。 */
  supportsMergeMode?: boolean;
  /** 额外的业务补充说明。 */
  extraNotes?: string;
}

/**
 * 构造符合 AG-UI 四要素契约的工具描述文本（职责 / 合并语义 / 脏表单边界 / 纠偏闭环），
 * 消除模型在同页脏表单场景下的过度保守退缩。
 */
export function buildUiToolDescription(options: BuildUiToolDescriptionOptions): string {
  const responsibility =
    options.responsibility ??
    `仅更新前端「${options.targetName}」当前草稿或视图状态，绝不直接触发后端保存或提交。`;

  const mergeParts: string[] = [
    "标量与嵌套对象字段默认部分合并（fields），未传入字段保留当前前端内存值；删除字段使用 unsetFields",
  ];
  if (options.supportsCollectionOps) {
    const names =
      options.collectionFieldNames && options.collectionFieldNames.length > 0
        ? `（已声明集合：${options.collectionFieldNames.join("、")}）`
        : "";
    mergeParts.push(
      `子集合微调优先使用 collectionOps 按主键/标签单点增删改${names}，与整组数组覆盖互斥，支持与标量字段在单次调用中原子完成`,
    );
  }
  if (options.supportsMergeMode) {
    mergeParts.push(
      '支持 mergeMode（"merge" 保留已有条件并增量合并，"replace" 基于初始状态重设可写条件）',
    );
  }

  const lines = [
    `[职责] ${responsibility}`,
    `[合并语义] ${mergeParts.join("；")}。`,
    "[脏表单边界] 同页微调直接合并到当前内存草稿，不会被 hasUnsavedChanges 拦截，也不会覆盖未提及的用户手改字段；仅跨页或跨模式切换受脏表单守卫限制。",
    "[纠偏闭环] 每次写入需携带当前上下文中的 baseRevision；若返回 conflictFields、ambiguousCandidates 或 validationErrors，请基于返回体中的最新快照或候选列表二次精确调用。",
  ];

  if (options.extraNotes && options.extraNotes.trim().length > 0) {
    lines.push(`[补充] ${options.extraNotes.trim()}`);
  }

  return lines.join("\n");
}
