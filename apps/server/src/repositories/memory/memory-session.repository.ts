import type { CreateSessionInput, SessionRecord, SessionRepository } from '../session.repository.ts';

export class MemorySessionRepository implements SessionRepository {
  private readonly records: Map<string, SessionRecord>;
  private readonly byTokenHash: Map<string, string>;

  constructor() {
    this.records = new Map();
    this.byTokenHash = new Map();
  }

  async create(input: CreateSessionInput): Promise<void> {
    const record: SessionRecord = { ...input, revokedAt: null };
    this.records.set(record.id, record);
    this.byTokenHash.set(record.tokenHash, record.id);
  }

  async findByTokenHash(tokenHash: string): Promise<SessionRecord | null> {
    const id = this.byTokenHash.get(tokenHash);
    if (!id) return null;
    const record = this.records.get(id);
    return record ? { ...record } : null;
  }

  async touch(id: string, lastUsedAt: string, expiresAt: string): Promise<void> {
    const record = this.records.get(id);
    if (!record) return;
    record.lastUsedAt = lastUsedAt;
    record.expiresAt = expiresAt;
  }

  async revoke(id: string, at: string): Promise<void> {
    const record = this.records.get(id);
    if (record && !record.revokedAt) record.revokedAt = at;
  }

  async deleteByUserId(userId: string): Promise<void> {
    for (const [id, record] of this.records) {
      if (record.userId !== userId) continue;
      this.byTokenHash.delete(record.tokenHash);
      this.records.delete(id);
    }
  }
}
