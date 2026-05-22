import path from 'node:path';
import type { DataKind, Platform, StoreIdentity } from './types.js';

const MAX_NAME_LENGTH = 120;
const UNSAFE_FILENAME_CHARS = /[<>:"/\\|?*\u0000-\u001F]/g;
const MONTH_LABEL_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const EXTENSION_PATTERN = /^(\.[A-Za-z0-9]+)?$/;

export interface BuildFinalDownloadPathInput {
  rootDir: string;
  platform?: Platform;
  monthLabel: string;
  store: StoreIdentity;
  kind: DataKind;
  extension: string;
}

export function sanitizeName(value: string): string {
  return value
    .trim()
    .replace(UNSAFE_FILENAME_CHARS, '_')
    .replace(/\s+/g, ' ')
    .slice(0, MAX_NAME_LENGTH);
}

export function buildStoreFolderName(store: StoreIdentity): string {
  return `${sanitizeName(store.storeId)}_${sanitizeName(store.storeName)}`;
}

export function buildFinalDownloadPath(input: BuildFinalDownloadPathInput): string {
  validateMonthLabel(input.monthLabel);
  validateExtension(input.extension);

  const storeFolder = buildStoreFolderName(input.store);

  return path.join(
    input.rootDir,
    input.platform ?? '百度营销',
    input.monthLabel,
    storeFolder,
    `${storeFolder}_${input.kind}_${input.monthLabel}${input.extension}`,
  );
}

function validateMonthLabel(monthLabel: string): void {
  if (!MONTH_LABEL_PATTERN.test(monthLabel)) {
    throw new Error('Invalid monthLabel: expected YYYY-MM');
  }
}

function validateExtension(extension: string): void {
  if (!EXTENSION_PATTERN.test(extension)) {
    throw new Error('Invalid extension: expected empty string or a single dot followed by letters or numbers');
  }
}
