import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from "node:fs";
import path from "node:path";
import {reachableUpstream} from "./upstream/reachable";
import {canonicalize, rewriteSource, sourceToTarget, targetToSource} from "./upstream/rules";
import {materialize} from "./upstream/source-tree";
import {FORCE_MERGE, isIntentionalDrop} from "./upstream/overrides";
import {VENDOR_SOURCES} from "./upstream/vendor";

// 上游同步工具：bootstrap 生成清单，apply 执行机械覆盖，report 只读汇总。
const root = process.cwd();
const sourceRoot = path.resolve(root, "../xiaolingtong-fe");
const manifestPath = path.join(root, "provenance/upstream.json");
const BASELINE = process.env.UPSTREAM_BASELINE ?? "93dca9f4518634ccd9d6e6595c80291bc7d623bf";
const SYNC_POINT = process.env.UPSTREAM_SYNC_POINT ?? "cc40e4eb6030456b803fb29a1cef51dab60b9732";
const mode = process.argv.includes("--bootstrap") ? "bootstrap"
  : process.argv.includes("--apply") ? "apply"
    : process.argv.includes("--vendor") ? "vendor"
      : process.argv.includes("--exports") ? "exports"
        : process.argv.includes("--merge") ? "merge"
          : process.argv.includes("--adopt") ? "adopt"
            : process.argv.includes("--lock") ? "lock" : "report";

interface Entry {
  source: string;
  target: string;
  strategy: "copy" | "merge" | "drop";
  adaptations: string[];
  sourceSha256: string | null;
  targetSha256: string | null;
}

interface Manifest {
  frontendCommit: string;
  frontendBaselineCommit: string;
  backendCommit: string;
  sdk: {package: string; version: string; contract: string};
  entries: Entry[];
  messages: {source: string; sourceSha256: string}[];
}

const lf = (value: string) => value.replace(/\r\n/g, "\n");
const sha256 = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const read = (file: string) => readFileSync(file, "utf8");

