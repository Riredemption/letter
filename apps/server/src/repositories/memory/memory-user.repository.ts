import type { UserRole } from '../../domain/user.ts';
import {
  DuplicateOpenIdError,
  type CreateUserInput,
  type ListUsersInput,
  type UserRecord,
  type UserRepository,
} from '../user.repository.ts';

/** 进程内实现：用于本地联调与测试，重启即清空 */
export class MemoryUserRepository implements UserRepository {
  private readonly byId = new Map<string, UserRecord>();
  private readonly byOpenIdHash = new Map<string, string>();

  async findById(id: string): Promise<UserRecord | null> {
    const record = this.byId.get(id);
    return record ? { ...record } : null;
  }

  async findByOpenIdHash(openIdHash: string): Promise<UserRecord | null> {
    const id = this.byOpenIdHash.get(openIdHash);
    if (!id) return null;
    const record = this.byId.get(id);
    return record ? { ...record } : null;
  }

  async create(input: CreateUserInput): Promise<UserRecord> {
    if (this.byOpenIdHash.has(input.openIdHash)) throw new DuplicateOpenIdError();
    const record: UserRecord = {
      ...input,
      status: 'active',
      deletionRequestedAt: null,
      deletionScheduledAt: null,
    };
    this.byId.set(record.id, record);
    this.byOpenIdHash.set(record.openIdHash, record.id);
    return { ...record };
  }

  async markLogin(id: string, at: string): Promise<void> {
    const record = this.byId.get(id);
    if (record) record.lastLoginAt = at;
  }

  async updateRole(id: string, role: UserRole): Promise<void> {
    const record = this.byId.get(id);
    if (record) record.role = role;
  }

  async list(input: ListUsersInput): Promise<UserRecord[]> {
    return [...this.byId.values()]
      .sort((a, b) => (a.createdAt === b.createdAt ? a.id.localeCompare(b.id) : b.createdAt.localeCompare(a.createdAt)))
      .slice(input.offset, input.offset + input.limit)
      .map((record) => ({ ...record }));
  }

  async count(): Promise<number> {
    return this.byId.size;
  }

  async markPendingDeletion(id: string, requestedAt: string, scheduledAt: string): Promise<void> {
    const record = this.byId.get(id);
    if (!record) return;
    record.status = 'pending_deletion';
    record.deletionRequestedAt = requestedAt;
    record.deletionScheduledAt = scheduledAt;
  }

  async restoreActive(id: string): Promise<void> {
    const record = this.byId.get(id);
    if (!record) return;
    record.status = 'active';
    record.deletionRequestedAt = null;
    record.deletionScheduledAt = null;
  }

  async findDueDeletions(nowIso: string, limit: number): Promise<UserRecord[]> {
    return [...this.byId.values()]
      .filter(
        (record) =>
          record.status === 'pending_deletion' &&
          record.deletionScheduledAt !== null &&
          record.deletionScheduledAt <= nowIso,
      )
      .slice(0, limit)
      .map((record) => ({ ...record }));
  }

  async deleteById(id: string): Promise<void> {
    const record = this.byId.get(id);
    if (!record) return;
    this.byOpenIdHash.delete(record.openIdHash);
    this.byId.delete(id);
  }
}
