import { z } from "zod";

import { workspaceNonFileArtifactSchema } from "../hooks/use-chat/workspace-non-file-artifact-schema";
import {
  createWorkspaceTabsState,
  WorkspacePageKind,
  type WorkspaceFilePreviewInput,
  type WorkspacePage,
  type WorkspacePlanPreviewInput,
  type WorkspaceTabsState,
} from "./workspace-tabs-state";

/** 会话工作区 UI 状态版本；不兼容变更时递增，旧记录直接丢弃。 */
export const CHAT_UI_STATE_VERSION = 1 as const;
/** 单条快照序列化上限。 */
export const CHAT_UI_STATE_MAX_BYTES = 32 * 1024;
/** 每个标签页最多保留的会话数。 */
export const CHAT_UI_STATE_MAX_RECORDS = 40;
/** 单会话最多保留的标签数。 */
export const CHAT_UI_STATE_MAX_TABS = 16;
/** 快照有效期；sessionStorage 关闭标签页即失效，TTL 只服务长期不关的标签页。 */
export const CHAT_UI_STATE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const STORAGE_PREFIX = "xiaolingtong:ai-chat-ui-state:";
const IDENTITY_MARKER_PREFIX = "xiaolingtong:ai-chat-ui-state:identity:";
const TAB_ID_STORAGE_KEY = "xiaolingtong:ai-chat-tab-id";

export const workspaceFilePreviewInputSchema = z.object({
  fileId: z.number().int().positive(),
  conversationId: z.string().min(1).max(128).optional(),
  fileName: z.string().max(512).optional(),
  mimeType: z.string().max(255).optional(),
  relativePath: z.string().max(4096).optional(),
}) satisfies z.ZodType<WorkspaceFilePreviewInput>;

export const workspacePlanPreviewInputSchema = z.object({
  messageId: z.string().min(1).max(128),
  previewFileId: z.number().int().positive(),
  conversationId: z.string().min(1).max(128).optional(),
  title: z.string().max(512).optional(),
  version: z.number().int().positive().optional(),
  totalVersions: z.number().int().positive().optional(),
}) satisfies z.ZodType<WorkspacePlanPreviewInput>;

const workspacePageSnapshotSchema = z.discriminatedUnion("kind", [
  z.object({
    key: z.string().max(256),
    kind: z.literal(WorkspacePageKind.Home),
  }),
  z.object({
    key: z.string().max(256),
    kind: z.literal(WorkspacePageKind.Artifacts),
  }),
  z.object({
    key: z.string().max(256),
    kind: z.literal(WorkspacePageKind.Subagents),
  }),
  z.object({
    key: z.string().max(256),
    kind: z.literal(WorkspacePageKind.GoalHistory),
  }),
  z.object({
    key: z.string().max(256),
    kind: z.literal(WorkspacePageKind.Schedules),
  }),
  z.object({
    key: z.string().max(256),
    kind: z.literal(WorkspacePageKind.File),
    file: workspaceFilePreviewInputSchema,
    refreshToken: z.number().int().nonnegative().default(0),
  }),
  z.object({
    key: z.string().max(256),
    kind: z.literal(WorkspacePageKind.NonFileArtifact),
    artifact: workspaceNonFileArtifactSchema,
    refreshToken: z.number().int().nonnegative().default(0),
  }),
  z.object({
    key: z.string().max(256),
    kind: z.literal(WorkspacePageKind.SubagentDetail),
    taskId: z.string().min(1).max(128),
  }),
  z.object({
    key: z.string().max(256),
    kind: z.literal(WorkspacePageKind.CollaborationDetail),
    agentId: z.string().min(1).max(128),
  }),
  z.object({
    key: z.string().max(256),
    kind: z.literal(WorkspacePageKind.PlanPreview),
    plan: workspacePlanPreviewInputSchema,
  }),
]);

