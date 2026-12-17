#!/usr/bin/env node
/**
 * 通过启动脚本指定/变更管理员角色（环境变量 ADMIN_OPENIDS 之外的第二个入口）。
 * 用法：node --env-file-if-exists=.env scripts/set-role.mjs <openid> <member|admin>
 * 说明：用户需至少登录过一次；openid 只用于计算 HMAC 查找，不会写入日志或数据库明文。
 */
import { loadConfig } from '../src/config/index.ts';
import { createRepositories } from '../src/repositories/index.ts';
import { hashOpenId } from '../src/security/crypto.ts';

const [openIdArg, roleArg] = process.argv.slice(2);

if (!openIdArg || !['member', 'admin'].includes(roleArg ?? '')) {
  console.error('用法：node --env-file-if-exists=.env scripts/set-role.mjs <openid> <member|admin>');
  process.exit(1);
}

let config;
try {
  config = loadConfig();
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

const repositories = await createRepositories(config);

try {
  const openIdHash = hashOpenId(openIdArg.trim(), config.security.authSecret);
  const user = await repositories.users.findByOpenIdHash(openIdHash);
  if (!user) {
    console.error('未找到该 openid 对应的用户，请先让该用户完成一次微信登录');
    process.exitCode = 1;
  } else {
    await repositories.users.updateRole(user.id, roleArg);
    console.log(`已更新用户 ${user.id} 的角色为 ${roleArg}`);
  }
} finally {
  await repositories.close();
}
