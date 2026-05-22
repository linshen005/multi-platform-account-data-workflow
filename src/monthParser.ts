import type { MonthRange } from './types.js';

const CHINESE_MONTHS = new Map<string, number>([
  ['一', 1],
  ['二', 2],
  ['三', 3],
  ['四', 4],
  ['五', 5],
  ['六', 6],
  ['七', 7],
  ['八', 8],
  ['九', 9],
  ['十', 10],
  ['十一', 11],
  ['十二', 12],
]);

export function parseMonthExpression(input: string, baseDate = new Date()): MonthRange {
  const parsed = parseYearAndMonth(input, baseDate);

  if (!parsed) {
    throw new Error('没有识别到月份');
  }

  const { year, month } = parsed;
  const start = new Date(year, month - 1, 1, 0, 0, 0);
  const end = new Date(year, month, 0, 23, 59, 59);
  const label = `${year}-${pad2(month)}`;

  return {
    label,
    start,
    end,
    startText: `${label}-01 00:00:00`,
    endText: `${label}-${pad2(end.getDate())} 23:59:59`,
  };
}

function parseYearAndMonth(input: string, baseDate: Date): { year: number; month: number } | null {
  const numericMonth = String.raw`(?<!\d)(0?[1-9]|1[0-2])(?!\d)`;
  const month = String.raw`(?:${numericMonth}|一|二|三|四|五|六|七|八|九|十|十一|十二)`;

  const numericYearMonth = input.match(new RegExp(String.raw`(?<!\d)(\d{4})-(${numericMonth})(?!\d)`));
  if (numericYearMonth) {
    return {
      year: Number(numericYearMonth[1]),
      month: Number(numericYearMonth[2]),
    };
  }

  const chineseYearMonth = input.match(new RegExp(String.raw`(\d{4})年(${month})月份?`));
  if (chineseYearMonth) {
    return {
      year: Number(chineseYearMonth[1]),
      month: parseMonth(chineseYearMonth[2]),
    };
  }

  const previousYearMonth = input.match(new RegExp(String.raw`去年(${month})月份?`));
  if (previousYearMonth) {
    return {
      year: baseDate.getFullYear() - 1,
      month: parseMonth(previousYearMonth[1]),
    };
  }

  const monthOnly = input.match(new RegExp(String.raw`(${month})月份?`));
  if (monthOnly) {
    return {
      year: baseDate.getFullYear(),
      month: parseMonth(monthOnly[1]),
    };
  }

  return null;
}

function parseMonth(value: string): number {
  return CHINESE_MONTHS.get(value) ?? Number(value);
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}