export const chatUiStateSnapshotSchema = z.object({
  version: z.literal(CHAT_UI_STATE_VERSION),
  updatedAt: z.number().int().nonnegative(),
  workspace: z.object({
    open: z.boolean(),
    tabsState: z.object({
      tabs: z.array(z.unknown()).max(CHAT_UI_STATE_MAX_TABS * 4),
      activeTabKey: z.string().max(256),
    }),
    selectedPath: z.string().max(4096).optional(),
  }),
});

/** 写入时由存储层补充 version / updatedAt。 */
export type ChatUiStatePayload = {
  workspace: {
    open: boolean;
    tabsState: WorkspaceTabsState;
    selectedPath?: string;
  };
};

export type ChatUiStateSnapshot = ChatUiStatePayload & {
  version: typeof CHAT_UI_STATE_VERSION;
  updatedAt: number;
};

const memorySnapshots = new Map<string, ChatUiStateSnapshot>();
const memoryIdentityMarkers = new Map<string, string>();
let cachedTabId: string | undefined;

/** 生成仅用于本地存储的标签页随机 ID。 */
function createTabId() {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return uuid;
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/** 读取浏览器会话存储；SSR、隐私模式或存储被禁用时返回 undefined。 */
function resolveStorage(): Storage | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    return window.sessionStorage ?? undefined;
  } catch {
    return undefined;
  }
}

/** 当前标签页的匿名身份 ID；首次调用生成并缓存，渲染期与 effect 使用同一个值。 */
export function getAnonymousTabId(): string {
  if (cachedTabId) return cachedTabId;
  if (typeof window === "undefined") return "ssr";
  const storage = resolveStorage();
  if (storage) {
    try {
      const existing = storage.getItem(TAB_ID_STORAGE_KEY);
      if (existing) {
        cachedTabId = existing;
        return existing;
      }
      const next = createTabId();
      storage.setItem(TAB_ID_STORAGE_KEY, next);
      cachedTabId = next;
      return next;
    } catch {
      // 存储不可用时使用模块级内存 ID
    }
  }
  cachedTabId = createTabId();
  return cachedTabId;
}

/** 由作用域和会话生成稳定的存储键。 */
export function chatUiStateKey(scope: string, conversationId: string): string {
  return `${STORAGE_PREFIX}${scope}:${conversationId}`;
}

function isChatUiStateKey(key: string): boolean {
  return key.startsWith(STORAGE_PREFIX) && !key.startsWith(IDENTITY_MARKER_PREFIX);
}

