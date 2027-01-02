# 0.12.1 升级说明（启用 `noImplicitOverride: true` 严格编译门禁，零补丁兼容严格 TypeScript 宿主）

版本 `0.12.1` 保持底层 **`@lingya-ai/agents-sdk@1.7.0`**（契约 `1.7.0`）与全部功能不变，在 Registry 源码唯一事实源正式启用 `noImplicitOverride: true` 严格编译门禁并补齐全部子类覆写成员的 `override` 修饰符。历史已发布的 `/r/0.12.0/`、`/r/0.11.0/`、`/r/0.10.1/` 等快照保持冻结不可变。

## 核心变更

1. **Registry 全仓启用 `noImplicitOverride: true` 编译门禁**：
   - 更新 `tsconfig.json`，确保所有通过 `shadcn add` 分发到消费端 `src/` 的源码默认满足 `strict + noUncheckedIndexedAccess + noImplicitOverride` 最严编译基线；
   - 为 `api/types.ts`（`ApiError.toString`）、`ai/agents/plan-visual/plan-document-renderer.tsx`（`PlanWidgetErrorBoundary` 的 `state` / `render`）与 `file-preview/components/markdown/markdown-preview.tsx`（`ErrorBoundary` 的 `state` / `componentDidCatch` / `render`）补齐显式 `override` 修饰符。
2. **零补丁接入严格宿主模板**：
   - 开启 `noImplicitOverride: true`（如 `@tsconfig/strictest` 或灵坊全栈模板）的宿主项目可直接安装 `/r/0.12.1/` 全部条目并通过 `tsc --noEmit`，无需再在安装后对生成源码做 `TS4114` 修补。

## 升级注意

- 依赖闭包与 `0.12.0` 完全一致（`@lingya-ai/agents-sdk@1.7.0`、`@base-ui/react@1.10.0`、`mermaid@11.12.2`、`roughjs@4.6.6` 等），直接从 `/r/0.12.1/` 安装或覆盖更新即可。
