import path from 'node:path';
import { sanitizeName } from './pathBuilder.js';
import type { AccountRow, Platform } from './types.js';

const SCAN_LOGIN_PLATFORMS = new Set<Platform>(['小红书', '抖店', '视频号助手']);

export function buildSessionProfileDir(rootDir: string, platform: Platform, account: AccountRow | string): string {
  return path.join(rootDir, sanitizeName(platform), sanitizeName(typeof account === 'string' ? account : accountSessionKey(account)));
}

export function sessionFailureKey(platform: Platform, username: string): string {
  return `${platform}::${username}`;
}

export function accountSessionKey(account: AccountRow): string {
  return account.accountAlias?.trim() || account.username.trim() || `${account.platform}-扫码登录`;
}

export function shouldUseHeadedBrowser(platform: Platform, manualIntervention: boolean): boolean {
  return manualIntervention || SCAN_LOGIN_PLATFORMS.has(platform);
}
