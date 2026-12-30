"use client";

import { useMemo, useState } from "react";
import {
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

type VerificationTab = "table" | "sql";

export interface LingquQueryVerificationCardProps {
  card: LingquQueryCardContent;
  /** 嵌入过程折叠组活动行展开区时使用轻量边框，避免双层重卡片套娃。 */
  embedded?: boolean;
  className?: string;
}

const STRING_COLUMN_TYPE_RE = /\b(?:char|varchar|nvarchar|nchar|text|ntext|clob|uuid|xml|json|jsonb)\b/i;

function parseNumericValue(raw: string | null | undefined): number | null {
  if (raw == null) return null;
  const cleaned = raw.trim().replace(/,/g, "").replace(/%$/, "");
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function isNumericColumn(
  rows: ReadonlyArray<ReadonlyArray<string | null>>,
  colIndex: number,
  declaredType?: string,
): boolean {
  if (declaredType && STRING_COLUMN_TYPE_RE.test(declaredType)) {
    return false;
  }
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

/**
 * 灵渠只读 SQL 核验图卡。
 *
 * 在过程折叠组按需展开（或组件画廊独立展示）时提供「精密数据表 | SQL 溯源（含审计 ID 与一键复制）」双态只读核验视图；
 * 正式可视化图表统一由 `run_readonly_charts` 触发平台标准 `<SqlChartResult />` ECharts 引擎承载。
 */
export function LingquQueryVerificationCard({
  card,
  embedded = false,
  className,
}: LingquQueryVerificationCardProps) {
  const [activeTab, setActiveTab] = useState<VerificationTab>("table");
  const [copiedField, setCopiedField] = useState<"sql" | "audit" | null>(null);

  const numericColumnFlags = useMemo(
    () =>
      card.columns.map((_, idx) =>
        isNumericColumn(card.rows, idx, card.columnTypes[idx]),
      ),
    [card.columnTypes, card.columns, card.rows],
  );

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
      data-embedded={embedded ? "true" : "false"}
      className={cn(
        "min-w-0 overflow-hidden bg-card text-card-foreground",
        embedded
          ? "rounded-lg border border-border-subtle"
          : "xlt-optical-card rounded-xl border border-border",
        className,
      )}
    >
      {/* 顶栏：绿色活脉冲 + 核验指标 + 双态视图切换 */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle bg-surface-elevated px-3.5 py-2">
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

      {/* 视图 2：SQL 溯源与审计 ID */}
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
