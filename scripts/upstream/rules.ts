import path from "node:path";

// Registry 子树与上游包的对应关系；targetToSource / sourceToTarget / 改写管线共用。
export const ROOTS = [
  {prefix: "ai", pkg: "packages/ai/src"},
  {prefix: "ui", pkg: "packages/ui/src"},
  {prefix: "file-preview", pkg: "packages/file-preview/src"},
  {prefix: "charts", pkg: "packages/charts/src"},
  {prefix: "api", pkg: "packages/api/src"},
  {prefix: "search", pkg: "packages/search/src"},
] as const;

/**
 * 子路径与文件路径不一致的上游包导出映射。
 *
 * `@workspace/search` 的公开子路径刻意做了 `lib/`、`client/` 分组，不能按包名直接拼路径。
 */
const SUBPATH_EXPORTS: Record<string, Record<string, string>> = {
  search: {
    types: "types/search",
    tokenize: "lib/tokenize",
    highlight: "lib/highlight",
    "create-client-search": "client/create-client-search",
    "use-client-search": "client/use-client-search",
  },
  charts: {
    types: "types/chart",
    "bar-chart": "components/bar-chart",
    "line-chart": "components/line-chart",
    "area-chart": "components/area-chart",
    "stacked-bar-chart": "components/stacked-bar-chart",
    "pie-chart": "components/pie-chart",
    "combo-chart": "components/combo-chart",
    "funnel-chart": "components/funnel-chart",
    "radar-chart": "components/radar-chart",
    "scatter-chart": "components/scatter-chart",
    "heatmap-chart": "components/heatmap-chart",
    "boxplot-chart": "components/boxplot-chart",
    "sankey-chart": "components/sankey-chart",
  },
};

/** 把 `@workspace/<pkg>/<sub>` 的子路径还原为包内相对文件路径。 */
function packageRelativePath(pkg: string, tail: string): string {
  const mapped = SUBPATH_EXPORTS[pkg]?.[tail];
  return mapped ?? tail;
}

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

/**
 * 上游导入 → 上游相对路径。相对导入原样解析，工作区别名按包映射；
 * 返回 null 表示该导入由 Registry 手工适配（SDK、access、telemetry）或属于 npm 依赖。
 */
export function resolveUpstreamSpecifier(spec: string, fromFile: string): string | null {
  if (spec.startsWith(".")) {
    return stripExtension(path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), spec)));
  }
  if (!spec.startsWith("@workspace/")) return null;
  const [pkg, ...tail] = spec.slice("@workspace/".length).split("/");
  const root = ROOTS.find(item => item.prefix === pkg);
  return root ? `${root.pkg}/${packageRelativePath(pkg!, tail.join("/"))}` : null;
}

/** 上游导入在 Registry 中的目标路径；无法机械映射时返回 null。 */
function registryTargetOf(spec: string, fromFile: string): string | null {
  if (spec === "next-intlayer") return `${REGISTRY_ROOT}/i18n/runtime`;
  if (spec.startsWith(".")) {
    return stripExtension(path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), spec)));
  }
  if (!spec.startsWith("@workspace/")) return null;
  const [pkg, ...tail] = spec.slice("@workspace/".length).split("/");
  if (pkg === "access") return `${REGISTRY_ROOT}/integration/access`;
  if (pkg === "client-telemetry") return `${REGISTRY_ROOT}/integration/telemetry`;
  // Registry 用 SDK 的 AgentsClient 取代宿主 HttpClient，调用点必须人工改写。
  if (pkg === "api" && tail[0] === "client") return null;
  const root = ROOTS.find(item => item.prefix === pkg);
  return root ? `${REGISTRY_ROOT}/${pkg}/${packageRelativePath(pkg!, tail.join("/"))}` : null;
}

