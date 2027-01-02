"use client";

import {
  AlignLeftIcon,
  BarChart3Icon,
  FileSpreadsheetIcon,
  FileTextIcon,
  FormInputIcon,
  LayoutGridIcon,
  ListTodoIcon,
  MoonIcon,
  PanelTopIcon,
  PresentationIcon,
  SparklesIcon,
  SunIcon,
} from "lucide-react";
import { Badge } from "../../../ui/components/badge";
import { cn } from "../../../ui/lib/utils";
import type { PlanVisualLabels } from "./plan-visual-labels";
import type { PlanWireframeData } from "./plan-visual-schema";

interface PlanWireframeSketchProps {
  data: PlanWireframeData;
  labels: PlanVisualLabels;
}

type WireframeSection = PlanWireframeData["sections"][number];

function SectionWireframeBody({ section }: { section: WireframeSection }) {
  switch (section.kind) {
    case "kpi-row": {
      const kpis = section.items.slice(0, 4);
      const count = kpis.length > 0 ? kpis.length : 4;
      return (
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {Array.from({ length: count }).map((_, index) => (
            <div
              key={index}
              className="rounded border border-border/70 bg-muted/35 p-2"
            >
              {kpis[index] ? (
                <div className="truncate text-[10px] text-muted-foreground">
                  {kpis[index]}
                </div>
              ) : (
                <div className="h-2 w-1/2 rounded-sm bg-muted-foreground/25" />
              )}
              <div className="mt-1.5 h-2 w-2/3 rounded-sm bg-foreground/20" />
            </div>
          ))}
        </div>
      );
    }

    case "chart":
      return (
        <div className="space-y-1.5">
          <div className="flex h-14 items-end gap-1.5 rounded border border-border/60 bg-muted/30 px-3 pb-2 pt-3">
            <span className="h-5 flex-1 rounded-t-sm bg-primary/25" />
            <span className="h-8 flex-1 rounded-t-sm bg-primary/40" />
            <span className="h-6 flex-1 rounded-t-sm bg-primary/30" />
            <span className="h-10 flex-1 rounded-t-sm bg-primary/55" />
            <span className="h-7 flex-1 rounded-t-sm bg-primary/35" />
            <span className="h-9 flex-1 rounded-t-sm bg-primary/45" />
          </div>
          {section.items.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {section.items.map((item, index) => (
                <span
                  key={`${item}-${index}`}
                  className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground"
                >
                  {item}
                </span>
              ))}
            </div>
          )}
        </div>
      );

    case "table": {
      const cols = section.items.slice(0, 4);
      const colCount = cols.length > 0 ? cols.length : 4;
      return (
        <div className="overflow-hidden rounded border border-border/70">
          <div className="grid grid-cols-4 gap-1 border-b border-border/60 bg-muted/50 px-2 py-1 text-[10px] font-medium text-muted-foreground">
            {Array.from({ length: colCount }).map((_, index) =>
              cols[index] ? (
                <span key={index} className="truncate">
                  {cols[index]}
                </span>
              ) : (
                <span
                  key={index}
                  className="my-0.5 h-1.5 w-3/4 rounded-sm bg-muted-foreground/25"
                />
              ),
            )}
          </div>
          <div className="divide-y divide-border/50 bg-background/40">
            {[0, 1].map((row) => (
              <div key={row} className="grid grid-cols-4 gap-2 px-2 py-1.5">
                {Array.from({ length: colCount }).map((_, colIndex) => (
                  <span
                    key={colIndex}
                    className="h-1.5 rounded-sm bg-muted-foreground/20"
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      );
    }

    case "list": {
      const listItems = section.items.slice(0, 4);
      const rowCount = listItems.length > 0 ? listItems.length : 3;
      return (
        <div className="space-y-1">
          {Array.from({ length: rowCount }).map((_, index) => (
            <div
              key={index}
              className="flex items-center justify-between gap-2 rounded border border-border/60 bg-muted/25 px-2 py-1 text-[11px] text-foreground/85"
            >
              {listItems[index] ? (
                <span className="truncate">{listItems[index]}</span>
              ) : (
                <span className="my-0.5 h-1.5 w-1/2 rounded-sm bg-muted-foreground/25" />
              )}
              <span className="h-1.5 w-8 shrink-0 rounded-full bg-primary/30" />
            </div>
          ))}
        </div>
      );
    }

    case "form": {
      const fields = section.items.slice(0, 4);
      const fieldCount = fields.length > 0 ? fields.length : 2;
      return (
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {Array.from({ length: fieldCount }).map((_, index) => (
            <div key={index} className="space-y-1">
              {fields[index] ? (
                <div className="truncate text-[10px] text-muted-foreground">
                  {fields[index]}
                </div>
              ) : (
                <div className="h-2 w-1/3 rounded-sm bg-muted-foreground/25" />
              )}
              <div className="h-5 rounded border border-border/80 bg-background/70" />
            </div>
          ))}
        </div>
      );
    }

    case "hero":
      return (
        <div className="space-y-1.5 rounded border border-border/70 bg-muted/35 p-2.5">
          <div className="h-2.5 w-1/2 rounded-sm bg-foreground/25" />
          <div className="h-1.5 w-3/4 rounded-sm bg-muted-foreground/25" />
          {section.items.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-1">
              {section.items.map((item, index) => (
                <Badge
                  key={`${item}-${index}`}
                  variant="secondary"
                  className="bg-card px-1.5 py-0 text-[10px] font-normal"
                >
                  {item}
                </Badge>
              ))}
            </div>
          )}
        </div>
      );

    case "text":
      return (
        <div className="space-y-1.5 rounded border border-border/60 bg-muted/20 p-2">
          <div className="space-y-1">
            <div className="h-1.5 w-full rounded-sm bg-muted-foreground/25" />
            <div className="h-1.5 w-11/12 rounded-sm bg-muted-foreground/20" />
            <div className="h-1.5 w-3/4 rounded-sm bg-muted-foreground/20" />
          </div>
          {section.items.length > 0 && (
            <ul className="space-y-0.5 pt-1 text-[11px] leading-snug text-foreground/85">
              {section.items.map((item, index) => (
                <li
                  key={`${item}-${index}`}
                  className="flex items-start gap-1.5 break-words"
                >
                  <span
                    className="mt-1.5 size-1 shrink-0 rounded-full bg-primary/60"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">{item}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      );

    case "cards":
    default: {
      const cards = section.items.slice(0, 4);
      const cardCount = cards.length > 0 ? cards.length : 2;
      return (
        <div className="grid grid-cols-2 gap-1.5">
          {Array.from({ length: cardCount }).map((_, index) => (
            <div
              key={index}
              className="rounded border border-border/70 bg-muted/25 px-2 py-1.5 text-[11px] text-foreground/85"
            >
              {cards[index] ? (
                <div className="truncate font-medium">{cards[index]}</div>
              ) : (
                <div className="h-2 w-1/2 rounded-sm bg-muted-foreground/25" />
              )}
              <div className="mt-1 h-1.5 w-3/4 rounded-sm bg-muted-foreground/20" />
            </div>
          ))}
        </div>
      );
    }
  }
}

function getSectionIcon(kind: WireframeSection["kind"]) {
  switch (kind) {
    case "kpi-row":
      return SparklesIcon;
    case "chart":
      return BarChart3Icon;
    case "table":
      return FileSpreadsheetIcon;
    case "list":
      return ListTodoIcon;
    case "form":
      return FormInputIcon;
    case "hero":
      return PanelTopIcon;
    case "text":
      return AlignLeftIcon;
    case "cards":
    default:
      return LayoutGridIcon;
  }
}

function getSurfaceMeta(
  surface: PlanWireframeData["surface"],
  labels: PlanVisualLabels,
) {
  switch (surface) {
    case "page":
      return {
        tag: labels.wireframeSurfacePageTag,
        icon: FileTextIcon,
      };
    case "slide":
      return {
        tag: labels.wireframeSurfaceSlideTag,
        icon: PresentationIcon,
      };
    case "sheet":
      return {
        tag: labels.wireframeSurfaceSheetTag,
        icon: FileSpreadsheetIcon,
      };
    case "app":
    default:
      return {
        tag: labels.wireframePreviewTag,
        icon: null,
      };
  }
}

/**
 * 多载体低保真版面/界面线框草图。
 *
 * 画布始终遵循当前宿主亮/暗语义令牌以保证任意主题下的对比度一致；
 * 应用界面（`app`）展示窗口圆点与预设明暗徽标，文档（`page`）、幻灯片（`slide`）与表格看板（`sheet`）
 * 使用对应载体图标，且未显式指定 `theme` 时不强挂 Web「亮色预设」徽标。
 */
export function PlanWireframeSketch({
  data,
  labels,
}: PlanWireframeSketchProps) {
  const surfaceMeta = getSurfaceMeta(data.surface, labels);
  const SurfaceIcon = surfaceMeta.icon;
  const presetThemeLabel =
    data.theme === "dark"
      ? labels.wireframePresetDark
      : data.theme === "light"
        ? labels.wireframePresetLight
        : undefined;
  const PresetIcon =
    data.theme === "dark"
      ? MoonIcon
      : data.theme === "light"
        ? SunIcon
        : null;
  const styleBadgeText = presetThemeLabel
    ? data.styleLabel
      ? `${presetThemeLabel} · ${data.styleLabel}`
      : presetThemeLabel
    : data.styleLabel;

  return (
    <section
      data-slot="plan-wireframe-sketch"
      data-surface={data.surface}
      className="not-prose my-2.5 min-w-0 w-full overflow-hidden rounded-lg border border-border bg-card text-card-foreground"
    >
      {/* 微缩载体顶栏 */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-muted/40 px-3.5 py-2">
        <div className="flex min-w-0 items-center gap-2">
          {SurfaceIcon ? (
            <SurfaceIcon
              className="size-3.5 shrink-0 text-primary"
              aria-hidden="true"
            />
          ) : (
            <div
              className="flex shrink-0 items-center gap-1"
              aria-hidden="true"
            >
              <span className="size-2 rounded-full bg-muted-foreground/30" />
              <span className="size-2 rounded-full bg-muted-foreground/30" />
              <span className="size-2 rounded-full bg-muted-foreground/30" />
            </div>
          )}
          <span className="truncate text-xs font-semibold text-foreground">
            {data.appName}
          </span>
          <Badge
            variant="outline"
            className="shrink-0 bg-card px-1.5 py-0 text-[10px] font-normal text-muted-foreground"
          >
            {surfaceMeta.tag}
          </Badge>
        </div>

        {(styleBadgeText || data.palette.length > 0) && (
          <div className="flex flex-wrap items-center gap-2">
            {styleBadgeText && (
              <Badge
                variant="secondary"
                className="gap-1 bg-muted px-2 py-0.5 text-[11px] font-normal text-foreground/85"
              >
                {PresetIcon && (
                  <PresetIcon className="size-3 shrink-0" aria-hidden="true" />
                )}
                <span className="max-w-44 truncate">{styleBadgeText}</span>
              </Badge>
            )}

            {data.palette.length > 0 && (
              <div className="flex items-center gap-1" aria-label="palette">
                {data.palette.map((swatch, index) => (
                  <span
                    key={`${swatch.label}-${swatch.hex}-${index}`}
                    title={`${swatch.label} (${swatch.hex})`}
                    className="size-3.5 shrink-0 rounded-full border border-border"
                    style={{ backgroundColor: swatch.hex }}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 顶部水平导航骨架 */}
      {data.nav === "topbar" && data.navItems.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-border/60 bg-muted/20 px-3.5 py-1.5">
          {data.navItems.map((item, index) => (
            <span
              key={`${item}-${index}`}
              className={cn(
                "rounded px-2 py-0.5 text-[11px]",
                index === 0
                  ? "bg-primary/10 font-medium text-primary"
                  : "text-muted-foreground",
              )}
            >
              {item}
            </span>
          ))}
        </div>
      )}

      {/* 主体画布：侧栏骨架 + Bento 内容区 */}
      <div className="flex min-w-0 flex-col bg-muted/20 sm:flex-row">
        {data.nav === "sidebar" && data.navItems.length > 0 && (
          <aside className="flex shrink-0 flex-row flex-wrap gap-1 border-b border-border/60 bg-muted/35 p-2 sm:w-32 sm:flex-col sm:border-r sm:border-b-0">
            {data.navItems.map((item, index) => (
              <div
                key={`${item}-${index}`}
                className={cn(
                  "truncate rounded px-2 py-1 text-[11px]",
                  index === 0
                    ? "bg-card font-medium text-primary shadow-xs"
                    : "text-muted-foreground",
                )}
                title={item}
              >
                {item}
              </div>
            ))}
          </aside>
        )}

        <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 p-2.5 sm:grid-cols-2">
          {data.sections.map((section, index) => {
            const SectionIcon = getSectionIcon(section.kind);
            return (
              <div
                key={`${section.title}-${index}`}
                className={cn(
                  "flex min-w-0 flex-col gap-1.5 rounded-md border border-border/80 bg-card p-2.5",
                  section.span === "full" && "sm:col-span-2",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <SectionIcon
                      className="size-3 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                    <span className="truncate text-[11px] font-semibold text-foreground">
                      {section.title}
                    </span>
                  </div>
                </div>
                <SectionWireframeBody section={section} />
                {section.hint && (
                  <p className="text-[11px] leading-snug text-muted-foreground break-words">
                    {section.hint}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
