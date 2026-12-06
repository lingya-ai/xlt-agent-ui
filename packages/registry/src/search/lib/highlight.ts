export interface HighlightSegment {
  text: string;
  highlighted: boolean;
}

export interface HighlightOptions {
  /** 只使用命中该字段的词；缺省使用全部 */
  field?: string;
  /** 参与高亮的最短词长（码点）；默认 2，命中词都短于该值时自动降为 1 */
  minTermLength?: number;
  /** 本次查询的分词结果；提供后只高亮用户实际输入过的词 */
  queryTerms?: readonly string[];
}

const DEFAULT_MIN_TERM_LENGTH = 2;

interface TextRange {
  start: number;
  end: number;
}

function termLength(term: string): number {
  return Array.from(term).length;
}

function collectTerms(
  match: Readonly<Record<string, readonly string[]>>,
  field?: string,
): string[] {
  const terms = new Set<string>();
  for (const [term, fields] of Object.entries(match)) {
    if (!term) continue;
    if (field && !fields.includes(field)) continue;
    terms.add(term);
  }
  return [...terms];
}

function locate(haystack: string, needle: string): TextRange[] {
  const ranges: TextRange[] = [];
  if (!needle) return ranges;
  let index = haystack.indexOf(needle);
  while (index >= 0) {
    ranges.push({ start: index, end: index + needle.length });
    index = haystack.indexOf(needle, index + needle.length);
  }
  return ranges;
}

function mergeRanges(ranges: TextRange[]): TextRange[] {
  ranges.sort((left, right) => left.start - right.start || right.end - left.end);
  const merged: TextRange[] = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range.start <= last.end) {
      last.end = Math.max(last.end, range.end);
    } else {
      merged.push({ ...range });
    }
  }
  return merged;
}

/**
 * 根据命中信息把文本切成分段，供适配层渲染高亮。
 * 只返回数据，不依赖 React；命中词不足以高亮时返回单段纯文本。
 */
export function highlightText(
  text: string,
  match: Readonly<Record<string, readonly string[]>>,
  options: HighlightOptions = {},
): HighlightSegment[] {
  if (!text) return [{ text, highlighted: false }];
  // 查询词优先：match 含前缀/模糊派生词，直接高亮会把「具」扩成「具能」。
  const terms = options.queryTerms?.length
    ? [...new Set(options.queryTerms)]
    : collectTerms(match, options.field);
  if (terms.length === 0) return [{ text, highlighted: false }];

  const minLength = options.minTermLength ?? DEFAULT_MIN_TERM_LENGTH;
  const threshold = terms.some((term) => termLength(term) >= minLength)
    ? minLength
    : 1;
  const active = terms.filter((term) => termLength(term) >= threshold);

  const haystack = text.toLocaleLowerCase();
  const ranges: TextRange[] = [];
  if (haystack.length === text.length) {
    for (const term of active) {
      ranges.push(...locate(haystack, term.toLocaleLowerCase()));
    }
  } else {
    // 大小写转换改变长度时退化为原文匹配，避免下标错位。
    for (const term of active) ranges.push(...locate(text, term));
  }
  if (ranges.length === 0) return [{ text, highlighted: false }];

  const segments: HighlightSegment[] = [];
  let cursor = 0;
  for (const range of mergeRanges(ranges)) {
    if (range.start > cursor) {
      segments.push({ text: text.slice(cursor, range.start), highlighted: false });
    }
    segments.push({
      text: text.slice(range.start, range.end),
      highlighted: true,
    });
    cursor = range.end;
  }
  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), highlighted: false });
  }
  return segments;
}
