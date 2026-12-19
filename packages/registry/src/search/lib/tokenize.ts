const HAN_CHAR = /\p{Script=Han}/u;
const WORD_CHAR = /[\p{L}\p{N}]/u;

/** NFKC 归一化并转小写，索引与查询共用同一套规则。 */
export function normalizeSearchText(value: string): string {
  return value.normalize("NFKC").toLocaleLowerCase();
}

/**
 * 把文本切成检索词：Han 连续段输出单字与相邻二元组，拉丁/数字连续段输出整词，
 * 空白、标点与符号作为分隔符。索引与查询必须共用本函数。
 */
export function tokenizeSearchText(value: string): string[] {
  const text = normalizeSearchText(value);
  const tokens: string[] = [];
  let run = "";
  let han = false;

  const flush = () => {
    if (!run) return;
    if (han) {
      const chars = Array.from(run);
      for (const [index, char] of chars.entries()) {
        tokens.push(char);
        const next = chars[index + 1];
        if (next) tokens.push(`${char}${next}`);
      }
    } else {
      tokens.push(run);
    }
    run = "";
  };

  for (const char of text) {
    if (HAN_CHAR.test(char)) {
      if (!han) flush();
      han = true;
      run += char;
      continue;
    }
    if (WORD_CHAR.test(char)) {
      if (han) flush();
      han = false;
      run += char;
      continue;
    }
    flush();
  }
  flush();
  return tokens;
}

const TECHNICAL_COMPOUND_PATTERN =
  /[a-z0-9]+(?:[:._/-][a-z0-9]+)+/g;

/**
 * 面向技术文档与倒排索引的分词器：
 * 保留基础中英文切分结果，同时完整保留权限键（`studio:mcp:read`）、错误码（`auth.permission_required`）、
 * 环境变量（`JWT_BEARER_ASSERTION`）与路由路径（`/api/mcp/agent`）等复合技术词元。
 */
export function tokenizeTechnicalSearchText(value: string): string[] {
  const baseTokens = tokenizeSearchText(value);
  const normalized = normalizeSearchText(value);
  const extras: string[] = [];
  const seen = new Set(baseTokens);

  for (const match of normalized.matchAll(TECHNICAL_COMPOUND_PATTERN)) {
    const compound = match[0];
    if (compound && !seen.has(compound)) {
      seen.add(compound);
      extras.push(compound);
    }
  }

  return extras.length > 0 ? [...baseTokens, ...extras] : baseTokens;
}
