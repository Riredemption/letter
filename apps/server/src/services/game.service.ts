import type { AppConfig } from '../config/index.ts';
import type { SessionIdentity } from '../domain/session.ts';
import type { PublicScriptPack, ScriptPack, ScriptTruth } from '../domain/script.ts';
import { toPublicScript, type ScriptClue } from '../domain/script.ts';
import { AppError } from '../errors/app-error.ts';
import type { GameMessageRecord, GameRecord, GameRepository } from '../repositories/game.repository.ts';
import { generateId } from '../security/crypto.ts';
import type { Clock } from '../utils/clock.ts';
import type { Logger } from '../utils/logger.ts';
import type { AiProvider } from './ai/ai-types.ts';
import { findTheme, themeCatalog, type ThemeDefinition } from './ai/themes.ts';
import { assertSafeInput, normalizeQuestion } from './ai/safety.ts';
import type { QuotaService } from './quota.service.ts';

export interface GameServiceDeps {
  config: AppConfig;
  ai: AiProvider;
  games: GameRepository;
  quota: QuotaService;
  clock: Clock;
  logger: Logger;
}

export interface GameSummaryView {
  id: string;
  theme: string;
  style: string;
  title: string;
  status: 'active' | 'finished';
  askCount: number;
  askLimit: number;
  createdAt: string;
  finishedAt: string | null;
  expiresAt: string;
}

export interface GameDetailView extends GameSummaryView {
  updatedAt: string;
  script: PublicScriptPack;
  messages: Array<{ id: string; role: 'user' | 'assistant'; content: string; actId: number; createdAt: string }>;
  accusation: unknown | null;
  review: GameReview | null;
}

export interface GameReview {
  isCorrect: boolean;
  score: number;
  culprit: { id: string; name: string; identity: string };
  truth: ScriptTruth;
  keyClues: Array<Pick<ScriptClue, 'id' | 'name' | 'description'>>;
  summary: string;
}

export interface AskResult {
  answer: string;
  actId: number;
  askCount: number;
  remainingAsks: number;
}

const MAX_MESSAGE_HISTORY = 50;

/**
 * 游戏域：题材目录、开局（扣额度 + AI 生成剧本）、对局读取、自由提问、指认复盘、对局列表。
 * 剧本的 truth 与 NPC secret 只存在服务端，任何读取接口都不下发。
 */
export class GameService {
  private readonly config: AppConfig;
  private readonly ai: AiProvider;
  private readonly games: GameRepository;
  private readonly quota: QuotaService;
  private readonly clock: Clock;
  private readonly logger: Logger;

  constructor(deps: GameServiceDeps) {
    this.config = deps.config;
    this.ai = deps.ai;
    this.games = deps.games;
    this.quota = deps.quota;
    this.clock = deps.clock;
    this.logger = deps.logger;
  }

  themes(): Array<Omit<ThemeDefinition, 'world'>> {
    return themeCatalog();
  }

  async create(identity: SessionIdentity, input: { theme: unknown; style: unknown }): Promise<GameDetailView> {
    const theme = readTheme(input.theme);
    const style = readStyle(input.style, theme);

    const quotaView = await this.quota.consume(identity);
    this.logger.info('game_quota_consumed', {
      userId: identity.userId,
      used: quotaView.used,
      remaining: quotaView.remaining,
      unlimited: quotaView.unlimited,
    });

    const now = this.clock.now();
    const createdAt = now.toISOString();

    try {
      const script = await this.ai.generateScript({ theme, style });
      const record = await this.games.create({
        id: generateId(),
        userId: identity.userId,
        theme: theme.id,
        style,
        title: script.title,
        script,
        createdAt,
        expiresAt: new Date(now.getTime() + this.config.game.retentionDays * 24 * 3600 * 1000).toISOString(),
      });

      this.logger.info('game_created', {
        userId: identity.userId,
        gameId: record.id,
        theme: theme.id,
        style,
        aiDriver: this.ai.driver,
      });
      return this.toDetail(record, []);
    } catch (error) {
      // 生成失败不能让玩家白扣一次额度
      await this.quota.refund(identity.userId);
      this.logger.warn('game_create_failed', {
        userId: identity.userId,
        theme: theme.id,
        error: (error as Error).message,
      });
      throw error;
    }
  }

  async detail(identity: SessionIdentity, gameId: string): Promise<GameDetailView> {
    const record = await this.requireGame(identity, gameId);
    const messages = await this.games.listMessages(record.id, MAX_MESSAGE_HISTORY);
    return this.toDetail(record, messages);
  }

