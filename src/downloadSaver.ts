import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { Download } from 'playwright';
import XLSX from 'xlsx';
import { buildFinalDownloadPath } from './pathBuilder.js';
import type { DataKind, Platform, StoreIdentity } from './types.js';

const execFileAsync = promisify(execFile);

interface SavePlatformDownloadInput {
  download: Download;
  rootDir: string;
  platform: Platform;
  monthLabel: string;
  store: StoreIdentity;
  kind: DataKind;
}

interface SaveSourceFileInput {
  sourcePath: string;
  suggestedFilename: string;
  rootDir: string;
  platform: Platform;
  monthLabel: string;
  store: StoreIdentity;
  kind: DataKind;
}

export async function savePlaywrightDownloadAsPlatformFile(input: SavePlatformDownloadInput): Promise<string> {
  const tempDirectory = path.join(input.rootDir, '.tmp');
  await fs.mkdir(tempDirectory, { recursive: true });
  const tempPath = buildTemporaryDownloadPath(tempDirectory, path.extname(input.download.suggestedFilename()));

  try {
    await input.download.saveAs(tempPath);
    return await saveSourceFileAsPlatformDownload({
      ...input,
      sourcePath: tempPath,
      suggestedFilename: input.download.suggestedFilename(),
    });
  } finally {
    await fs.rm(tempPath, { force: true }).catch(() => undefined);
  }
}

export async function saveSourceFileAsPlatformDownload(input: SaveSourceFileInput): Promise<string> {
  await verifyNonEmptyFile(input.sourcePath);

  const sourcePath = await extractReadableFileIfZip(input.sourcePath);
  const finalPath = buildFinalDownloadPath({
    rootDir: input.rootDir,
    platform: input.platform,
    monthLabel: input.monthLabel,
    store: input.store,
    kind: input.kind,
    extension: '.xlsx',
  });

  await fs.mkdir(path.dirname(finalPath), { recursive: true });
  await fs.rm(finalPath, { force: true });
  try {
    await convertDownloadedFileToXlsx(sourcePath, finalPath);
    return finalPath;
  } catch (error) {
    if (isPasswordProtectedSpreadsheetError(error)) {
      throw new Error(`平台导出的${input.kind}文件是加密 Excel，无法转成普通 xlsx：${formatError(error)}`);
    }
    throw error;
  }
}

export async function convertDownloadedFileToXlsx(sourcePath: string, outputPath: string): Promise<void> {
  const buffer = await fs.readFile(sourcePath);
  const workbook = readDownloadedWorkbook(buffer);
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  XLSX.writeFile(workbook, outputPath, { bookType: 'xlsx' });
  await verifyNonEmptyFile(outputPath);
}

async function extractReadableFileIfZip(sourcePath: string): Promise<string> {
  const buffer = await fs.readFile(sourcePath);
  if (!isZipBuffer(buffer) || isXlsxBuffer(buffer)) return sourcePath;

  const { stdout } = await execFileAsync('/usr/bin/unzip', ['-Z1', sourcePath]);
  const entry = stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => /\.(csv|xls|xlsx)$/i.test(line) && !line.startsWith('__MACOSX/'));
  if (!entry) {
    throw new Error('压缩包里没有找到 csv/xls/xlsx 表格文件');
  }

  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'platform-download-unzip-'));
  await execFileAsync('/usr/bin/unzip', ['-qq', sourcePath, entry, '-d', tempDirectory]);
  return path.join(tempDirectory, entry);
}

function readDownloadedWorkbook(buffer: Buffer): XLSX.WorkBook {
  if (isLegacyExcelBuffer(buffer) || isXlsxBuffer(buffer)) {
    return XLSX.read(buffer, { type: 'buffer' });
  }

  return XLSX.read(decodeTextDownload(buffer), { type: 'string' });
}

function buildTemporaryDownloadPath(directory: string, suggestedExtension: string): string {
  const extension = /^[.][A-Za-z0-9]+$/.test(suggestedExtension) ? suggestedExtension : '.download';
  const uniquePart = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return path.join(directory, `download-${uniquePart}${extension}`);
}

async function verifyNonEmptyFile(filePath: string): Promise<void> {
  const stats = await fs.stat(filePath);
  if (stats.size <= 0) {
    throw new Error(`下载文件大小为 0：${filePath}`);
  }
}

function isLegacyExcelBuffer(buffer: Buffer): boolean {
  return buffer.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]));
}

function isXlsxBuffer(buffer: Buffer): boolean {
  return buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
}

function isZipBuffer(buffer: Buffer): boolean {
  return buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
}

function decodeTextDownload(buffer: Buffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('gb18030').decode(buffer);
  }
}

function isPasswordProtectedSpreadsheetError(error: unknown): boolean {
  return /password-protected/i.test(formatError(error));
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
