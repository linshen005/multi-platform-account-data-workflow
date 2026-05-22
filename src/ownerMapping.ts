import fs from 'node:fs';
import XLSX from 'xlsx';
import { SUPPORTED_PLATFORMS, type Platform } from './types.js';

const REQUIRED_COLUMNS = ['平台', '负责人姓名', '负责人手机号', '启用状态'] as const;

type OwnerMappingTemplateRow = Record<string, unknown>;

export interface OwnerMapping {
  platform: Platform;
  username: string;
  storeId: string;
  ownerName: string;
  ownerMobile: string;
  enabled: boolean;
}

export interface OwnerLookupInput {
  platform: Platform;
  username: string;
  storeId?: string;
}

export function readOwnerMappings(filePath: string): OwnerMapping[] {
  if (!fs.existsSync(filePath)) return [];

  const workbook = XLSX.readFile(filePath);
  const sheetName = workbook.SheetNames[0];
  const sheet = sheetName ? workbook.Sheets[sheetName] : undefined;
  if (!sheet || !hasRequiredColumns(sheet)) {
    throw new Error('通知映射表缺少必要列');
  }

  const rows = XLSX.utils.sheet_to_json<OwnerMappingTemplateRow>(sheet, { defval: '' });
  return rows
    .filter((row) => stringValue(row['启用状态']) === '是')
    .map(toOwnerMapping)
    .filter((mapping): mapping is OwnerMapping => Boolean(mapping));
}

export function findOwnerForAccount(mappings: OwnerMapping[], input: OwnerLookupInput): OwnerMapping | undefined {
  const enabledMappings = mappings.filter((mapping) => mapping.enabled && mapping.platform === input.platform);

  if (input.storeId) {
    const byStore = enabledMappings.find((mapping) => mapping.storeId === input.storeId);
    if (byStore) return byStore;
  }

  return enabledMappings.find((mapping) => mapping.username === input.username);
}

function toOwnerMapping(row: OwnerMappingTemplateRow): OwnerMapping | undefined {
  const platform = stringValue(row['平台']);
  if (!SUPPORTED_PLATFORMS.includes(platform as Platform)) return undefined;

  return {
    platform: platform as Platform,
    username: stringValue(row['账号']),
    storeId: stringValue(row['店铺ID']),
    ownerName: stringValue(row['负责人姓名']),
    ownerMobile: stringValue(row['负责人手机号']),
    enabled: true,
  };
}

function hasRequiredColumns(sheet: XLSX.WorkSheet): boolean {
  const [header = []] = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, blankrows: false });
  const columns = new Set(header.map(stringValue));
  return REQUIRED_COLUMNS.every((column) => columns.has(column));
}

function stringValue(value: unknown): string {
  return String(value ?? '').trim();
}
