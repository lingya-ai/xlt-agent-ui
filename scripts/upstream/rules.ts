import path from "node:path";

// Registry 子树与上游包的对应关系；targetToSource / sourceToTarget 共用。
export const ROOTS = [
  {prefix: "ai", pkg: "packages/ai/src"},
  {prefix: "ui", pkg: "packages/ui/src"},
  {prefix: "file-preview", pkg: "packages/file-preview/src"},
  {prefix: "charts", pkg: "packages/charts/src"},
  {prefix: "api", pkg: "packages/api/src"},
] as const;

/** Registry 自身维护、没有上游对应文件的目录。 */
export const MANUAL_PREFIXES = ["blocks", "examples", "i18n", "integration", "openapi", "styles"] as const;

const REGISTRY_ROOT = "packages/registry/src";
const EXT = /\.(?:tsx?|jsx?)$/;

export function stripExtension(file: string): string {
  return file.replace(EXT, "");
}

/** Registry 相对路径 → 上游 fe 相对路径。 */
export function targetToSource(target: string): string | null {
  const match = target.match(/^packages\/registry\/src\/([^/]+)\/(.+)$/);
  if (!match) return null;
  const root = ROOTS.find(item => item.prefix === match[1]);
  return root ? `${root.pkg}/${match[2]}` : null;
}

/** 上游 fe 相对路径 → Registry 相对路径。 */
export function sourceToTarget(source: string): string | null {
  for (const root of ROOTS) {
    if (source.startsWith(`${root.pkg}/`)) {
      return `${REGISTRY_ROOT}/${root.prefix}/${source.slice(root.pkg.length + 1)}`;
    }
  }
  return null;
}

