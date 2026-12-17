"use client";

import { useForm } from "react-hook-form";
import { z } from "zod";
import { cn } from "../ui/lib/utils";
import { AgentChat } from "../blocks/agent-chat";
import { useAgentFormBridge } from "../openapi/client-tools";
import { Button } from "../ui/components/button";
import { Input } from "../ui/components/input";
import { Label } from "../ui/components/label";
import { Badge } from "../ui/components/badge";

const expenseFormSchema = z.object({
  title: z.string().min(1, "请填写报销事由"),
  category: z.string().min(1, "请填写费用类别"),
  amount: z.number().positive("报销金额必须大于 0"),
  city: z.string().optional(),
  approver: z.string(),
});

type ExpenseFormValues = z.infer<typeof expenseFormSchema>;

/**
 * 对话式实时填表演示：左侧为受控 React Hook Form 业务表单，右侧为 AgentChat。
 *
 * 通过 `useAgentFormBridge` 自动注册 `clientContext`、`form_patch_fields` 与 `form_get_state`，
 * AI 调用客户端工具后实时驱动表单更新、高亮修改字段并支持一键撤销。
 */
export function AgentFormFillDemo({ locale = "zh" }: { locale?: "zh" | "en" }) {
  const en = locale === "en";
  const form = useForm<ExpenseFormValues>({
    defaultValues: {
      title: en ? "Draft expense claim" : "差旅报销草稿",
      category: en ? "Travel" : "差旅费",
      amount: 0,
      city: "",
      approver: en ? "Manager Wang" : "王经理（只读）",
    },
  });

  const bridge = useAgentFormBridge({
    form,
    formName: "expense_claim",
    summary: en ? "Employee expense reimbursement draft form" : "员工差旅报销申请单草稿",
    zodSchema: expenseFormSchema,
    readOnlyFields: ["approver"],
  });

  const values = form.watch();
  const isHighlighted = (field: keyof ExpenseFormValues) =>
    bridge.aiModifiedFields.includes(field);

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
                ? "Try asking the Agent to fill a Shanghai business trip claim of 1680 CNY."
                : "在右侧对 Agent 说：“帮我填写上海出差报销单，金额 1680 元”。"}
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
              onClick={bridge.undoLastAiPatch}
            >
              {en ? "Undo AI Fill" : "撤销 AI 填写"}
            </Button>
          </div>
        </div>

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
        </form>
      </div>

      <div className="min-h-0 overflow-hidden rounded-lg border">
        <AgentChat
          emptyState={{
            title: en ? "Conversational Form Assistant" : "对话式填表助手",
            description: en
              ? "The Agent reads your live form snapshot and fills fields via client-side tools."
              : "发送自然语言指令，Agent 将通过客户端工具实时填写左侧表单。",
          }}
        />
      </div>
    </div>
  );
}
