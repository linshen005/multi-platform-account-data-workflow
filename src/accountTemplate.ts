import fs from 'node:fs';
import XLSX from 'xlsx';
import type { AccountRow, Platform } from './types.js';

const REQUIRED_COLUMNS = ['平台', '账号', '密码', '启用状态'] as const;
const PASSWORD_OPTIONAL_PLATFORMS = new Set<Platform>(['小红书', '抖店', '视频号助手']);

type AccountTemplateRow = Record<string, unknown>;

export function readLatestEnabledBaiduAccount(filePath: string): AccountRow {
  const { accountAlias, storeName, ownerName, ...account } = readLatestEnabledAccount(filePath, '百度营销');
  void accountAlias;
  void storeName;
  void ownerName;
  return account;
}

export function readLatestEnabledAccount(filePath: string, platform: Platform): AccountRow {
  const accounts = readEnabledAccounts(filePath, platform);
  const account = accounts.at(-1);

  if (account) return account;

  if (PASSWORD_OPTIONAL_PLATFORMS.has(platform)) {
    return manualScanAccount(platform);
  }

  throw new Error(`没有找到启用状态为“是”的${platform}账号`);
}

export function readEnabledAccounts(filePath: string, platform: Platform): AccountRow[] {
  if (!fs.existsSync(filePath)) {
    throw new Error('账号模板文件不存在');
  }

  const workbook = XLSX.readFile(filePath);
  const sheetName = workbook.SheetNames[0];
  const sheet = sheetName ? workbook.Sheets[sheetName] : undefined;
  const rows = sheet ? XLSX.utils.sheet_to_json<AccountTemplateRow>(sheet, { defval: '' }) : [];

  if (!sheet || !hasRequiredColumns(sheet)) {
    throw new Error('账号模板缺少必要列');
  }

  const enabledAccounts = rows.filter((row) => rawStringValue(row['平台']) === platform && rawStringValue(row['启用状态']) === '是');
  return enabledAccounts.map((account) => toAccountRow(account, platform));
}

function hasRequiredColumns(sheet: XLSX.WorkSheet): boolean {
  const [header = []] = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, blankrows: false });
  const columns = new Set(header.map(stringValue));
  return REQUIRED_COLUMNS.every((column) => columns.has(column));
}

function stringValue(value: unknown): string {
  return String(value ?? '').trim();
}

function rawStringValue(value: unknown): string {
  return String(value ?? '');
}

function manualScanAccount(platform: Platform): AccountRow {
  return {
    platform,
    username: `${platform}-扫码登录`,
    password: '',
    accountAlias: `${platform}-扫码登录`,
    storeName: '',
    ownerName: '',
    enabled: true,
    note: '未在账号模板中配置，使用人工扫码登录',
  };
}

function toAccountRow(account: AccountTemplateRow, platform: Platform): AccountRow {
  const username = stringValue(account['账号']);
  const password = stringValue(account['密码']);

  if (!username) {
    throw new Error(`启用的${platform}账号缺少账号`);
  }

  if (!password && !PASSWORD_OPTIONAL_PLATFORMS.has(platform)) {
    throw new Error(`启用的${platform}账号缺少密码`);
  }

  return {
    platform,
    username,
    password,
    accountAlias: stringValue(account['账号识别名']) || username,
    storeName: stringValue(account['店铺名']),
    ownerName: stringValue(account['负责人']),
    enabled: true,
    note: stringValue(account['备注']),
  };
}