function gitShow(ref: string, file: string): string | null {
  try {
    return execFileSync("git", ["-C", sourceRoot, "show", `${ref}:${file}`], {
      encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return null;
  }
}

function walk(dir: string, base = root): string[] {
  return readdirSync(path.join(base, dir), {withFileTypes: true}).flatMap(entry => {
    const rel = `${dir}/${entry.name}`;
    return entry.isDirectory() ? walk(rel, base) : [rel];
  });
}

function adaptationsOf(content: string, target: string): string[] {
  const result: string[] = [];
  if (content.includes("@lingya-ai/agents-sdk")) result.push("agents-client");
  if (content.includes("useAgentMessages")) result.push("i18n");
  if (content.includes("integration/access")) result.push("access-shim");
  if (target.endsWith("ai/lib/token-usage.ts")) result.push("sdk-types");
  if (target.endsWith("ai/hooks/use-chat/use-agent-goal.ts")) result.push("no-goal-create");
  return result;
}

function bootstrap(): Manifest {
  const tree = materialize(root, sourceRoot, SYNC_POINT);
  const targets = walk("packages/registry/src")
    .filter(file => /\.(?:tsx?|css|cjs)$/.test(file))
    .sort();
  const entries: Entry[] = [];
  for (const target of targets) {
    const source = targetToSource(target);
    if (!source) continue;
    const current = read(path.join(root, target));
    const syncFile = path.join(tree, source);
    const atSyncPoint = existsSync(syncFile) ? read(syncFile) : null;
    const atBaseline = gitShow(BASELINE, source);
    // 上游从未存在过的文件是 Registry 本地资产，不纳入清单。
    if (atSyncPoint === null && atBaseline === null) continue;
    const matches = (reference: string) =>
      canonicalize(current, target, "registry") === canonicalize(reference, source, "source");
    const strategy = atSyncPoint === null ? "drop"
      : FORCE_MERGE.includes(target) ? "merge"
        : atBaseline !== null && matches(atBaseline) ? "copy" : "merge";
    // 已经与同步点一致的条目直接记为已同步，避免把抓取时的上游工作区改动当成待办。
    const sourceSha256 = atSyncPoint !== null && matches(atSyncPoint) ? sha256(lf(atSyncPoint))
      : atBaseline === null ? null : sha256(lf(atBaseline));
    entries.push({
      source, target, strategy,
      adaptations: strategy === "merge" ? adaptationsOf(current, target) : [],
      sourceSha256,
      targetSha256: sha256(lf(current)),
    });
  }
  const messages = ["packages/ai/src", "packages/ui/src", "packages/file-preview/src", "packages/api/src"]
    .flatMap(dir => walk(dir, sourceRoot))
    .filter(file => file.endsWith(".content.ts"))
    .sort()
    .map(file => ({source: file, sourceSha256: sha256(lf(gitShow(BASELINE, file) ?? ""))}));
  const manifest: Manifest = {
    frontendCommit: SYNC_POINT,
    frontendBaselineCommit: BASELINE,
    backendCommit: process.env.UPSTREAM_BACKEND_COMMIT ?? "0f575ef96",
    sdk: {package: "@lingya-ai/agents-sdk", version: "1.2.0", contract: "1.2.0"},
    entries, messages,
  };
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  const counts = entries.reduce<Record<string, number>>((acc, entry) => {
    acc[entry.strategy] = (acc[entry.strategy] ?? 0) + 1;
    return acc;
  }, {});
  console.log(`已生成 provenance/upstream.json：${entries.length} 条（copy ${counts.copy ?? 0} / merge ${counts.merge ?? 0} / drop ${counts.drop ?? 0}），文案 ${messages.length} 条`);
  return manifest;
}

function load(): Manifest {
  if (!existsSync(manifestPath)) throw new Error("缺少 provenance/upstream.json，请先运行 --bootstrap");
  return JSON.parse(read(manifestPath)) as Manifest;
}

function apply(manifest: Manifest, force: boolean): void {
  const tree = materialize(root, sourceRoot, manifest.frontendCommit);
  const output = path.join(root, "artifacts/sync");
  mkdirSync(output, {recursive: true});
  const pending: {target: string; source: string; strategy: string}[] = [];
  const missing: string[] = [];
  let copied = 0;
  try {
    for (const entry of manifest.entries) {
      const sourceFile = path.join(tree, entry.source);
      if (!existsSync(sourceFile)) { missing.push(entry.target); continue; }
      const upstream = read(sourceFile);
      if (!force && sha256(lf(upstream)) === entry.sourceSha256) continue;
      if (entry.strategy === "copy") {
        const rewritten = lf(rewriteSource(upstream, entry.target));
        writeFileSync(path.join(root, entry.target), rewritten);
        entry.sourceSha256 = sha256(lf(upstream));
        entry.targetSha256 = sha256(rewritten);
        copied += 1;
        continue;
      }
      if (entry.strategy === "merge") {
        const name = entry.target.replace(/^packages\/registry\/src\//, "").replaceAll("/", "__");
        writeFileSync(path.join(output, `${name}.base.txt`), lf(gitShow(manifest.frontendBaselineCommit, entry.source) ?? ""));
        writeFileSync(path.join(output, `${name}.upstream.txt`), lf(upstream));
        writeFileSync(path.join(output, `${name}.current.txt`), read(path.join(root, entry.target)));
        pending.push({target: entry.target, source: entry.source, strategy: entry.strategy});
        continue;
      }
      pending.push({target: entry.target, source: entry.source, strategy: "drop"});
    }
  } finally {
    // 中途失败也要落盘已完成部分，避免重跑时把已覆盖文件判成「目标侧被本地改过」。
    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  }
  writeFileSync(path.join(output, "report.json"), `${JSON.stringify({pending, missing}, null, 2)}\n`);
  console.log(`机械覆盖 ${copied} 个；待合并 ${pending.filter(item => item.strategy === "merge").length} 个；待删除 ${pending.filter(item => item.strategy === "drop").length} 个；上游已删除 ${missing.length} 个`);
  for (const item of pending) console.log(`  ${item.strategy}\t${item.target}`);
}

function vendor(manifest: Manifest): void {
  const tree = materialize(root, sourceRoot, manifest.frontendCommit);
  const tracked = new Map(manifest.entries.map(entry => [entry.source, entry]));
  const registry = JSON.parse(read(path.join(root, "registry.json"))) as {
    items: {files?: {path: string}[]}[];
  };
  // 显式清单优先，再补上「已可达但未纳管」的上游新文件。
  const sources = [...new Set([
    ...VENDOR_SOURCES,
    ...reachableUpstream(tree, registry).filter(source => !tracked.has(source) && !isIntentionalDrop(source)),
  ])];
  const needsAdaptation: {source: string; reason: string}[] = [];
  let written = 0;
  for (const source of sources) {
    const target = sourceToTarget(source);
    if (!target) { needsAdaptation.push({source, reason: "不在可 vendor 的上游包内"}); continue; }
    const upstream = lf(read(path.join(tree, source)));
    let rewritten: string;
    try {
      rewritten = lf(rewriteSource(upstream, target));
    } catch (error) {
      needsAdaptation.push({source, reason: (error as Error).message});
      continue;
    }
    mkdirSync(path.dirname(path.join(root, target)), {recursive: true});
    writeFileSync(path.join(root, target), rewritten);
    const entry = tracked.get(source);
    if (entry) {
      entry.sourceSha256 = sha256(upstream);
      entry.targetSha256 = sha256(rewritten);
    } else {
      manifest.entries.push({
        source, target, strategy: "copy", adaptations: [],
        sourceSha256: sha256(upstream), targetSha256: sha256(rewritten),
      });
      tracked.set(source, manifest.entries[manifest.entries.length - 1]!);
    }
    written += 1;
  }
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`已 vendor ${written} 个上游文件；需手工适配 ${needsAdaptation.length} 个`);
  for (const item of needsAdaptation) console.log(`  adapt\t${item.source}\t${item.reason}`);
}

/**
 * 三方合并：base 为改写后的基线、theirs 为改写后的同步点、ours 为当前文件。
 * 机械改写差异被吸收，只把真正的语义冲突留给人工。
 */
function merge(manifest: Manifest, force: boolean): void {
  const tree = materialize(root, sourceRoot, manifest.frontendCommit);
  const tmp = path.join(root, "artifacts/sync/tmp");
  const output = path.join(root, "artifacts/sync");
  mkdirSync(tmp, {recursive: true});
  const clean: string[] = [];
  const conflicted: {target: string; conflicts: number}[] = [];
  const blocked: {target: string; reason: string}[] = [];
  for (const entry of manifest.entries.filter(item => item.strategy === "merge")) {
    const sourceFile = path.join(tree, entry.source);
    if (!existsSync(sourceFile)) continue;
    const upstream = lf(read(sourceFile));
    if (!force && sha256(upstream) === entry.sourceSha256) continue;
    const current = lf(read(path.join(root, entry.target)));
    const baseline = gitShow(manifest.frontendBaselineCommit, entry.source);
    let base: string;
    let theirs: string;
    try {
      base = lf(rewriteSource(baseline ?? "", entry.target));
      theirs = lf(rewriteSource(upstream, entry.target));
    } catch (error) {
      blocked.push({target: entry.target, reason: (error as Error).message});
      continue;
    }
    const baseFile = path.join(tmp, "base.txt");
    const oursFile = path.join(tmp, "ours.txt");
    const theirsFile = path.join(tmp, "theirs.txt");
    writeFileSync(baseFile, base);
    writeFileSync(oursFile, current);
    writeFileSync(theirsFile, theirs);
    let merged = "";
    let conflicts = 0;
    try {
      merged = execFileSync("git", ["merge-file", "-p", "--diff3", oursFile, baseFile, theirsFile], {
        encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024,
      });
    } catch (error) {
      const failure = error as {stdout?: string; status?: number};
      merged = failure.stdout ?? "";
      conflicts = failure.status ?? 1;
    }
    if (conflicts === 0) {
      writeFileSync(path.join(root, entry.target), merged);
      entry.sourceSha256 = sha256(upstream);
      entry.targetSha256 = sha256(merged);
      clean.push(entry.target);
      continue;
    }
    const name = entry.target.replace(/^packages\/registry\/src\//, "").replaceAll("/", "__");
    writeFileSync(path.join(output, `${name}.merged.txt`), merged);
    conflicted.push({target: entry.target, conflicts});
  }
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`三方合并自动完成 ${clean.length} 个；冲突 ${conflicted.length} 个；无法机械改写 ${blocked.length} 个`);
  for (const item of conflicted) console.log(`  conflict(${item.conflicts})\t${item.target}`);
  for (const item of blocked) console.log(`  manual\t${item.target}\t${item.reason}`);
}


/** 采用上游内容并按改写管线落地：适用于本地差异仅为机械改写、或决定直接跟随上游的条目。 */
function adopt(manifest: Manifest): void {
  const tree = materialize(root, sourceRoot, manifest.frontendCommit);
  const names = process.argv.slice(3);
  let written = 0;
  for (const entry of manifest.entries) {
    if (entry.strategy !== "merge") continue;
    if (names.length > 0 && !names.includes(entry.target)) continue;
    const sourceFile = path.join(tree, entry.source);
    if (!existsSync(sourceFile)) continue;
    const current = read(path.join(root, entry.target));
    if (names.length === 0 && !/next-intlayer|useIntlayer/.test(current)) continue;
    const upstream = lf(read(sourceFile));
    let rewritten: string;
    try { rewritten = lf(rewriteSource(upstream, entry.target)); } catch { continue; }
    writeFileSync(path.join(root, entry.target), rewritten);
    entry.sourceSha256 = sha256(upstream);
    entry.targetSha256 = sha256(rewritten);
    written += 1;
  }
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`已按改写管线采用上游 ${written} 个文件`);
}


/** 记录当前状态为已同步：适配过的条目也按同步点锁定，避免重复报告漂移。 */
function lock(manifest: Manifest): void {
  const tree = materialize(root, sourceRoot, manifest.frontendCommit);
  manifest.entries = manifest.entries.filter(entry => !isIntentionalDrop(entry.source));
  manifest.messages = ["packages/ai/src", "packages/ui/src", "packages/file-preview/src", "packages/api/src"]
    .flatMap(dir => walk(dir, tree))
    .filter(file => file.endsWith(".content.ts"))
    .sort()
    .map(file => ({source: file, sourceSha256: sha256(lf(read(path.join(tree, file))))}));
  let locked = 0;
  for (const entry of manifest.entries) {
    const sourceFile = path.join(tree, entry.source);
    const targetFile = path.join(root, entry.target);
    if (!existsSync(sourceFile) || !existsSync(targetFile)) continue;
    entry.sourceSha256 = sha256(lf(read(sourceFile)));
    entry.targetSha256 = sha256(lf(read(targetFile)));
    locked += 1;
  }
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`已锁定 ${locked} 条同步记录`);
}

