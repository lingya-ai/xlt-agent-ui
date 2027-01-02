import { z } from "zod";

/** 支持的声明式计划视觉围栏标识。 */
export const PLAN_WIDGET_TYPES = [
  "plan-summary",
  "plan-chart",
  "plan-roadmap",
  "plan-impact",
  "plan-diff",
  "plan-wireframe",
] as const;

export type PlanWidgetType = (typeof PLAN_WIDGET_TYPES)[number];

const PLAN_WIDGET_TYPE_SET: ReadonlySet<string> = new Set(PLAN_WIDGET_TYPES);

/** 计划文档顶层分段结果。 */
export type PlanDocumentSegment =
  | {
      kind: "markdown";
      content: string;
    }
  | {
      kind: "widget";
      widgetType: PlanWidgetType;
      rawBody: string;
      rawFence: string;
    };

/** 仅允许标准 6 位十六进制颜色，阻断任意 CSS 表达式注入与 Chromium 102 不兼容色函数。 */
export const SAFE_HEX_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;

const nonEmptyTrimmedString = z
  .string()
  .transform((value) => value.trim())
  .pipe(z.string().min(1));

const optionalTrimmedString = z
  .string()
  .transform((value) => value.trim())
  .optional()
  .transform((value) => (value && value.length > 0 ? value : undefined))
  .catch(undefined);

const stringArrayFallback = z
  .array(z.unknown())
  .transform((items) =>
    items
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.trim())
      .filter((item) => item.length > 0),
  )
  .catch([]);

/** `plan-summary` 统计胶囊 Schema。 */
const planSummaryStatSchema = z.object({
  label: nonEmptyTrimmedString,
  value: z
    .union([z.string(), z.number()])
    .transform((value) => String(value).trim())
    .pipe(z.string().min(1)),
  tone: z
    .enum(["info", "success", "warning", "danger", "neutral"])
    .catch("neutral")
    .default("neutral"),
});

/** `plan-summary` 顶栏 10 秒决策概览 Schema（`riskLevel: "none"` 用于无工程风险任务隐藏徽标）。 */
export const planSummarySchema = z.object({
  goal: nonEmptyTrimmedString,
  riskLevel: z
    .enum(["none", "low", "medium", "high"])
    .catch("low")
    .default("low"),
  riskNote: optionalTrimmedString,
  stats: z
    .array(z.unknown())
    .transform((items) =>
      items
        .map((item) => planSummaryStatSchema.safeParse(item))
        .filter((result) => result.success)
        .map((result) => result.data)
        .slice(0, 8),
    )
    .catch([])
    .default([]),
  assumptions: stringArrayFallback
    .transform((items) => items.slice(0, 6))
    .default([]),
});

export type PlanSummaryData = z.infer<typeof planSummarySchema>;

const optionalSafeHexColor = z
  .string()
  .transform((value) => value.trim())
  .refine((value) => SAFE_HEX_COLOR_PATTERN.test(value))
  .optional()
  .catch(undefined);

const PLACEHOLDER_NO_RISK_TOKENS: ReadonlySet<string> = new Set([
  "无",
  "无风险",
  "暂无",
  "暂无风险",
  "低",
  "低风险",
  "风险低",
  "安全",
  "无影响",
  "none",
  "no risk",
  "low",
  "low risk",
  "n/a",
  "na",
  "nil",
  "-",
  "—",
  "–",
]);

/** 清洗伪风险占位词（如“无”“无风险”“低”“none”），仅保留具备实质警示意义的风险描述。 */
export function normalizeSubstantiveRiskText(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const normalized = trimmed.replace(/[。.!！]+$/u, "").trim().toLowerCase();
  if (!normalized || PLACEHOLDER_NO_RISK_TOKENS.has(normalized)) {
    return undefined;
  }
  return trimmed;
}

/** 支持的定量计划图型。 */
export const PLAN_CHART_TYPES = [
  "bar",
  "line",
  "stacked-bar",
  "pie",
  "funnel",
  "radar",
] as const;

