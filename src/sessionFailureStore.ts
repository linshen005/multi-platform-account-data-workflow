import fs from 'node:fs/promises';
import path from 'node:path';

export interface SessionFailureRecord {
  consecutiveFailures: number;
  lastFailureDay: string;
  lastNotifiedDay?: string;
}

export type SessionFailureState = Record<string, SessionFailureRecord>;

export async function loadSessionFailureState(filePath: string): Promise<SessionFailureState> {
  try {
    return JSON.parse(await fs.readFile(filePath, 'utf8')) as SessionFailureState;
  } catch (error) {
    if (isMissingFileError(error)) return {};
    throw error;
  }
}

export async function recordSessionFailure(filePath: string, key: string, today: string): Promise<SessionFailureRecord> {
  const state = await loadSessionFailureState(filePath);
  const previous = state[key];
  const next: SessionFailureRecord = {
    consecutiveFailures: (previous?.consecutiveFailures ?? 0) + 1,
    lastFailureDay: today,
    lastNotifiedDay: previous?.lastNotifiedDay,
  };

  state[key] = next;
  await saveSessionFailureState(filePath, state);
  return next;
}

export async function resetSessionFailure(filePath: string, key: string): Promise<void> {
  const state = await loadSessionFailureState(filePath);
  delete state[key];
  await saveSessionFailureState(filePath, state);
}

export async function markSessionFailureNotified(filePath: string, key: string, today: string): Promise<void> {
  const state = await loadSessionFailureState(filePath);
  const current = state[key];
  if (!current) return;

  state[key] = { ...current, lastNotifiedDay: today };
  await saveSessionFailureState(filePath, state);
}

async function saveSessionFailureState(filePath: string, state: SessionFailureState): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(state, null, 2), 'utf8');
}

function isMissingFileError(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}
