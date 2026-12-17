import { AppError } from '../errors/app-error.ts';

/** 九宫格拼图快照：order 是块下标的一个排列，前端可据此恢复进度 */
export interface JigsawSnapshot {
  size: number;
  order: number[];
}

/**
 * 进度状态（与 letter 原型 script 内的 state 字段保持一致）：
 * { chapter, solved, jigsaw, jigsawChapter, muted }
 */
export interface ProgressState {
  /** 当前所在章节 id */
  chapter: number;
  /** 已通关章节 id 集合（升序、去重） */
  solved: number[];
  jigsaw: JigsawSnapshot | null;
  jigsawChapter: number;
  muted: boolean;
}

export function defaultProgressState(chapterIds: number[]): ProgressState {
  return {
    chapter: chapterIds[0] ?? 1,
    solved: [],
    jigsaw: null,
    jigsawChapter: 0,
    muted: false,
  };
}

/**
 * 合并匿名设备进度与账号进度（登录时自动执行）：
 * - 章节取更靠后的一个，同章节按 updatedAt 较新者；
 * - solved 取并集；
 * - 拼图快照与静音状态跟随较新的一份；
 * - jigsawChapter 取两者较大值，保证恢复时不会回到更早的章节。
 */
export function mergeProgressStates(
  base: ProgressState | null,
  baseUpdatedAt: string | null,
  incoming: ProgressState | null,
  incomingUpdatedAt: string | null,
): ProgressState | null {
  if (!base) return incoming;
  if (!incoming) return base;

  const incomingIsNewer = (incomingUpdatedAt ?? '') >= (baseUpdatedAt ?? '');
  const chapter = Math.max(base.chapter, incoming.chapter);
  const sameChapter = base.chapter === incoming.chapter;
  const chapterState = sameChapter ? (incomingIsNewer ? incoming : base) : chapter === incoming.chapter ? incoming : base;
  const newer = incomingIsNewer ? incoming : base;

  return {
    chapter,
    solved: [...new Set([...base.solved, ...incoming.solved])].sort((a, b) => a - b),
    jigsaw: newer.jigsaw ?? chapterState.jigsaw,
    jigsawChapter: Math.max(base.jigsawChapter, incoming.jigsawChapter),
    muted: newer.muted,
  };
}

interface Issue {
  field: string;
  message: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * 严格校验进度状态。
 * PUT 是全量替换：缺失的可选字段取默认值，未知字段忽略。
 */
export function parseProgressState(raw: unknown, chapterIds: number[]): ProgressState {
  if (!isRecord(raw)) {
    throw AppError.badRequest('VALIDATION_FAILED', 'state 需为对象', { field: 'state' });
  }

  const issues: Issue[] = [];
  const allowedChapters = new Set(chapterIds);
  const fallbackChapter = chapterIds[0] ?? 1;

  const chapter = raw.chapter === undefined ? fallbackChapter : raw.chapter;
  if (typeof chapter !== 'number' || !Number.isInteger(chapter) || !allowedChapters.has(chapter)) {
    issues.push({ field: 'state.chapter', message: `需为已存在的章节 id（${chapterIds.join(', ')}）` });
  }

  let solved: number[] = [];
  if (raw.solved === undefined || raw.solved === null) {
    solved = [];
  } else if (!Array.isArray(raw.solved)) {
    issues.push({ field: 'state.solved', message: '需为章节 id 数组' });
  } else {
    const invalid = raw.solved.filter(
      (item) => typeof item !== 'number' || !Number.isInteger(item) || !allowedChapters.has(item),
    );
    if (invalid.length > 0) {
      issues.push({ field: 'state.solved', message: `包含不存在的章节 id：${JSON.stringify(invalid)}` });
    } else {
      solved = [...new Set(raw.solved as number[])].sort((a, b) => a - b);
    }
  }

  let jigsaw: JigsawSnapshot | null = null;
  if (raw.jigsaw !== undefined && raw.jigsaw !== null) {
    const snapshot = raw.jigsaw;
    if (!isRecord(snapshot)) {
      issues.push({ field: 'state.jigsaw', message: '需为对象或 null' });
    } else {
      const size = snapshot.size;
      const order = snapshot.order;
      const total = typeof size === 'number' ? size * size : 0;
      if (typeof size !== 'number' || !Number.isInteger(size) || size < 2 || size > 6) {
        issues.push({ field: 'state.jigsaw.size', message: '需为 2–6 的整数' });
      } else if (!Array.isArray(order) || order.length !== total) {
        issues.push({ field: 'state.jigsaw.order', message: `需为长度 ${total} 的数组` });
      } else {
        const sorted = [...(order as unknown[])].sort((a, b) => Number(a) - Number(b));
        const isPermutation = sorted.every((value, index) => value === index);
        if (!isPermutation) {
          issues.push({ field: 'state.jigsaw.order', message: '需为 0..size²-1 的排列' });
        } else {
          jigsaw = { size, order: order as number[] };
        }
      }
    }
  }

  const jigsawChapter = raw.jigsawChapter === undefined ? 0 : raw.jigsawChapter;
  if (
    typeof jigsawChapter !== 'number' ||
    !Number.isInteger(jigsawChapter) ||
    (jigsawChapter !== 0 && !allowedChapters.has(jigsawChapter))
  ) {
    issues.push({ field: 'state.jigsawChapter', message: '需为 0 或已存在的章节 id' });
  }

  const muted = raw.muted === undefined ? false : raw.muted;
  if (typeof muted !== 'boolean') {
    issues.push({ field: 'state.muted', message: '需为布尔值' });
  }

  if (issues.length > 0) {
    throw AppError.badRequest('VALIDATION_FAILED', '进度状态不合法', { issues });
  }

  return {
    chapter: chapter as number,
    solved,
    jigsaw,
    jigsawChapter: jigsawChapter as number,
    muted: muted as boolean,
  };
}
