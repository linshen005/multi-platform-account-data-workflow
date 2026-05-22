import http from 'node:http';
import { readEnabledAccounts } from './accountTemplate.js';
import type { SpikeTaskRecord, SpikeTaskRunner } from './spikeTaskRunner.js';
import type { AccountRow, DataKind } from './types.js';

interface SpikeWebServerOptions {
  accountTemplatePath: string;
  runner: Pick<SpikeTaskRunner, 'startBaiduTask' | 'getTask' | 'continueTask'>;
}

interface StartTaskRequest {
  accountAlias?: string;
  monthPhrase?: string;
  kinds?: DataKind[];
}

export function createSpikeWebServer(options: SpikeWebServerOptions): http.Server {
  return http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? '/', 'http://localhost');

      if (request.method === 'GET' && url.pathname === '/') {
        sendHtml(response, renderPage());
        return;
      }

      if (request.method === 'GET' && url.pathname === '/api/accounts') {
        const accounts = readEnabledAccounts(options.accountTemplatePath, '百度营销').map(publicAccount);
        sendJson(response, 200, { accounts });
        return;
      }

      if (request.method === 'POST' && url.pathname === '/api/tasks') {
        const body = await readJsonBody<StartTaskRequest>(request);
        const accounts = readEnabledAccounts(options.accountTemplatePath, '百度营销');
        const account = findAccount(accounts, body.accountAlias ?? '');
        if (!account) {
          sendJson(response, 400, { error: '没有找到选择的账号' });
          return;
        }

        const monthPhrase = (body.monthPhrase ?? '').trim();
        if (!monthPhrase) {
          sendJson(response, 400, { error: '请输入月份' });
          return;
        }

        const kinds = parseKinds(body.kinds);
        const task = options.runner.startBaiduTask({
          account,
          monthPhrase,
          kinds,
          manualIntervention: true,
        });
        sendJson(response, 200, { id: task.id });
        return;
      }

      const taskMatch = url.pathname.match(/^\/api\/tasks\/([^/]+)$/);
      if (request.method === 'GET' && taskMatch) {
        const task = options.runner.getTask(decodeURIComponent(taskMatch[1]));
        if (!task) {
          sendJson(response, 404, { error: '任务不存在' });
          return;
        }
        sendJson(response, 200, { task: publicTask(task) });
        return;
      }

      const continueMatch = url.pathname.match(/^\/api\/tasks\/([^/]+)\/continue$/);
      if (request.method === 'POST' && continueMatch) {
        const ok = options.runner.continueTask(decodeURIComponent(continueMatch[1]));
        if (!ok) {
          sendJson(response, 404, { error: '任务不存在或当前不需要人工继续' });
          return;
        }
        sendJson(response, 200, { ok: true });
        return;
      }

      sendJson(response, 404, { error: '接口不存在' });
    } catch (error) {
      sendJson(response, 500, { error: formatError(error) });
    }
  });
}

function findAccount(accounts: AccountRow[], accountAlias: string): AccountRow | undefined {
  return accounts.find((account) => {
    const displayName = account.accountAlias || account.username;
    return displayName === accountAlias || account.username === accountAlias;
  });
}

function parseKinds(kinds: DataKind[] | undefined): DataKind[] {
  if (!Array.isArray(kinds) || kinds.length === 0) return ['订单', '资金'];
  const allowed = new Set<DataKind>(['订单', '资金']);
  const result = kinds.filter((kind): kind is DataKind => allowed.has(kind));
  return result.length > 0 ? result : ['订单', '资金'];
}

function publicTask(task: SpikeTaskRecord): Omit<SpikeTaskRecord, 'account'> & { account: Omit<AccountRow, 'password'> } {
  return { ...task, account: publicAccount(task.account) };
}

function publicAccount(account: AccountRow): Omit<AccountRow, 'password'> {
  const { password, ...safeAccount } = account;
  void password;
  return safeAccount;
}

async function readJsonBody<T>(request: http.IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {} as T;
  return JSON.parse(text) as T;
}

function sendJson(response: http.ServerResponse, statusCode: number, body: unknown): void {
  response.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  response.end(JSON.stringify(body));
}

function sendHtml(response: http.ServerResponse, html: string): void {
  response.writeHead(200, {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
  });
  response.end(html);
}

