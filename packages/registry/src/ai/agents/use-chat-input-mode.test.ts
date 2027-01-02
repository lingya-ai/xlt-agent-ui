// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { ChatInputMode, useChatInputMode } from "./use-chat-input-mode";

afterEach(cleanup);

it("三种模式互斥，同一时刻只有一个模式生效", () => {
  const { result } = renderHook(() => useChatInputMode("c1", false));
  act(() => result.current.selectMode(ChatInputMode.PLAN));
  expect(result.current).toMatchObject({
    planMode: true,
    goalMode: false,
    planModeIntent: true,
  });
  act(() => result.current.selectMode(ChatInputMode.GOAL));
  expect(result.current).toMatchObject({
    planMode: false,
    goalMode: true,
    planModeIntent: null,
  });
  act(() => result.current.selectMode(ChatInputMode.NORMAL));
  expect(result.current).toMatchObject({
    planMode: false,
    goalMode: false,
    planModeIntent: false,
  });
});

it("未触碰模式开关时三态提交为 null，且服务端变更始终实时同步（不再受草稿阻塞）", () => {
  const { result, rerender } = renderHook(
    ({ server }) => useChatInputMode("c1", server),
    { initialProps: { server: true } },
  );
  expect(result.current.mode).toBe(ChatInputMode.PLAN);
  expect(result.current.planModeIntent).toBeNull();

  // 模型审批退出计划态 → 立即同步回 NORMAL，提交仍为 null
  rerender({ server: false });
  expect(result.current.mode).toBe(ChatInputMode.NORMAL);
  expect(result.current.planModeIntent).toBeNull();

  // 模型主动进入计划态 → 立即同步为 PLAN
  rerender({ server: true });
  expect(result.current.mode).toBe(ChatInputMode.PLAN);
  expect(result.current.planModeIntent).toBeNull();
});

it("显式切换计划模式后提交进入 pendingPlanMode 锁，防止旧 serverPlanMode 回写，追平后释放", () => {
  const { result, rerender } = renderHook(
    ({ server }) => useChatInputMode("c1", server),
    { initialProps: { server: false } },
  );
  act(() => result.current.selectMode(ChatInputMode.PLAN));
  expect(result.current.planModeIntent).toBe(true);

  const rev = result.current.captureSubmissionRevision();
  act(() => result.current.markSubmitted(rev));

  // 未追平前继续保持 PLAN，连发下一条仍携带显式 true
  expect(result.current.mode).toBe(ChatInputMode.PLAN);
  expect(result.current.pendingPlanMode).toBe(true);
  expect(result.current.planModeIntent).toBe(true);

  // 服务端尚未落盘返回的旧 false 不得回写
  rerender({ server: false });
  expect(result.current.mode).toBe(ChatInputMode.PLAN);

  // 服务端追平为 true → 自动释放 pendingPlanMode，后续提交恢复 null
  rerender({ server: true });
  expect(result.current.pendingPlanMode).toBeNull();
  expect(result.current.mode).toBe(ChatInputMode.PLAN);
  expect(result.current.planModeIntent).toBeNull();
});

it("clearPendingPlanMode 释放待追平锁并回退到服务端计划态（取消排队消息场景）", () => {
  const { result } = renderHook(() => useChatInputMode("c1", false));
  act(() => result.current.selectMode(ChatInputMode.PLAN));
  const rev = result.current.captureSubmissionRevision();
  act(() => result.current.markSubmitted(rev));
  expect(result.current.pendingPlanMode).toBe(true);

  act(() => result.current.clearPendingPlanMode());
  expect(result.current.pendingPlanMode).toBeNull();
  expect(result.current.mode).toBe(ChatInputMode.NORMAL);
  expect(result.current.planModeIntent).toBeNull();
});

it("上一条提交完成不能清除请求期间的新模式选择", () => {
  const { result, rerender } = renderHook(
    ({ serverMode }) => useChatInputMode("c1", serverMode),
    { initialProps: { serverMode: false } },
  );
  act(() => result.current.selectMode(ChatInputMode.PLAN));
  const rev = result.current.captureSubmissionRevision();
  act(() => result.current.selectMode(ChatInputMode.NORMAL));
  act(() => result.current.markSubmitted(rev));
  rerender({ serverMode: true });
  expect(result.current.mode).toBe(ChatInputMode.NORMAL);
  expect(result.current.planModeIntent).toBe(false);
});

