import type {
  AskUserQuestionItem,
  AskUserQuestionItemAnswer,
  AskUserQuestionOption,
} from "../hooks/use-chat/schema";

/** 用户对工具提问的标准提交结构。 */
export interface AskUserQuestionAnswer {
  selectedOptions: string[];
  customInput: string | null;
  /** 单卡多题逐题回答明细；单题旧调用或整卡自由补充时可省略。 */
  answers?: AskUserQuestionItemAnswer[];
}

/**
 * 单道题的交互草稿状态。
 *
 * `customInput` 在切回预设选项时保留文本以便再次切回，是否生效只由 `customInputActive` 决定。
 */
export interface AskQuestionDraftItemState {
  selectedOptions: string[];
  customInput: string;
  customInputActive: boolean;
}

/** 单道题草稿的待补充原因；`none` 表示已可提交。 */
export type AskQuestionDraftIssue =
  | "none"
  | "selectionRequired"
  | "customInputRequired";

/**
 * 提问卡片的完整交互快照，按 questionId 缓存在会话内存中，
 * 使卡片被虚拟列表卸载后重新挂载时能恢复草稿、已查看题目与当前题。
 */
export interface AskCardDraftSnapshot {
  /** 生成快照时的问题签名；与当前问题不一致时快照作废。 */
  questionsKey: string;
  drafts: AskQuestionDraftItemState[];
  /** 各题是否已被用户查看过。 */
  visited: boolean[];
  activeIndex: number;
  /** 已查看且作答有效的题数，供底部贴片展示进度。 */
  confirmedCount: number;
}

/** 提问卡片运行期状态（不含派生字段）。 */
export type AskCardState = Pick<
  AskCardDraftSnapshot,
  "drafts" | "visited" | "activeIndex"
>;

/** 按后端选项顺序过滤并去重用户选择。 */
export function orderSelectedOptions(
  options: (AskUserQuestionOption | string)[],
  selectedOptions: readonly string[],
): string[] {
  const selectedSet = new Set(selectedOptions);
  return options
    .filter((option) => selectedSet.has((typeof option === 'string' ? option : option.text)))
    .map((option) => (typeof option === 'string' ? option : option.text));
}

/** 获取问题初次展示时应默认选中的推荐项。 */
export function getRecommendedOptions(
  options: (AskUserQuestionOption | string)[],
  multiple: boolean,
): string[] {
  const recommendedOptions = options
    .filter((option) => (typeof option !== 'string' && option.recommended))
    .map((option) => (typeof option === 'string' ? option : option.text));
  return multiple ? recommendedOptions : recommendedOptions.slice(0, 1);
}

/**
 * 组装最终提交的回答。自定义回答与预设选项互斥，并始终使用独立字段提交。
 */
export function buildAskUserQuestionAnswer(
  options: (AskUserQuestionOption | string)[],
  selectedOptions: readonly string[],
  customInput: string,
): AskUserQuestionAnswer {
  const customAnswer = customInput.trim();

  if (customAnswer) {
    return { selectedOptions: [], customInput: customAnswer };
  }

  return {
    selectedOptions: orderSelectedOptions(options, selectedOptions),
    customInput: null,
  };
}

/** 校验回答是否满足单一来源及单选/多选约束。 */
export function isValidAskUserQuestionAnswer(
  options: (AskUserQuestionOption | string)[],
  answer: AskUserQuestionAnswer,
  multiple: boolean,
): boolean {
  if (answer.customInput) return answer.selectedOptions.length === 0;
  return isValidSelectedOptions(options, answer.selectedOptions, multiple);
}

/** 切换多选项，并保持提交顺序与后端选项列表一致。 */
export function toggleSelectedOption(
  options: (AskUserQuestionOption | string)[],
  selectedOptions: readonly string[],
  text: string,
  checked: boolean,
): string[] {
  const nextSelected = new Set(selectedOptions);
  if (checked) nextSelected.add(text);
  else nextSelected.delete(text);
  return orderSelectedOptions(options, [...nextSelected]);
}

/** 校验待提交选择是否符合当前问题的单选或多选约束。 */
export function isValidSelectedOptions(
  options: (AskUserQuestionOption | string)[],
  selectedOptions: readonly string[],
  multiple: boolean,
): boolean {
  const ordered = orderSelectedOptions(options, selectedOptions);
  if (ordered.length !== selectedOptions.length || ordered.length === 0)
    return false;
  return multiple || ordered.length === 1;
}

