# 0.10.0 升级说明（底层 UI 原语全面迁移至 `@base-ui/react@1.10.0`，彻底移除 `@radix-ui/*` 与 `cmdk`）

版本 `0.10.0` 同步 `xiaolingtong-fe` 主仓 Base UI 全量迁移成果（含 Batch 6A 与 Batch 6B），将全部内置 UI 包装组件与 AI 组件调用点从 `@radix-ui/*` 与 `cmdk` 全面切换至 **`@base-ui/react@1.10.0`**。历史已发布的 `/r/0.9.1/`、`/r/0.9.0/`、`/r/0.8.0/` 等快照保持冻结不可变。

## 核心变更

1. **全面迁移至 `@base-ui/react@1.10.0`（零 Radix / 零 cmdk）**：
   - 移除 22 个 `@radix-ui/react-*` 包与 `cmdk` 依赖，统一收口为单一原语依赖 `@base-ui/react@1.10.0`；
   - `ui/components/*`（`alert-dialog`、`badge`、`button`、`button-group`、`checkbox`、`collapsible`、`command`、`context-menu`、`dialog`、`dropdown-menu`、`form`、`hover-card`、`label`、`popover`、`progress`、`radio-group`、`scroll-area`、`select`、`separator`、`sheet`、`switch`、`tabs`、`toggle`、`toggle-group`、`tooltip` 等）全部切换至 Base UI；
   - `ai/hooks/use-controllable-state.ts` 替换原 `@radix-ui/react-use-controllable-state`；
   - `ui/components/command.tsx` 移除 `cmdk` 改为基于 `@base-ui/react/separator` + Base UI `Dialog` 的零三方依赖 WAI-ARIA `combobox`/`listbox` 实现（输出 `data-slot="command-*"`）。
2. **原生兼容 Base UI 宿主（如 `base-nova` / `base-vega`）**：
   - 使用 `style: "base-nova"` 或 `style: "base-vega"` 的宿主项目可直接执行 `shadcn add` 安装本版本全部条目，无需再临时切换 `components.json` 风格，彻底消除双原语栈冲突；
   - `base-separator` 基础 UI 条目依赖改为 `@base-ui/react@1.10.0`。
3. **样式与 Chromium 102 兼容补齐**：
   - `styles/agent.css` 内置全部 18 条 Base UI 存在性 `@custom-variant`（`data-open`、`data-closed`、`data-checked`、`data-active`、`data-disabled` 等）、`[data-slot="scroll-area-viewport"] > div { min-width: 0; }` 与 `@supports not (translate: 0)` 居中降级。

## 兼容性与升级注意

- 本版本将组件组合写法由 Radix `asChild` 切换为 Base UI `render={...}`，状态样式钩子由 `data-[state=*]` 切换为 `data-open` / `data-closed` / `data-active` / `data-checked` / `data-disabled`。
- 建议在宿主应用根节点外层包裹 `<div className="isolate">`（参考本仓库 `apps/docs/app/layout.tsx` 与 `apps/vite-example/src/main.tsx`），确保 Base UI Portal 浮层与宿主层级隔离正常。
- 如宿主项目仍在 Radix UI 技术栈且暂未迁移，请继续固定使用冻结快照 `/r/0.9.1/`。
