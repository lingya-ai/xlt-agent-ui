import MiniSearch, { type SearchResult } from "minisearch";

import { type IndexedDocument, toIndexedDocument } from "../lib/index-document";
import { tokenizeSearchText } from "../lib/tokenize";
import type {
  ClientSearchOptions,
  SearchDocument,
  SearchGroupResult,
  SearchHit,
} from "../types/search";

const DEFAULT_BOOST = { title: 3, description: 1, keywords: 2 } as const;
const FIELDS = ["title", "description", "keywords"] as const;
const STORE_FIELDS = ["group", "order"] as const;
/** 无分组文档的兜底分组标识。 */
const UNGROUPED_GROUP = "";

/** 搜索索引：MiniSearch 实例的薄封装，对外只暴露纯文本结果。 */
export interface ClientSearchIndex {
  /** 空查询返回全部，按 order */
  search(query: string): SearchHit[];
  /** 按分组返回命中；组内保持相关度顺序 */
  searchGrouped(
    query: string,
    groupOrder?: readonly string[],
  ): SearchGroupResult[];
  /** 全部命中，按 order */
  all(): SearchHit[];
}

function compareHits(left: SearchHit, right: SearchHit): number {
  return right.score - left.score || left.order - right.order;
}

function toSearchHit(result: SearchResult): SearchHit {
  const group =
    typeof result.group === "string" && result.group
      ? result.group
      : undefined;
  return {
    id: String(result.id),
    score: result.score,
    group,
    order: typeof result.order === "number" ? result.order : 0,
    match: result.match,
    queryTerms: Array.isArray(result.queryTerms) ? result.queryTerms : [],
  };
}

function groupHits(
  hits: readonly SearchHit[],
  groupOrder?: readonly string[],
): SearchGroupResult[] {
  const buckets = new Map<string, SearchHit[]>();
  for (const hit of hits) {
    const group = hit.group ?? UNGROUPED_GROUP;
    const bucket = buckets.get(group);
    if (bucket) bucket.push(hit);
    else buckets.set(group, [hit]);
  }

  const ordered: string[] = [];
  const seen = new Set<string>();
  for (const group of groupOrder ?? []) {
    if (seen.has(group)) continue;
    seen.add(group);
    ordered.push(group);
  }
  for (const group of buckets.keys()) {
    if (group === UNGROUPED_GROUP || seen.has(group)) continue;
    seen.add(group);
    ordered.push(group);
  }
  if (buckets.has(UNGROUPED_GROUP)) ordered.push(UNGROUPED_GROUP);

  return ordered
    .map((group) => ({ group, hits: buckets.get(group) ?? [] }))
    .filter((result) => result.hits.length > 0);
}

/** 构建客户端搜索索引；documents 变化时需要重新创建。 */
export function createClientSearch(
  documents: readonly SearchDocument[],
  options?: ClientSearchOptions,
): ClientSearchIndex {
  const boost = {
    title: options?.boost?.title ?? DEFAULT_BOOST.title,
    description: options?.boost?.description ?? DEFAULT_BOOST.description,
    keywords: options?.boost?.keywords ?? DEFAULT_BOOST.keywords,
  };
  const index = new MiniSearch<IndexedDocument>({
    fields: [...FIELDS],
    storeFields: [...STORE_FIELDS],
    idField: "id",
    tokenize: tokenizeSearchText,
    searchOptions: {
      combineWith: "AND",
      boost,
      prefix: options?.prefix ?? true,
      fuzzy: options?.fuzzy ?? false,
      weights: { prefix: 0.375, fuzzy: 0.45 },
    },
  });
  index.addAll(documents.map(toIndexedDocument));

  const all = (): SearchHit[] =>
    documents
      .map<SearchHit>((document) => ({
        id: document.id,
        score: 0,
        group: document.group,
        order: document.order,
        match: {},
        queryTerms: [],
      }))
      .sort((left, right) => left.order - right.order);

  const search = (query: string): SearchHit[] => {
    if (!query.trim()) return all();
    return index.search(query).map(toSearchHit).sort(compareHits);
  };

  return {
    search,
    searchGrouped: (query, groupOrder = options?.groupOrder) =>
      groupHits(search(query), groupOrder),
    all,
  };
}
