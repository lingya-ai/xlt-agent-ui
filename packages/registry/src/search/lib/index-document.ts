import type { SearchDocument } from "../types/search";

/** 索引文本上限，避免超长说明膨胀索引。 */
const MAX_INDEXED_TEXT_LENGTH = 300;

/** 按码点截断，避免切断代理对。 */
function truncate(value: string): string {
  const chars = Array.from(value);
  return chars.length <= MAX_INDEXED_TEXT_LENGTH
    ? value
    : chars.slice(0, MAX_INDEXED_TEXT_LENGTH).join("");
}

/** MiniSearch 实际索引的纯文本记录。 */
export interface IndexedDocument {
  id: string;
  title: string;
  description: string;
  keywords: string;
  group: string;
  order: number;
}

/** 把公开文档转换为 MiniSearch 可索引的纯文本记录。 */
export function toIndexedDocument(document: SearchDocument): IndexedDocument {
  return {
    id: document.id,
    title: truncate(document.title),
    description: document.description ? truncate(document.description) : "",
    keywords: document.keywords?.join(" ") ?? "",
    group: document.group ?? "",
    order: document.order,
  };
}