/** 让 packages/registry/package.json 的 exports 覆盖全部非测试源文件，并清理失效条目。 */
function syncExports(): void {
  const file = path.join(root, "packages/registry/package.json");
  const pkg = JSON.parse(read(file)) as {exports: Record<string, string>};
  const desired = new Map<string, string>();
  for (const target of walk("packages/registry/src")) {
    if (!/\.(?:tsx?)$/.test(target) || /\.test\./.test(target)) continue;
    const rel = target.replace(/^packages\/registry\/src\//, "");
    desired.set(`./${rel.replace(/\.(?:tsx?)$/, "")}`, `./src/${rel}`);
  }
  const next: Record<string, string> = {};
  for (const [key, value] of Object.entries(pkg.exports)) {
    const wanted = desired.get(key);
    if (wanted) { next[key] = wanted; desired.delete(key); continue; }
    if (value.startsWith("./src/") && !existsSync(path.join(root, "packages/registry", value))) {
      console.log(`移除失效导出 ${key}`);
      continue;
    }
    next[key] = value;
  }
  for (const [key, value] of [...desired].sort(([a], [b]) => a.localeCompare(b))) next[key] = value;
  pkg.exports = next;
  writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`);
  console.log(`exports 已同步：${Object.keys(next).length} 条（新增 ${desired.size} 条）`);
}

const manifest = mode === "bootstrap" ? bootstrap() : mode === "exports" ? null : load();
if (mode === "apply") apply(manifest!, process.argv.includes("--force"));
if (mode === "merge") merge(manifest!, process.argv.includes("--force"));
if (mode === "adopt") adopt(manifest!);
if (mode === "lock") lock(manifest!);
if (mode === "vendor") vendor(manifest!);
if (mode === "exports") syncExports();
if (mode === "report") {
  const counts = manifest.entries.reduce<Record<string, number>>((acc, entry) => {
    acc[entry.strategy] = (acc[entry.strategy] ?? 0) + 1;
    return acc;
  }, {});
  console.log(`清单：${manifest.entries.length} 条（copy ${counts.copy ?? 0} / merge ${counts.merge ?? 0} / drop ${counts.drop ?? 0}）`);
  console.log(`同步点 ${manifest.frontendCommit}，基线 ${manifest.frontendBaselineCommit}，SDK ${manifest.sdk.version}`);
}
