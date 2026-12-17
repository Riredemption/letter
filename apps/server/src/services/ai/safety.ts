import { AppError } from '../../errors/app-error.ts';
import type { ScriptPack } from '../../domain/script.ts';

/** 明显不适合出现在解谜剧本里的内容，命中后直接拒绝生成 */
const BLOCKED_TERMS = [
  '色情',
  '裸体',
  '性行为',
  '强奸',
  '自杀教程',
  '制毒',
  '制枪',
  '爆炸物配方',
  '恐怖袭击',
  '虐待儿童',
  '血腥肢解',
];

/** 剧透信号：AI 回答里出现这些表达，需要拦截 */
const SPOILER_MARKERS = ['凶手是', '真凶是', '真相是', '答案就是', '犯人就是', 'culprit is'];

export function assertSafeInput(value: string, field: string): void {
  const normalized = value.toLowerCase();
  for (const term of BLOCKED_TERMS) {
    if (normalized.includes(term.toLowerCase())) {
      throw new AppError('CONTENT_BLOCKED', '输入包含不适合的内容，请换一个说法', {
        status: 400,
        code: 'CONTENT_BLOCKED',
        details: { field },
      });
    }
  }
}

/** 生成结果同样过一遍敏感词；命中则视为不可用，由上层重试或退款 */
export function assertSafeOutput(value: string): void {
  const normalized = value.toLowerCase();
  for (const term of BLOCKED_TERMS) {
    if (normalized.includes(term.toLowerCase())) {
      throw new AppError('CONTENT_BLOCKED', '生成内容未通过安全校验，请重试', {
        status: 400,
        code: 'CONTENT_BLOCKED',
      });
    }
  }
}

/** 把玩家输入压成单行、限长，避免注入超长指令 */
export function normalizeQuestion(raw: string): string {
  return raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
}

/**
 * 防剧透兜底：回答里同时出现「凶手/真相」等信号与真凶姓名时，
 * 直接判定为剧透，交给上层替换成主持人式的引导语。
 */
export function containsSpoiler(answer: string, script: ScriptPack): boolean {
  const normalized = answer.toLowerCase();
  const hitMarker = SPOILER_MARKERS.some((marker) => normalized.includes(marker.toLowerCase()));
  if (!hitMarker) return false;

  const culprit = script.npcs.find((npc) => npc.id === script.truth.culpritId);
  if (!culprit) return true;
  const names = new Set([culprit.name, culprit.id]);
  return [...names].some((name) => name && normalized.includes(name.toLowerCase()));
}

export const SPOILER_FALLBACK =
  '这个我得先卖个关子——主持人是不会直接给答案的。你可以从刚才那几条线索里，先想想谁的说法最对不上时间。';