export type PlanChartType = (typeof PLAN_CHART_TYPES)[number];

const planChartSeriesSchema = z
  .unknown()
  .transform((raw, ctx) => {
    const obj = normalizeRecord(raw);
    if (!obj) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Invalid chart series item",
      });
      return z.NEVER;
    }
    return {
      name: pickFirstNonEmptyText(obj.name, obj.label, obj.title),
      values: obj.values ?? obj.data,
      stackId: obj.stackId,
      color: obj.color,
    };
  })
  .pipe(
    z.object({
      name: nonEmptyTrimmedString,
      values: z.array(
        z.union([
          z.number().refine((value) => Number.isFinite(value), {
            message: "Chart value must be finite",
          }),
          z.null(),
        ]),
      ),
      stackId: optionalTrimmedString,
      color: optionalSafeHexColor,
    }),
  );

function normalizeChartTypeToken(raw: unknown): unknown {
  if (typeof raw !== "string") return raw;
  const normalized = raw.trim().toLowerCase();
  if (normalized === "stacked_bar" || normalized === "stackedbar") {
    return "stacked-bar";
  }
  return normalized;
}

/** `plan-chart` 定量数据图表 Schema（兼容单序列 `items`/`values` 及 `series[].data`/`labels` 别名，严格维度长度与非负校验）。 */
export const planChartSchema = z
  .unknown()
  .transform((raw, ctx) => {
    const obj = normalizeRecord(raw);
    if (!obj) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Invalid chart payload",
      });
      return z.NEVER;
    }

    const type = normalizeChartTypeToken(obj.type);
    const title = pickFirstNonEmptyText(obj.title, obj.name);
    let categories = obj.categories ?? obj.labels ?? obj.xAxis;
    let series = obj.series;

    if (!Array.isArray(series) && Array.isArray(obj.items)) {
      const parsedItems = obj.items.map((item) => normalizeRecord(item));
      if (parsedItems.every((item) => item !== null)) {
        const extractedCategories = parsedItems.map((item) =>
          pickFirstNonEmptyText(item!.label, item!.name, item!.category),
        );
        const extractedValues = parsedItems.map((item) =>
          item!.value === undefined ? null : item!.value,
        );
        categories = extractedCategories;
        series = [
          {
            name:
              pickFirstNonEmptyText(obj.seriesName, obj.metric, title) ??
              "Value",
            values: extractedValues,
          },
        ];
      }
    } else if (
      !Array.isArray(series) &&
      Array.isArray(categories) &&
      Array.isArray(obj.values ?? obj.data)
    ) {
      series = [
        {
          name:
            pickFirstNonEmptyText(obj.seriesName, obj.metric, title) ?? "Value",
          values: obj.values ?? obj.data,
        },
      ];
    }

    return {
      type,
      title,
      subtitle: obj.subtitle,
      unit: obj.unit,
      orientation: obj.orientation,
      categories,
      series,
      note: pickFirstNonEmptyText(obj.note, obj.caption, obj.source),
    };
  })
  .pipe(
    z
      .object({
        type: z.enum(PLAN_CHART_TYPES),
        title: optionalTrimmedString,
        subtitle: optionalTrimmedString,
        unit: optionalTrimmedString,
        orientation: z
          .enum(["vertical", "horizontal"])
          .catch("vertical")
          .default("vertical"),
        categories: z.array(nonEmptyTrimmedString).min(1).max(24),
        series: z.array(planChartSeriesSchema).min(1).max(6),
        note: optionalTrimmedString,
      })
      .superRefine((data, ctx) => {
        const isSingleSeriesType =
          data.type === "pie" || data.type === "funnel";
        if (isSingleSeriesType) {
          if (data.categories.length < 2 || data.categories.length > 12) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: "Pie/funnel requires 2..12 categories",
            });
          }
          if (data.series.length !== 1) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: "Pie/funnel requires exactly 1 series",
            });
          }
        }
        if (
          data.type === "radar" &&
          (data.categories.length < 3 || data.categories.length > 12)
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Radar requires 3..12 dimensions",
          });
        }

        for (const item of data.series) {
          if (item.values.length !== data.categories.length) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: "Series values length must match categories length",
            });
            break;
          }
          const finiteNumbers = item.values.filter(
            (value): value is number => typeof value === "number",
          );
          if (finiteNumbers.length === 0) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: "Series must contain at least one finite number",
            });
            break;
          }
          if (isSingleSeriesType) {
            if (finiteNumbers.some((value) => value < 0)) {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "Pie/funnel values must be non-negative",
              });
              break;
            }
            const positiveSum = finiteNumbers.reduce((acc, v) => acc + v, 0);
            if (positiveSum <= 0) {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "Pie/funnel positive sum must be greater than zero",
              });
              break;
            }
          }
        }
      }),
  );

