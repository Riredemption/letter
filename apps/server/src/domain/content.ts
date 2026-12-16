import { AppError } from '../errors/app-error.ts';

export type ChapterKind = 'lock' | 'quiz' | 'jigsaw';

export interface ChapterBase {
  /** 章节 id，1 起连续；进度接口以此标识已通关章节 */
  id: number;
  name: string;
  kind: ChapterKind;
  intro: string;
  hints: string[];
  /** 通关后展示的信件正文 */
  letter: string;
}

export interface LockChapter extends ChapterBase {
  kind: 'lock';
  /** 密码锁的提示句 */
  prompt: string;
  /** 数字密码，4–8 位 */
  pin: string;
}

export interface QuizQuestion {
  q: string;
  options: string[];
  /** 正确选项下标，0 起 */
  answer: number;
}

export interface QuizChapter extends ChapterBase {
  kind: 'quiz';
  questions: QuizQuestion[];
}

export interface JigsawChapter extends ChapterBase {
  kind: 'jigsaw';
  /** 拼图边长块数，letter 原型为 3 */
  gridSize: number;
  /** 图片地址；为 null 时前端自绘占位图（避免把私密照片提交进仓库） */
  imageUrl: string | null;
}

export type Chapter = LockChapter | QuizChapter | JigsawChapter;

export interface LetterIntro {
  lines: string[];
  startNew: string;
  startResume: string;
  tipNew: string;
  /** 含 {n} 占位符，由前端替换为章节序号 */
  tipResume: string;
}

export interface LetterCopy {
  lockWrong: string[];
  quizWrong: string[];
  hintEmpty: string;
}

export interface LetterMeta {
  title: string;
  her: string;
  me: string;
  /** 内容版本号，便于前端判断是否需要刷新文案 */
  version: string;
  locale: string;
}

export interface LetterContent {
  meta: LetterMeta;
  intro: LetterIntro;
  copy: LetterCopy;
  chapters: Chapter[];
  finalLetter: string;
  egg: string;
}

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

class ContentChecker {
  readonly issues: string[];
  private readonly source: string;

  constructor(source: string) {
    this.issues = [];
    this.source = source;
  }

  fail(path: string, message: string): void {
    this.issues.push(`${path} ${message}`);
  }

  record(value: unknown, path: string): JsonRecord {
    if (!isRecord(value)) {
      this.fail(path, '需为对象');
      return {};
    }
    return value;
  }

  string(record: JsonRecord, key: string, path: string): string {
    const value = record[key];
    if (typeof value !== 'string' || value.trim() === '') {
      this.fail(`${path}.${key}`, '需为非空字符串');
      return '';
    }
    return value;
  }

  optionalString(record: JsonRecord, key: string, path: string, fallback: string): string {
    const value = record[key];
    if (value === undefined || value === null) return fallback;
    if (typeof value !== 'string') {
      this.fail(`${path}.${key}`, '需为字符串');
      return fallback;
    }
    return value;
  }

  stringArray(record: JsonRecord, key: string, path: string): string[] {
    const value = record[key];
    if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
      this.fail(`${path}.${key}`, '需为字符串数组');
      return [];
    }
    return value as string[];
  }

  int(record: JsonRecord, key: string, path: string, range: { min: number; max: number }): number {
    const value = record[key];
    if (typeof value !== 'number' || !Number.isInteger(value) || value < range.min || value > range.max) {
      this.fail(`${path}.${key}`, `需为 ${range.min}–${range.max} 的整数`);
      return range.min;
    }
    return value;
  }

  throwIfInvalid(): void {
    if (this.issues.length === 0) return;
    throw new AppError('CONTENT_INVALID', `内容配置不合法（来源：${this.source}）`, {
      status: 500,
      code: 'CONTENT_INVALID',
      details: { issues: this.issues },
    });
  }
}