export function isManual(target: string): boolean {
  const match = target.match(/^packages\/registry\/src\/([^/]+)\//);
  return match ? (MANUAL_PREFIXES as readonly string[]).includes(match[1]!) : false;
}

const CANDIDATES = (base: string) => [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`];

/** 解析导入到 Registry 内的真实文件；解析不到返回 null。 */
export function resolveRegistrySpecifier(spec: string, fromFile: string, exists: (file: string) => boolean): string | null {
  if (spec.startsWith(".")) {
    const base = stripExtension(path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), spec)));
    return CANDIDATES(base).find(exists) ?? null;
  }
  if (spec === "next-intlayer") return `${REGISTRY_ROOT}/i18n/runtime.tsx`;
  if (!spec.startsWith("@workspace/")) return null;
  const [pkg, ...tail] = spec.slice("@workspace/".length).split("/");
  if (pkg === "access") return `${REGISTRY_ROOT}/integration/access.tsx`;
  if (pkg === "client-telemetry") return `${REGISTRY_ROOT}/integration/telemetry.ts`;
  if (!ROOTS.some(root => root.prefix === pkg)) return null;
  const base = `${REGISTRY_ROOT}/${pkg}/${tail.join("/")}`;
  return CANDIDATES(base).find(exists) ?? null;
}

/** 把导入统一成跨仓库可比较的规范键，用于判定「是否为纯快照」。 */
export function canonicalSpecifier(spec: string, fromFile: string, side: "registry" | "source"): string {
  if (side === "registry") {
    if (spec === "next-intlayer") return "§i18n";
    if (spec.startsWith(".")) {
      const resolved = stripExtension(path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), spec)));
      if (resolved === `${REGISTRY_ROOT}/i18n/runtime`) return "§i18n";
      if (resolved === `${REGISTRY_ROOT}/integration/access`) return "§access";
      if (resolved === `${REGISTRY_ROOT}/integration/telemetry`) return "§telemetry";
      const upstream = targetToSource(resolved);
      return upstream ? `§${upstream}` : `§${resolved}`;
    }
    if (spec === "@workspace/access" || spec.startsWith("@workspace/access/")) return "§access";
    if (spec.startsWith("@workspace/client-telemetry/")) return "§telemetry";
    if (spec.startsWith("@workspace/")) {
      const [pkg, ...tail] = spec.slice("@workspace/".length).split("/");
      return `§packages/${pkg}/src/${tail.join("/")}`;
    }
    return `§npm:${spec}`;
  }
  if (spec === "next-intlayer") return "§i18n";
  if (spec.startsWith(".")) {
    return `§${stripExtension(path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), spec)))}`;
  }
  if (spec === "@workspace/access" || spec.startsWith("@workspace/access/")) return "§access";
  if (spec.startsWith("@workspace/client-telemetry/")) return "§telemetry";
  if (spec.startsWith("@workspace/")) {
    const [pkg, ...tail] = spec.slice("@workspace/".length).split("/");
    return `§packages/${pkg}/src/${tail.join("/")}`;
  }
  return `§npm:${spec}`;
}

/** 把 fe 侧的大写枚举成员映射为 SDK 的 PascalCase 成员。 */
export function mapEnumMembers(content: string): string {
  let result = content;
  result = result.replace(/\bAgentGoalPhase\.(ACTIVE|PAUSED|BLOCKED|COMPLETE)\b/g, (_match, member: string) =>
    `AgentGoalPhase.${member.charAt(0)}${member.slice(1).toLowerCase()}`);
  result = result.replace(/\bAgentGoalRecordState\.(CURRENT|CLEARED|REPLACED)\b/g, (_match, member: string) =>
    `AgentGoalRecordState.${member.charAt(0)}${member.slice(1).toLowerCase()}`);
  result = result.replace(/\bAgentGoalActivationState\.(ARMED|DISARMED)\b/g, (_match, member: string) =>
    `AgentGoalActivationState.${member.charAt(0)}${member.slice(1).toLowerCase()}`);
  result = result.replace(/\bAgentGoalBlockCode\.MODEL_REPORTED\b/g, "AgentGoalBlockCode.ModelReported");
  return result;
}

const IMPORT_PATTERN = /(from\s*|import\s*\(\s*|import\s*)["']([^"']+)["']/g;

/**
 * 把上游源码改写成 Registry 源码：工作区别名转相对路径、Intlayer 转内置 runtime、
 * 去掉相对导入扩展名，并统一枚举成员大小写。
 */
export function rewriteSource(
  source: string,
  target: string,
  exists: (file: string) => boolean,
): string {
  const content = source.replace(IMPORT_PATTERN, (match, prefix: string, spec: string) => {
    if (!spec.startsWith(".") && !spec.startsWith("@workspace/") && spec !== "next-intlayer") return match;
    const resolved = resolveRegistrySpecifier(spec, target, exists);
    if (!resolved) throw new Error(`${target}: 无法解析导入 ${spec}`);
    const relative = stripExtension(
      path.posix.relative(path.posix.dirname(target), resolved),
    );
    const specifier = relative.startsWith(".") ? relative : `./${relative}`;
    return `${prefix}"${specifier}"`;
  });
  return mapEnumMembers(content)
    .replace(/\buseIntlayer\b/g, "useAgentMessages")
    .replace(/\buseLocale\b/g, "useAgentLocale");
}

/** 归一化后比较，用于判定 Registry 文件相对基线是否被本地改过。 */
export function canonicalize(content: string, file: string, side: "registry" | "source"): string {
  return content
    .replace(IMPORT_PATTERN, (match, prefix: string, spec: string) =>
      `${prefix}"${canonicalSpecifier(spec, file, side)}"`)
    .replace(/\buseIntlayer\b|\buseAgentMessages\b/g, "useMessages")
    .replace(/\buseLocale\b|\buseAgentLocale\b/g, "useLocaleToken")
    .replace(/\s+/g, "")
    .replace(/\bAgentGoalPhase\.(ACTIVE|PAUSED|BLOCKED|COMPLETE)\b/g, (_m, member: string) =>
      `AgentGoalPhase.${member.charAt(0)}${member.slice(1).toLowerCase()}`)
    .replace(/\bAgentGoalRecordState\.(CURRENT|CLEARED|REPLACED)\b/g, (_m, member: string) =>
      `AgentGoalRecordState.${member.charAt(0)}${member.slice(1).toLowerCase()}`)
    .replace(/\bAgentGoalActivationState\.(ARMED|DISARMED)\b/g, (_m, member: string) =>
      `AgentGoalActivationState.${member.charAt(0)}${member.slice(1).toLowerCase()}`);
}