export type PlanChartData = z.infer<typeof planChartSchema>;

/** `plan-roadmap` 单阶段 Schema（支持可选 `owner` 与 `duration` 胶囊）。 */
const planRoadmapPhaseSchema = z
  .unknown()
  .transform((raw, ctx) => {
    const obj = normalizeRecord(raw);
    if (!obj) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Invalid roadmap phase",
      });
      return z.NEVER;
    }
    return {
      id: obj.id,
      title: obj.title,
      summary: obj.summary,
      owner: pickFirstNonEmptyText(obj.owner, obj.role, obj.assignee),
      duration: pickFirstNonEmptyText(obj.duration, obj.estimate, obj.timeline),
      parallel: obj.parallel,
      deliverables: obj.deliverables,
      steps: obj.steps,
      verification: obj.verification,
    };
  })
  .pipe(
    z.object({
      id: optionalTrimmedString,
      title: nonEmptyTrimmedString,
      summary: nonEmptyTrimmedString,
      owner: optionalTrimmedString.transform((value) => value?.slice(0, 60)),
      duration: optionalTrimmedString.transform((value) => value?.slice(0, 40)),
      parallel: z.boolean().catch(false).default(false),
      deliverables: stringArrayFallback
        .transform((items) => items.slice(0, 10))
        .default([]),
      steps: stringArrayFallback
        .transform((items) => items.slice(0, 20))
        .default([]),
      verification: optionalTrimmedString,
    }),
  );

const CJK_FULLWIDTH_PUNCT_PATTERN = /[，。、；：？！“”‘’（）【】《》·]/;
const CJK_CHAR_PATTERN = /[\u3400-\u9FFF]/u;
const EXPLICIT_PATH_ANCHOR_PATTERN = /^(?:\.\.?[\\/]|[\\/~]|@)/;
const PATH_WITH_FILE_EXT_PATTERN = /[\\/][^\\/]+\.[A-Za-z0-9]{1,10}$/;
const FILE_EXTENSION_END_PATTERN = /\.[A-Za-z0-9]{1,10}$/;
const ASCII_PATH_CHARS_PATTERN =
  /^[\\/]?[A-Za-z0-9_@.~$()[\]{}-]+(?:[\\/][A-Za-z0-9_@.~$()[\]{}-]+)+[\\/]?$/;
const LOWERCASE_DIR_SEGMENT_PATTERN = /^[a-z][a-z0-9_.-]*$/;
const VERSION_TOKEN_PATTERN = /^v\d+$/i;

const EXPLICIT_OUTLINE_ORDINAL_PATTERNS: readonly RegExp[] = [
  /^第\s*[一二三四五六七八九十百千万零〇两\d]+(?:\.\d+)*(?:\s*[至到~—–\-、]\s*[一二三四五六七八九十百千万零〇两\d]+(?:\.\d+)*)*\s*(?:章节|章|节|条|部分|篇|页|款|项|步|阶段|讲)/,
  /^(?:[一二三四五六七八九十百]+[、.．:：\s]|[（(]\s*[一二三四五六七八九十百\d]+\s*[）)])/,
  /^(?:\d+(?:\.\d+)*(?:[、.．:：]|\s+)|(?:I|II|III|IV|V|VI|VII|VIII|IX|X)[、.．:：\s])/,
  /^(?:(?:Slide|Page|Sheet|Chapter|Part|Section)\s*\d+(?:\s*[-–~至]\s*\d+)?|P\d+(?:\s*[-–~至]\s*P?\d+)?(?=[\s:：·.-]|$)|(?:附录|附件)(?:\s*[A-Za-z一二三四五六七八九十\d]+|[\s:：·.-]|$))/i,
];

