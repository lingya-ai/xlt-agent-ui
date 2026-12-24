/**
 * AI 顾问动态运行时导航原语：
 * - 由各产品当前实际挂载的侧栏/顶栏/详情页签按 RBAC 过滤后自动上报可用路由；
 * - 统一提供路径规范化、硬安全护栏（禁外部协议、默认禁 `/admin` 并支持扩展禁用前缀）、最长前缀优先匹配与上下文摘要解析。
 */

/** 默认禁止 AI 顾问自动导航的敏感路由前缀（外部宿主可按需覆盖或扩展）。 */
export const DEFAULT_ADVISOR_FORBIDDEN_ROUTE_PREFIXES: readonly string[] = [
  "/admin",
];

export interface AdvisorNavigationRoute {
  /** 站内规范路径（如 `/tenant/workspace/manage/ocr-configs`）。 */
  path: string;
  /** 面向用户与 AI 展示的当前语言导航标题。 */
  label: string;
  /** 可选菜单分组名称（如「资源与配置」「组织治理」）。 */
  group?: string;
  /**
   * 是否仅精确匹配该路径，避免容器根路径（如 `/`、`/spaces`、`/tenant/workspace`）
   * 在前缀匹配时意外吞噬子路由或绕过子路由校验。
   */
  exactOnly?: boolean;
}

export type AdvisorNavigationBoundaryResult =
  | { allowed: true }
  | { allowed: false; reasonCode: string; message: string };

/** 产品级不变量边界守卫（如跨空间/跨平面隔离、跨项目隔离、跨数据源隔离）。 */
export type AdvisorNavigationBoundaryGuard = (
  normalizedPath: string,
) => AdvisorNavigationBoundaryResult;

export type RegisteredAdvisorNavigationDecision =
  | { allowed: true; normalizedPath: string; label: string; group?: string }
  | { allowed: false; reasonCode: string; message: string };

/**
 * 规范化站内相对路径：
 * - 去掉 `?query` 与 `#hash`；
 * - 去掉非根路径尾部 `/`；
 * - 非 `/` 开头或 `//` 协议相对地址返回 `null`。
 */
