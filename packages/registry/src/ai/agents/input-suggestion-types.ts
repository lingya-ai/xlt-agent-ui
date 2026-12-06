import type { ReactNode } from "react";
import type { InputSuggestionTrigger } from "./input-syntax";

export type AgentsChatInputSuggestionItem = {
  id: string;
  label: ReactNode;
  /**
   * 名称下方的说明，**只负责展示**。
   *
   * 有值才渲染第二行；`searchDescription` 不会补位渲染。能力项必须通过
   * `toCapabilitySuggestionItem` 同时给出 `description` 与 `searchDescription`。
   */
  description?: ReactNode;
  /** 传给搜索内核的纯文本标题，缺省回退 searchText。 */
  searchTitle?: string;
  /**
   * 传给搜索内核的纯文本说明，**只参与匹配与高亮**，不参与展示。
   *
   * 与 `description` 分离是为了让可搜索内容与可见内容各自演进；只填本字段会造成
   * 「搜得到却看不到说明」，说明行高亮同样没有载体。
   */
  searchDescription?: string;
  /** 额外搜索关键词（英文别名、类型名等）。 */
  searchKeywords?: readonly string[];
  /** 兜底搜索文本：searchTitle 缺省时作为标题。 */
  searchText: string;
  selected?: boolean;
  disabled?: boolean;
  icon?: ReactNode;
  trailing?: ReactNode;
  focusInputAfterSelect?: boolean;
  /** 目标表单在成功后才消费命令，取消时继续保留草稿。 */
  preserveInputSyntax?: boolean;
  onSelect: () => void;
};

export type AgentsChatInputSuggestionGroup = {
  id: string;
  label: ReactNode;
  triggers: readonly InputSuggestionTrigger[];
  items: readonly AgentsChatInputSuggestionItem[];
};

export type AgentsChatInputSuggestions = {
  groups: readonly AgentsChatInputSuggestionGroup[];
};