const DOCUMENT_MATTER_HEADING_PATTERN =
  /^(?:封面|封底|扉页|目录|前言|序言|执行摘要|摘要|引言|绪论|结论|结语|总结与建议|签署页|签章页|致谢|参考文献)(?:[\s·:：、与及和—–-]|$)/;

function normalizeRecord(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  return raw as Record<string, unknown>;
}

function pickFirstNonEmptyText(...values: unknown[]): unknown {
  for (const value of values) {
    if (typeof value === "string" && value.trim().length > 0) {
      return value;
    }
  }
  return undefined;
}

function pickFirstNonEmptyValue(...values: unknown[]): unknown {
  for (const value of values) {
    if (typeof value === "string" && value.trim().length > 0) {
      return value;
    }
    if (typeof value === "number" && Number.isFinite(value)) {
      return String(value);
    }
  }
  return undefined;
}

/**
 * 判定目标文本是否属于代码路径或工作区文件路径。
 *
 * - 含空白、中文全角标点或无路径分隔符的一律返回 false；
 * - 含中文字符时仅接受显式路径前缀（./、../、/、~/）或带 ASCII 文件扩展名结尾，排除“收入/成本”“销售/市场/客服”等并列词；
 * - 纯 ASCII 无前缀无扩展名时要求前置目录段全为小写字母开头且非版本号，排除 Q3/Q4、UI/UX、ToB/ToC、iOS/Android、v1/v2 等并列专名。
 */
export function looksLikeCodeOrFilePath(target: string): boolean {
  const trimmed = target.trim();
  if (
    !trimmed ||
    /\s/.test(trimmed) ||
    CJK_FULLWIDTH_PUNCT_PATTERN.test(trimmed) ||
    !/[\\/]/.test(trimmed)
  ) {
    return false;
  }

  if (CJK_CHAR_PATTERN.test(trimmed)) {
    return (
      EXPLICIT_PATH_ANCHOR_PATTERN.test(trimmed) ||
      PATH_WITH_FILE_EXT_PATTERN.test(trimmed)
    );
  }

  if (!ASCII_PATH_CHARS_PATTERN.test(trimmed)) {
    return false;
  }

  if (
    EXPLICIT_PATH_ANCHOR_PATTERN.test(trimmed) ||
    FILE_EXTENSION_END_PATTERN.test(trimmed) ||
    /[\\/]$/.test(trimmed)
  ) {
    return true;
  }

  const segments = trimmed.split(/[\\/]+/).filter(Boolean);
  if (segments.length < 2) {
    return false;
  }

  const dirSegments = segments.slice(0, -1);
  return (
    dirSegments.every(
      (segment) =>
        LOWERCASE_DIR_SEGMENT_PATTERN.test(segment) &&
        !VERSION_TOKEN_PATTERN.test(segment),
    ) && dirSegments.some((segment) => segment.length >= 2)
  );
}

/** 判定目标文本是否自带显式章节、条款、页码或列表序号前缀。 */
export function hasExplicitOutlineOrdinal(target: string): boolean {
  const trimmed = target.trim();
  if (!trimmed) return false;
  return EXPLICIT_OUTLINE_ORDINAL_PATTERNS.some((pattern) =>
    pattern.test(trimmed),
  );
}