export function normalizeAdvisorNavigationPath(rawPath: string): string | null {
  const trimmed = rawPath.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return null;
  }
  const withoutQuery = trimmed.split(/[?#]/)[0] ?? trimmed;
  return withoutQuery.replace(/\/+$/, "") || "/";
}

function matchesForbiddenPrefix(
  normalizedPath: string,
  forbiddenPrefixes: readonly string[],
): boolean {
  for (const rawPrefix of forbiddenPrefixes) {
    const prefix = normalizeAdvisorNavigationPath(rawPrefix);
    if (!prefix || prefix === "/") continue;
    if (normalizedPath === prefix || normalizedPath.startsWith(`${prefix}/`)) {
      return true;
    }
  }
  return false;
}

/**
 * 清洗并合并来自多个导航源的路由条目：
 * - 自动过滤非法路径与禁用前缀路径（默认 `/admin`，纵深防御）；
 * - 按规范路径去重（后注册/更具体来源覆盖同路径旧标签）。
 */
export function mergeRegisteredAdvisorNavigationRoutes(
  sources: Iterable<readonly AdvisorNavigationRoute[]>,
  options?: { forbiddenPrefixes?: readonly string[] },
): AdvisorNavigationRoute[] {
  const forbiddenPrefixes =
    options?.forbiddenPrefixes ?? DEFAULT_ADVISOR_FORBIDDEN_ROUTE_PREFIXES;
  const byPath = new Map<string, AdvisorNavigationRoute>();
  for (const list of sources) {
    for (const item of list) {
      const normalizedPath = normalizeAdvisorNavigationPath(item.path);
      if (!normalizedPath) continue;
      if (matchesForbiddenPrefix(normalizedPath, forbiddenPrefixes)) {
        continue;
      }
      const label = item.label.trim();
      if (!label) continue;
      byPath.set(normalizedPath, {
        path: normalizedPath,
        label,
        ...(item.group?.trim() ? { group: item.group.trim() } : {}),
        ...(item.exactOnly || normalizedPath === "/" ? { exactOnly: true } : {}),
      });
    }
  }
  return Array.from(byPath.values());
}

/** 按最长前缀优先匹配当前已注册导航项（`exactOnly` 与 `/` 仅精确匹配）。 */
export function matchRegisteredAdvisorNavigationRoute(
  normalizedPath: string,
  routes: readonly AdvisorNavigationRoute[],
): AdvisorNavigationRoute | null {
  let bestMatch: AdvisorNavigationRoute | null = null;
  let bestLength = -1;
  for (const route of routes) {
    const candidate = normalizeAdvisorNavigationPath(route.path);
    if (!candidate) continue;
    const exactOnly = Boolean(route.exactOnly) || candidate === "/";
    const isMatch = exactOnly
      ? normalizedPath === candidate
      : normalizedPath === candidate ||
        normalizedPath.startsWith(`${candidate}/`);
    if (isMatch && candidate.length > bestLength) {
      bestMatch = { ...route, path: candidate };
      bestLength = candidate.length;
    }
  }
  return bestMatch;
}

/**
 * 基于当前运行态已注册路由集合与固定安全护栏校验 AI 顾问导航请求：
 * 1. 仅允许站内相对路径；
 * 2. 禁止命中禁用前缀（默认 `/admin` 及 `/admin/*`）；
 * 3. 执行产品级边界守卫（如跨空间 / 跨项目 / 跨数据源隔离）；
 * 4. 必须命中当前页面实际已注册（且已通过 RBAC 过滤）的导航集合。
 */
export function evaluateRegisteredAdvisorNavigation(input: {
  targetPath: string;
  routes: readonly AdvisorNavigationRoute[];
  productName?: string;
  boundaryGuard?: AdvisorNavigationBoundaryGuard;
  forbiddenPrefixes?: readonly string[];
}): RegisteredAdvisorNavigationDecision {
  const normalizedPath = normalizeAdvisorNavigationPath(input.targetPath);
  if (!normalizedPath) {
    return {
      allowed: false,
      reasonCode: "invalid_route",
      message: "仅允许站内相对路径跳转",
    };
  }

  const forbiddenPrefixes =
    input.forbiddenPrefixes ?? DEFAULT_ADVISOR_FORBIDDEN_ROUTE_PREFIXES;
  if (matchesForbiddenPrefix(normalizedPath, forbiddenPrefixes)) {
    return {
      allowed: false,
      reasonCode: "forbidden_admin_route",
      message: "内置 AI 顾问禁止导航至受保护管理后台路由",
    };
  }

  if (input.boundaryGuard) {
    const boundary = input.boundaryGuard(normalizedPath);
    if (!boundary.allowed) {
      return boundary;
    }
  }

  const matched = matchRegisteredAdvisorNavigationRoute(
    normalizedPath,
    input.routes,
  );
  if (!matched) {
    const scopeText = input.productName ? `${input.productName}当前` : "当前";
    return {
      allowed: false,
      reasonCode: "route_not_allowed",
      message: `目标路由不在${scopeText}已授权可导航页面清单内：${normalizedPath}`,
    };
  }

  return {
    allowed: true,
    normalizedPath,
    label: matched.label,
    ...(matched.group ? { group: matched.group } : {}),
  };
}

/** 基于当前已注册路由集合生成顶栏 Context Chip 路由摘要。 */
export function resolveRegisteredAdvisorRouteSummary(input: {
  pathname: string;
  routes: readonly AdvisorNavigationRoute[];
  fallbackShortLabel: string;
  summaryPrefix?: string;
}): {
  route: string;
  shortLabel: string;
  summary: string;
} {
  const normalized = normalizeAdvisorNavigationPath(input.pathname) ?? "/";
  const matched = matchRegisteredAdvisorNavigationRoute(
    normalized,
    input.routes,
  );
  if (matched) {
    return {
      route: input.pathname,
      shortLabel: matched.label,
      summary: input.summaryPrefix
        ? `${input.summaryPrefix} · ${matched.label}`
        : matched.label,
    };
  }
  return {
    route: input.pathname,
    shortLabel: input.fallbackShortLabel,
    summary: input.summaryPrefix
      ? `${input.summaryPrefix} · ${input.pathname}`
      : `当前页面：${input.pathname}`,
  };
}