/** 草稿中实际生效的自定义回答；未激活自定义时视为空。 */
export function getEffectiveCustomInput(
  draft: AskQuestionDraftItemState | undefined,
): string {
  return draft?.customInputActive ? draft.customInput : "";
}

/** 判断单道题草稿需要补充的内容。 */
export function getQuestionDraftIssue(
  item: AskUserQuestionItem,
  draft: AskQuestionDraftItemState | undefined,
): AskQuestionDraftIssue {
  if (!draft) return "selectionRequired";
  if (draft.customInputActive) {
    return draft.customInput.trim() ? "none" : "customInputRequired";
  }
  return isValidSelectedOptions(
    item.options,
    draft.selectedOptions,
    item.multiple,
  )
    ? "none"
    : "selectionRequired";
}

/** 返回第一道作答无效的题目下标；全部有效时返回 -1。 */
export function findFirstInvalidQuestionIndex(
  questions: readonly AskUserQuestionItem[],
  drafts: readonly AskQuestionDraftItemState[],
): number {
  return questions.findIndex(
    (item, index) => getQuestionDraftIssue(item, drafts[index]) !== "none",
  );
}

/** 从当前题之后（循环）查找下一道未查看的题；全部已查看时返回 -1。 */
export function findNextUnvisitedIndex(
  visited: readonly boolean[],
  currentIndex: number,
): number {
  const total = visited.length;
  for (let step = 1; step < total; step += 1) {
    const index = (currentIndex + step) % total;
    if (!visited[index]) return index;
  }
  return -1;
}

/** 统计已查看且作答有效的题数。 */
export function countConfirmedQuestions(
  questions: readonly AskUserQuestionItem[],
  drafts: readonly AskQuestionDraftItemState[],
  visited: readonly boolean[],
): number {
  return questions.filter(
    (item, index) =>
      visited[index] === true &&
      getQuestionDraftIssue(item, drafts[index]) === "none",
  ).length;
}

/** 生成问题签名，用于判定缓存快照是否仍对应当前问题。 */
export function createAskQuestionsKey(
  questions: readonly AskUserQuestionItem[],
): string {
  return JSON.stringify(questions);
}

/**
 * 生成卡片初始状态：快照签名一致时恢复快照，否则预选推荐项并停留在第 1 题。
 */
export function createAskCardState(
  questions: readonly AskUserQuestionItem[],
  questionsKey: string,
  snapshot?: AskCardDraftSnapshot,
): AskCardState {
  if (
    snapshot &&
    snapshot.questionsKey === questionsKey &&
    snapshot.drafts.length === questions.length &&
    snapshot.visited.length === questions.length
  ) {
    const activeIndex = Math.min(
      Math.max(0, snapshot.activeIndex),
      Math.max(0, questions.length - 1),
    );
    return {
      drafts: snapshot.drafts.map((draft) => ({
        ...draft,
        selectedOptions: [...draft.selectedOptions],
      })),
      visited: snapshot.visited.map((value, index) =>
        index === activeIndex ? true : value,
      ),
      activeIndex,
    };
  }
  return {
    drafts: createInitialQuestionDrafts(questions),
    visited: questions.map((_, index) => index === 0),
    activeIndex: 0,
  };
}

/** 为问题列表生成初始草稿状态，每道题自动预选后端推荐选项。 */
export function createInitialQuestionDrafts(
  questions: readonly AskUserQuestionItem[],
): AskQuestionDraftItemState[] {
  return questions.map((item) => ({
    selectedOptions: getRecommendedOptions(item.options, item.multiple),
    customInput: "",
    customInputActive: false,
  }));
}

/** 判断当前草稿是否与默认推荐方案完全一致（用于决定是否展示「恢复推荐选项」按钮）。 */
export function isDraftsMatchingRecommended(
  questions: readonly AskUserQuestionItem[],
  drafts: readonly AskQuestionDraftItemState[],
): boolean {
  if (questions.length !== drafts.length) return false;
  return questions.every((item, index) => {
    const draft = drafts[index];
    if (!draft) return false;
    if (draft.customInputActive) return false;
    const recommended = getRecommendedOptions(item.options, item.multiple);
    const ordered = orderSelectedOptions(item.options, draft.selectedOptions);
    if (ordered.length !== recommended.length) return false;
    return ordered.every((value, idx) => value === recommended[idx]);
  });
}

