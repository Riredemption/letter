#!/usr/bin/env node
/**
 * 通过启动脚本指定/变更管理员角色（需求中的「启动脚本指定」入口）。
 * 用法：node --env-file-if-exists=.env scripts/set-role.mjs <手机号> <member|admin>
 * 说明：用户需至少登录过一次；手机号只用于计算 HMAC，不会写入日志或数据库明文。
 */
import { loadConfig } from '../src/config/index.ts';
import { normalizePhone } from '../src/domain/phone.ts';
import { createRepositories } from '../src/repositories/index.ts';
import { hashPhone } from '../src/security/crypto.ts';

const [phoneArg, roleArg] = process.argv.slice(2);

if (!phoneArg || !['member', 'admin'].includes(roleArg ?? '')) {
  console.error('用法：node --env-file-if-exists=.env scripts/set-role.mjs <手机号> <member|admin>');
  process.exit(1);
}

let config;
try {
  config = loadConfig();
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

const phone = normalizePhone(phoneArg);
const repositories = await createRepositories(config);

try {
  const phoneHash = hashPhone(phone, config.security.authSecret);
  const user = await repositories.users.findByPhoneHash(phoneHash);
  if (!user) {
    console.error('未找到该手机号对应的用户，请先让该用户完成一次登录');
    process.exitCode = 1;
  } else {
    await repositories.users.updateRole(user.id, roleArg);
    console.log(`已更新用户 ${user.id} 的角色为 ${roleArg}`);
  }
} finally {
  await repositories.close();
}
