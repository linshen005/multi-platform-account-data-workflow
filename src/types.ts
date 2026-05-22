export const SUPPORTED_PLATFORMS = ['百度营销', '小红书', '抖店', '视频号助手'] as const;

export type Platform = typeof SUPPORTED_PLATFORMS[number];

export interface AccountRow {
  platform: Platform;
  username: string;
  password: string;
  accountAlias?: string;
  storeName?: string;
  ownerName?: string;
  enabled: boolean;
  note: string;
}

export interface MonthRange {
  label: string;
  start: Date;
  end: Date;
  startText: string;
  endText: string;
}

export interface StoreIdentity {
  storeId: string;
  storeName: string;
}

export type DataKind = '订单' | '资金';

export type DownloadResult =
  | { kind: DataKind; ok: true; finalPath: string }
  | { kind: DataKind; ok: false; error: string };
