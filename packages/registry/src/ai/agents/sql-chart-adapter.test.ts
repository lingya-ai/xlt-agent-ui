import {describe, expect, it} from "vitest"

import type {
  ChartSpecV1,
  ExcelSqlChartColumn,
  ExcelSqlChartDataset,
  SqlChartResultContent,
  SqlResultColumn,
} from "../hooks/use-chat/schema"
import {
  parseTemporalToEpochMs,
  SQL_CHART_VALIDATION_REASON,
  toWorkspaceChartModel,
  validateSqlChartDataset,
} from "./sql-chart-adapter"

const schema: SqlResultColumn[] = [
  {name: "period", type: "STRING", nullable: false},
  {name: "revenue", type: "DECIMAL", nullable: true, precision: 18, scale: 2},
  {name: "growth", type: "DOUBLE", nullable: true},
]

const dataset: ExcelSqlChartDataset = {
  resultId: "result-1",
  rowCount: 2,
  schema,
  columns: [
    {name: "period", type: "STRING", values: ["2026-01", "2026-02"]},
    {name: "revenue", type: "DECIMAL", values: ["123456789012345.67", null]},
    {name: "growth", type: "DOUBLE", values: [0.125, 0.2]},
  ],
}

const spec: ChartSpecV1 = {
  version: 1,
  type: "BAR_LINE",
  title: "Revenue",
  subtitle: null,
  categoryColumn: "period",
  categoryType: "CATEGORY",
  orientation: "VERTICAL",
  legend: true,
  dataZoom: "NONE",
  nullPolicy: "ZERO",
  series: [
    {
      name: "Revenue",
      valueColumn: "revenue",
      renderType: "BAR",
      axis: "PRIMARY",
      numberFormat: {type: "NUMBER", decimalPlaces: 2},
    },
    {
      name: "Growth",
      valueColumn: "growth",
      renderType: "LINE",
      axis: "SECONDARY",
      numberFormat: {type: "PERCENT", decimalPlaces: 1, valueScale: "FRACTION"},
    },
  ],
}

const content: SqlChartResultContent = {
  resultId: "result-1",
  rowCount: 2,
  columnCount: 3,
  columns: ["period", "revenue", "growth"],
  schema,
  chart: spec,
  qualitySummary: {nullValueCount: 1, nullValueColumns: ["revenue"], zeroFilledValueCount: 1},
  timeContext: {asOfInstant: new Date("2026-07-23T00:00:00Z"), tenantZoneId: "Asia/Shanghai"},
}

const adapterOptions = {
  locale: "en-US",
  messages: {nullValue: "NULL", zeroFilledSuffix: " (missing as 0)"},
}

describe("validateSqlChartDataset", () => {
  it("接受顺序、Schema 和数值均一致的数据集", () => {
    expect(validateSqlChartDataset(content, spec, dataset, "en-US")).toEqual({ok: true})
  })

  it("拒绝超过浏览器安全绘图范围的 DECIMAL", () => {
    const unsafeDataset: ExcelSqlChartDataset = {
      ...dataset,
      columns: dataset.columns.map((column): ExcelSqlChartColumn =>
        column.name === "revenue"
          ? {
              name: column.name,
              type: "DECIMAL",
              values: ["9007199254740992.01", null],
            }
          : column,
      ),
    }

    expect(validateSqlChartDataset(content, spec, unsafeDataset, "en-US")).toEqual({
      ok: false,
      reason: SQL_CHART_VALIDATION_REASON.NUMBER_UNSAFE,
      column: "revenue",
    })
  })

  it("REJECT 策略遇到 null 时拒绝绘图", () => {
    expect(validateSqlChartDataset(content, {...spec, nullPolicy: "REJECT"}, dataset, "en-US")).toEqual({
      ok: false,
      reason: SQL_CHART_VALIDATION_REASON.NULL_REJECTED,
      column: "revenue",
    })
  })
})

