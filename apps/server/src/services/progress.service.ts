import { AppError } from '../errors/app-error.ts';
import type { ProgressState } from '../domain/progress.ts';
import { parseProgressState } from '../domain/progress.ts';
import type { ProgressRepository } from '../repositories/progress.repository.ts';
import type { ContentService } from './content.service.ts';

export interface ProgressView {
  userId: string;
  /** 0 表示尚未存档 */
  revision: number;
  state: ProgressState | null;
  updatedAt: string | null;
}

export interface WriteProgressInput {
  userId: string;
  state: unknown;
  baseRevision?: unknown;
}

export class ProgressService {
  private readonly repository: ProgressRepository;
  private readonly content: ContentService;

  constructor(repository: ProgressRepository, content: ContentService) {
    this.repository = repository;
    this.content = content;
  }

  async read(userId: string): Promise<ProgressView> {
    const record = await this.repository.get(userId);
    if (!record) return { userId, revision: 0, state: null, updatedAt: null };
    return {
      userId: record.userId,
      revision: record.revision,
      state: record.state,
      updatedAt: record.updatedAt,
    };
  }

  async write(input: WriteProgressInput): Promise<ProgressView> {
    const chapterIds = await this.content.chapterIds();
    const state = parseProgressState(input.state, chapterIds);
    const baseRevision = this.parseBaseRevision(input.baseRevision);

    const record = await this.repository.save({
      userId: input.userId,
      state,
      ...(baseRevision === undefined ? {} : { baseRevision }),
    });

    return {
      userId: record.userId,
      revision: record.revision,
      state: record.state,
      updatedAt: record.updatedAt,
    };
  }

  private parseBaseRevision(raw: unknown): number | undefined {
    if (raw === undefined || raw === null) return undefined;
    if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0) {
      throw AppError.badRequest('VALIDATION_FAILED', 'baseRevision 需为非负整数', { field: 'baseRevision' });
    }
    return raw;
  }
}
