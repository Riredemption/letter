import type { ScriptPack } from '../domain/script.ts';

export interface GameRecord {
  id: string;
  userId: string;
  theme: string;
  style: string;
  title: string;
  status: 'active' | 'finished';
  script: ScriptPack;
  askCount: number;
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
  expiresAt: string;
  accusation: unknown | null;
  review: unknown | null;
}

export interface CreateGameInput {
  id: string;
  userId: string;
  theme: string;
  style: string;
  title: string;
  script: ScriptPack;
  createdAt: string;
  expiresAt: string;
}

export interface GameMessageRecord {
  id: string;
  gameId: string;
  role: 'user' | 'assistant';
  content: string;
  actId: number;
  createdAt: string;
}

export interface FinishGameInput {
  gameId: string;
  accusation: unknown;
  review: unknown;
  finishedAt: string;
}

export interface GameRepository {
  create(input: CreateGameInput): Promise<GameRecord>;
  findById(id: string): Promise<GameRecord | null>;
  listByUserId(userId: string, limit: number, offset: number, nowIso: string): Promise<GameRecord[]>;
  countByUserId(userId: string, nowIso: string): Promise<number>;
  incrementAskCount(gameId: string, at: string): Promise<number>;
  finish(input: FinishGameInput): Promise<GameRecord>;
  appendMessage(message: GameMessageRecord): Promise<void>;
  listMessages(gameId: string, limit: number): Promise<GameMessageRecord[]>;
  /** 删除超过保留期的对局（含消息级联） */
  deleteExpired(beforeIso: string): Promise<number>;
  deleteByUserId(userId: string): Promise<void>;
}
