import { describe, expect, it } from 'vitest';
import { looksLikePlatformLoginSignal, platformAutomationConfigFor } from '../src/platformAutomation.js';

describe('platformAutomationConfigFor', () => {
  it('maps Xiaohongshu pages from the reference videos', () => {
    const config = platformAutomationConfigFor('小红书');
    expect(config.loginUrl).toContain('customer.xiaohongshu.com');
    expect(config.orderUrl).toContain('ark.xiaohongshu.com');
    expect(config.fundsUrl).toContain('ark.xiaohongshu.com');
  });

  it('maps Douyin shop pages from the reference videos', () => {
    const config = platformAutomationConfigFor('抖店');
    expect(config.loginUrl).toContain('fxg.jinritemai.com');
    expect(config.orderUrl).toContain('/morder/order/list');
    expect(config.fundsUrl).toContain('/fund-control/account-flow-history');
  });

  it('maps Weixin store pages from the reference videos', () => {
    const config = platformAutomationConfigFor('视频号助手');
    expect(config.loginUrl).toContain('store.weixin.qq.com');
    expect(config.orderUrl).toContain('/shop/order/list');
    expect(config.fundsUrl).toContain('/shop/funds/moneyManage');
  });

  it('marks scan-login platforms as manual-login first', () => {
    expect(platformAutomationConfigFor('小红书').manualLoginRequired).toBe(true);
    expect(platformAutomationConfigFor('抖店').manualLoginRequired).toBe(true);
    expect(platformAutomationConfigFor('视频号助手').manualLoginRequired).toBe(true);
  });
});

describe('looksLikePlatformLoginSignal', () => {
  it('does not treat a logged-in backend page as login just because it mentions login records', () => {
    const config = platformAutomationConfigFor('抖店');
    expect(looksLikePlatformLoginSignal(
      'https://fxg.jinritemai.com/ffa/morder/order/list',
      '订单管理\n售后管理\n登录记录\n导出订单',
      config,
    )).toBe(false);
  });

  it('detects QR and scan login pages', () => {
    const config = platformAutomationConfigFor('视频号助手');
    expect(looksLikePlatformLoginSignal(
      'https://store.weixin.qq.com/shop',
      '微信小店\n扫码进入我的小店\n请使用微信扫码登录',
      config,
    )).toBe(true);
  });
});
