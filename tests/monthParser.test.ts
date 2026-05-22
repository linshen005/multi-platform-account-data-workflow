import { describe, expect, it } from 'vitest';
import { parseMonthExpression } from '../src/monthParser.js';

const baseDate = new Date('2026-05-20T12:00:00+08:00');

describe('parseMonthExpression', () => {
  it('parses Chinese month without year as current year', () => {
    const result = parseMonthExpression('下载四月份', baseDate);
    expect(result.label).toBe('2026-04');
    expect(result.startText).toBe('2026-04-01 00:00:00');
    expect(result.endText).toBe('2026-04-30 23:59:59');
  });

  it('parses numeric month without year as current year', () => {
    const result = parseMonthExpression('4月', baseDate);
    expect(result.label).toBe('2026-04');
  });

  it('parses Chinese month without 份 as current year', () => {
    const result = parseMonthExpression('四月', baseDate);
    expect(result.label).toBe('2026-04');
  });

  it('parses yyyy-mm format', () => {
    const result = parseMonthExpression('2025-11', baseDate);
    expect(result.startText).toBe('2025-11-01 00:00:00');
    expect(result.endText).toBe('2025-11-30 23:59:59');
  });

  it('parses Chinese year and month', () => {
    const result = parseMonthExpression('我要2025年12月的数据', baseDate);
    expect(result.label).toBe('2025-12');
    expect(result.endText).toBe('2025-12-31 23:59:59');
  });

  it('parses relative previous year', () => {
    const result = parseMonthExpression('去年12月', baseDate);
    expect(result.label).toBe('2025-12');
  });

  it('rejects text without a month', () => {
    expect(() => parseMonthExpression('下载数据', baseDate)).toThrow('没有识别到月份');
  });

  it('rejects over-range numeric month', () => {
    expect(() => parseMonthExpression('13月', baseDate)).toThrow('没有识别到月份');
  });

  it('rejects over-range month with explicit year', () => {
    expect(() => parseMonthExpression('2025年13月', baseDate)).toThrow('没有识别到月份');
  });

  it('rejects month-like text embedded in a longer number', () => {
    expect(() => parseMonthExpression('下载123月', baseDate)).toThrow('没有识别到月份');
  });
});
