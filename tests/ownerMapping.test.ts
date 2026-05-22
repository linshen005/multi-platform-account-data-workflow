import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { findOwnerForAccount, readOwnerMappings } from '../src/ownerMapping.js';

function writeOwnerWorkbook(rows: Record<string, string>[], fileName: string): string {
  const dir = path.resolve('tests/fixtures');
  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, fileName);
  const sheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, '通知映射');
  XLSX.writeFile(workbook, filePath);
  return filePath;
}

describe('findOwnerForAccount', () => {
  it('prefers platform and store id over platform and account', () => {
    const mappings = [
      { platform: '抖店' as const, username: 'user-a', storeId: '', ownerName: '账号负责人', ownerMobile: '13800000001', enabled: true },
      { platform: '抖店' as const, username: '', storeId: 'store-1', ownerName: '店铺负责人', ownerMobile: '13800000002', enabled: true },
    ];

    expect(findOwnerForAccount(mappings, { platform: '抖店', username: 'user-a', storeId: 'store-1' })?.ownerName).toBe('店铺负责人');
  });

  it('falls back to platform and account when store id is missing', () => {
    const mappings = [
      { platform: '抖店' as const, username: 'user-a', storeId: '', ownerName: '账号负责人', ownerMobile: '13800000001', enabled: true },
    ];

    expect(findOwnerForAccount(mappings, { platform: '抖店', username: 'user-a' })?.ownerMobile).toBe('13800000001');
  });
});

describe('readOwnerMappings', () => {
  it('reads enabled owner mappings from Excel', () => {
    const filePath = writeOwnerWorkbook(
      [
        { 平台: '抖店', 账号: 'user-a', 店铺ID: '', 负责人姓名: '负责人A', 负责人手机号: '13800000001', 启用状态: '是' },
        { 平台: '抖店', 账号: 'user-b', 店铺ID: '', 负责人姓名: '负责人B', 负责人手机号: '13800000002', 启用状态: '否' },
      ],
      'owner-mappings.xlsx',
    );

    expect(readOwnerMappings(filePath)).toEqual([
      { platform: '抖店', username: 'user-a', storeId: '', ownerName: '负责人A', ownerMobile: '13800000001', enabled: true },
    ]);
  });
});