  async ask(
    identity: SessionIdentity,
    gameId: string,
    input: { question: unknown; actId?: unknown },
  ): Promise<AskResult> {
    const record = await this.requireGame(identity, gameId);
    if (record.status === 'finished') {
      throw new AppError('GAME_FINISHED', '对局已结束，不能再提问', { status: 409, code: 'GAME_FINISHED' });
    }

    const question = normalizeQuestion(readQuestion(input.question));
    assertSafeInput(question, 'question');

    const actId = readActId(input.actId, record.script);
    const limit = this.config.game.maxAskPerGame;
    if (record.askCount >= limit) {
      throw new AppError('ASK_LIMIT_REACHED', '本局提问次数已用完，可以继续阅读线索或直接指认', {
        status: 429,
        code: 'ASK_LIMIT_REACHED',
        details: { limit, used: record.askCount, remaining: 0 },
      });
    }

    const history = await this.games.listMessages(record.id, 6);
    const nowIso = new Date(this.clock.now().getTime()).toISOString();

    await this.games.appendMessage({
      id: generateId(),
      gameId: record.id,
      role: 'user',
      content: question,
      actId,
      createdAt: nowIso,
    });

    const answer = await this.ai.answer({
      script: record.script,
      actId,
      question,
      history: history.map((message) => ({ role: message.role, content: message.content })),
    });

    await this.games.appendMessage({
      id: generateId(),
      gameId: record.id,
      role: 'assistant',
      content: answer,
      actId,
      createdAt: new Date(this.clock.now().getTime()).toISOString(),
    });

    const askCount = await this.games.incrementAskCount(record.id, nowIso);
    return {
      answer,
      actId,
      askCount,
      remainingAsks: Math.max(limit - askCount, 0),
    };
  }

  async finish(
    identity: SessionIdentity,
    gameId: string,
    input: { culpritId: unknown; reasoning?: unknown },
  ): Promise<{ review: GameReview; game: GameDetailView }> {
    const record = await this.requireGame(identity, gameId);
    if (record.status === 'finished') {
      throw new AppError('GAME_FINISHED', '对局已结束，不能重复指认', { status: 409, code: 'GAME_FINISHED' });
    }

    const culpritId = readCulpritId(input.culpritId, record.script);
    const reasoning = typeof input.reasoning === 'string' ? input.reasoning.trim().slice(0, 500) : null;
    const review = buildReview(record.script, culpritId, reasoning);
    const nowIso = new Date(this.clock.now().getTime()).toISOString();

    const finished = await this.games.finish({
      gameId: record.id,
      accusation: { culpritId, reasoning },
      review,
      finishedAt: nowIso,
    });

    this.logger.info('game_finished', {
      userId: identity.userId,
      gameId: record.id,
      isCorrect: review.isCorrect,
    });

    return { review, game: this.toDetail(finished, await this.games.listMessages(record.id, MAX_MESSAGE_HISTORY)) };
  }

  async list(
    identity: SessionIdentity,
    input: { limit: number; offset: number },
  ): Promise<{ total: number; limit: number; offset: number; retentionDays: number; items: GameSummaryView[] }> {
    const nowIso = new Date(this.clock.now().getTime()).toISOString();
    const [records, total] = await Promise.all([
      this.games.listByUserId(identity.userId, input.limit, input.offset, nowIso),
      this.games.countByUserId(identity.userId, nowIso),
    ]);

    return {
      total,
      limit: input.limit,
      offset: input.offset,
      retentionDays: this.config.game.retentionDays,
      items: records.map((record) => this.toSummary(record)),
    };
  }

  /** 清理超过保留期的对局（启动时调用一次即可） */
  async cleanupExpired(): Promise<number> {
    const nowIso = new Date(this.clock.now().getTime()).toISOString();
    return this.games.deleteExpired(nowIso);
  }

  private async requireGame(identity: SessionIdentity, gameId: string): Promise<GameRecord> {
    const record = await this.games.findById(gameId);
    // 不区分「不存在」与「别人的」：统一 404，避免探测他人对局
    if (!record || record.userId !== identity.userId) {
      throw new AppError('GAME_NOT_FOUND', '对局不存在或已被清理', { status: 404, code: 'GAME_NOT_FOUND' });
    }
    if (Date.parse(record.expiresAt) <= this.clock.now().getTime()) {
      throw new AppError('GAME_NOT_FOUND', '对局已超过保留期', {
        status: 404,
        code: 'GAME_NOT_FOUND',
        details: { retentionDays: this.config.game.retentionDays },
      });
    }
    return record;
  }

