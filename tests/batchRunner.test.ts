import { describe, expect, it } from 'vitest';
import { runPlatformLimitedBatch } from '../src/batchRunner.js';
import type { AccountRow } from '../src/types.js';

function account(platform: AccountRow['platform'], accountAlias: string): AccountRow {
  return {
    platform,
    username: accountAlias,
    password: '',
    accountAlias,
    storeName: '',
    ownerName: '',
    enabled: true,
    note: '',
  };
}

describe('runPlatformLimitedBatch', () => {
  it('runs different platforms concurrently but keeps the same platform sequential', async () => {
    const activeByPlatform = new Map<string, number>();
    let crossPlatformOverlapSeen = false;
    const samePlatformOverlapSeen = new Set<string>();

    const results = await runPlatformLimitedBatch(
      [
        { platform: '小红书', account: account('小红书', 'xhs-a') },
        { platform: '小红书', account: account('小红书', 'xhs-b') },
        { platform: '抖店', account: account('抖店', 'douyin-a') },
      ],
      async (task) => {
        activeByPlatform.set(task.platform, (activeByPlatform.get(task.platform) ?? 0) + 1);
        if ((activeByPlatform.get(task.platform) ?? 0) > 1) samePlatformOverlapSeen.add(task.platform);
        if ([...activeByPlatform.values()].filter((count) => count > 0).length > 1) crossPlatformOverlapSeen = true;
        await new Promise((resolve) => setTimeout(resolve, 20));
        activeByPlatform.set(task.platform, (activeByPlatform.get(task.platform) ?? 1) - 1);
        return `${task.platform}:${task.account.accountAlias}`;
      },
    );

    expect(crossPlatformOverlapSeen).toBe(true);
    expect([...samePlatformOverlapSeen]).toEqual([]);
    expect(results.map((result) => result.value).sort()).toEqual([
      '小红书:xhs-a',
      '小红书:xhs-b',
      '抖店:douyin-a',
    ].sort());
  });
});
