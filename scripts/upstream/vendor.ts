/**
 * 需要 vendor 进 Registry、但不出现在现有条目里的上游文件。
 *
 * 这些文件是上游新增能力的前置依赖：搜索内核、分页请求 Hook、日程 Cron 编辑器与
 * 开关/右键菜单等基础组件。全部为机械改写即可落地的文件，不含 SDK 语义适配。
 */
export const VENDOR_SOURCES = [
  "packages/search/src/types/search.ts",
  "packages/search/src/lib/tokenize.ts",
  "packages/search/src/lib/highlight.ts",
  "packages/search/src/client/create-client-search.ts",
  "packages/search/src/client/use-client-search.ts",
  "packages/search/src/lib/index-document.ts",
  "packages/api/src/types.ts",
  "packages/api/src/hooks/use-paged-api-request.ts",
  "packages/ui/src/components/switch.tsx",
  "packages/ui/src/components/context-menu.tsx",
  "packages/ui/src/components/toggle.tsx",
  "packages/ui/src/components/toggle-group.tsx",
  "packages/ui/src/components/cron-expression-editor.tsx",
  "packages/ui/src/components/schedule-cron-preset-picker.tsx",
  "packages/ui/src/components/schedule-month-day-picker.tsx",
  "packages/ui/src/components/schedule-weekday-picker.tsx",
  "packages/ui/src/lib/schedule-cron.ts",
  "packages/charts/src/components/area-chart.tsx",
  "packages/charts/src/components/boxplot-chart.tsx",
  "packages/charts/src/components/funnel-chart.tsx",
  "packages/charts/src/components/heatmap-chart.tsx",
  "packages/charts/src/components/radar-chart.tsx",
  "packages/charts/src/components/sankey-chart.tsx",
  "packages/charts/src/components/scatter-chart.tsx",
  "packages/charts/src/engine/boxplot-stats.ts",
  "packages/charts/src/engine/build-boxplot-option.ts",
  "packages/charts/src/engine/build-funnel-option.ts",
  "packages/charts/src/engine/build-heatmap-option.ts",
  "packages/charts/src/engine/build-radar-option.ts",
  "packages/charts/src/engine/build-sankey-option.ts",
  "packages/charts/src/engine/build-scatter-option.ts",
];
