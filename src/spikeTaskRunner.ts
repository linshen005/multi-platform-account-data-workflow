import fs from 'node:fs/promises';
import path from 'node:path';
import { runBaiduMarketingDownload, type BaiduMarketingRunInput } from './baiduMarketingAutomation.js';
import type { BaiduMarketingConfig } from './config.js';
import { parseMonthExpression } from './monthParser.js';
import type { AccountRow, DataKind, DownloadResult, Platform } from './types.js';

export type SpikeTaskStatus = 'queued' | 'running' | 'waiting_manual' | 'success' | 'partial_success' | 'failed';

export interface SpikeTaskStep {
  message: string;
  startedAt: string;
  endedAt: string;
}

export interface SpikeTaskRecord {
  id: string;
  status: SpikeTaskStatus;
  platform: Platform;
  account: AccountRow;
  monthLabel: string;
  kinds: DataKind[];
  currentStep: string;
  steps: SpikeTaskStep[];
  results: DownloadResult[];
  error?: string;
  resultPath?: string;
  debugDir: string;
}

interface StartBaiduTaskInput {
  account: AccountRow;
  monthPhrase: string;
  kinds: DataKind[];
  manualIntervention: boolean;
}

type BaiduAutomation = (input: BaiduMarketingRunInput) => Promise<DownloadResult[]>;

interface SpikeTaskRunnerOptions {
  config: BaiduMarketingConfig;
  runsRootDir?: string;
  debugRootDir?: string;
  automation?: BaiduAutomation;
  now?: () => Date;
  randomSuffix?: () => string;
}

export class SpikeTaskRunner {
  private readonly tasks = new Map<string, SpikeTaskRecord>();
  private readonly completions = new Map<string, Promise<SpikeTaskRecord>>();
  private readonly manualContinuations = new Map<string, () => void>();
  private readonly config: BaiduMarketingConfig;
  private readonly runsRootDir: string;
  private readonly debugRootDir: string;
  private readonly automation: BaiduAutomation;
  private readonly now: () => Date;
  private readonly randomSuffix: () => string;

  constructor(options: SpikeTaskRunnerOptions) {
    this.config = options.config;
    this.runsRootDir = options.runsRootDir ?? path.resolve('runs');
    this.debugRootDir = options.debugRootDir ?? path.resolve('debug/tasks');
    this.automation = options.automation ?? runBaiduMarketingDownload;
    this.now = options.now ?? (() => new Date());
    this.randomSuffix = options.randomSuffix ?? randomSuffix;
  }

  startBaiduTask(input: StartBaiduTaskInput): SpikeTaskRecord {
    const month = parseMonthExpression(input.monthPhrase, this.now());
    const id = createTaskId(this.now(), this.randomSuffix);
    const debugDir = path.join(this.debugRootDir, id);
    const resultPath = path.join(this.runsRootDir, id, 'result.json');
    const task: SpikeTaskRecord = {
      id,
      status: 'running',
      platform: '百度营销',
      account: input.account,
      monthLabel: month.label,
      kinds: input.kinds,
      currentStep: '任务已启动',
      steps: [],
      results: [],
      resultPath,
      debugDir,
    };

    this.tasks.set(id, task);
    this.recordStep(task, '任务已启动');
    const completion = Promise.resolve().then(() => this.runTask(task, input, month)).then(() => task);
    this.completions.set(id, completion);
    return task;
  }

  getTask(id: string): SpikeTaskRecord | undefined {
    return this.tasks.get(id);
  }

  async waitForTask(id: string): Promise<SpikeTaskRecord> {
    const completion = this.completions.get(id);
    if (!completion) throw new Error(`任务不存在：${id}`);
    return completion;
  }

  continueTask(id: string): boolean {
    const resume = this.manualContinuations.get(id);
    if (!resume) return false;

    this.manualContinuations.delete(id);
    const task = this.tasks.get(id);
    if (task) {
      task.status = 'running';
      this.recordStep(task, '人工处理完成，继续执行');
    }
    resume();
    return true;
  }

  private async runTask(task: SpikeTaskRecord, input: StartBaiduTaskInput, month: ReturnType<typeof parseMonthExpression>): Promise<void> {
    try {
      const results = await this.automation({
        account: input.account,
        month,
        config: { ...this.config, headless: input.manualIntervention ? false : this.config.headless },
        kinds: input.kinds,
        manualIntervention: input.manualIntervention,
        debugDir: task.debugDir,
        onStep: (message) => this.recordStep(task, message),
        waitForManualContinue: (reason) => this.waitForManualContinue(task, reason),
      });

      task.results = results;
      task.status = statusFromResults(results);
      task.currentStep = task.status === 'success' ? '任务完成' : '任务部分或全部失败';
      this.closeOpenStep(task);
    } catch (error) {
      task.status = 'failed';
      task.error = formatError(error);
      task.currentStep = task.error;
      this.closeOpenStep(task);
    } finally {
      await this.writeResult(task);
    }
  }

  private waitForManualContinue(task: SpikeTaskRecord, reason: string): Promise<void> {
    task.status = 'waiting_manual';
    task.currentStep = reason;
    this.recordStep(task, reason);

    return new Promise((resolve) => {
      this.manualContinuations.set(task.id, resolve);
    });
  }

  private recordStep(task: SpikeTaskRecord, message: string): void {
    this.closeOpenStep(task);
    const now = this.now().toISOString();
    task.currentStep = message;
    task.steps.push({ message, startedAt: now, endedAt: '' });
  }

  private closeOpenStep(task: SpikeTaskRecord): void {
    const lastStep = task.steps.at(-1);
    if (lastStep && !lastStep.endedAt) {
      lastStep.endedAt = this.now().toISOString();
    }
  }

  private async writeResult(task: SpikeTaskRecord): Promise<void> {
    if (!task.resultPath) return;
    await fs.mkdir(path.dirname(task.resultPath), { recursive: true });
    await fs.writeFile(task.resultPath, `${JSON.stringify(toResultJson(task), null, 2)}\n`);
  }
}

export function createTaskId(date = new Date(), suffix = randomSuffix): string {
  return `${formatDateForTaskId(date)}-${suffix()}`;
}

function formatDateForTaskId(date: Date): string {
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${value('year')}${value('month')}${value('day')}-${value('hour')}${value('minute')}${value('second')}`;
}

function randomSuffix(): string {
  return Math.random().toString(36).slice(2, 6);
}

function statusFromResults(results: DownloadResult[]): SpikeTaskStatus {
  if (results.length > 0 && results.every((result) => result.ok)) return 'success';
  if (results.some((result) => result.ok)) return 'partial_success';
  return 'failed';
}

function toResultJson(task: SpikeTaskRecord): Omit<SpikeTaskRecord, 'account'> & { account: Omit<AccountRow, 'password'> } {
  const { password, ...account } = task.account;
  void password;
  return { ...task, account };
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