/** 判定目标文本是否属于文档有序大纲项（显式序号前缀或标准文档前后置结构专名）。 */
export function looksLikeOrderedOutline(target: string): boolean {
  const trimmed = target.trim();
  if (!trimmed) return false;
  return (
    hasExplicitOutlineOrdinal(trimmed) ||
    DOCUMENT_MATTER_HEADING_PATTERN.test(trimmed)
  );
}

/** 缺省 `mode` 时按条目特征推断 `tree` / `outline` / `modules`。 */
export function inferPlanImpactMode(
  items: ReadonlyArray<{ target: string }>,
): "tree" | "outline" | "modules" {
  const threshold = Math.ceil(items.length / 2);
  let pathCount = 0;
  let outlineCount = 0;
  let hasExplicitOrdinal = false;

  for (const item of items) {
    if (looksLikeCodeOrFilePath(item.target)) {
      pathCount += 1;
    }
    if (looksLikeOrderedOutline(item.target)) {
      outlineCount += 1;
      if (hasExplicitOutlineOrdinal(item.target)) {
        hasExplicitOrdinal = true;
      }
    }
  }

  if (pathCount >= threshold) return "tree";
  if (outlineCount >= threshold && hasExplicitOrdinal) return "outline";
  return "modules";
}

/** `plan-roadmap` 渐进披露阶段路线图 Schema（实质阶段数组严格零静默吞项）。 */
export const planRoadmapSchema = z.object({
  title: optionalTrimmedString,
  phases: z.array(planRoadmapPhaseSchema).min(1).max(20),
});

export type PlanRoadmapData = z.infer<typeof planRoadmapSchema>;

/** `plan-impact` 单项变更 Schema（兼容 `meta` / `location` / `tag` 定位别名）。 */
const planImpactItemSchema = z
  .unknown()
  .transform((raw, ctx) => {
    const obj = normalizeRecord(raw);
    if (!obj) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Invalid impact item",
      });
      return z.NEVER;
    }
    return {
      target: obj.target,
      action: obj.action,
      role: obj.role,
      meta: pickFirstNonEmptyText(obj.meta, obj.location, obj.tag),
      summary: obj.summary,
      risk: normalizeSubstantiveRiskText(obj.risk),
    };
  })
  .pipe(
    z.object({
      target: nonEmptyTrimmedString,
      action: z
        .enum(["add", "modify", "delete", "keep"])
        .catch("modify")
        .default("modify"),
      role: optionalTrimmedString,
      meta: optionalTrimmedString,
      summary: nonEmptyTrimmedString,
      risk: optionalTrimmedString,
    }),
  );

/** `plan-impact` 变更范围 Schema（支持 `tree` / `outline` / `modules` 三模式，零静默吞项）。 */
export const planImpactSchema = z
  .object({
    mode: z
      .enum(["tree", "modules", "outline"])
      .optional()
      .catch(undefined),
    title: optionalTrimmedString,
    items: z.array(planImpactItemSchema).min(1).max(60),
  })
  .transform((data) => ({
    ...data,
    mode: data.mode ?? inferPlanImpactMode(data.items),
  }));

export type PlanImpactData = z.infer<typeof planImpactSchema>;

/** `plan-diff` 单项变更对照 Schema（完备支持前后对照、目标规格与移除原内容三态）。 */
const planDiffItemSchema = z
  .unknown()
  .transform((raw, ctx) => {
    const obj = normalizeRecord(raw);
    if (!obj) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Invalid diff item",
      });
      return z.NEVER;
    }
    return {
      target: pickFirstNonEmptyText(obj.target, obj.label, obj.title),
      location: pickFirstNonEmptyText(obj.location, obj.meta),
      before: pickFirstNonEmptyValue(
        obj.before,
        obj.old,
        obj.current,
        obj.from,
      ),
      after: pickFirstNonEmptyValue(
        obj.after,
        obj.new,
        obj.proposed,
        obj.to,
        obj.spec,
      ),
      reason: pickFirstNonEmptyText(obj.reason, obj.rationale, obj.why),
    };
  })
  .pipe(
    z
      .object({
        target: nonEmptyTrimmedString,
        location: optionalTrimmedString,
        before: optionalTrimmedString,
        after: optionalTrimmedString,
        reason: optionalTrimmedString,
      })
      .refine((item) => Boolean(item.before || item.after), {
        message: "Diff item requires before or after",
      }),
  );