it("目标模式单轮消费：普通会话提交后回到 NORMAL，计划态会话提交后回到 NORMAL 并锁定 pendingPlanMode=false 防回弹", () => {
  const { result: normalResult } = renderHook(() =>
    useChatInputMode("c1", false),
  );
  act(() => normalResult.current.selectMode(ChatInputMode.GOAL));
  const rev1 = normalResult.current.captureSubmissionRevision();
  act(() => normalResult.current.markSubmitted(rev1));
  expect(normalResult.current.mode).toBe(ChatInputMode.NORMAL);
  expect(normalResult.current.pendingPlanMode).toBeNull();

  const { result: planResult, rerender } = renderHook(
    ({ server }) => useChatInputMode("c2", server),
    { initialProps: { server: true } },
  );
  act(() => planResult.current.selectMode(ChatInputMode.GOAL));
  const rev2 = planResult.current.captureSubmissionRevision();
  act(() => planResult.current.markSubmitted(rev2));
  expect(planResult.current.mode).toBe(ChatInputMode.NORMAL);
  expect(planResult.current.pendingPlanMode).toBe(false);
  expect(planResult.current.planModeIntent).toBe(false);

  // 服务端尚未刷新前仍返回 true，不得回弹为 PLAN
  rerender({ server: true });
  expect(planResult.current.mode).toBe(ChatInputMode.NORMAL);

  // 服务端追平退出计划态为 false 后释放锁
  rerender({ server: false });
  expect(planResult.current.pendingPlanMode).toBeNull();
  expect(planResult.current.mode).toBe(ChatInputMode.NORMAL);
  expect(planResult.current.planModeIntent).toBeNull();
});

it("首条消息分配会话ID保持选择，切换已有会话和重启恢复默认", () => {
  const { result, rerender } = renderHook(
    ({ cid, server }) => useChatInputMode(cid, server),
    {
      initialProps: {
        cid: undefined as string | undefined,
        server: undefined as boolean | undefined,
      },
    },
  );
  act(() => result.current.selectMode(ChatInputMode.PLAN));
  rerender({ cid: "c1", server: false });
  expect(result.current.mode).toBe(ChatInputMode.PLAN);
  act(() => result.current.selectMode(ChatInputMode.GOAL));
  rerender({ cid: "c2", server: false });
  expect(result.current.mode).toBe(ChatInputMode.NORMAL);
  act(() => result.current.selectMode(ChatInputMode.GOAL));
  rerender({ cid: undefined, server: undefined });
  expect(result.current.mode).toBe(ChatInputMode.NORMAL);
});

it("clearGoalModeIfActive 仅退出冲突的目标模式且返回布尔值，不污染手动脏状态", () => {
  const { result, rerender } = renderHook(
    ({ server }) => useChatInputMode("c1", server),
    { initialProps: { server: false } },
  );
  expect(result.current.clearGoalModeIfActive()).toBe(false);

  act(() => result.current.selectMode(ChatInputMode.GOAL));
  expect(result.current.goalMode).toBe(true);
  let exited = false;
  act(() => {
    exited = result.current.clearGoalModeIfActive();
  });
  expect(exited).toBe(true);
  expect(result.current.mode).toBe(ChatInputMode.NORMAL);
  rerender({ server: true });
  expect(result.current.mode).toBe(ChatInputMode.PLAN);
});

it("syncExternalPlanMode 清除手动脏锁并立即切换且锁定待追平态，防止旧 serverPlanMode 回弹", () => {
  const { result, rerender } = renderHook(
    ({ server }) => useChatInputMode("c1", server),
    { initialProps: { server: true } },
  );
  // 用户先在输入框里手动动过开关（dirty=true）
  act(() => result.current.selectMode(ChatInputMode.PLAN));
  expect(result.current.mode).toBe(ChatInputMode.PLAN);

  // 断线计划卡片一键批准后外部同步为退出计划模式（false）
  act(() => result.current.syncExternalPlanMode(false));
  expect(result.current.mode).toBe(ChatInputMode.NORMAL);
  expect(result.current.pendingPlanMode).toBe(false);
  expect(result.current.planModeIntent).toBe(false);

  // /config 尚未刷新前旧 serverPlanMode=true 不得回写
  rerender({ server: true });
  expect(result.current.mode).toBe(ChatInputMode.NORMAL);

  // /config 追平为 false 后自动释放待追平锁
  rerender({ server: false });
  expect(result.current.pendingPlanMode).toBeNull();
  expect(result.current.mode).toBe(ChatInputMode.NORMAL);
  expect(result.current.planModeIntent).toBeNull();
});
