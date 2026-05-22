import type { Platform } from './types.js';

export interface SessionExpiredMessageInput {
  platform: Platform;
  username: string;
  storeId?: string;
  storeName?: string;
  reason: string;
  ownerMobile?: string;
}

export interface SessionFailureNotificationState {
  consecutiveFailures: number;
  lastNotifiedDay?: string;
  today: string;
}

export interface WeComTextMessage {
  msgtype: 'text';
  text: {
    content: string;
    mentioned_mobile_list: string[];
  };
}

type FetchLike = (url: string, init: { method: 'POST'; headers: Record<string, string>; body: string }) => Promise<{
  ok: boolean;
  text(): Promise<string>;
}>;

export function buildSessionExpiredMessage(input: SessionExpiredMessageInput): WeComTextMessage {
  const storeLabel = input.storeName || input.storeId
    ? `\n店铺：${input.storeName || '-'}（${input.storeId || '-'}）`
    : '';

  return {
    msgtype: 'text',
    text: {
      content: `${input.platform}账号需要重新登录\n账号：${input.username}${storeLabel}\n原因：${input.reason}\n请负责人处理扫码或重新登录。`,
      mentioned_mobile_list: input.ownerMobile ? [input.ownerMobile] : [],
    },
  };
}

export function shouldNotifySessionFailure(state: SessionFailureNotificationState): boolean {
  return state.consecutiveFailures >= 2 && state.lastNotifiedDay !== state.today;
}

export async function sendWeComTextMessage(
  webhookUrl: string,
  message: WeComTextMessage,
  fetchImpl: FetchLike = fetch,
): Promise<void> {
  const response = await fetchImpl(webhookUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(message),
  });

  if (!response.ok) {
    throw new Error(`企业微信通知发送失败：${await response.text()}`);
  }
}
