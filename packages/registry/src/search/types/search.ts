/** 搜索文档：调用方把 UI 数据映射为纯文本，索引不保存 ReactNode 与回调。 */
export interface SearchDocument {
  /** 唯一且稳定，与 UI item 的 key 一致 */
  id: string;
  /** 纯文本标题，禁止传 ReactNode */
  title: string;
  /** 纯文本说明 */
  description?: string;
  /** 额外关键词：英文别名、简称等；v1 不自动生成拼音 */
  keywords?: readonly string[];
  /** 分组标识，grouped 模式使用 */
  group?: string;
  /** 业务顺序，同分时的稳定次级排序键 */
  order: number;
}

/** 字段权重 */
export interface SearchBoost {
  title?: number;
  description?: number;
  keywords?: number;
}

/** 搜索选项 */
export interface ClientSearchOptions {
  /** 字段权重，默认 { title: 3, description: 1, keywords: 2 } */
  boost?: SearchBoost;
  /** 拉丁词前缀匹配，默认 true */
  prefix?: boolean;
  /** 默认 false；开启后按编辑距离降权 */
  fuzzy?: boolean | number;
  /** 分组顺序；缺省按文档中首次出现顺序 */
  groupOrder?: readonly string[];
}

/** 单条命中 */
export interface SearchHit {
  id: string;
  score: number;
  group?: string;
  order: number;
  /** 命中词 → 命中的字段；供高亮与调试使用 */
  match: Readonly<Record<string, readonly string[]>>;
  /** 本次查询的分词结果，用于把高亮限制在用户实际输入过的词上 */
  queryTerms: readonly string[];
}

/** 分组命中 */
export interface SearchGroupResult {
  group: string;
  hits: readonly SearchHit[];
}
