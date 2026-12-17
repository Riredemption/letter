import type {
  CreateVerificationCodeInput,
  VerificationCodeRecord,
  VerificationCodeRepository,
} from '../verification-code.repository.ts';

export class MemoryVerificationCodeRepository implements VerificationCodeRepository {
  private readonly records: Map<string, VerificationCodeRecord>;

  constructor() {
    this.records = new Map();
  }

  async create(input: CreateVerificationCodeInput): Promise<void> {
    this.records.set(input.id, {
      ...input,
      attempts: 0,
      consumedAt: null,
    });
  }

  async findLatestByPhone(phoneHash: string): Promise<VerificationCodeRecord | null> {
    let latest: VerificationCodeRecord | null = null;
    for (const record of this.records.values()) {
      if (record.phoneHash !== phoneHash) continue;
      if (!latest || record.createdAt >= latest.createdAt) latest = record;
    }
    return latest ? { ...latest } : null;
  }

  async incrementAttempts(id: string): Promise<number> {
    const record = this.records.get(id);
    if (!record) return 0;
    record.attempts += 1;
    return record.attempts;
  }

  async consume(id: string, at: string): Promise<boolean> {
    const record = this.records.get(id);
    if (!record || record.consumedAt) return false;
    record.consumedAt = at;
    return true;
  }

  async invalidateActive(phoneHash: string, at: string): Promise<void> {
    for (const record of this.records.values()) {
      if (record.phoneHash === phoneHash && !record.consumedAt) record.consumedAt = at;
    }
  }

  async countSentSince(phoneHash: string, sinceIso: string): Promise<number> {
    let total = 0;
    for (const record of this.records.values()) {
      if (record.phoneHash === phoneHash && record.createdAt >= sinceIso) total += 1;
    }
    return total;
  }

  async countSentByIpSince(ipHash: string, sinceIso: string): Promise<number> {
    let total = 0;
    for (const record of this.records.values()) {
      if (record.ipHash === ipHash && record.createdAt >= sinceIso) total += 1;
    }
    return total;
  }

  async deleteByPhoneHash(phoneHash: string): Promise<void> {
    for (const [id, record] of this.records) {
      if (record.phoneHash === phoneHash) this.records.delete(id);
    }
  }
}
