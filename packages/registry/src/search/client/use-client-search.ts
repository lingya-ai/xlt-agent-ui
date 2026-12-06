"use client";

import { useMemo } from "react";

import { createClientSearch } from "./create-client-search";
import type {
  ClientSearchOptions,
  SearchDocument,
  SearchGroupResult,
  SearchHit,
} from "../types/search";

const DEFAULT_BOOST = { title: 3, description: 1, keywords: 2 } as const;

interface UseClientSearchInput {
  documents: readonly SearchDocument[];
  /** 受控查询词，输入态由适配层持有 */
  query: string;
  options?: ClientSearchOptions;
}

function compareHits(left: SearchHit, right: SearchHit): number {
  return right.score - left.score || left.order - right.order;
}

/**
 * 受控搜索 Hook：查询词与文档由调用方持有，Hook 只缓存索引并派生结果。
 * documents 必须是稳定引用，否则索引会随渲染重建。
 */
export function useClientSearch({
  documents,
  query,
  options,
}: UseClientSearchInput): {
  hits: readonly SearchHit[];
  groups: readonly SearchGroupResult[];
  total: number;
} {
  const titleBoost = options?.boost?.title ?? DEFAULT_BOOST.title;
  const descriptionBoost = options?.boost?.description ?? DEFAULT_BOOST.description;
  const keywordsBoost = options?.boost?.keywords ?? DEFAULT_BOOST.keywords;
  const prefix = options?.prefix ?? true;
  const fuzzy = options?.fuzzy ?? false;
  const groupOrderKey = options?.groupOrder?.join("\u0000") ?? "";

  const index = useMemo(
    () =>
      createClientSearch(documents, {
        boost: {
          title: titleBoost,
          description: descriptionBoost,
          keywords: keywordsBoost,
        },
        prefix,
        fuzzy,
        groupOrder: groupOrderKey ? groupOrderKey.split("\u0000") : undefined,
      }),
    [
      documents,
      titleBoost,
      descriptionBoost,
      keywordsBoost,
      prefix,
      fuzzy,
      groupOrderKey,
    ],
  );

  const groups = useMemo(() => index.searchGrouped(query), [index, query]);
  const hits = useMemo(
    () => groups.flatMap((group) => group.hits).sort(compareHits),
    [groups],
  );

  return { hits, groups, total: hits.length };
}
