import { describe, expect, it } from 'vitest';
import { parseCliArgs } from '../src/cliArgs.js';

describe('parseCliArgs', () => {
  it('defaults to downloading both order and funds data', () => {
    expect(parseCliArgs(['四月份'])).toEqual({
      platform: '百度营销',
      monthPhrase: '四月份',
      kinds: ['订单', '资金'],
      manualIntervention: false,
      loginOnly: false,
      allAccounts: false,
      allPlatforms: false,
    });
  });

  it('can download only order data', () => {
    expect(parseCliArgs(['四月份', '--kind=订单'])).toEqual({
      platform: '百度营销',
      monthPhrase: '四月份',
      kinds: ['订单'],
      manualIntervention: false,
      loginOnly: false,
      allAccounts: false,
      allPlatforms: false,
    });
  });

  it('can download only funds data when the option appears before the month', () => {
    expect(parseCliArgs(['--kind=资金', '四月份'])).toEqual({
      platform: '百度营销',
      monthPhrase: '四月份',
      kinds: ['资金'],
      manualIntervention: false,
      loginOnly: false,
      allAccounts: false,
      allPlatforms: false,
    });
  });

  it('accepts all as an explicit alias for both data kinds', () => {
    expect(parseCliArgs(['四月份', '--kind=all'])).toEqual({
      platform: '百度营销',
      monthPhrase: '四月份',
      kinds: ['订单', '资金'],
      manualIntervention: false,
      loginOnly: false,
      allAccounts: false,
      allPlatforms: false,
    });
  });

  it('enables manual intervention mode', () => {
    expect(parseCliArgs(['四月份', '--kind=订单', '--manual'])).toEqual({
      platform: '百度营销',
      monthPhrase: '四月份',
      kinds: ['订单'],
      manualIntervention: true,
      loginOnly: false,
      allAccounts: false,
      allPlatforms: false,
    });
  });

  it('can select a target platform', () => {
    expect(parseCliArgs(['--platform=抖店', '四月份', '--kind=资金'])).toEqual({
      platform: '抖店',
      monthPhrase: '四月份',
      kinds: ['资金'],
      manualIntervention: false,
      loginOnly: false,
      allAccounts: false,
      allPlatforms: false,
    });
  });

  it('can prepare a login session without a month phrase', () => {
    expect(parseCliArgs(['--platform=小红书', '--login-only'])).toEqual({
      platform: '小红书',
      monthPhrase: '',
      kinds: ['订单', '资金'],
      manualIntervention: true,
      loginOnly: true,
      allAccounts: false,
      allPlatforms: false,
    });
  });

  it('can select all enabled accounts', () => {
    expect(parseCliArgs(['四月份', '--platform=小红书', '--all-accounts'])).toEqual({
      platform: '小红书',
      monthPhrase: '四月份',
      kinds: ['订单', '资金'],
      manualIntervention: false,
      loginOnly: false,
      allAccounts: true,
      allPlatforms: false,
    });
  });

  it('can select all platforms', () => {
    expect(parseCliArgs(['四月份', '--all-platforms'])).toEqual({
      platform: '百度营销',
      monthPhrase: '四月份',
      kinds: ['订单', '资金'],
      manualIntervention: false,
      loginOnly: false,
      allAccounts: false,
      allPlatforms: true,
    });
  });

  it('rejects unsupported data kinds', () => {
    expect(() => parseCliArgs(['四月份', '--kind=库存'])).toThrow('数据类型仅支持：订单、资金、all');
  });

  it('rejects unsupported platforms', () => {
    expect(() => parseCliArgs(['四月份', '--platform=拼多多'])).toThrow('平台仅支持：百度营销、小红书、抖店、视频号助手');
  });
});