/** `plan-diff` 前后修订对照与目标规格 Schema（实质变更数组严格零静默吞项）。 */
export const planDiffSchema = z.object({
  title: optionalTrimmedString,
  items: z.array(planDiffItemSchema).min(1).max(30),
});

export type PlanDiffData = z.infer<typeof planDiffSchema>;

/** `plan-wireframe` 安全色板项 Schema。 */
const planWireframePaletteItemSchema = z.object({
  label: nonEmptyTrimmedString,
  hex: z
    .string()
    .transform((value) => value.trim())
    .refine((value) => SAFE_HEX_COLOR_PATTERN.test(value)),
});

/** `plan-wireframe` 版面/首屏区块 Schema。 */
const planWireframeSectionSchema = z.object({
  title: nonEmptyTrimmedString,
  kind: z
    .enum(["kpi-row", "chart", "table", "list", "form", "cards", "hero", "text"])
    .catch("cards")
    .default("cards"),
  span: z.enum(["full", "half"]).catch("half").default("half"),
  items: stringArrayFallback
    .transform((items) => items.slice(0, 8))
    .default([]),
  hint: optionalTrimmedString,
});

/** `plan-wireframe` 多载体低保真版面/界面草图 Schema（兼容 `appName` 与 `title`）。 */
export const planWireframeSchema = z
  .unknown()
  .transform((raw, ctx) => {
    const obj = normalizeRecord(raw);
    if (!obj) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Invalid wireframe payload",
      });
      return z.NEVER;
    }
    return {
      ...obj,
      appName: pickFirstNonEmptyText(obj.appName, obj.title),
    };
  })
  .pipe(
    z.object({
      appName: nonEmptyTrimmedString,
      surface: z
        .enum(["app", "page", "slide", "sheet"])
        .catch("app")
        .default("app"),
      styleLabel: optionalTrimmedString,
      theme: z.enum(["light", "dark"]).optional().catch(undefined),
      nav: z.enum(["sidebar", "topbar", "none"]).optional().catch(undefined),
      navItems: stringArrayFallback
        .transform((items) => items.slice(0, 8))
        .default([]),
      palette: z
        .array(z.unknown())
        .transform((items) =>
          items
            .map((item) => planWireframePaletteItemSchema.safeParse(item))
            .filter((result) => result.success)
            .map((result) => result.data)
            .slice(0, 6),
        )
        .catch([])
        .default([]),
      sections: z
        .array(z.unknown())
        .transform((items) =>
          items
            .map((item) => planWireframeSectionSchema.safeParse(item))
            .filter((result) => result.success)
            .map((result) => result.data)
            .slice(0, 12),
        )
        .refine((items) => items.length > 0),
    }),
  )
  .transform((data) => {
    const resolvedTheme =
      data.surface === "app" ? (data.theme ?? "light") : data.theme;
    const resolvedNav =
      data.nav ??
      (data.surface === "app"
        ? "sidebar"
        : data.surface === "sheet" && data.navItems.length > 0
          ? "topbar"
          : "none");

    return {
      ...data,
      theme: resolvedTheme,
      nav: resolvedNav,
    };
  });

export type PlanWireframeData = z.infer<typeof planWireframeSchema>;

export type ParsedPlanWidget =
  | { ok: true; widgetType: "plan-summary"; data: PlanSummaryData }
  | { ok: true; widgetType: "plan-chart"; data: PlanChartData }
  | { ok: true; widgetType: "plan-roadmap"; data: PlanRoadmapData }
  | { ok: true; widgetType: "plan-impact"; data: PlanImpactData }
  | { ok: true; widgetType: "plan-diff"; data: PlanDiffData }
  | { ok: true; widgetType: "plan-wireframe"; data: PlanWireframeData }
  | { ok: false };

