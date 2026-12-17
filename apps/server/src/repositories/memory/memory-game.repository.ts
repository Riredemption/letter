import type {
  CreateGameInput,
  FinishGameInput,
  GameMessageRecord,
  GameRecord,
  GameRepository,
} from '../game.repository.ts';

function cloneGame(record: GameRecord): GameRecord {
  return structuredClone(record);
}

export class MemoryGameRepository implements GameRepository {
  private readonly games = new Map<string, GameRecord>();
  private readonly messages = new Map<string, GameMessageRecord[]>();

  async create(input: CreateGameInput): Promise<GameRecord> {
    const record: GameRecord = {
      id: input.id,
      userId: input.userId,
      theme: input.theme,
      style: input.style,
      title: input.title,
      status: 'active',
      script: structuredClone(input.script),
      askCount: 0,
      createdAt: input.createdAt,
      updatedAt: input.createdAt,
      finishedAt: null,
      expiresAt: input.expiresAt,
      accusation: null,
      review: null,
    };
    this.games.set(record.id, record);
    this.messages.set(record.id, []);
    return cloneGame(record);
  }

  async findById(id: string): Promise<GameRecord | null> {
    const record = this.games.get(id);
    return record ? cloneGame(record) : null;
  }

  async listByUserId(userId: string, limit: number, offset: number, nowIso: string): Promise<GameRecord[]> {
    return [...this.games.values()]
      .filter((record) => record.userId === userId && record.expiresAt > nowIso)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(offset, offset + limit)
      .map(cloneGame);
  }

  async countByUserId(userId: string, nowIso: string): Promise<number> {
    return [...this.games.values()].filter((record) => record.userId === userId && record.expiresAt > nowIso).length;
  }

  async incrementAskCount(gameId: string, at: string): Promise<number> {
    const record = this.games.get(gameId);
    if (!record) return 0;
    record.askCount += 1;
    record.updatedAt = at;
    return record.askCount;
  }

  async finish(input: FinishGameInput): Promise<GameRecord> {
    const record = this.games.get(input.gameId);
    if (!record) throw new Error('对局不存在');
    record.status = 'finished';
    record.accusation = structuredClone(input.accusation);
    record.review = structuredClone(input.review);
    record.finishedAt = input.finishedAt;
    record.updatedAt = input.finishedAt;
    return cloneGame(record);
  }

  async appendMessage(message: GameMessageRecord): Promise<void> {
    const list = this.messages.get(message.gameId) ?? [];
    list.push({ ...message });
    this.messages.set(message.gameId, list);
  }

  async listMessages(gameId: string, limit: number): Promise<GameMessageRecord[]> {
    const list = this.messages.get(gameId) ?? [];
    return list.slice(-limit).map((message) => ({ ...message }));
  }

  async deleteExpired(beforeIso: string): Promise<number> {
    let removed = 0;
    for (const [id, record] of this.games) {
      if (record.expiresAt <= beforeIso) {
        this.games.delete(id);
        this.messages.delete(id);
        removed += 1;
      }
    }
    return removed;
  }

  async deleteByUserId(userId: string): Promise<void> {
    for (const [id, record] of this.games) {
      if (record.userId !== userId) continue;
      this.games.delete(id);
      this.messages.delete(id);
    }
  }
}
