import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadSessionFailureState, recordSessionFailure, resetSessionFailure } from '../src/sessionFailureStore.js';

describe('sessionFailureStore', () => {
  it('records consecutive failures per account and resets after success', async () => {
    const filePath = path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'session-failure-')), 'state.json');

    await recordSessionFailure(filePath, '抖店::user-a', '2026-05-21');
    await recordSessionFailure(filePath, '抖店::user-a', '2026-05-21');

    expect(await loadSessionFailureState(filePath)).toEqual({
      '抖店::user-a': {
        consecutiveFailures: 2,
        lastFailureDay: '2026-05-21',
      },
    });

    await resetSessionFailure(filePath, '抖店::user-a');
    expect(await loadSessionFailureState(filePath)).toEqual({});
  });

  it('preserves last notified day when recording more failures', async () => {
    const filePath = path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'session-failure-')), 'state.json');

    await recordSessionFailure(filePath, '视频号助手::user-a', '2026-05-20');
    const state = await loadSessionFailureState(filePath);
    state['视频号助手::user-a'].lastNotifiedDay = '2026-05-20';
    await fs.writeFile(filePath, JSON.stringify(state), 'utf8');

    await recordSessionFailure(filePath, '视频号助手::user-a', '2026-05-21');

    expect(await loadSessionFailureState(filePath)).toEqual({
      '视频号助手::user-a': {
        consecutiveFailures: 2,
        lastFailureDay: '2026-05-21',
        lastNotifiedDay: '2026-05-20',
      },
    });
  });
});
