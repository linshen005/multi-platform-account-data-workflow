import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { createSpikeWebServer } from '../src/spikeWebServer.js';
import type { SpikeTaskRecord } from '../src/spikeTaskRunner.js';
import type { AccountRow } from '../src/types.js';

const openServers: http.Server[] = [];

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

afterEach(async () => {
  await Promise.all(openServers.map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
  openServers.length = 0;
});

describe('createSpikeWebServer', () => {
  it('serves enabled Baidu accounts without exposing passwords', async () => {
    const accountTemplatePath = writeWorkbook(
      [
        { 平台: '百度营销', 账号: 'baidu-a', 密码: 'secret', 启用状态: '是', 账号识别名: '百度店铺A', 备注: '' },
        { 平台: '百度营销', 账号: 'baidu-b', 密码: 'secret', 启用状态: '否', 账号识别名: '百度店铺B', 备注: '' },
      ],
      'spike-web-accounts.xlsx',
    );
    const baseUrl = await listen(createSpikeWebServer({ accountTemplatePath, runner: fakeRunner() }));

    const response = await fetch(`${baseUrl}/api/accounts`);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.accounts).toEqual([
      expect.objectContaining({ platform: '百度营销', username: 'baidu-a', accountAlias: '百度店铺A' }),
    ]);
    expect(body.accounts[0].password).toBeUndefined();
  });

  it('starts, reads, and continues a task', async () => {
    const accountTemplatePath = writeWorkbook(
      [{ 平台: '百度营销', 账号: 'baidu-a', 密码: 'secret', 启用状态: '是', 账号识别名: '百度店铺A', 备注: '' }],
      'spike-web-task.xlsx',
    );
    let continued = false;
    const task = taskRecord('task-1');
    const baseUrl = await listen(createSpikeWebServer({
      accountTemplatePath,
      runner: {
        startBaiduTask: (input) => {
          expect(input.account.accountAlias).toBe('百度店铺A');
          expect(input.monthPhrase).toBe('2026-04');
          expect(input.kinds).toEqual(['订单']);
          return task;
        },
        getTask: (id) => (id === task.id ? task : undefined),
        continueTask: (id) => {
          continued = id === task.id;
          return continued;
        },
      },
    }));

    const startResponse = await fetch(`${baseUrl}/api/tasks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ accountAlias: '百度店铺A', monthPhrase: '2026-04', kinds: ['订单'] }),
    });
    expect(await startResponse.json()).toEqual({ id: 'task-1' });

    const taskResponse = await fetch(`${baseUrl}/api/tasks/task-1`);
    const taskBody = await taskResponse.json();
    expect(taskBody.task.id).toBe('task-1');
    expect(taskBody.task.account.password).toBeUndefined();

    const continueResponse = await fetch(`${baseUrl}/api/tasks/task-1/continue`, { method: 'POST' });
    expect(continueResponse.status).toBe(200);
    expect(continued).toBe(true);
  });
});

function fakeRunner() {
  return {
    startBaiduTask: () => taskRecord('unused'),
    getTask: () => undefined,
    continueTask: () => false,
  };
}

function taskRecord(id: string): SpikeTaskRecord {
  const account: AccountRow = {
    platform: '百度营销',
    username: 'baidu-a',
    password: 'secret',
    accountAlias: '百度店铺A',
    storeName: '',
    ownerName: '',
    enabled: true,
    note: '',
  };

  return {
    id,
    status: 'waiting_manual',
    platform: '百度营销',
    account,
    monthLabel: '2026-04',
    kinds: ['订单'],
    currentStep: '需要人工验证',
    steps: [],
    results: [],
    debugDir: '/debug/task-1',
  };
}

async function listen(server: http.Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  openServers.push(server);
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('server did not expose a port');
  return `http://127.0.0.1:${address.port}`;
}