/** 把 fe 侧的大写枚举成员映射为 SDK 的 PascalCase 成员。 */
export function mapEnumMembers(content: string): string {
  return content
    .replace(/\bAgentGoalPhase\.(ACTIVE|PAUSED|BLOCKED|COMPLETE)\b/g, (_match, member: string) =>
      `AgentGoalPhase.${member.charAt(0)}${member.slice(1).toLowerCase()}`)
    .replace(/\bAgentGoalRecordState\.(CURRENT|CLEARED|REPLACED)\b/g, (_match, member: string) =>
      `AgentGoalRecordState.${member.charAt(0)}${member.slice(1).toLowerCase()}`)
    .replace(/\bAgentGoalActivationState\.(ARMED|DISARMED)\b/g, (_match, member: string) =>
      `AgentGoalActivationState.${member.charAt(0)}${member.slice(1).toLowerCase()}`)
    .replace(/\bAgentGoalBlockCode\.MODEL_REPORTED\b/g, "AgentGoalBlockCode.ModelReported");
}

const IMPORT_PATTERN = /(from\s*|import\s*\(\s*|import\s*)["']([^"']+)["']/g;

/**
 * 把上游源码改写成 Registry 源码：工作区别名转相对路径、Intlayer 转内置 runtime、
 * 去掉相对导入扩展名，并统一枚举成员大小写。纯映射，不依赖目标文件是否已存在。
 */
export function rewriteSource(source: string, target: string): string {
  const content = source.replace(IMPORT_PATTERN, (match, prefix: string, spec: string) => {
    if (!spec.startsWith(".") && !spec.startsWith("@workspace/") && spec !== "next-intlayer") return match;
    const resolved = registryTargetOf(spec, target);
    if (!resolved) throw new Error(`${target}: 无法解析导入 ${spec}`);
    const relative = stripExtension(path.posix.relative(path.posix.dirname(target), resolved));
    return `${prefix}"${relative.startsWith(".") ? relative : `./${relative}`}"`;
  });
  return mapEnumMembers(content)
    .replace(/\buseIntlayer\b/g, "useAgentMessages")
    .replace(/\buseLocale\b/g, "useAgentLocale");
}

/** 把导入统一成跨仓库可比较的规范键，用于判定「是否为纯快照」。 */
export function canonicalize(content: string, file: string, side: "registry" | "source"): string {
  return content
    .replace(IMPORT_PATTERN, (match, prefix: string, spec: string) => {
      const upstream = side === "registry"
        ? (() => {
            const resolved = registryTargetOf(spec, file);
            if (resolved === null) return null;
            if (resolved === `${REGISTRY_ROOT}/i18n/runtime`) return "§i18n";
            if (resolved === `${REGISTRY_ROOT}/integration/access`) return "§access";
            if (resolved === `${REGISTRY_ROOT}/integration/telemetry`) return "§telemetry";
            return targetToSource(resolved) ?? `§${resolved}`;
          })()
        : (() => {
            if (spec === "next-intlayer") return "§i18n";
            if (spec.startsWith("@workspace/access")) return "§access";
            if (spec.startsWith("@workspace/client-telemetry")) return "§telemetry";
            return resolveUpstreamSpecifier(spec, file);
          })();
      return `${prefix}"${upstream === null ? `§npm:${spec}` : `§${upstream}`}"`;
    })
    .replace(/\buseIntlayer\b|\buseAgentMessages\b/g, "useMessages")
    .replace(/\buseLocale\b|\buseAgentLocale\b/g, "useLocaleToken")
    .replace(/`AdvisorRuntimeProvider` 与 `RootAdvisorHost`|`AgentProvider`/g, "`HostProvider`")
    .replace(/ClientToolProvider 或 RootAdvisorHost|AgentProvider 或 ClientToolProvider/g, "HostProvider")
    .replace(/\s+/g, "")
    .replace(/\bAgentGoalPhase\.(ACTIVE|PAUSED|BLOCKED|COMPLETE)\b/g, (_m, member: string) =>
      `AgentGoalPhase.${member.charAt(0)}${member.slice(1).toLowerCase()}`)
    .replace(/\bAgentGoalRecordState\.(CURRENT|CLEARED|REPLACED)\b/g, (_m, member: string) =>
      `AgentGoalRecordState.${member.charAt(0)}${member.slice(1).toLowerCase()}`)
    .replace(/\bAgentGoalActivationState\.(ARMED|DISARMED)\b/g, (_m, member: string) =>
      `AgentGoalActivationState.${member.charAt(0)}${member.slice(1).toLowerCase()}`);
}