const FENCE_OPEN_PATTERN = /^ {0,3}(`{3,}|~{3,})([^\r\n]*)$/;

function isMatchingFenceClose(
  line: string,
  fenceChar: "`" | "~",
  fenceLength: number,
): boolean {
  const trimmedStart = line.replace(/^ {0,3}/, "");
  if (!trimmedStart.startsWith(fenceChar)) return false;
  let count = 0;
  while (count < trimmedStart.length && trimmedStart[count] === fenceChar) {
    count += 1;
  }
  if (count < fenceLength) return false;
  return trimmedStart.slice(count).trim().length === 0;
}

/**
 * 确定性 CommonMark 顶层围栏分段器。
 *
 * - 追踪所有普通代码围栏（含 4+ 反引号外层示例块）的开闭状态，绝不误拆嵌套示例；
 * - 仅将顶层 `plan-summary` / `plan-roadmap` / `plan-impact` / `plan-wireframe` 剥离为 `widget` 段；
 * - 自动过滤相邻视觉块之间仅含空白字符的 `markdown` 段，避免空容器叠加双倍间距。
 */
export function parsePlanDocumentSegments(
  markdown: string,
): PlanDocumentSegment[] {
  if (!markdown) return [];

  const normalized = markdown.replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");
  const segments: PlanDocumentSegment[] = [];
  let markdownBuffer: string[] = [];

  const flushMarkdown = () => {
    if (markdownBuffer.length === 0) return;
    const content = markdownBuffer.join("\n");
    markdownBuffer = [];
    if (content.trim().length > 0) {
      segments.push({ kind: "markdown", content });
    }
  };

  let insideOtherFence: { char: "`" | "~"; length: number } | null = null;
  let activeWidget: {
    widgetType: PlanWidgetType;
    char: "`" | "~";
    length: number;
    openLine: string;
    bodyLines: string[];
  } | null = null;

  for (const line of lines) {
    if (activeWidget) {
      if (isMatchingFenceClose(line, activeWidget.char, activeWidget.length)) {
        const rawBody = activeWidget.bodyLines.join("\n");
        const rawFence = [
          activeWidget.openLine,
          ...activeWidget.bodyLines,
          line,
        ].join("\n");
        segments.push({
          kind: "widget",
          widgetType: activeWidget.widgetType,
          rawBody,
          rawFence,
        });
        activeWidget = null;
      } else {
        activeWidget.bodyLines.push(line);
      }
      continue;
    }

    if (insideOtherFence) {
      markdownBuffer.push(line);
      if (
        isMatchingFenceClose(
          line,
          insideOtherFence.char,
          insideOtherFence.length,
        )
      ) {
        insideOtherFence = null;
      }
      continue;
    }

    const openMatch = FENCE_OPEN_PATTERN.exec(line);
    if (openMatch) {
      const marker = openMatch[1] ?? "";
      const infoString = (openMatch[2] ?? "").trim();
      const fenceChar = marker[0] as "`" | "~";
      const fenceLength = marker.length;

      // CommonMark 规则：反引号围栏的 info string 不能包含反引号。
      if (fenceChar === "`" && infoString.includes("`")) {
        markdownBuffer.push(line);
        continue;
      }

      const langToken = infoString.split(/\s+/)[0]?.toLowerCase() ?? "";
      if (PLAN_WIDGET_TYPE_SET.has(langToken) && infoString.toLowerCase() === langToken) {
        flushMarkdown();
        activeWidget = {
          widgetType: langToken as PlanWidgetType,
          char: fenceChar,
          length: fenceLength,
          openLine: line,
          bodyLines: [],
        };
        continue;
      }

      insideOtherFence = { char: fenceChar, length: fenceLength };
      markdownBuffer.push(line);
      continue;
    }

    markdownBuffer.push(line);
  }

  // 未闭合的围栏延伸至文末并保留原始围栏文本，供下游安全降级。
  if (activeWidget) {
    const rawBody = activeWidget.bodyLines.join("\n");
    const rawFence = [activeWidget.openLine, ...activeWidget.bodyLines].join(
      "\n",
    );
    segments.push({
      kind: "widget",
      widgetType: activeWidget.widgetType,
      rawBody,
      rawFence,
    });
  }

  flushMarkdown();
  return segments;
}

