/**
 * 工作区文件内容缓存（LRU）。
 *
 * 只缓存已下载的 ArrayBuffer 与元数据；`FileSource` 由调用方按当前标签的文件名/MIME
 * 重新组装，避免不同标签共享同一个对象引用。
 *
 * 缓存键约定：`${conversationId}:${fileId}`。键里不放 contentMd5：
 * 同一个 fileId 的内容不可变，md5 只作为条目元数据用于展示与校验。
 */

/** 单个条目的最大字节数；超过时直通不缓存，避免挤掉其他条目。 */
export const WORKSPACE_FILE_CACHE_MAX_ENTRY_BYTES = 64 * 1024 * 1024;

/** 缓存总字节上限。 */
export const WORKSPACE_FILE_CACHE_MAX_TOTAL_BYTES = 64 * 1024 * 1024;

/** 最多保留的条目数。 */
export const WORKSPACE_FILE_CACHE_MAX_ENTRIES = 8;

/** 缓存条目。 */
export interface WorkspaceFileCacheEntry {
  /** 文件内容。 */
  buffer: ArrayBuffer;
  /** 内容指纹（Base64 MD5），用于展示与校验。 */
  contentMd5?: string;
  /** 文件名（缓存来源的元数据，读取时可按调用方参数覆盖）。 */
  fileName?: string;
  /** MIME 类型。 */
  mimeType?: string;
  /** 写入时间（毫秒时间戳）。 */
  fetchedAt: number;
}

const cache = new Map<string, WorkspaceFileCacheEntry>();
let cachedBytes = 0;

/** 读取缓存并刷新 LRU 顺序。 */
export function getWorkspaceFileCacheEntry(
  key: string,
): WorkspaceFileCacheEntry | undefined {
  const entry = cache.get(key);
  if (!entry) return undefined;
  cache.delete(key);
  cache.set(key, entry);
  return entry;
}

/**
 * 写入缓存。
 *
 * @returns 单条目超过上限时返回 false，表示本次直通未缓存。
 */
export function setWorkspaceFileCacheEntry(
  key: string,
  entry: WorkspaceFileCacheEntry,
): boolean {
  if (entry.buffer.byteLength > WORKSPACE_FILE_CACHE_MAX_ENTRY_BYTES) {
    return false;
  }

  const existing = cache.get(key);
  if (existing) {
    cachedBytes -= existing.buffer.byteLength;
    cache.delete(key);
  }

  cache.set(key, entry);
  cachedBytes += entry.buffer.byteLength;
  evictOverflow();
  return true;
}

/** 删除单个缓存条目。 */
export function deleteWorkspaceFileCacheEntry(key: string): void {
  const entry = cache.get(key);
  if (!entry) return;
  cachedBytes -= entry.buffer.byteLength;
  cache.delete(key);
}

/**
 * 清理缓存。
 *
 * @param keyPrefix 传入时只清理匹配前缀的条目（如某个会话）
 */
export function clearWorkspaceFileCache(keyPrefix?: string): void {
  if (!keyPrefix) {
    cache.clear();
    cachedBytes = 0;
    return;
  }

  for (const key of Array.from(cache.keys())) {
    if (!key.startsWith(keyPrefix)) continue;
    deleteWorkspaceFileCacheEntry(key);
  }
}

/** 调试/测试用缓存统计。 */
export function getWorkspaceFileCacheStats(): {
  entries: number;
  bytes: number;
} {
  return { entries: cache.size, bytes: cachedBytes };
}

/** 超出条目数或总字节上限时按 LRU 淘汰。 */
function evictOverflow(): void {
  while (
    cache.size > WORKSPACE_FILE_CACHE_MAX_ENTRIES ||
    cachedBytes > WORKSPACE_FILE_CACHE_MAX_TOTAL_BYTES
  ) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) return;
    deleteWorkspaceFileCacheEntry(oldestKey);
  }
}
