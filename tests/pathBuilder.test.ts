import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildFinalDownloadPath, sanitizeName } from '../src/pathBuilder.js';

describe('sanitizeName', () => {
  it('replaces characters that cannot be used safely in file names', () => {
    expect(sanitizeName('店铺/A:B*?')).toBe('店铺_A_B__');
  });
});

describe('buildFinalDownloadPath', () => {
  it('builds platform month store file path', () => {
    const result = buildFinalDownloadPath({
      rootDir: '/project/Download',
      platform: '百度营销',
      monthLabel: '2026-04',
      store: { storeId: 'ID/123', storeName: '测试店铺' },
      kind: '订单',
      extension: '.xlsx'
    });

    expect(result).toBe(path.join('/project/Download', '百度营销', '2026-04', 'ID_123_测试店铺', 'ID_123_测试店铺_订单_2026-04.xlsx'));
  });

  it('builds file path without an extension', () => {
    const result = buildFinalDownloadPath({
      rootDir: '/project/Download',
      platform: '小红书',
      monthLabel: '2026-04',
      store: { storeId: 'ID/123', storeName: '测试店铺' },
      kind: '订单',
      extension: ''
    });

    expect(result).toBe(path.join('/project/Download', '小红书', '2026-04', 'ID_123_测试店铺', 'ID_123_测试店铺_订单_2026-04'));
  });

  it('rejects month labels that are not yyyy-mm', () => {
    expect(() => buildFinalDownloadPath({
      rootDir: '/project/Download',
      platform: '百度营销',
      monthLabel: '2026/04',
      store: { storeId: 'ID/123', storeName: '测试店铺' },
      kind: '订单',
      extension: '.xlsx'
    })).toThrow('Invalid monthLabel');

    expect(() => buildFinalDownloadPath({
      rootDir: '/project/Download',
      platform: '百度营销',
      monthLabel: '../2026-04',
      store: { storeId: 'ID/123', storeName: '测试店铺' },
      kind: '订单',
      extension: '.xlsx'
    })).toThrow('Invalid monthLabel');
  });

  it('rejects extensions that include path separators', () => {
    expect(() => buildFinalDownloadPath({
      rootDir: '/project/Download',
      platform: '百度营销',
      monthLabel: '2026-04',
      store: { storeId: 'ID/123', storeName: '测试店铺' },
      kind: '订单',
      extension: '/../../escape.xlsx'
    })).toThrow('Invalid extension');
  });

  it('rejects multi-dot extensions', () => {
    expect(() => buildFinalDownloadPath({
      rootDir: '/project/Download',
      platform: '百度营销',
      monthLabel: '2026-04',
      store: { storeId: 'ID/123', storeName: '测试店铺' },
      kind: '订单',
      extension: '.tar.gz'
    })).toThrow('Invalid extension');
  });
});
