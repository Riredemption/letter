#!/usr/bin/env node
/**
 * 生成上线版所需的两个密钥，直接输出可粘贴到 .env 的两行。
 * 用法：npm run gen:secrets
 */
import { randomBytes } from 'node:crypto';

const authSecret = randomBytes(32).toString('base64url');
const phoneKey = randomBytes(32).toString('base64');

console.log('# 复制到 .env（或部署平台的密钥管理），不要提交进仓库');
console.log(`AUTH_SECRET=${authSecret}`);
console.log(`PHONE_ENC_KEY=${phoneKey}`);
