import type { AccountRow, Platform } from './types.js';

export interface PlatformBatchTask {
  platform: Platform;
  account: AccountRow;
}

export interface PlatformBatchResult<TTask extends PlatformBatchTask, TValue> {
  task: TTask;
  ok: boolean;
  value?: TValue;
  error?: string;
}

export async function runPlatformLimitedBatch<TTask extends PlatformBatchTask, TValue>(
  tasks: TTask[],
  worker: (task: TTask) => Promise<TValue>,
): Promise<Array<PlatformBatchResult<TTask, TValue>>> {
  const groups = groupByPlatform(tasks);
  const groupedResults = await Promise.all(
    [...groups.values()].map((group) => runSequentially(group, worker)),
  );

  return groupedResults.flat();
}

function groupByPlatform<TTask extends PlatformBatchTask>(tasks: TTask[]): Map<Platform, TTask[]> {
  const groups = new Map<Platform, TTask[]>();
  for (const task of tasks) {
    const group = groups.get(task.platform) ?? [];
    group.push(task);
    groups.set(task.platform, group);
  }
  return groups;
}

async function runSequentially<TTask extends PlatformBatchTask, TValue>(
  tasks: TTask[],
  worker: (task: TTask) => Promise<TValue>,
): Promise<Array<PlatformBatchResult<TTask, TValue>>> {
  const results: Array<PlatformBatchResult<TTask, TValue>> = [];
  for (const task of tasks) {
    try {
      results.push({ task, ok: true, value: await worker(task) });
    } catch (error) {
      results.push({ task, ok: false, error: formatError(error) });
    }
  }
  return results;
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
