import { z } from "zod";

/**
 * 单条用户消息主动指定的技能引用。
 *
 * `title` 与 `source` 由服务端按真实技能注册表权威填充；
 * 前端本地乐观占位可暂带展示标题，缺失时回退到 `id`。
 */
export const selectedSkillReferenceSchema = z.object({
  id: z.string(),
  title: z.string().optional().nullable(),
  source: z.string().optional().nullable(),
  planFirst: z.boolean().optional(),
});

export type SelectedSkillReference = z.infer<typeof selectedSkillReferenceSchema>;

/** 输入框草稿中持有的单轮技能项（额外携带 `requiresPlanMode` 用于单轮派生 PlanMode）。 */
export interface SelectedSkillDraft extends SelectedSkillReference {
  requiresPlanMode?: boolean;
}

/** 后端提交载荷中的精简技能入参（只提交 ID，服务端权威填充展示元数据）。 */
export interface SelectedSkillInput {
  id: string;
}

/** 后端单条消息最多保留的技能数量，超出部分会被服务端截断。 */
export const MAX_SELECTED_SKILLS = 5;

/**
 * 归一化单轮主动指定技能列表。
 *
 * 与后端规则对齐：去除首尾空白、忽略空 ID、按首次出现去重、截断到 {@link MAX_SELECTED_SKILLS} 个。
 */
export function normalizeSelectedSkills(
  skills: readonly SelectedSkillReference[] | null | undefined,
): SelectedSkillReference[] {
  const normalized: SelectedSkillReference[] = [];
  const seenIds = new Set<string>();

  for (const skill of skills ?? []) {
    const id = skill.id?.trim();
    if (!id || seenIds.has(id)) continue;

    seenIds.add(id);
    const title = skill.title?.trim();
    const source = skill.source?.trim();
    normalized.push({
      id,
      ...(title ? { title } : {}),
      ...(source ? { source } : {}),
      ...(skill.planFirst ? { planFirst: true } : {}),
    });

    if (normalized.length >= MAX_SELECTED_SKILLS) break;
  }

  return normalized;
}

/** 转换为后端 POST 请求载荷（仅保留权威校验所需的 `id`）。 */
export function toSelectedSkillInputs(
  skills: readonly SelectedSkillReference[] | null | undefined,
): SelectedSkillInput[] {
  return normalizeSelectedSkills(skills).map(({ id }) => ({ id }));
}

/** 技能在用户气泡中的展示文案：标题优先，缺失时回退技能 ID。 */
export function getSelectedSkillLabel(skill: SelectedSkillReference): string {
  const title = skill.title?.trim();
  return title || skill.id;
}

/**
 * 从未知来源（请求体、缓存、事件等）还原技能列表。
 *
 * 结构非法时一律返回空数组，避免阻断消息链路。
 */
export function readSelectedSkills(value: unknown): SelectedSkillReference[] {
  const parsed = selectedSkillReferenceSchema.array().safeParse(value);
  return parsed.success ? normalizeSelectedSkills(parsed.data) : [];
}