  private toSummary(record: GameRecord): GameSummaryView {
    return {
      id: record.id,
      theme: record.theme,
      style: record.style,
      title: record.title,
      status: record.status,
      askCount: record.askCount,
      askLimit: this.config.game.maxAskPerGame,
      createdAt: record.createdAt,
      finishedAt: record.finishedAt,
      expiresAt: record.expiresAt,
    };
  }

  private toDetail(record: GameRecord, messages: GameMessageRecord[]): GameDetailView {
    return {
      ...this.toSummary(record),
      updatedAt: record.updatedAt,
      script: toPublicScript(record.script),
      messages: messages.map((message) => ({
        id: message.id,
        role: message.role,
        content: message.content,
        actId: message.actId,
        createdAt: message.createdAt,
      })),
      accusation: record.accusation,
      review: record.review as GameReview | null,
    };
  }
}

function readTheme(raw: unknown): ThemeDefinition {
  if (typeof raw !== 'string' || raw.trim() === '') {
    throw AppError.badRequest('VALIDATION_FAILED', 'theme 需为题材 id', { field: 'theme' });
  }
  const theme = findTheme(raw.trim());
  if (!theme) {
    throw AppError.badRequest('VALIDATION_FAILED', 'theme 不在预设题材中，请先调用 GET /api/themes', {
      field: 'theme',
      available: themeCatalog().map((item) => item.id),
    });
  }
  return theme;
}

function readStyle(raw: unknown, theme: ThemeDefinition): string {
  if (typeof raw !== 'string' || raw.trim() === '') {
    throw AppError.badRequest('VALIDATION_FAILED', 'style 需为非空字符串', { field: 'style' });
  }
  const style = raw.trim();
  if (style.length > 20) {
    throw AppError.badRequest('VALIDATION_FAILED', 'style 长度不能超过 20', { field: 'style' });
  }
  if (!theme.styles.includes(style)) {
    throw AppError.badRequest('VALIDATION_FAILED', 'style 不在该题材的可选风格中', {
      field: 'style',
      available: theme.styles,
    });
  }
  return style;
}

function readQuestion(raw: unknown): string {
  if (typeof raw !== 'string' || raw.trim() === '') {
    throw AppError.badRequest('VALIDATION_FAILED', 'question 需为非空字符串', { field: 'question' });
  }
  if (raw.length > 300) {
    throw AppError.badRequest('VALIDATION_FAILED', 'question 长度不能超过 300', { field: 'question' });
  }
  return raw;
}

function readActId(raw: unknown, script: ScriptPack): number {
  if (raw === undefined || raw === null) return 1;
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 1 || raw > 5) {
    throw AppError.badRequest('VALIDATION_FAILED', 'actId 需为 1–5 的整数', { field: 'actId' });
  }
  if (!script.acts.some((act) => act.id === raw)) {
    throw AppError.badRequest('VALIDATION_FAILED', 'actId 不在剧本中', { field: 'actId' });
  }
  return raw;
}

function readCulpritId(raw: unknown, script: ScriptPack): string {
  if (typeof raw !== 'string' || raw.trim() === '') {
    throw AppError.badRequest('VALIDATION_FAILED', 'culpritId 需为 NPC 的 id', { field: 'culpritId' });
  }
  const culpritId = raw.trim();
  if (!script.npcs.some((npc) => npc.id === culpritId)) {
    throw AppError.badRequest('VALIDATION_FAILED', 'culpritId 不属于本局 NPC', {
      field: 'culpritId',
      available: script.npcs.map((npc) => npc.id),
    });
  }
  return culpritId;
}

/** 复盘模板：以剧本 truth 为唯一依据，不额外调用 AI，保证结束后一定能给出确定答案 */
function buildReview(script: ScriptPack, culpritId: string, reasoning: string | null): GameReview {
  const culprit = script.npcs.find((npc) => npc.id === script.truth.culpritId);
  const isCorrect = culpritId === script.truth.culpritId;
  const keyClues = script.clues
    .filter((clue) => script.truth.keyClueIds.includes(clue.id))
    .map((clue) => ({ id: clue.id, name: clue.name, description: clue.description }));

  return {
    isCorrect,
    score: isCorrect ? (reasoning ? 100 : 80) : 0,
    culprit: {
      id: culprit?.id ?? script.truth.culpritId,
      name: culprit?.name ?? '未知',
      identity: culprit?.identity ?? '',
    },
    truth: script.truth,
    keyClues,
    summary: isCorrect
      ? `指认正确。${script.truth.motive} 关键证据是：${keyClues.map((clue) => clue.name).join('、')}。`
      : `指认未命中。真相与「${culprit?.name ?? '未知'}」有关：${script.truth.method}`,
  };
}
