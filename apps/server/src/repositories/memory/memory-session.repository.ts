import type {
  CreateSessionInput,
  RotateSessionInput,
  SessionRecord,
  SessionRepository,
} from '../session.repository.ts';

export class MemorySessionRepository implements SessionRepository {
  private readonly records = new Map<string, SessionRecord>();
  private readonly byAccessHash = new Map<string, string>();
  private readonly byRefreshHash = new Map<string, string>();

  private isActive(record: SessionRecord, nowIso: string): boolean {
    return record.revokedAt === null && record.refreshExpiresAt > nowIso;
  }

  async createWithLimit(
    input: CreateSessionInput,
    maxActive: number,
    nowIso = input.createdAt,
  ): Promise<{ evictedSessionIds: string[] }> {
    const active = [...this.records.values()]
      .filter((record) => record.userId === input.userId && this.isActive(record, nowIso))
      .sort((a, b) => a.lastUsedAt.localeCompare(b.lastUsedAt));

    const evictedSessionIds: string[] = [];
    while (active.length >= maxActive) {
      const oldest = active.shift();
      if (!oldest) break;
      oldest.revokedAt = nowIso;
      evictedSessionIds.push(oldest.id);
    }

    const record: SessionRecord = {
      ...input,
      previousRefreshHash: null,
      rotatedAt: null,
      revokedAt: null,
    };
    this.records.set(record.id, record);
    this.byAccessHash.set(record.accessHash, record.id);
    this.byRefreshHash.set(record.refreshHash, record.id);
    return { evictedSessionIds };
  }

  async findByAccessHash(accessHash: string): Promise<SessionRecord | null> {
    const id = this.byAccessHash.get(accessHash);
    if (!id) return null;
    const record = this.records.get(id);
    return record ? { ...record } : null;
  }

  async findByRefreshHash(refreshHash: string): Promise<SessionRecord | null> {
    for (const record of this.records.values()) {
      if (record.refreshHash === refreshHash || record.previousRefreshHash === refreshHash) {
        return { ...record };
      }
    }
    return null;
  }

  async rotate(input: RotateSessionInput): Promise<boolean> {
    const id = this.byRefreshHash.get(input.currentRefreshHash);
    if (!id) return false;
    const record = this.records.get(id);
    if (!record || record.revokedAt !== null) return false;

    this.byRefreshHash.delete(record.refreshHash);
    this.byAccessHash.delete(record.accessHash);

    record.previousRefreshHash = record.refreshHash;
    record.accessHash = input.accessHash;
    record.refreshHash = input.refreshHash;
    record.accessExpiresAt = input.accessExpiresAt;
    record.refreshExpiresAt = input.refreshExpiresAt;
    record.rotatedAt = input.rotatedAt;
    record.lastUsedAt = input.rotatedAt;

    this.byAccessHash.set(record.accessHash, record.id);
    this.byRefreshHash.set(record.refreshHash, record.id);
    return true;
  }

  async touch(id: string, lastUsedAt: string): Promise<void> {
    const record = this.records.get(id);
    if (record) record.lastUsedAt = lastUsedAt;
  }

  async revoke(id: string, at: string): Promise<void> {
    const record = this.records.get(id);
    if (record && record.revokedAt === null) record.revokedAt = at;
  }

  async revokeAllByUserId(userId: string, at: string): Promise<void> {
    for (const record of this.records.values()) {
      if (record.userId === userId && record.revokedAt === null) record.revokedAt = at;
    }
  }

  async revokeFamily(familyId: string, at: string): Promise<void> {
    for (const record of this.records.values()) {
      if (record.familyId === familyId && record.revokedAt === null) record.revokedAt = at;
    }
  }

  async listActiveByUserId(userId: string, nowIso: string): Promise<SessionRecord[]> {
    return [...this.records.values()]
      .filter((record) => record.userId === userId && this.isActive(record, nowIso))
      .sort((a, b) => b.lastUsedAt.localeCompare(a.lastUsedAt))
      .map((record) => ({ ...record }));
  }

  async deleteByUserId(userId: string): Promise<void> {
    for (const [id, record] of this.records) {
      if (record.userId !== userId) continue;
      this.byAccessHash.delete(record.accessHash);
      this.byRefreshHash.delete(record.refreshHash);
      this.records.delete(id);
    }
  }
}
