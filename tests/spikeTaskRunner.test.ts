import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { config } from '../src/config.js';
import { SpikeTaskRunner, createTaskId } from '../src/spikeTaskRunner.js';
import type { AccountRow } from '../src/types.js';

const account: AccountRow = {
  platform: '百度营销',
  username: 'baidu-user',
  password: 'baidu-pass',
  accountAlias: '百度店铺A',
  storeName: '店铺A',
  ownerName: '张三',
  enabled: true,
  note: '',
};

describe('createTaskId', () => {
  it('formats a stable timestamp and random suffix', () => {
    expect(createTaskId(new Date('2026-05-21T09:30:00+08:00'), () => 'a1b2')).toBe('20260521-093000-a1b2');
  });
});

describe('SpikeTaskRunner', () => {
  it('records progress and writes result json after a successful automation run', async () => {
    const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'spike-runner-'));
    const runner = new SpikeTaskRunner({
      config,
      runsRootDir: path.join(rootDir, 'runs'),
      debugRootDir: path.join(rootDir, 'debug'),
      now: () => new Date('2026-05-21T09:30:00+08:00'),
      randomSuffix: () => 'a1b2',
      automation: async (input) => {
        await input.onStep?.('打开百度营销登录页');
        return [
          { kind: '订单', ok: true, finalPath: '/Download/order.xlsx' },
          { kind: '资金', ok: true, finalPath: '/Download/funds.xlsx' },
        ];
      },
    });

    const task = runner.startBaiduTask({
      account,
      monthPhrase: '2026-04',
      kinds: ['订单', '资金'],
      manualIntervention: true,
    });

    expect(task.status).toBe('running');
    expect(task.currentStep).toBe('任务已启动');

    const finished = await runner.waitForTask(task.id);
    expect(finished.status).toBe('success');
    expect(finished.monthLabel).toBe('2026-04');
    expect(finished.currentStep).toBe('任务完成');
    expect(finished.account.accountAlias).toBe('百度店铺A');
    expect(finished.steps.map((step) => step.message)).toContain('打开百度营销登录页');

    const resultJson = JSON.parse(await fs.readFile(finished.resultPath!, 'utf8'));
    expect(resultJson.status).toBe('success');
    expect(resultJson.account.password).toBeUndefined();
    expect(resultJson.results).toHaveLength(2);
  });

  it('waits for manual continuation before finishing', async () => {
    const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'spike-runner-manual-'));
    const runner = new SpikeTaskRunner({
      config,
      runsRootDir: path.join(rootDir, 'runs'),
      debugRootDir: path.join(rootDir, 'debug'),
      now: () => new Date('2026-05-21T09:30:00+08:00'),
      randomSuffix: () => 'manual',
      automation: async (input) => {
        await input.waitForManualContinue?.('需要人工验证');
        return [{ kind: '订单', ok: true, finalPath: '/Download/order.xlsx' }];
      },
    });

    const task = runner.startBaiduTask({
      account,
      monthPhrase: '2026-04',
      kinds: ['订单'],
      manualIntervention: true,
    });

    await waitUntil(() => runner.getTask(task.id)?.status === 'waiting_manual');
    expect(runner.getTask(task.id)?.currentStep).toBe('需要人工验证');
    expect(runner.continueTask(task.id)).toBe(true);

    const finished = await runner.waitForTask(task.id);
    expect(finished.status).toBe('success');
  });
});

async function waitUntil(predicate: () => boolean): Promise<void> {
  const deadline = Date.now() + 1000;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('condition not reached before timeout');
}
