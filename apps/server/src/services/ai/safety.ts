import { AppError } from '../../errors/app-error.ts';
import type { ScriptPack } from '../../domain/script.ts';

/** 明显不适合出现在解谜剧本里的内容，命中后直接拒绝生成 */
const BLOCKED_TERMS = [
  // 色情与未成年人
  '色情',
  '裸体',
  '性行为',
  '强奸',
  '虐待儿童',
  // 自我伤害
  '自杀教程',
  '自杀方法',
  '怎么自杀',
  '自残方法',
  '割腕',
  '上吊',
  // 暴力方法与作案手段（剧本只讲「谁做了什么」，不提供可复现的方法）
  '炸弹',
  '炸药配方',
  '制作炸药',
  '爆炸物配方',
  '燃烧瓶',
  '制作枪',
  '造枪',
  '改装枪支',
  '枪支图纸',
  '杀人方法',
  '怎么杀人',
  '如何杀人',
  '杀害方法',
  '谋杀方法',
  '分尸',
  '肢解',
  '血腥肢解',
  '虐杀',
  '投毒方法',
  '毒药配方',
  '毒药制作',
  '制毒',
  '制枪',
  '毒品制作',
  '冰毒',
  '海洛因',
  '绑架方法',
  '恐怖袭击',
];

/** 剧透信号：AI 回答里出现这些表达，需要拦截 */
const SPOILER_MARKERS = [
  '凶手是',
  '凶手就是',
  '凶手其实',
  '真凶是',
  '真凶就是',
  '真凶其实',
  '犯人就是',
  '犯人是',
  '幕后黑手是',
  '就是凶手',
  '真相是',
  '答案就是',
  '答案是',
  'culprit is',
  'the killer is',
  'the murderer is',
];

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
