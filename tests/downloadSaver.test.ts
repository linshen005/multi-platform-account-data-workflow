import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import { saveSourceFileAsPlatformDownload } from '../src/downloadSaver.js';

describe('saveSourceFileAsPlatformDownload', () => {
  it('saves csv downloads as platform xlsx files', async () => {
    const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'platform-download-'));
    const sourcePath = path.join(rootDir, 'source.csv');
    await fs.writeFile(sourcePath, Buffer.from('订单编号,金额\r\nA001,12.5\r\n'));

    const finalPath = await saveSourceFileAsPlatformDownload({
      sourcePath,
      suggestedFilename: 'source.csv',
      rootDir,
      platform: '抖店',
      monthLabel: '2026-04',
      store: { storeId: 'store/1', storeName: '测试店铺' },
      kind: '订单',
    });

    expect(finalPath).toBe(path.join(rootDir, '抖店', '2026-04', 'store_1_测试店铺', 'store_1_测试店铺_订单_2026-04.xlsx'));
    const workbook = XLSX.readFile(finalPath);
    const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[workbook.SheetNames[0]], { header: 1 });
    expect(rows[1]).toEqual(['A001', 12.5]);
  });
});
