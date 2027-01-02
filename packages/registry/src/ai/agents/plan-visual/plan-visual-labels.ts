/**
 * 计划视觉子组件共用文案结构。
 *
 * 统一由顶层 `PlanDocumentRenderer` 单点调用 `useAgentMessages("plan-document-renderer")` 构造下发，
 * 避免多个子组件重复/混用字典 key 触碰 Intlayer `build.optimize` 静态裁剪限制。
 */
export interface PlanVisualLabels {
  summaryBadge: string;
  riskLow: string;
  riskMedium: string;
  riskHigh: string;
  assumptionsTitle: string;
  chartDefaultTitle: string;
  chartLoading: string;
  chartFunnelOverallRate: string;
  chartFunnelStepRate: string;
  roadmapTitle: string;
  roadmapPhaseCount: (count: number) => string;
  expandAllPhases: string;
  collapseAllPhases: string;
  parallelBadge: string;
  deliverablesLabel: string;
  stepsLabel: string;
  verificationLabel: string;
  impactDefaultTitle: string;
  impactActionAdd: string;
  impactActionModify: string;
  impactActionDelete: string;
  impactActionKeep: string;
  diffDefaultTitle: string;
  diffItemCount: (count: number) => string;
  diffBeforeLabel: string;
  diffAfterLabel: string;
  diffTargetSpecLabel: string;
  diffRemovedLabel: string;
  diffReasonPrefix: string;
  wireframePresetLight: string;
  wireframePresetDark: string;
  wireframePreviewTag: string;
  wireframeSurfacePageTag: string;
  wireframeSurfaceSlideTag: string;
  wireframeSurfaceSheetTag: string;
}
