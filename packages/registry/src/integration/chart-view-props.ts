import type {ChartExportHandle} from "../charts/types/chart";
import type {ChartSpec, SqlChartResultContent} from "../ai/hooks/use-chat/schema";
export interface SqlQueryChartViewProps {
  conversationId: string
  result: SqlChartResultContent
  spec: ChartSpec
  onShowTable: () => void
  onExportHandleChange: (handle: ChartExportHandle | null) => void
}