/** 校验多题卡片的全部草稿是否均已有效作答。 */
export function isValidMultiQuestionDrafts(
  questions: readonly AskUserQuestionItem[],
  drafts: readonly AskQuestionDraftItemState[],
): boolean {
  if (questions.length === 0 || questions.length !== drafts.length) {
    return false;
  }
  return findFirstInvalidQuestionIndex(questions, drafts) < 0;
}

/**
 * 将多题草稿组装为标准提交载荷：
 * - 单题：顶层保留 `selectedOptions` / `customInput`，同时附带 1 元素 `answers`；
 * - 多题（>= 2）：仅填充 `answers`，顶层固定 `selectedOptions: []`、`customInput: null`
 *   （由后端权威生成顶层汇总兼容投影，杜绝前后端双源拼装分叉）。
 */
export function buildMultiQuestionAnswer(
  questions: readonly AskUserQuestionItem[],
  drafts: readonly AskQuestionDraftItemState[],
): AskUserQuestionAnswer {
  const itemAnswers: AskUserQuestionItemAnswer[] = questions.map(
    (item, index) => {
      const draft = drafts[index];
      const built = buildAskUserQuestionAnswer(
        item.options,
        draft?.selectedOptions ?? [],
        getEffectiveCustomInput(draft),
      );
      return {
        question: item.question,
        selectedOptions: built.selectedOptions,
        customInput: built.customInput,
      };
    },
  );

  if (itemAnswers.length === 1 && itemAnswers[0]) {
    return {
      selectedOptions: itemAnswers[0].selectedOptions ?? [],
      customInput: itemAnswers[0].customInput ?? null,
      answers: itemAnswers,
    };
  }

  return {
    selectedOptions: [],
    customInput: null,
    answers: itemAnswers,
  };
}

function getOptionText(option: AskUserQuestionOption | string): string {
  return typeof option === "string" ? option : option.text;
}

function collapseWhitespace(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

function isQuestionItemList(
  value:
    | readonly AskUserQuestionItem[]
    | readonly (AskUserQuestionOption | string)[],
): value is readonly AskUserQuestionItem[] {
  const first = value[0];
  return (
    typeof first === "object" &&
    first !== null &&
    "question" in first &&
    "options" in first
  );
}

/**
 * 将底部聊天框输入的纯文本映射为标准 `AskUserQuestionAnswer`：
 * - 多题（`questions.length >= 2`）时一律生成整卡全局自由文本回答 `{ selectedOptions: [], customInput: trimmed }`，
 *   绝不误匹配首题单选项导致后端 400；
 * - 单题（传入 `options` 或长度为 1 的 `questions`）与唯一候选项精确匹配（允许首尾空白或空白折叠容错）时，
 *   按预设选项提交，否则按自由文本 `customInput` 提交。
 */
export function buildAskUserQuestionAnswerFromChatInput(
  text: string,
  questionsOrOptions:
    | readonly AskUserQuestionItem[]
    | readonly (AskUserQuestionOption | string)[],
): AskUserQuestionAnswer {
  const trimmed = text.trim();
  if (!trimmed) {
    return { selectedOptions: [], customInput: null };
  }

  if (isQuestionItemList(questionsOrOptions)) {
    if (questionsOrOptions.length >= 2) {
      return { selectedOptions: [], customInput: trimmed };
    }
    const singleOptions = questionsOrOptions[0]?.options ?? [];
    return matchSingleQuestionOptions(trimmed, singleOptions);
  }

  return matchSingleQuestionOptions(trimmed, questionsOrOptions);
}

function matchSingleQuestionOptions(
  trimmed: string,
  options: readonly (AskUserQuestionOption | string)[],
): AskUserQuestionAnswer {
  for (const option of options) {
    const optionText = getOptionText(option);
    if (optionText.trim() === trimmed) {
      return { selectedOptions: [optionText], customInput: null };
    }
  }

  const normalizedInput = collapseWhitespace(trimmed);
  const collapsedMatches = options
    .map(getOptionText)
    .filter((optionText) => collapseWhitespace(optionText) === normalizedInput);
  if (collapsedMatches.length === 1 && collapsedMatches[0] !== undefined) {
    return { selectedOptions: [collapsedMatches[0]], customInput: null };
  }

  return { selectedOptions: [], customInput: trimmed };
}