function safeGetItem(key: string): string | null {
  const storage = resolveStorage();
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetItem(key: string, value: string): boolean {
  const storage = resolveStorage();
  if (!storage) return false;
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function safeRemoveItem(key: string): void {
  const storage = resolveStorage();
  if (!storage) return;
  try {
    storage.removeItem(key);
  } catch {
    // 删除失败时由后续写入或 TTL 清理
  }
}

function isExpired(snapshot: ChatUiStateSnapshot, now = Date.now()): boolean {
  return now - snapshot.updatedAt > CHAT_UI_STATE_TTL_MS;
}

function parseSnapshot(value: unknown): ChatUiStateSnapshot | undefined {
  const parsed = chatUiStateSnapshotSchema.safeParse(value);
  if (!parsed.success) return undefined;
  const snapshot = normalizeChatUiStateSnapshot(parsed.data);
  if (!snapshot) return undefined;
  return snapshot;
}

function readByKey(key: string): ChatUiStateSnapshot | undefined {
  const memory = memorySnapshots.get(key);
  if (memory) {
    if (!isExpired(memory)) return memory;
    memorySnapshots.delete(key);
  }

  const raw = safeGetItem(key);
  if (!raw) return undefined;

  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    safeRemoveItem(key);
    return undefined;
  }

  const snapshot = parseSnapshot(value);
  if (!snapshot || isExpired(snapshot)) {
    safeRemoveItem(key);
    return undefined;
  }
  memorySnapshots.set(key, snapshot);
  return snapshot;
}

/** 读取指定会话的 UI 状态。 */
export function readChatUiState(
  scope: string,
  conversationId: string,
): ChatUiStateSnapshot | undefined {
  return readByKey(chatUiStateKey(scope, conversationId));
}

/** 判断指定存储键是否存在未过期快照；用于 flushPending 的 pristine 守卫。 */
export function hasChatUiStateByKey(key: string): boolean {
  return Boolean(readByKey(key));
}

function normalizeWorkspacePage(page: WorkspacePage): WorkspacePage {
  switch (page.kind) {
    case WorkspacePageKind.Home:
    case WorkspacePageKind.Artifacts:
    case WorkspacePageKind.Subagents:
    case WorkspacePageKind.GoalHistory:
    case WorkspacePageKind.Schedules:
      return { key: page.kind, kind: page.kind };
    case WorkspacePageKind.File:
      return {
        key: `file:${page.file.fileId}`,
        kind: page.kind,
        file: { ...page.file },
        refreshToken: 0,
      };
    case WorkspacePageKind.NonFileArtifact:
      return {
        key: `non-file:${page.artifact.kind}:${page.artifact.artifactId}`,
        kind: page.kind,
        artifact: page.artifact,
        refreshToken: 0,
      };
    case WorkspacePageKind.SubagentDetail:
      return {
        key: `subagent:${page.taskId}`,
        kind: page.kind,
        taskId: page.taskId,
      };
    case WorkspacePageKind.CollaborationDetail:
      return {
        key: `collaboration:${page.agentId}`,
        kind: page.kind,
        agentId: page.agentId,
      };
    case WorkspacePageKind.PlanPreview:
      return {
        key: `plan:${page.plan.messageId}:${page.plan.previewFileId}`,
        kind: page.kind,
        plan: { ...page.plan },
      };
  }
}

function limitTabs(
  tabs: WorkspacePage[],
  activeTabKey: string,
): WorkspacePage[] {
  if (tabs.length <= CHAT_UI_STATE_MAX_TABS) return tabs;
  const limited = tabs.slice(0, CHAT_UI_STATE_MAX_TABS);
  if (!limited.some((page) => page.key === activeTabKey)) {
    const active = tabs.find((page) => page.key === activeTabKey);
    if (active) limited[CHAT_UI_STATE_MAX_TABS - 1] = active;
  }
  return limited;
}

/** 校验并归一化外部快照；单条坏标签只丢该标签，不让整条快照失效。 */
export function normalizeChatUiStateSnapshot(
  value: unknown,
): ChatUiStateSnapshot | undefined {
  const parsed = chatUiStateSnapshotSchema.safeParse(value);
  if (!parsed.success) return undefined;

  const pages: WorkspacePage[] = [];
  const seen = new Set<string>();
  for (const rawTab of parsed.data.workspace.tabsState.tabs) {
    const page = workspacePageSnapshotSchema.safeParse(rawTab);
    if (!page.success) continue;
    const normalized = normalizeWorkspacePage(page.data);
    if (seen.has(normalized.key)) continue;
    seen.add(normalized.key);
    pages.push(normalized);
  }

  const homePage: WorkspacePage = {
    key: WorkspacePageKind.Home,
    kind: WorkspacePageKind.Home,
  };
  const homeIndex = pages.findIndex(
    (page) => page.kind === WorkspacePageKind.Home,
  );
  if (homeIndex < 0) pages.unshift(homePage);
  else if (homeIndex > 0) pages.unshift(...pages.splice(homeIndex, 1));

  const limited = limitTabs(pages, parsed.data.workspace.tabsState.activeTabKey);
  const activeTabKey = limited.some(
    (page) => page.key === parsed.data.workspace.tabsState.activeTabKey,
  )
    ? parsed.data.workspace.tabsState.activeTabKey
    : (limited[0]?.key ?? WorkspacePageKind.Home);

  return {
    version: CHAT_UI_STATE_VERSION,
    updatedAt: parsed.data.updatedAt,
    workspace: {
      open: parsed.data.workspace.open,
      tabsState: { tabs: limited, activeTabKey },
      selectedPath: parsed.data.workspace.selectedPath,
    },
  };
}

/** 构造写入载荷；tabs 超过上限时保留 home 与当前活动标签。 */
export function createChatUiStatePayload(input: {
  open: boolean;
  tabsState: WorkspaceTabsState;
  selectedPath?: string;
}): ChatUiStatePayload {
  const tabs = limitTabs(input.tabsState.tabs, input.tabsState.activeTabKey);
  const activeTabKey = tabs.some(
    (page) => page.key === input.tabsState.activeTabKey,
  )
    ? input.tabsState.activeTabKey
    : (tabs[0]?.key ?? WorkspacePageKind.Home);
  return {
    workspace: {
      open: input.open,
      tabsState: { tabs, activeTabKey },
      selectedPath: input.selectedPath,
    },
  };
}

/** 判断载荷是否等于初始默认状态：关闭工作区且只有开始页。 */
export function isPristineChatUiState(payload: ChatUiStatePayload): boolean {
  const { open, tabsState, selectedPath } = payload.workspace;
  return (
    !open &&
    !selectedPath &&
    tabsState.activeTabKey === WorkspacePageKind.Home &&
    tabsState.tabs.length === 1 &&
    tabsState.tabs[0]?.kind === WorkspacePageKind.Home
  );
}

/** 比较用序列化，必须排除 updatedAt，否则恢复后会被判定为不同并立即重写。 */
export function serializeForCompare(
  snapshot: ChatUiStatePayload | ChatUiStateSnapshot,
): string {
  return JSON.stringify({
    version: CHAT_UI_STATE_VERSION,
    workspace: snapshot.workspace,
  });
}

function serializeSnapshot(snapshot: ChatUiStateSnapshot): string {
  return JSON.stringify(snapshot);
}

function writeSnapshotByKey(
  key: string,
  payload: ChatUiStatePayload,
): boolean {
  const snapshot: ChatUiStateSnapshot = {
    version: CHAT_UI_STATE_VERSION,
    updatedAt: Date.now(),
    workspace: payload.workspace,
  };
  let serialized = serializeSnapshot(snapshot);
  if (serialized.length > CHAT_UI_STATE_MAX_BYTES) {
    const tabs = snapshot.workspace.tabsState.tabs;
    const active = tabs.find(
      (page) => page.key === snapshot.workspace.tabsState.activeTabKey,
    );
    const trimmedTabs =
      active && active.kind !== WorkspacePageKind.Home
        ? [
            {
              key: WorkspacePageKind.Home,
              kind: WorkspacePageKind.Home,
            } as const,
            active,
          ]
        : [
            {
              key: WorkspacePageKind.Home,
              kind: WorkspacePageKind.Home,
            } as const,
          ];
    const trimmed = createChatUiStatePayload({
      open: snapshot.workspace.open,
      tabsState: {
        tabs: trimmedTabs,
        activeTabKey: active?.key ?? WorkspacePageKind.Home,
      },
      selectedPath: snapshot.workspace.selectedPath,
    });
    snapshot.workspace = trimmed.workspace;
    serialized = serializeSnapshot(snapshot);
    if (serialized.length > CHAT_UI_STATE_MAX_BYTES) return false;
  }

  memorySnapshots.set(key, snapshot);
  safeSetItem(key, serialized);
  pruneChatUiState();
  return true;
}

/** 写入指定会话；scope / conversationId 由调用方保证非空。 */
export function writeChatUiState(
  scope: string,
  conversationId: string,
  payload: ChatUiStatePayload,
): boolean {
  return writeSnapshotByKey(chatUiStateKey(scope, conversationId), payload);
}

/** 直接按存储键写入，供 pendingStateRef flush 使用。 */
export function writeChatUiStateByKey(
  key: string,
  payload: ChatUiStatePayload,
): boolean {
  if (!isChatUiStateKey(key)) return false;
  return writeSnapshotByKey(key, payload);
}

/** 删除指定会话快照。 */
export function removeChatUiState(
  scope: string,
  conversationId: string,
): void {
  const key = chatUiStateKey(scope, conversationId);
  memorySnapshots.delete(key);
  safeRemoveItem(key);
}

/** 清理某个身份前缀下的全部快照。 */
export function clearChatUiStateForIdentity(identity: string): void {
  const prefix = `${STORAGE_PREFIX}${identity}:`;
  for (const key of Array.from(memorySnapshots.keys())) {
    if (key.startsWith(prefix)) memorySnapshots.delete(key);
  }
  const storage = resolveStorage();
  if (!storage) return;
  try {
    for (let index = storage.length - 1; index >= 0; index -= 1) {
      const key = storage.key(index);
      if (key?.startsWith(prefix)) storage.removeItem(key);
    }
  } catch {
    // 存储不可枚举时交给 TTL/LRU
  }
}

/** 按会话 ID 后缀清理全部身份/入口下的记录。 */
export function removeChatUiStateForConversation(conversationId: string): void {
  const suffix = `:${conversationId}`;
  for (const key of Array.from(memorySnapshots.keys())) {
    if (key.endsWith(suffix)) memorySnapshots.delete(key);
  }
  const storage = resolveStorage();
  if (!storage) return;
  try {
    for (let index = storage.length - 1; index >= 0; index -= 1) {
      const key = storage.key(index);
      if (key && isChatUiStateKey(key) && key.endsWith(suffix)) {
        storage.removeItem(key);
      }
    }
  } catch {
    // 存储不可枚举时交给 TTL/LRU
  }
}

/** 按 TTL 与记录数上限清理；只在写入后调用，不做读时全表扫描。 */
export function pruneChatUiState(now = Date.now()): void {
  const storage = resolveStorage();
  const entries = new Map<string, number>();

  for (const [key, snapshot] of memorySnapshots) {
    if (isExpired(snapshot, now)) memorySnapshots.delete(key);
    else entries.set(key, snapshot.updatedAt);
  }

  if (storage) {
    try {
      for (let index = storage.length - 1; index >= 0; index -= 1) {
        const key = storage.key(index);
        if (!key || !isChatUiStateKey(key)) continue;
        const raw = storage.getItem(key);
        if (!raw) continue;
        let value: unknown;
        try {
          value = JSON.parse(raw);
        } catch {
          storage.removeItem(key);
          continue;
        }
        const snapshot = parseSnapshot(value);
        if (!snapshot || isExpired(snapshot, now)) {
          storage.removeItem(key);
          continue;
        }
        entries.set(key, snapshot.updatedAt);
      }
    } catch {
      return;
    }
  }

  if (entries.size <= CHAT_UI_STATE_MAX_RECORDS) return;
  const sorted = [...entries.entries()].sort((left, right) => left[1] - right[1]);
  const removeCount = entries.size - CHAT_UI_STATE_MAX_RECORDS;
  for (const [key] of sorted.slice(0, removeCount)) {
    memorySnapshots.delete(key);
    safeRemoveItem(key);
  }
}

/** 身份标记：同一 plane 下最近一次登录身份变化时清理旧身份快照。 */
export function ensureChatUiStateIdentity(
  plane: string,
  identity: string,
): void {
  const markerKey = `${IDENTITY_MARKER_PREFIX}${plane}`;
  const previous = memoryIdentityMarkers.get(markerKey) ?? safeGetItem(markerKey);
  if (previous && previous !== identity) clearChatUiStateForIdentity(previous);
  memoryIdentityMarkers.set(markerKey, identity);
  safeSetItem(markerKey, identity);
}

/** 测试专用：清空模块级内存，避免 vitest 用例之间互相污染。 */
export function resetChatUiStateMemory(): void {
  memorySnapshots.clear();
  memoryIdentityMarkers.clear();
  cachedTabId = undefined;
}

/** 默认空白标签状态，供调用方构造初始 payload。 */
export function createEmptyChatUiStatePayload(): ChatUiStatePayload {
  return {
    workspace: {
      open: false,
      tabsState: createWorkspaceTabsState(),
    },
  };
}
