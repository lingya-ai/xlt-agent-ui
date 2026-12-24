# 0.9.1 升级说明（升级对齐 `@lingya-ai/agents-sdk@1.4.0` 与 OpenAPI 契约 `1.4.0`）

版本 `0.9.1` 将底层 OpenAPI SDK 与契约升级对齐至 **`@lingya-ai/agents-sdk@1.4.0`**（OpenAPI 契约 `1.4.0`），移除 SDK `1.4.0` 已下线的 `SubchunkMatch` 废弃导出，并直接复用 SDK `1.4.0` 原生终态知识引用白名单类型。历史已发布的 `/r/0.9.0/`、`/r/0.8.0/`、`/r/0.7.0/`、`/r/0.6.0/` 等快照保持冻结不可变。

## 核心变更

1. **升级 `@lingya-ai/agents-sdk@1.4.0`（OpenAPI 契约 `1.4.0`）**：
   - 更新根目录与 `@xlt/registry` 依赖、`pnpm-lock.yaml`、`provenance/sdk.json`、`provenance/upstream.json` 与 `docs/contracts.md`。
2. **知识引用 Schema 原生对齐 SDK `1.4.0`**：
   - `ai/hooks/use-chat/schema.ts` 移除已从 SDK `1.4.0` 下线的 `SubchunkMatch` 导出；
   - `AiChatEndEvent` 与 `KnowledgeEndCitationItem` 直接复用 SDK `1.4.0` 原生类型（含 `knowledgeCitations`、`citationValidationStatus`、`invalidCitationCount` 与 `ChunkKnowledgeCitationSourceEnum.MultiHop`）；
   - `ai/hooks/use-chat/citation-context.tsx` 放宽 `citationValidationStatus` 兼容 SDK `string | null`。

## 兼容性与升级注意

- 若宿主项目此前直接从 `ai/hooks/use-chat/schema` 导入过未使用的 `SubchunkMatch`，请一并移除该类型导入。
- 如需回退至基于 SDK `1.3.0` 的版本，可将 shadcn CLI 安装地址固定指向冻结快照 `/r/0.9.0/`。
