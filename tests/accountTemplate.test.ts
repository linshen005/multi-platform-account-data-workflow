import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { readEnabledAccounts, readLatestEnabledAccount, readLatestEnabledBaiduAccount } from '../src/accountTemplate.js';

function writeWorkbook(rows: Record<string, string>[], fileName: string): string {
  const dir = path.resolve('tests/fixtures');
  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, fileName);
  const sheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, '账号');
  XLSX.writeFile(workbook, filePath);
  return filePath;
}

describe('readLatestEnabledBaiduAccount', () => {
  it('reads latest enabled Baidu Marketing account', () => {
    const filePath = writeWorkbook(
      [
        { 平台: '百度营销', 账号: 'skip-user', 密码: 'skip-pass', 启用状态: '否', 备注: 'disabled' },
        { 平台: '百度营销', 账号: 'old-user', 密码: 'old-pass', 启用状态: '是', 备注: 'old enabled' },
        { 平台: '百度营销', 账号: 'real-user', 密码: 'real-pass', 启用状态: '是', 备注: 'latest enabled' }
      ],
      'accounts-enabled.xlsx'
    );

    const account = readLatestEnabledBaiduAccount(filePath);
    expect(account).toEqual({
      platform: '百度营销',
      username: 'real-user',
      password: 'real-pass',
      enabled: true,
      note: 'latest enabled'
    });
  });

  it('rejects missing required columns', () => {
    const filePath = writeWorkbook([{ 平台: '百度营销', 账号: 'user' }], 'accounts-missing.xlsx');
    expect(() => readLatestEnabledBaiduAccount(filePath)).toThrow('账号模板缺少必要列');
  });

  it('rejects when no enabled Baidu Marketing account exists', () => {
    const filePath = writeWorkbook(
      [{ 平台: '百度营销', 账号: 'user', 密码: 'pass', 启用状态: '否', 备注: '' }],
      'accounts-none.xlsx'
    );
    expect(() => readLatestEnabledBaiduAccount(filePath)).toThrow('没有找到启用状态为“是”的百度营销账号');
  });

  it('requires exact platform and enabled status matches', () => {
    const filePath = writeWorkbook(
      [
        { 平台: ' 百度营销 ', 账号: 'spaced-platform', 密码: 'pass', 启用状态: '是', 备注: '' },
        { 平台: '百度营销', 账号: 'spaced-status', 密码: 'pass', 启用状态: ' 是 ', 备注: '' }
      ],
      'accounts-spaced-flags.xlsx'
    );

    expect(() => readLatestEnabledBaiduAccount(filePath)).toThrow('没有找到启用状态为“是”的百度营销账号');
  });
});

describe('readLatestEnabledAccount', () => {
  it('reads latest enabled account for the requested platform', () => {
    const filePath = writeWorkbook(
      [
        { 平台: '百度营销', 账号: 'baidu-user', 密码: 'baidu-pass', 启用状态: '是', 备注: '' },
        { 平台: '小红书', 账号: 'old-xhs', 密码: 'old-pass', 启用状态: '是', 备注: 'old enabled' },
        { 平台: '小红书', 账号: 'new-xhs', 密码: 'new-pass', 启用状态: '是', 备注: 'latest enabled' }
      ],
      'accounts-by-platform.xlsx'
    );

    expect(readLatestEnabledAccount(filePath, '小红书')).toEqual({
      platform: '小红书',
      username: 'new-xhs',
      password: 'new-pass',
      accountAlias: 'new-xhs',
      storeName: '',
      ownerName: '',
      enabled: true,
      note: 'latest enabled'
    });
  });

  it('allows scan-login platforms to use account as identity without password', () => {
    const filePath = writeWorkbook(
      [
        { 平台: '小红书', 账号: 'xhs-store-owner', 密码: '', 启用状态: '是', 备注: 'scan login' },
        { 平台: '抖店', 账号: 'douyin-store-owner', 密码: '', 启用状态: '是', 备注: 'scan login' },
        { 平台: '视频号助手', 账号: 'wechat-store-owner', 密码: '', 启用状态: '是', 备注: 'scan login' }
      ],
      'accounts-scan-login.xlsx'
    );

    expect(readLatestEnabledAccount(filePath, '小红书')).toEqual({
      platform: '小红书',
      username: 'xhs-store-owner',
      password: '',
      accountAlias: 'xhs-store-owner',
      storeName: '',
      ownerName: '',
      enabled: true,
      note: 'scan login'
    });
    expect(readLatestEnabledAccount(filePath, '抖店')).toEqual({
      platform: '抖店',
      username: 'douyin-store-owner',
      password: '',
      accountAlias: 'douyin-store-owner',
      storeName: '',
      ownerName: '',
      enabled: true,
      note: 'scan login'
    });
    expect(readLatestEnabledAccount(filePath, '视频号助手')).toEqual({
      platform: '视频号助手',
      username: 'wechat-store-owner',
      password: '',
      accountAlias: 'wechat-store-owner',
      storeName: '',
      ownerName: '',
      enabled: true,
      note: 'scan login'
    });
  });

  it('still requires password for account-password platforms', () => {
    const filePath = writeWorkbook(
      [
        { 平台: '百度营销', 账号: 'baidu-user', 密码: '', 启用状态: '是', 备注: '' },
        { 平台: '百度营销', 账号: 'baidu-user-2', 密码: '', 启用状态: '否', 备注: '' }
      ],
      'accounts-password-required.xlsx'
    );

    expect(() => readLatestEnabledAccount(filePath, '百度营销')).toThrow('启用的百度营销账号缺少密码');
  });

  it('uses a manual scan placeholder when a scan-login platform has no account row yet', () => {
    const filePath = writeWorkbook(
      [
        { 平台: '百度营销', 账号: 'baidu-user', 密码: 'baidu-pass', 启用状态: '是', 备注: '' }
      ],
      'accounts-scan-placeholder.xlsx'
    );

    expect(readLatestEnabledAccount(filePath, '小红书')).toEqual({
      platform: '小红书',
      username: '小红书-扫码登录',
      password: '',
      accountAlias: '小红书-扫码登录',
      storeName: '',
      ownerName: '',
      enabled: true,
      note: '未在账号模板中配置，使用人工扫码登录'
    });
  });

  it('reads optional alias, store name, and owner fields without requiring them', () => {
    const filePath = writeWorkbook(
      [
        {
          平台: '小红书',
          账号: 'xhs-login',
          密码: '',
          启用状态: '是',
          账号识别名: '小红书-店铺A',
          店铺名: '店铺A',
          负责人: '张三',
          备注: 'scan login'
        },
        {
          平台: '小红书',
          账号: 'xhs-login-2',
          密码: '',
          启用状态: '否',
          账号识别名: '小红书-店铺B',
          店铺名: '店铺B',
          负责人: '李四',
          备注: 'disabled'
        }
      ],
      'accounts-optional-fields.xlsx'
    );

    expect(readEnabledAccounts(filePath, '小红书')).toEqual([
      {
        platform: '小红书',
        username: 'xhs-login',
        password: '',
        accountAlias: '小红书-店铺A',
        storeName: '店铺A',
        ownerName: '张三',
        enabled: true,
        note: 'scan login'
      }
    ]);
  });
});