/** 快速检测文档是否包含至少一个顶层 `plan-*` 视觉围栏块。 */
export function hasPlanVisualFence(markdown: string): boolean {
  if (!markdown || !markdown.includes("plan-")) return false;
  return parsePlanDocumentSegments(markdown).some(
    (segment) => segment.kind === "widget",
  );
}

/**
 * 单遍字符级状态机：仅移除双引号字符串外部、紧邻 `}` 或 `]` 之前的尾随逗号。
 *
 * 严格追踪 `inString` 与 `\\` 转义状态，绝不篡改合法字符串字面量内的 `, }` / `, ]` / `\"`。
 */
export function stripTrailingCommasOutsideStrings(input: string): string {
  let result = "";
  let inString = false;
  let escaped = false;

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index]!;

    if (inString) {
      result += char;
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      result += char;
      continue;
    }

    if (char === ",") {
      let lookahead = index + 1;
      while (lookahead < input.length && /\s/.test(input[lookahead]!)) {
        lookahead += 1;
      }
      const nextNonWhitespace = input[lookahead];
      if (nextNonWhitespace === "}" || nextNonWhitespace === "]") {
        continue;
      }
    }

    result += char;
  }

  return result;
}

/** 轻量容错 JSON 解析：去除 BOM，首次失败时通过字符状态机剥离字符串外尾随逗号再试。 */
export function parseLenientJson(
  rawBody: string,
): { ok: true; value: unknown } | { ok: false } {
  const trimmed = rawBody.replace(/^\uFEFF/, "").trim();
  if (!trimmed) return { ok: false };

  try {
    return { ok: true, value: JSON.parse(trimmed) };
  } catch {
    const cleaned = stripTrailingCommasOutsideStrings(trimmed);
    if (cleaned === trimmed) return { ok: false };
    try {
      return { ok: true, value: JSON.parse(cleaned) };
    } catch {
      return { ok: false };
    }
  }
}

/** 解析并校验单个 `plan-*` 围栏块负载；失败返回 `{ ok: false }` 供上层静默回退。 */
export function parsePlanWidget(
  widgetType: PlanWidgetType,
  rawBody: string,
): ParsedPlanWidget {
  const jsonResult = parseLenientJson(rawBody);
  if (!jsonResult.ok) return { ok: false };

  switch (widgetType) {
    case "plan-summary": {
      const parsed = planSummarySchema.safeParse(jsonResult.value);
      return parsed.success
        ? { ok: true, widgetType, data: parsed.data }
        : { ok: false };
    }
    case "plan-chart": {
      const parsed = planChartSchema.safeParse(jsonResult.value);
      return parsed.success
        ? { ok: true, widgetType, data: parsed.data }
        : { ok: false };
    }
    case "plan-roadmap": {
      const parsed = planRoadmapSchema.safeParse(jsonResult.value);
      return parsed.success
        ? { ok: true, widgetType, data: parsed.data }
        : { ok: false };
    }
    case "plan-impact": {
      const parsed = planImpactSchema.safeParse(jsonResult.value);
      return parsed.success
        ? { ok: true, widgetType, data: parsed.data }
        : { ok: false };
    }
    case "plan-diff": {
      const parsed = planDiffSchema.safeParse(jsonResult.value);
      return parsed.success
        ? { ok: true, widgetType, data: parsed.data }
        : { ok: false };
    }
    case "plan-wireframe": {
      const parsed = planWireframeSchema.safeParse(jsonResult.value);
      return parsed.success
        ? { ok: true, widgetType, data: parsed.data }
        : { ok: false };
    }
  }
}
