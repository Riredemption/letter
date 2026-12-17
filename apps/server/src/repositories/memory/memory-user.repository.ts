import type { UserRole } from '../../domain/user.ts';
import {
  DuplicatePhoneError,
  type CreateUserInput,
  type ListUsersInput,
  type UserRecord,
  type UserRepository,
} from '../user.repository.ts';

/** 进程内实现：用于本地联调与测试，重启即清空 */
export class MemoryUserRepository implements UserRepository {
  private readonly byId: Map<string, UserRecord>;
  private readonly byPhoneHash: Map<string, string>;

  constructor() {
    this.byId = new Map();
    this.byPhoneHash = new Map();
  }

  async findById(id: string): Promise<UserRecord | null> {
    const record = this.byId.get(id);
    return record ? { ...record } : null;
  }

  async findByPhoneHash(phoneHash: string): Promise<UserRecord | null> {
    const id = this.byPhoneHash.get(phoneHash);
    if (!id) return null;
    const record = this.byId.get(id);
    return record ? { ...record } : null;
  }

  async create(input: CreateUserInput): Promise<UserRecord> {
    if (this.byPhoneHash.has(input.phoneHash)) throw new DuplicatePhoneError();
    const record: UserRecord = { ...input };
    this.byId.set(record.id, record);
    this.byPhoneHash.set(record.phoneHash, record.id);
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

  async deleteById(id: string): Promise<void> {
    const record = this.byId.get(id);
    if (!record) return;
    this.byPhoneHash.delete(record.phoneHash);
    this.byId.delete(id);
  }
}
