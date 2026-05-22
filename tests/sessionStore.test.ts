import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { accountSessionKey, buildSessionProfileDir, sessionFailureKey, shouldUseHeadedBrowser } from '../src/sessionStore.js';

describe('buildSessionProfileDir', () => {
  it('builds an isolated browser profile path per platform and account', () => {
    expect(buildSessionProfileDir('/project/sessions', '视频号助手', '店铺/A:B*?')).toBe(
      path.join('/project/sessions', '视频号助手', '店铺_A_B__'),
    );
  });
});

describe('sessionFailureKey', () => {
  it('tracks session failures per platform and account', () => {
    expect(sessionFailureKey('抖店', 'user-1')).toBe('抖店::user-1');
  });
});

describe('accountSessionKey', () => {
  it('uses stable account alias before raw login account', () => {
    expect(accountSessionKey({
      platform: '小红书',
      username: 'phone-or-scan',
      password: '',
      accountAlias: '小红书-店铺A',
      storeName: '店铺A',
      ownerName: '张三',
      enabled: true,
      note: '',
    })).toBe('小红书-店铺A');
  });
});

describe('shouldUseHeadedBrowser', () => {
  it('opens scan-login platforms visibly by default', () => {
    expect(shouldUseHeadedBrowser('小红书', false)).toBe(true);
    expect(shouldUseHeadedBrowser('抖店', false)).toBe(true);
    expect(shouldUseHeadedBrowser('视频号助手', false)).toBe(true);
  });

  it('keeps account-password platforms headless unless manual mode is enabled', () => {
    expect(shouldUseHeadedBrowser('百度营销', false)).toBe(false);
    expect(shouldUseHeadedBrowser('百度营销', true)).toBe(true);
  });
});