function parseChapter(checker: ContentChecker, raw: unknown, index: number): Chapter {
  const path = `chapters[${index}]`;
  const record = checker.record(raw, path);
  const base: ChapterBase = {
    id: checker.int(record, 'id', path, { min: 1, max: 999 }),
    name: checker.string(record, 'name', path),
    kind: 'lock',
    intro: checker.string(record, 'intro', path),
    hints: checker.stringArray(record, 'hints', path),
    letter: checker.string(record, 'letter', path),
  };

  const kind = record.kind;
  if (kind === 'lock') {
    const pin = checker.string(record, 'pin', path);
    if (!/^\d{4,8}$/.test(pin)) checker.fail(`${path}.pin`, '需为 4–8 位数字');
    return { ...base, kind: 'lock', prompt: checker.string(record, 'prompt', path), pin };
  }

  if (kind === 'quiz') {
    const rawQuestions = record.questions;
    if (!Array.isArray(rawQuestions) || rawQuestions.length === 0) {
      checker.fail(`${path}.questions`, '需为非空数组');
    }
    const questions: QuizQuestion[] = (Array.isArray(rawQuestions) ? rawQuestions : []).map((item, qIndex) => {
      const qPath = `${path}.questions[${qIndex}]`;
      const qRecord = checker.record(item, qPath);
      const options = checker.stringArray(qRecord, 'options', qPath);
      if (options.length < 2 || options.length > 6) {
        checker.fail(`${qPath}.options`, '需为 2–6 个选项');
      }
      const answer = checker.int(qRecord, 'answer', qPath, { min: 0, max: Math.max(options.length - 1, 0) });
      return { q: checker.string(qRecord, 'q', qPath), options, answer };
    });
    return { ...base, kind: 'quiz', questions };
  }

  if (kind === 'jigsaw') {
    const imageUrl = record.imageUrl ?? null;
    if (imageUrl !== null && typeof imageUrl !== 'string') {
      checker.fail(`${path}.imageUrl`, '需为字符串或 null');
    }
    return {
      ...base,
      kind: 'jigsaw',
      gridSize: checker.int(record, 'gridSize', path, { min: 2, max: 6 }),
      imageUrl: typeof imageUrl === 'string' && imageUrl.trim() !== '' ? imageUrl : null,
    };
  }

  checker.fail(`${path}.kind`, `需为 lock | quiz | jigsaw，当前为 ${JSON.stringify(kind)}`);
  return { ...base, kind: 'lock', prompt: '', pin: '0000' };
}

/**
 * 校验并收敛内容结构（未知字段会被丢弃）。
 * 内容既可来自代码内默认值，也可来自 CONTENT_FILE 指定的 JSON 文件。
 */
export function parseLetterContent(value: unknown, source: string): LetterContent {
  const checker = new ContentChecker(source);
  const root = checker.record(value, 'content');

  const metaRecord = checker.record(root.meta, 'meta');
  const introRecord = checker.record(root.intro, 'intro');
  const copyRecord = checker.record(root.copy, 'copy');

  const rawChapters = root.chapters;
  if (!Array.isArray(rawChapters) || rawChapters.length === 0) {
    checker.fail('chapters', '需为非空数组');
  }
  const chapters = (Array.isArray(rawChapters) ? rawChapters : []).map((item, index) =>
    parseChapter(checker, item, index),
  );

  const seen = new Set<number>();
  for (const chapter of chapters) {
    if (seen.has(chapter.id)) checker.fail(`chapters[id=${chapter.id}]`, 'id 不能重复');
    seen.add(chapter.id);
  }

  const content: LetterContent = {
    meta: {
      title: checker.string(metaRecord, 'title', 'meta'),
      her: checker.string(metaRecord, 'her', 'meta'),
      me: checker.string(metaRecord, 'me', 'meta'),
      version: checker.optionalString(metaRecord, 'version', 'meta', 'v1'),
      locale: checker.optionalString(metaRecord, 'locale', 'meta', 'zh-CN'),
    },
    intro: {
      lines: checker.stringArray(introRecord, 'lines', 'intro'),
      startNew: checker.string(introRecord, 'startNew', 'intro'),
      startResume: checker.string(introRecord, 'startResume', 'intro'),
      tipNew: checker.string(introRecord, 'tipNew', 'intro'),
      tipResume: checker.string(introRecord, 'tipResume', 'intro'),
    },
    copy: {
      lockWrong: checker.stringArray(copyRecord, 'lockWrong', 'copy'),
      quizWrong: checker.stringArray(copyRecord, 'quizWrong', 'copy'),
      hintEmpty: checker.string(copyRecord, 'hintEmpty', 'copy'),
    },
    chapters,
    finalLetter: checker.string(root, 'finalLetter', 'content'),
    egg: checker.string(root, 'egg', 'content'),
  };

  checker.throwIfInvalid();
  return content;
}
