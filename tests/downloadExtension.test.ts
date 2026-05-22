import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import { convertDownloadedFileToXlsx } from '../src/downloadSaver.js';

describe('convertDownloadedFileToXlsx', () => {
  it('converts legacy Excel binary downloads into xlsx workbooks', async () => {
    const sourcePath = await writeTempFile(buildWorkbookBuffer('xls'), '.csv');
    const outputPath = await tempOutputPath();

    await convertDownloadedFileToXlsx(sourcePath, outputPath);

    await expectXlsxWorkbook(outputPath);
  });

  it('converts csv text downloads into xlsx workbooks', async () => {
    const sourcePath = await writeTempFile(Buffer.from('订单编号,金额\r\nA001,12.5\r\n'), '.csv');
    const outputPath = await tempOutputPath();

    await convertDownloadedFileToXlsx(sourcePath, outputPath);

    await expectXlsxWorkbook(outputPath);
  });
});

function buildWorkbookBuffer(bookType: 'xls' | 'xlsx'): Buffer {
  const workbook = XLSX.utils.book_new();
  const worksheet = XLSX.utils.aoa_to_sheet([
    ['订单编号', '金额'],
    ['A001', 12.5],
  ]);
  XLSX.utils.book_append_sheet(workbook, worksheet, '数据');
  return XLSX.write(workbook, { bookType, type: 'buffer' });
}

async function writeTempFile(content: Buffer, extension: string): Promise<string> {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'baidu-download-extension-'));
  const filePath = path.join(directory, `download${extension}`);
  await fs.writeFile(filePath, content);
  return filePath;
}

async function tempOutputPath(): Promise<string> {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'baidu-download-output-'));
  return path.join(directory, 'output.xlsx');
}

async function expectXlsxWorkbook(filePath: string): Promise<void> {
  const header = await readHeader(filePath, 4);
  expect([...header]).toEqual([0x50, 0x4b, 0x03, 0x04]);

  const workbook = XLSX.readFile(filePath);
  const worksheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, { header: 1 });
  expect(rows[0]).toEqual(['订单编号', '金额']);
  expect(rows[1]).toEqual(['A001', 12.5]);
}

async function readHeader(filePath: string, byteCount: number): Promise<Buffer> {
  const handle = await fs.open(filePath, 'r');
  try {
    const buffer = Buffer.alloc(byteCount);
    const result = await handle.read(buffer, 0, byteCount, 0);
    return buffer.subarray(0, result.bytesRead);
  } finally {
    await handle.close();
  }
}
