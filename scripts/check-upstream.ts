import {createHash} from "node:crypto";
import {existsSync, readFileSync} from "node:fs";
import path from "node:path";
import {targetToSource} from "./upstream/rules";
import {materialize} from "./upstream/source-tree";

// 只读检测：区分「未同步」「目标侧被本地改过」「上游新增」，不修改任何文件。
const root = process.cwd();
const sourceRoot = path.resolve(root, "../xiaolingtong-fe");
const manifest = JSON.parse(readFileSync(path.join(root, "provenance/upstream.json"), "utf8")) as {
  frontendCommit: string;
  entries: {source: string; target: string; strategy: "copy" | "merge" | "drop"; sourceSha256: string | null; targetSha256: string | null}[];
  messages: {source: string; sourceSha256: string}[];
};
const tree = materialize(root, sourceRoot, manifest.frontendCommit);
const lf = (value: string) => value.replace(/\r\n/g, "\n");
const sha256 = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const readTree = (file: string) => readFileSync(path.join(tree, file), "utf8");
const existsTree = (file: string) => existsSync(path.join(tree, file));

const groups: Record<string, string[]> = {
  "in-sync": [], "upstream-changed": [], "both-changed": [], "target-drifted": [], "source-missing": [], "drop-pending": [],
};
for (const entry of manifest.entries) {
  const targetFile = path.join(root, entry.target);
  const targetHash = existsSync(targetFile) ? sha256(lf(readFileSync(targetFile, "utf8"))) : null;
  if (entry.strategy === "drop") {
    if (targetHash !== null) groups["drop-pending"]!.push(entry.target);
    continue;
  }
  if (!existsTree(entry.source)) { groups["source-missing"]!.push(entry.target); continue; }
  const sourceChanged = sha256(lf(readTree(entry.source))) !== entry.sourceSha256;
  const targetChanged = targetHash !== entry.targetSha256;
  if (!sourceChanged && !targetChanged) groups["in-sync"]!.push(entry.target);
  else if (sourceChanged && !targetChanged) groups["upstream-changed"]!.push(entry.target);
  else if (sourceChanged && targetChanged) groups["both-changed"]!.push(entry.target);
  else groups["target-drifted"]!.push(entry.target);
}

// 可达但未纳入清单的上游文件：上游新增能力需要新增 target。
const registry = JSON.parse(readFileSync(path.join(root, "registry.json"), "utf8")) as {
  items: {files?: {path: string}[]}[];
};
const tracked = new Set(manifest.entries.map(entry => entry.source));
const queue: string[] = [];
for (const item of registry.items) {
  for (const file of item.files ?? []) {
    const source = targetToSource(file.path);
    if (source && existsTree(source)) queue.push(source);
  }
}
const visited = new Set(queue);
const missing: string[] = [];
const IMPORT = /(?:from\s*|import\s*\(\s*|import\s*)["'](\.[^"']+)["']/g;
while (queue.length > 0) {
  const current = queue.pop()!;
  const content = readTree(current);
  for (const match of content.matchAll(IMPORT)) {
    const base = path.posix.normalize(path.posix.join(path.posix.dirname(current), match[1]!)).replace(/\.(?:tsx?)$/, "");
    const resolved = [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`].find(existsTree);
    if (!resolved || visited.has(resolved)) continue;
    visited.add(resolved);
    if (!tracked.has(resolved)) missing.push(resolved);
    queue.push(resolved);
  }
}

const changedMessages = manifest.messages
  .filter(message => existsTree(message.source) && sha256(lf(readTree(message.source))) !== message.sourceSha256)
  .map(message => message.source);
const missingMessages = manifest.messages.filter(message => !existsTree(message.source)).map(message => message.source);

const label: Record<string, string> = {
  "in-sync": "已同步", "upstream-changed": "上游已更新（可机械同步）", "both-changed": "双方均改（需合并）",
  "target-drifted": "目标侧本地改动", "source-missing": "上游已删除", "drop-pending": "待删除",
};
console.log(`上游同步点 ${manifest.frontendCommit}`);
for (const [key, files] of Object.entries(groups)) console.log(`${label[key]}：${files.length}`);
console.log(`上游新增未纳管：${missing.length}`);
console.log(`文案变更：${changedMessages.length}；文案缺失：${missingMessages.length}`);
for (const [key, files] of Object.entries(groups)) {
  if (key === "in-sync" || files.length === 0) continue;
  console.log(`\n[${label[key]}]`);
  for (const file of files) console.log(`  ${file}`);
}
if (missing.length > 0) {
  console.log("\n[上游新增未纳管]");
  for (const file of missing.sort()) console.log(`  ${file}`);
}
const blocking = Object.entries(groups).filter(([key, files]) => key !== "in-sync" && files.length > 0).length;
if (blocking > 0 || missing.length > 0 || changedMessages.length > 0 || missingMessages.length > 0) process.exitCode = 2;
