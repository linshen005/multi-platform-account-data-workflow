import { describe, expect, it } from 'vitest';
import { exportDownloadListRefreshIntervalMs, exportDownloadListTabLabelsForKind, exportDownloadOptionLabelForKind, extractLoginFailureMessage, isBaiduLoginPageSignal, isDownloadButtonEnabled, orderStatusCardLabelForKind, primaryExportActionLabelForKind } from '../src/baiduMarketingAutomation.js';

describe('exportDownloadOptionLabelForKind', () => {
  it('uses quick download for order exports', () => {
    expect(exportDownloadOptionLabelForKind('订单')).toBe('快捷下载');
  });

  it('does not force quick download for funds exports', () => {
    expect(exportDownloadOptionLabelForKind('资金')).toBeUndefined();
  });
});

describe('primaryExportActionLabelForKind', () => {
  it('opens the order export action before selecting quick download', () => {
    expect(primaryExportActionLabelForKind('订单')).toBe('导出订单');
  });

  it('does not require an intermediate export action for funds', () => {
    expect(primaryExportActionLabelForKind('资金')).toBeUndefined();
  });
});

describe('orderStatusCardLabelForKind', () => {
  it('selects the all-orders status card before order export', () => {
    expect(orderStatusCardLabelForKind('订单')).toBe('全部');
  });

  it('does not select an order status card for funds', () => {
    expect(orderStatusCardLabelForKind('资金')).toBeUndefined();
  });
});

describe('exportDownloadListTabLabelsForKind', () => {
  it('switches the order download list to the quick download tab', () => {
    expect(exportDownloadListTabLabelsForKind('订单')).toEqual(['快速下载', '快捷下载']);
  });

  it('does not switch tabs for funds', () => {
    expect(exportDownloadListTabLabelsForKind('资金')).toEqual([]);
  });
});

describe('extractLoginFailureMessage', () => {
  it('extracts the platform login error from visible page text', () => {
    expect(extractLoginFailureMessage('百度账号\n百度营销账号\n用户名密码错误\n登录')).toBe('用户名密码错误');
  });
});

describe('isDownloadButtonEnabled', () => {
  it('treats a normal download button as enabled', () => {
    expect(isDownloadButtonEnabled({ disabledAttribute: null, ariaDisabled: null, className: 'one-btn' })).toBe(true);
  });

  it('treats disabled download buttons as unavailable', () => {
    expect(isDownloadButtonEnabled({ disabledAttribute: '', ariaDisabled: null, className: 'one-btn' })).toBe(false);
    expect(isDownloadButtonEnabled({ disabledAttribute: null, ariaDisabled: 'true', className: 'one-btn' })).toBe(false);
    expect(isDownloadButtonEnabled({ disabledAttribute: null, ariaDisabled: null, className: 'one-btn-disabled' })).toBe(false);
  });
});

describe('exportDownloadListRefreshIntervalMs', () => {
  it('refreshes the export list while waiting for download readiness', () => {
    expect(exportDownloadListRefreshIntervalMs()).toBe(30000);
  });
});

describe('isBaiduLoginPageSignal', () => {
  it('detects explicit login urls', () => {
    expect(isBaiduLoginPageSignal('https://kaidian.baidu.com/mallshop/merchantLogin?fromMerchant=8', '')).toBe(true);
  });

  it('detects login content even after a protected page redirects silently', () => {
    expect(isBaiduLoginPageSignal(
      'https://kaidian.baidu.com/mallplat/mallorder/order/orderStatistics',
      '百度营销账号\n请输入账号\n请输入密码\n登录',
    )).toBe(true);
  });
});
