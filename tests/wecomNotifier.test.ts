import { describe, expect, it } from 'vitest';
import { buildSessionExpiredMessage, sendWeComTextMessage, shouldNotifySessionFailure } from '../src/wecomNotifier.js';

describe('buildSessionExpiredMessage', () => {
  it('builds a text message with owner mention', () => {
    expect(buildSessionExpiredMessage({
      platform: '视频号助手',
      username: 'shop-user',
      storeId: 'store-1',
      storeName: '测试店铺',
      reason: '登录态失效',
      ownerMobile: '13800000001',
    })).toEqual({
      msgtype: 'text',
      text: {
        content: '视频号助手账号需要重新登录\n账号：shop-user\n店铺：测试店铺（store-1）\n原因：登录态失效\n请负责人处理扫码或重新登录。',
        mentioned_mobile_list: ['13800000001'],
      },
    });
  });
});

describe('sendWeComTextMessage', () => {
  it('posts text messages to the webhook', async () => {
    const calls: unknown[] = [];
    const response = await sendWeComTextMessage(
      'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=test',
      buildSessionExpiredMessage({
        platform: '抖店',
        username: 'user-a',
        reason: '登录态失效',
      }),
      async (...args: unknown[]) => {
        calls.push(args);
        return { ok: true, text: async () => '{"errcode":0}' };
      },
    );

    expect(response).toBeUndefined();
    expect(calls).toEqual([
      [
        'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=test',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(buildSessionExpiredMessage({
            platform: '抖店',
            username: 'user-a',
            reason: '登录态失效',
          })),
        },
      ],
    ]);
  });
});

describe('shouldNotifySessionFailure', () => {
  it('notifies only after two consecutive failures and once per day', () => {
    const day = '2026-05-21';
    expect(shouldNotifySessionFailure({ consecutiveFailures: 1, lastNotifiedDay: undefined, today: day })).toBe(false);
    expect(shouldNotifySessionFailure({ consecutiveFailures: 2, lastNotifiedDay: undefined, today: day })).toBe(true);
    expect(shouldNotifySessionFailure({ consecutiveFailures: 3, lastNotifiedDay: day, today: day })).toBe(false);
    expect(shouldNotifySessionFailure({ consecutiveFailures: 3, lastNotifiedDay: '2026-05-20', today: day })).toBe(true);
  });
});
