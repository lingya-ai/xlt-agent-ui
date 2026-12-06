import {readFileSync, statSync} from "node:fs";
import path from "node:path";
import {resolveUpstreamSpecifier, targetToSource} from "./rules";

const IMPORT = /(?:from\s*|import\s*\(\s*|import\s*)["']([^"']+)["']/g;
// Worker 与资源通过 new URL(..., import.meta.url) 引用，不会出现在 import 语句里。
const WORKER_URL = /new URL\(\s*["']([^"']+)["']\s*,\s*import\.meta\.url\s*\)/g;

/** 从 Registry 现有条目出发，遍历上游 import 图，返回全部可达的上游文件。 */
export function reachableUpstream(
  tree: string,
  registry: {items: {files?: {path: string}[]}[]},
): string[] {
  const exists = (file: string) => {
    try {
      return statSync(path.join(tree, file)).isFile();
    } catch {
      return false;
    }
  };
  const queue: string[] = [];
  const visited = new Set<string>();
  const push = (file: string) => {
    if (exists(file) && !visited.has(file)) { visited.add(file); queue.push(file); }
  };
  for (const item of registry.items) {
    for (const file of item.files ?? []) {
      const source = targetToSource(file.path);
      if (source) push(source);
    }
  }
  while (queue.length > 0) {
    const current = queue.pop()!;
    const content = readFileSync(path.join(tree, current), "utf8");
    for (const match of [...content.matchAll(IMPORT), ...content.matchAll(WORKER_URL)]) {
      const base = resolveUpstreamSpecifier(match[1]!, current);
      if (!base) continue;
      for (const candidate of [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`]) push(candidate);
    }
  }
  return [...visited].sort();
}