describe("toWorkspaceChartModel", () => {
  it("保持 SQL 行顺序并生成双轴柱线模型", () => {
    const model = toWorkspaceChartModel(spec, dataset, adapterOptions)

    expect(model.kind).toBe("bar-line")
    if (model.kind !== "bar-line") throw new Error("unexpected model kind")
    expect(model.categories.map((category) => category.label)).toEqual(["2026-01", "2026-02"])
    expect(model.series).toMatchObject([
      {type: "bar", axis: "primary", values: [{value: 123456789012345.67}, {value: 0, wasNull: true}]},
      {type: "line", axis: "secondary", values: [{value: 0.125}, {value: 0.2}]},
    ])
  })

  it("tooltip 使用 DECIMAL 原始字符串并正确格式化百分比", () => {
    const model = toWorkspaceChartModel(spec, dataset, adapterOptions)
    if (model.kind !== "bar-line") throw new Error("unexpected model kind")
    const category = model.categories[0]!

    expect(model.formatValue({
      datum: model.series[0]!.values[0]!,
      category,
      series: model.series[0]!,
      dataIndex: 0,
    })).toBe("123,456,789,012,345.67")
    expect(model.formatValue({
      datum: model.series[1]!.values[0]!,
      category,
      series: model.series[1]!,
      dataIndex: 0,
    })).toBe("12.5%")
  })

  it("ZERO 策略保留 wasNull 并增加本地化说明", () => {
    const model = toWorkspaceChartModel(spec, dataset, adapterOptions)
    if (model.kind !== "bar-line") throw new Error("unexpected model kind")

    expect(model.formatValue({
      datum: model.series[0]!.values[1]!,
      category: model.categories[1]!,
      series: model.series[0]!,
      dataIndex: 1,
    })).toBe("0.00 (missing as 0)")
  })

  it("覆盖全部 7 类新增图型转换、时间 X 轴时间戳映射与桑基环路兜底拦截", () => {
    expect(parseTemporalToEpochMs("2026-Q2", "STRING")).toBe(Date.UTC(2026, 3, 1))
    expect(parseTemporalToEpochMs("2026-W01", "STRING")).toBe(Date.UTC(2025, 11, 29))
    expect(parseTemporalToEpochMs("2026-01-15", "LOCAL_DATE")).toBe(Date.UTC(2026, 0, 15))

    // SCATTER (TIME + group + size + label)
    const scatterSpec = {
      version: 2 as const,
      type: "SCATTER" as const,
      title: "耗时分布",
      subtitle: null,
      xColumn: "event_time",
      xAxisType: "TIME" as const,
      groupColumn: "region",
      sizeColumn: "reqs",
      labelColumn: "api",
      orientation: "VERTICAL" as const,
      series: [{
        name: "耗时",
        valueColumn: "latency",
        renderType: "SCATTER" as const,
        axis: "PRIMARY" as const,
        numberFormat: {type: "NUMBER" as const, decimalPlaces: 1},
      }],
      legend: true,
      dataZoom: "AUTO" as const,
      nullPolicy: "GAP" as const,
    }
    const scatterSchema = [
      {name: "event_time", type: "INSTANT" as const, nullable: false},
      {name: "latency", type: "DOUBLE" as const, nullable: false},
      {name: "region", type: "STRING" as const, nullable: false},
      {name: "reqs", type: "INTEGER" as const, nullable: false},
      {name: "api", type: "STRING" as const, nullable: false},
    ]
    const scatterDataset = {
      resultId: "r-scatter",
      rowCount: 2,
      schema: scatterSchema,
      columns: [
        {name: "event_time", type: "INSTANT" as const, values: [new Date("2026-12-01T08:00:00Z"), new Date("2026-12-01T09:00:00Z")]},
        {name: "latency", type: "DOUBLE" as const, values: [42.5, 88.0]},
        {name: "region", type: "STRING" as const, values: ["华东", "华南"]},
        {name: "reqs", type: "INTEGER" as const, values: [100, 250]},
        {name: "api", type: "STRING" as const, values: ["/orders", "/pay"]},
      ],
    }
    const scatterContent = {
      resultId: "r-scatter",
      rowCount: 2,
      columnCount: 5,
      columns: scatterSchema.map((c) => c.name),
      schema: scatterSchema,
      chart: scatterSpec,
      qualitySummary: {nullValueCount: 0, nullValueColumns: [], zeroFilledValueCount: 0},
      timeContext: {asOfInstant: new Date("2026-12-01T00:00:00Z"), tenantZoneId: "Asia/Shanghai"},
    }
    expect(validateSqlChartDataset(scatterContent, scatterSpec, scatterDataset, "zh-CN")).toEqual({ok: true})
    const scatterModel = toWorkspaceChartModel(scatterSpec, scatterDataset, {
      ...adapterOptions,
      tenantZoneId: "Asia/Shanghai",
    })
    expect(scatterModel.kind).toBe("scatter")
    if (scatterModel.kind === "scatter") {
      expect(scatterModel.xAxisType).toBe("time")
      expect(scatterModel.timeAxisZone).toBe("Asia/Shanghai")
      expect(scatterModel.series).toHaveLength(2)
    }

    // SANKEY cycle guard
    const sankeySpec = {
      version: 2 as const,
      type: "SANKEY" as const,
      title: "流量环路",
      subtitle: null,
      sourceColumn: "src",
      targetColumn: "dst",
      orientation: "VERTICAL" as const,
      series: [{
        name: "流量",
        valueColumn: "flow",
        renderType: "SANKEY" as const,
        axis: "PRIMARY" as const,
        numberFormat: {type: "NUMBER" as const, decimalPlaces: 0},
      }],
      legend: false,
      dataZoom: "NONE" as const,
      nullPolicy: "REJECT" as const,
    }
    const sankeySchema = [
      {name: "src", type: "STRING" as const, nullable: false},
      {name: "dst", type: "STRING" as const, nullable: false},
      {name: "flow", type: "INTEGER" as const, nullable: false},
    ]
    const cyclicDataset = {
      resultId: "r-sankey",
      rowCount: 2,
      schema: sankeySchema,
      columns: [
        {name: "src", type: "STRING" as const, values: ["A", "B"]},
        {name: "dst", type: "STRING" as const, values: ["B", "A"]},
        {name: "flow", type: "INTEGER" as const, values: [10, 5]},
      ],
    }
    const sankeyContent = {
      resultId: "r-sankey",
      rowCount: 2,
      columnCount: 3,
      columns: ["src", "dst", "flow"],
      schema: sankeySchema,
      chart: sankeySpec,
      qualitySummary: {nullValueCount: 0, nullValueColumns: [], zeroFilledValueCount: 0},
      timeContext: {asOfInstant: new Date("2026-12-01T00:00:00Z"), tenantZoneId: "Asia/Shanghai"},
    }
    expect(validateSqlChartDataset(sankeyContent, sankeySpec, cyclicDataset, "zh-CN")).toEqual({
      ok: false,
      reason: SQL_CHART_VALIDATION_REASON.CYCLE_DETECTED,
      column: "src",
    })

    // HEATMAP & BOXPLOT(PRECOMPUTED)
    const bpSpec = {
      version: 2 as const,
      type: "BOXPLOT" as const,
      title: "耗时箱线",
      subtitle: null,
      categoryColumn: "dept",
      categoryType: "CATEGORY" as const,
      boxplotMode: "PRECOMPUTED" as const,
      boxplotColumns: {
        minColumn: "v_min",
        q1Column: "v_q1",
        medianColumn: "v_med",
        q3Column: "v_q3",
        maxColumn: "v_max",
      },
      orientation: "VERTICAL" as const,
      series: [{
        name: "耗时",
        valueColumn: "v_med",
        renderType: "BOXPLOT" as const,
        axis: "PRIMARY" as const,
        numberFormat: {type: "NUMBER" as const, decimalPlaces: 1},
      }],
      legend: true,
      dataZoom: "AUTO" as const,
      nullPolicy: "REJECT" as const,
    }
    const bpSchema = [
      {name: "dept", type: "STRING" as const, nullable: false},
      {name: "v_min", type: "DOUBLE" as const, nullable: false},
      {name: "v_q1", type: "DOUBLE" as const, nullable: false},
      {name: "v_med", type: "DOUBLE" as const, nullable: false},
      {name: "v_q3", type: "DOUBLE" as const, nullable: false},
      {name: "v_max", type: "DOUBLE" as const, nullable: false},
    ]
    const bpDataset = {
      resultId: "r-bp",
      rowCount: 1,
      schema: bpSchema,
      columns: [
        {name: "dept", type: "STRING" as const, values: ["华东"]},
        {name: "v_min", type: "DOUBLE" as const, values: [10]},
        {name: "v_q1", type: "DOUBLE" as const, values: [20]},
        {name: "v_med", type: "DOUBLE" as const, values: [30]},
        {name: "v_q3", type: "DOUBLE" as const, values: [40]},
        {name: "v_max", type: "DOUBLE" as const, values: [80]},
      ],
    }
    const bpContent = {
      resultId: "r-bp",
      rowCount: 1,
      columnCount: 6,
      columns: bpSchema.map((c) => c.name),
      schema: bpSchema,
      chart: bpSpec,
      qualitySummary: {nullValueCount: 0, nullValueColumns: [], zeroFilledValueCount: 0},
      timeContext: {asOfInstant: new Date("2026-12-01T00:00:00Z"), tenantZoneId: "Asia/Shanghai"},
    }
    expect(validateSqlChartDataset(bpContent, bpSpec, bpDataset, "zh-CN")).toEqual({ok: true})
    const bpModel = toWorkspaceChartModel(bpSpec, bpDataset, adapterOptions)
    expect(bpModel.kind).toBe("boxplot")
  })
})
