"use client";

import { useMemo, useState } from "react";
import {
  BarChart3Icon,
  CheckIcon,
  Code2Icon,
  CopyIcon,
  DatabaseIcon,
  Table2Icon,
} from "lucide-react";

import { Badge } from "../../ui/components/badge";
import { Button } from "../../ui/components/button";
import { cn } from "../../ui/lib/utils";
import type { LingquQueryCardContent } from "../hooks/use-chat/schema";

type VerificationTab = "table" | "chart" | "sql";

export interface LingquQueryVerificationCardProps {
  card: LingquQueryCardContent;
  className?: string;
}

interface ParsedChartSeries {
  labelColumn: string;
  valueColumn: string;
  items: Array<{ label: string; value: number; formatted: string }>;
  maxAbs: number;
}

function parseNumericValue(raw: string | null | undefined): number | null {
  if (raw == null) return null;
  const cleaned = raw.trim().replace(/,/g, "").replace(/%$/, "");
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function isNumericColumn(rows: ReadonlyArray<ReadonlyArray<string | null>>, colIndex: number): boolean {
  let numericCount = 0;
  let nonNullCount = 0;
  for (const row of rows) {
    const cell = row[colIndex];
    if (cell == null || cell.trim() === "") continue;
    nonNullCount += 1;
    if (parseNumericValue(cell) !== null) {
      numericCount += 1;
    }
  }
  return nonNullCount > 0 && numericCount / nonNullCount >= 0.7;
}

function deriveAutoChart(card: LingquQueryCardContent): ParsedChartSeries | null {
  if (card.empty || card.rows.length === 0 || card.columns.length < 2) {
    return null;
  }
  let valueColIndex = -1;
  let labelColIndex = -1;

  for (let i = 0; i < card.columns.length; i += 1) {
    const numeric = isNumericColumn(card.rows, i);
    if (!numeric && labelColIndex === -1) {
      labelColIndex = i;
    }
    if (numeric && valueColIndex === -1) {
      valueColIndex = i;
    }
  }
  if (valueColIndex === -1) return null;
  if (labelColIndex === -1) {
    labelColIndex = valueColIndex === 0 ? 1 : 0;
  }

  const items: Array<{ label: string; value: number; formatted: string }> = [];
  for (const row of card.rows.slice(0, 12)) {
    const rawValue = row[valueColIndex];
    const parsed = parseNumericValue(rawValue);
    if (parsed === null) continue;
    const rawLabel = row[labelColIndex];
    items.push({
      label: rawLabel && rawLabel.trim() ? rawLabel.trim() : "未命名",
      value: parsed,
      formatted: rawValue?.trim() || String(parsed),
    });
  }
  if (items.length === 0) return null;

  const maxAbs = Math.max(...items.map((item) => Math.abs(item.value)), 1);
  return {
    labelColumn: card.columns[labelColIndex] ?? "维度",
    valueColumn: card.columns[valueColIndex] ?? "数值",
    items,
    maxAbs,
  };
}

/**
 * 灵渠只读 SQL 核验光学图卡。
 *
 * 面向 Studio / Portal / 灵坊工作台穿透过程折叠组直出，提供：
 * - 绿色活态脉冲头（实时行数与毫秒耗时）；
 * - 精密数据表 / 自动图表 / SQL 溯源（含审计 ID 与一键复制）三态视图。
 */
export function LingquQueryVerificationCard({
  card,
  className,
}: LingquQueryVerificationCardProps) {
  const [activeTab, setActiveTab] = useState<VerificationTab>("table");
  const [copiedField, setCopiedField] = useState<"sql" | "audit" | null>(null);

  const numericColumnFlags = useMemo(
    () => card.columns.map((_, idx) => isNumericColumn(card.rows, idx)),
    [card.columns, card.rows],
  );
  const autoChart = useMemo(() => deriveAutoChart(card), [card]);

  const handleCopy = async (field: "sql" | "audit", text: string) => {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setCopiedField(field);
        window.setTimeout(() => {
          setCopiedField((current) => (current === field ? null : current));
        }, 1600);
      }
    } catch {
      // 忽略剪贴板权限拒绝，不影响页面交互。
    }
  };

  const titleLabel =
    card.toolName === "sample_table_rows"
      ? "灵渠只读表抽样核验"
      : "灵渠只读 SQL 核验";

  return (
    <section
      aria-label={titleLabel}
      data-slot="lingqu-query-verification-card"
      className={cn(
        "xlt-optical-card min-w-0 overflow-hidden rounded-xl border border-border bg-card text-card-foreground",
        className,
      )}
    >
      {/* 顶栏：绿色活脉冲 + 核验指标 + 三态视图切换 */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle bg-surface-elevated px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className="xlt-pulse-dot text-pulse-live"
          />
          <span className="truncate text-xs font-semibold tracking-tight text-foreground">
            {titleLabel}
          </span>
          <span className="font-mono text-xs text-muted-foreground ui-tabular">
            · {card.totalReturnedRows} 行 · {card.durationMs}ms
          </span>
          {card.truncated ? (
            <Badge variant="outline" className="h-5 px-1.5 text-[11px] font-normal">
              预览 {card.rowCount} 行
            </Badge>
          ) : null}
        </div>

        <div
          role="tablist"
          aria-label="核验视图切换"
          className="inline-flex items-center rounded-md border border-border bg-muted p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "table"}
            onClick={() => setActiveTab("table")}
            className={cn(
              "inline-flex items-center gap-1 rounded-sm px-2 py-1 text-xs font-medium transition-colors",
              activeTab === "table"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Table2Icon className="size-3.5" />
            <span>精密数据表</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "chart"}
            onClick={() => setActiveTab("chart")}
            className={cn(
              "inline-flex items-center gap-1 rounded-sm px-2 py-1 text-xs font-medium transition-colors",
              activeTab === "chart"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <BarChart3Icon className="size-3.5" />
            <span>自动图表</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "sql"}
            onClick={() => setActiveTab("sql")}
            className={cn(
              "inline-flex items-center gap-1 rounded-sm px-2 py-1 text-xs font-medium transition-colors",
              activeTab === "sql"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Code2Icon className="size-3.5" />
            <span>SQL 溯源</span>
          </button>
        </div>
      </div>

      {/* 视图 1：精密数据表 */}
      {activeTab === "table" ? (
        card.empty || card.rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-1.5 px-4 py-8 text-center">
            <DatabaseIcon className="size-5 text-muted-foreground" />
            <p className="text-sm font-medium text-foreground">查询结果为空（0 行记录）</p>
            {card.columns.length > 0 ? (
              <p className="font-mono text-xs text-muted-foreground">
                返回列：{card.columns.join(", ")}
              </p>
            ) : null}
          </div>
        ) : (
          <div className="max-h-72 overflow-auto">
            <table className="w-full border-collapse text-left text-xs ui-tabular">
              <thead className="sticky top-0 z-10 bg-muted text-muted-foreground">
                <tr className="border-b border-border">
                  <th className="w-10 px-3 py-2 text-right font-mono font-medium">#</th>
                  {card.columns.map((col, idx) => (
                    <th
                      key={`${idx}:${col}`}
                      className={cn(
                        "whitespace-nowrap px-3 py-2 font-medium",
                        numericColumnFlags[idx] ? "text-right" : "text-left",
                      )}
                    >
                      <span className="text-foreground">{col}</span>
                      {card.columnTypes[idx] ? (
                        <span className="ml-1.5 font-mono text-[11px] font-normal text-muted-foreground">
                          {card.columnTypes[idx]}
                        </span>
                      ) : null}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {card.rows.map((row, rowIndex) => (
                  <tr
                    key={rowIndex}
                    className="border-b border-border-subtle transition-colors last:border-b-0 hover:bg-surface-hover"
                  >
                    <td className="px-3 py-2 text-right font-mono text-muted-foreground">
                      {rowIndex + 1}
                    </td>
                    {card.columns.map((_, colIndex) => {
                      const cell = row[colIndex];
                      const numeric = numericColumnFlags[colIndex];
                      return (
                        <td
                          key={colIndex}
                          className={cn(
                            "max-w-[260px] truncate px-3 py-2",
                            numeric && "text-right font-mono",
                          )}
                          title={cell ?? "NULL"}
                        >
                          {cell == null ? (
                            <span className="font-mono italic text-muted-foreground">
                              NULL
                            </span>
                          ) : (
                            cell
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : null}

      {/* 视图 2：自动图表（兼容 Chromium 102 纯语义条形分布） */}
      {activeTab === "chart" ? (
        autoChart ? (
          <div className="space-y-3 p-4">
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                维度：<strong className="font-medium text-foreground">{autoChart.labelColumn}</strong>
              </span>
              <span>
                指标：<strong className="font-medium text-foreground">{autoChart.valueColumn}</strong>
              </span>
            </div>
            <div className="space-y-2">
              {autoChart.items.map((item, index) => {
                const widthPct = Math.max(
                  Math.round((Math.abs(item.value) / autoChart.maxAbs) * 100),
                  4,
                );
                return (
                  <div key={`${index}:${item.label}`} className="space-y-1">
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="min-w-0 truncate text-foreground" title={item.label}>
                        {item.label}
                      </span>
                      <span className="shrink-0 font-mono font-medium text-foreground ui-tabular">
                        {item.formatted}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-chart-2 transition-all duration-300"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="px-4 py-8 text-center text-xs text-muted-foreground">
            当前结果集未检测到可自动绘制的“分类 + 数值”列组合，请切换「精密数据表」查看明细。
          </div>
        )
      ) : null}

      {/* 视图 3：SQL 溯源与审计 ID */}
      {activeTab === "sql" ? (
        <div className="space-y-3 p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-muted px-3 py-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="text-muted-foreground">审计编号</span>
              <code className="truncate font-mono text-foreground">{card.auditId}</code>
              {card.table ? (
                <Badge variant="outline" className="font-mono text-[11px]">
                  {card.table}
                </Badge>
              ) : null}
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 gap-1 px-2 text-xs"
              onClick={() => void handleCopy("audit", card.auditId)}
            >
              {copiedField === "audit" ? (
                <CheckIcon className="size-3.5 text-success" />
              ) : (
                <CopyIcon className="size-3.5" />
              )}
              <span>{copiedField === "audit" ? "已复制" : "复制审计 ID"}</span>
            </Button>
          </div>

          {card.sql ? (
            <div className="overflow-hidden rounded-lg border border-border bg-surface-raised">
              <div className="flex items-center justify-between border-b border-border-subtle px-3 py-1.5">
                <span className="font-mono text-[11px] text-muted-foreground">
                  READ-ONLY SQL
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-6 gap-1 px-2 text-xs"
                  onClick={() => void handleCopy("sql", card.sql!)}
                >
                  {copiedField === "sql" ? (
                    <CheckIcon className="size-3 text-success" />
                  ) : (
                    <CopyIcon className="size-3" />
                  )}
                  <span>{copiedField === "sql" ? "已复制" : "复制 SQL"}</span>
                </Button>
              </div>
              <pre className="max-h-56 overflow-auto p-3 font-mono text-xs leading-5 whitespace-pre-wrap break-words text-foreground">
                {card.sql}
              </pre>
            </div>
          ) : (
            <p className="text-muted-foreground">
              本次调用为受控表样例抽样（{card.table ?? card.toolName}），无手写 SQL 语句。
            </p>
          )}
        </div>
      ) : null}
    </section>
  );
}
