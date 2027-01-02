"use client";

import { useMemo } from "react";
import { useAgentMessages } from "../../i18n/runtime";
import {
  MermaidDiagramBlock,
  type MermaidDiagramBlockProps,
  type MermaidDiagramLabels,
} from "../../file-preview/components/markdown/mermaid-diagram-block";

/** 为 Streamdown 注入双语文案的 Mermaid 图表渲染器适配器。 */
export function LocalizedMermaidDiagramBlock(
  props: Omit<MermaidDiagramBlockProps, "labels">,
) {
  const t = useAgentMessages("mermaid-diagram-block");
  const labels = useMemo<MermaidDiagramLabels>(
    () => ({
      label: t.label.value,
      scrollHint: t.scrollHint.value,
      scrollVerticalHint: t.scrollVerticalHint.value,
      scrollBothHint: t.scrollBothHint.value,
      zoomIn: t.zoomIn.value,
      zoomOut: t.zoomOut.value,
      resetZoom: t.resetZoom.value,
      copyCode: t.copyCode.value,
      copied: t.copied.value,
      downloadSvg: t.downloadSvg.value,
      viewFullscreen: t.viewFullscreen.value,
      fullscreenTitle: t.fullscreenTitle.value,
      fullscreenHint: t.fullscreenHint.value,
      rendering: t.rendering.value,
      renderError: t.renderError.value,
    }),
    [t],
  );

  return <MermaidDiagramBlock {...props} labels={labels} />;
}
