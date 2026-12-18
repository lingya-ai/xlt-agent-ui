"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { cn } from "../ui/lib/utils";
import { AgentChat } from "../blocks/agent-chat";
import { useAgentFormBridge, useAgentStateBridge } from "../openapi/client-tools";
import { Button } from "../ui/components/button";
import { Input } from "../ui/components/input";
import { Label } from "../ui/components/label";
import { Badge } from "../ui/components/badge";

const expenseItemSchema = z.object({
  id: z.string(),
  label: z.string().min(1),
  amount: z.number().nonnegative(),
  urgent: z.boolean(),
});

const expenseFormSchema = z.object({
  title: z.string().min(1, "请填写报销事由"),
  category: z.string().min(1, "请填写费用类别"),
  amount: z.number().positive("报销金额必须大于 0"),
  city: z.string().optional(),
  approver: z.string(),
  items: z.array(expenseItemSchema),
});

type ExpenseFormValues = z.infer<typeof expenseFormSchema>;

interface ExpenseFilterState extends Record<string, unknown> {
  onlyUrgent: boolean;
  keyword: string;
}

/**
 * AG-UI 对话式实时填表与筛选协同演示：
 * - 左侧上栏：L2 `useAgentStateBridge` 驱动的轻量筛选条件栏（支持 `mergeMode: "merge" | "replace"`）
 * - 左侧主体：L3 `useAgentFormBridge` 驱动的受控 React Hook Form（含费用明细数组 `collectionOps` 单点微调与单步无损撤销）
 * - 右侧：标准 `AgentChat`，自动注入 `ui_form_*` 与 `ui_expense_filters_*` 客户端工具
 */
