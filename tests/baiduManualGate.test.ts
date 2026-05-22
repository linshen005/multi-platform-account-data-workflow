import { describe, expect, it } from 'vitest';
import { formatStepMessage, shouldWaitForManualContinue } from '../src/baiduMarketingAutomation.js';

describe('baidu automation web hooks', () => {
  it('formats progress step messages with data kind when present', () => {
    expect(formatStepMessage('进入页面', '订单')).toBe('订单：进入页面');
    expect(formatStepMessage('打开登录页')).toBe('打开登录页');
  });

  it('uses web manual gate when provided', () => {
    expect(shouldWaitForManualContinue({ manualIntervention: true, hasManualGate: true })).toBe(true);
    expect(shouldWaitForManualContinue({ manualIntervention: true, hasManualGate: false })).toBe(false);
    expect(shouldWaitForManualContinue({ manualIntervention: false, hasManualGate: true })).toBe(false);
  });
});