function renderPage(): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>百度营销 Spike</title>
  <style>
    :root { color-scheme: light; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    body { margin: 0; background: #f6f7f9; color: #1f2933; }
    main { max-width: 960px; margin: 0 auto; padding: 32px 20px; }
    h1 { font-size: 24px; margin: 0 0 24px; }
    section { background: #fff; border: 1px solid #d9dee7; border-radius: 8px; padding: 20px; margin-bottom: 16px; }
    label { display: block; font-size: 13px; color: #52606d; margin-bottom: 6px; }
    select, input { width: 100%; box-sizing: border-box; border: 1px solid #cbd2d9; border-radius: 6px; padding: 10px 12px; font-size: 15px; background: #fff; }
    .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
    .actions { display: flex; gap: 10px; margin-top: 16px; flex-wrap: wrap; }
    button { border: 0; border-radius: 6px; background: #1f6feb; color: #fff; padding: 10px 14px; font-size: 14px; cursor: pointer; }
    button.secondary { background: #52606d; }
    button:disabled { background: #9aa5b1; cursor: not-allowed; }
    .status { font-size: 15px; line-height: 1.7; white-space: pre-wrap; }
    .muted { color: #697586; }
    @media (max-width: 720px) { .grid { grid-template-columns: 1fr; } }
  </style>
</head>
<body>
  <main>
    <h1>百度营销 Spike</h1>
    <section>
      <div class="grid">
        <div>
          <label for="account">账号</label>
          <select id="account"></select>
        </div>
        <div>
          <label for="month">月份</label>
          <input id="month" placeholder="例如：四月份、4月、2026-04" />
        </div>
        <div>
          <label for="kind">数据类型</label>
          <select id="kind">
            <option value="all">订单 + 资金</option>
            <option value="订单">只下载订单</option>
            <option value="资金">只下载资金</option>
          </select>
        </div>
      </div>
      <div class="actions">
        <button id="start">开始任务</button>
        <button id="continue" class="secondary" style="display:none">我已完成，继续</button>
      </div>
    </section>
    <section>
      <div id="status" class="status muted">正在读取账号...</div>
    </section>
  </main>
  <script>
    const accountSelect = document.querySelector('#account');
    const monthInput = document.querySelector('#month');
    const kindSelect = document.querySelector('#kind');
    const startButton = document.querySelector('#start');
    const continueButton = document.querySelector('#continue');
    const statusBox = document.querySelector('#status');
    let currentTaskId = '';
    let pollTimer = 0;

    async function loadAccounts() {
      const response = await fetch('/api/accounts');
      const body = await response.json();
      accountSelect.innerHTML = '';
      for (const account of body.accounts) {
        const option = document.createElement('option');
        option.value = account.accountAlias || account.username;
        option.textContent = account.accountAlias || account.storeName || account.username;
        accountSelect.appendChild(option);
      }
      statusBox.textContent = body.accounts.length ? '请选择账号和月份。' : '没有找到启用的百度营销账号。';
    }

    async function startTask() {
      const kind = kindSelect.value;
      const kinds = kind === 'all' ? ['订单', '资金'] : [kind];
      startButton.disabled = true;
      const response = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ accountAlias: accountSelect.value, monthPhrase: monthInput.value, kinds })
      });
      const body = await response.json();
      if (!response.ok) {
        statusBox.textContent = body.error || '任务启动失败';
        startButton.disabled = false;
        return;
      }
      currentTaskId = body.id;
      pollTask();
      pollTimer = window.setInterval(pollTask, 2000);
    }

    async function pollTask() {
      if (!currentTaskId) return;
      const response = await fetch('/api/tasks/' + encodeURIComponent(currentTaskId));
      const body = await response.json();
      if (!response.ok) {
        statusBox.textContent = body.error || '任务读取失败';
        return;
      }
      const task = body.task;
      continueButton.style.display = task.status === 'waiting_manual' ? '' : 'none';
      statusBox.textContent = [
        '任务：' + task.id,
        '状态：' + task.status,
        '当前步骤：' + task.currentStep,
        task.resultPath ? '结果：' + task.resultPath : ''
      ].filter(Boolean).join('\\n');
      if (['success', 'partial_success', 'failed'].includes(task.status)) {
        window.clearInterval(pollTimer);
        startButton.disabled = false;
      }
    }

    async function continueTask() {
      if (!currentTaskId) return;
      await fetch('/api/tasks/' + encodeURIComponent(currentTaskId) + '/continue', { method: 'POST' });
      pollTask();
    }

    startButton.addEventListener('click', startTask);
    continueButton.addEventListener('click', continueTask);
    loadAccounts().catch((error) => { statusBox.textContent = error.message; });
  </script>
</body>
</html>`;
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