export function AgentFormFillDemo({ locale = "zh" }: { locale?: "zh" | "en" }) {
  const en = locale === "en";
  const [undoNotice, setUndoNotice] = useState<string | null>(null);
  const [filters, setFilters] = useState<ExpenseFilterState>({
    onlyUrgent: false,
    keyword: "",
  });

  const filterBridge = useAgentStateBridge<ExpenseFilterState>({
    stateName: "expense_filters",
    toolPrefix: "ui_expense_filters",
    state: filters,
    getState: () => filters,
    applyState: (next) => setFilters(next),
    initialState: { onlyUrgent: false, keyword: "" },
    defaultMergeMode: "merge",
    summary: en ? "Expense item filter bar" : "报销明细筛选条件栏",
    fieldSchema: {
      properties: {
        onlyUrgent: { type: "boolean", description: "仅显示加急明细" },
        keyword: { type: "string", description: "明细关键字筛选" },
      },
    },
  });

  const form = useForm<ExpenseFormValues>({
    defaultValues: {
      title: en ? "Draft expense claim" : "差旅报销草稿",
      category: en ? "Travel" : "差旅费",
      amount: 920,
      city: en ? "Shanghai" : "上海",
      approver: en ? "Manager Wang" : "王经理（只读）",
      items: [
        { id: "hotel", label: en ? "Shanghai Hotel" : "上海住宿", amount: 600, urgent: false },
        { id: "train", label: en ? "High-speed Rail" : "高铁票", amount: 320, urgent: false },
      ],
    },
  });

  const bridge = useAgentFormBridge({
    form,
    formName: "expense_claim",
    summary: en ? "Employee expense reimbursement draft form" : "员工差旅报销申请单草稿（含费用明细列表）",
    zodSchema: expenseFormSchema,
    readOnlyFields: ["approver"],
    collectionFields: {
      items: {
        keyField: "id",
        labelFields: ["label"],
        summaryFields: ["amount", "urgent"],
      },
    },
  });

  const values = form.watch();
  const isHighlighted = (field: keyof ExpenseFormValues) =>
    bridge.aiModifiedFields.includes(field);

  const visibleItems = (values.items ?? []).filter((item) => {
    if (filters.onlyUrgent && !item.urgent) return false;
    if (filters.keyword.trim() && !item.label.toLowerCase().includes(filters.keyword.trim().toLowerCase())) {
      return false;
    }
    return true;
  });

  const handleUndo = () => {
    const res = bridge.undoLastAiPatch();
    if (res.skippedUserEditedFields.length > 0) {
      setUndoNotice(
        en
          ? `Preserved manual edits: ${res.skippedUserEditedFields.join(", ")}`
          : `已保留你的手改字段：${res.skippedUserEditedFields.join("、")}`,
      );
    } else {
      setUndoNotice(null);
    }
  };

  return (
    <div
      className="grid h-full min-h-0 grid-cols-1 gap-4 p-4 md:grid-cols-2"
      data-testid="form-fill-demo"
    >
      <div className="flex min-h-0 flex-col gap-3 overflow-auto rounded-lg border bg-background p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
          <div>
            <h3 className="m-0 text-base font-semibold">
              {en ? "Expense Reimbursement Form" : "差旅报销申请单"}
            </h3>
            <p className="m-0 text-xs text-muted-foreground">
              {en
                ? 'Try: "Fill Shanghai trip 1680 CNY and mark Shanghai Hotel urgent" or "Filter urgent items".'
                : "试试在右侧说：“帮我填写上海出差报销 1680 元，并把上海住宿改为加急”或“筛选加急明细”。"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" data-testid="form-revision">
              {bridge.revision}
            </Badge>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!bridge.canUndo}
              onClick={handleUndo}
            >
              {en ? "Undo AI Fill" : "撤销 AI 填写"}
            </Button>
          </div>
        </div>

        {undoNotice && (
          <div className="rounded-md border bg-muted/40 px-2.5 py-1.5 text-xs text-muted-foreground">
            {undoNotice}
          </div>
        )}

        <form className="flex flex-col gap-3" onSubmit={(event) => event.preventDefault()}>
          <div className="flex flex-col gap-1">
            <Label htmlFor="demo-expense-title">
              {en ? "Title" : "报销事由"}
              {isHighlighted("title") && (
                <Badge className="ml-2" variant="secondary">
                  AI
                </Badge>
              )}
            </Label>
            <Input
              id="demo-expense-title"
              className={cn(isHighlighted("title") && "ring-2 ring-primary/50")}
              {...form.register("title")}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <Label htmlFor="demo-expense-category">
                {en ? "Category" : "费用类别"}
                {isHighlighted("category") && (
                  <Badge className="ml-2" variant="secondary">
                    AI
                  </Badge>
                )}
              </Label>
              <Input
                id="demo-expense-category"
                className={cn(isHighlighted("category") && "ring-2 ring-primary/50")}
                {...form.register("category")}
              />
            </div>

            <div className="flex flex-col gap-1">
              <Label htmlFor="demo-expense-amount">
                {en ? "Amount (CNY)" : "报销金额（元）"}
                {isHighlighted("amount") && (
                  <Badge className="ml-2" variant="secondary">
                    AI
                  </Badge>
                )}
              </Label>
              <Input
                id="demo-expense-amount"
                type="number"
                className={cn(isHighlighted("amount") && "ring-2 ring-primary/50")}
                value={values.amount}
                onChange={(event) =>
                  form.setValue("amount", Number(event.target.value) || 0, {
                    shouldDirty: true,
                    shouldValidate: true,
                  })
                }
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <Label htmlFor="demo-expense-city">
                {en ? "Destination City" : "出差城市"}
                {isHighlighted("city") && (
                  <Badge className="ml-2" variant="secondary">
                    AI
                  </Badge>
                )}
              </Label>
              <Input
                id="demo-expense-city"
                className={cn(isHighlighted("city") && "ring-2 ring-primary/50")}
                {...form.register("city")}
              />
            </div>

            <div className="flex flex-col gap-1">
              <Label htmlFor="demo-expense-approver">
                {en ? "Approver (Read-only)" : "审批人（只读保护）"}
              </Label>
              <Input id="demo-expense-approver" readOnly disabled value={values.approver} />
            </div>
          </div>

          <div className="flex flex-col gap-2 rounded-md border p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium">
                {en ? "Expense Items (collectionOps)" : "费用明细（支持单点 collectionOps）"}
                {isHighlighted("items") && (
                  <Badge className="ml-2" variant="secondary">
                    AI
                  </Badge>
                )}
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant={filters.onlyUrgent ? "default" : "outline"}
                  className="h-6 px-2 text-xs"
                  onClick={() =>
                    setFilters((prev) => ({ ...prev, onlyUrgent: !prev.onlyUrgent }))
                  }
                >
                  {en ? "Urgent only" : "仅看加急"}
                </Button>
                {filterBridge.canUndo && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-6 px-2 text-xs"
                    onClick={filterBridge.undoLastAiPatch}
                  >
                    {en ? "Undo Filter" : "撤销筛选"}
                  </Button>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              {visibleItems.map((item) => (
                <div
                  key={item.id}
                  className={cn(
                    "flex items-center justify-between rounded border px-2.5 py-1.5 text-xs",
                    item.urgent && "border-primary/50 bg-primary/5",
                  )}
                >
                  <span className="font-medium">{item.label}</span>
                  <div className="flex items-center gap-2">
                    <span>¥{item.amount}</span>
                    <Badge variant={item.urgent ? "default" : "outline"}>
                      {item.urgent ? (en ? "Urgent" : "加急") : en ? "Normal" : "普通"}
                    </Badge>
                  </div>
                </div>
              ))}
              {visibleItems.length === 0 && (
                <p className="m-0 py-1 text-center text-xs text-muted-foreground">
                  {en ? "No items match current filter." : "当前筛选条件下无匹配明细。"}
                </p>
              )}
            </div>
          </div>
        </form>
      </div>

      <div className="min-h-0 overflow-hidden rounded-lg border">
        <AgentChat
          emptyState={{
            title: en ? "AG-UI Conversational Assistant" : "AG-UI 对话式协同助手",
            description: en
              ? "Fills form fields, updates single line items via collectionOps, and merges filters."
              : "支持通过 ui_form_* 与 ui_expense_filters_* 原子填写表单、单点微调明细与增量筛选。",
          }}
        />
      </div>
    </div>
  );
}
