import { readFile } from 'node:fs/promises';
import { parseLetterContent, type LetterContent } from '../domain/content.ts';
import { AppError } from '../errors/app-error.ts';
import { DEFAULT_CONTENT } from '../data/default-content.ts';

/**
 * 内容服务：默认返回代码内置内容，可用 CONTENT_FILE 指向 JSON 覆盖。
 * 覆盖文件在首次请求时读取并缓存（进程内只解析一次）。
 */
export class ContentService {
  private readonly file: string | null;
  private cached: LetterContent | null;

  constructor(file: string | null) {
    this.file = file;
    this.cached = null;
  }

  get source(): string {
    return this.file ?? '内置默认内容';
  }

  async get(): Promise<LetterContent> {
    if (this.cached) return this.cached;

    if (!this.file) {
      this.cached = parseLetterContent(DEFAULT_CONTENT, '内置默认内容');
      return this.cached;
    }

    let raw: string;
    try {
      raw = await readFile(this.file, 'utf8');
    } catch (error) {
      throw new AppError('CONTENT_INVALID', `无法读取 CONTENT_FILE：${this.file}`, {
        status: 500,
        code: 'CONTENT_INVALID',
        details: { cause: (error as Error).message },
      });
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      throw new AppError('CONTENT_INVALID', `CONTENT_FILE 不是合法 JSON：${this.file}`, {
        status: 500,
        code: 'CONTENT_INVALID',
        details: { cause: (error as Error).message },
      });
    }

    this.cached = parseLetterContent(parsed, this.file);
    return this.cached;
  }

  async chapterIds(): Promise<number[]> {
    const content = await this.get();
    return content.chapters.map((chapter) => chapter.id);
  }
}
