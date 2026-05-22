import path from 'node:path';

export interface BaiduMarketingConfig {
  loginUrl: string;
  orderPath: string;
  fundsPath: string;
  accountTemplatePath: string;
  ownerMappingPath: string;
  downloadRootDir: string;
  sessionRootDir: string;
  sessionFailureStatePath: string;
  wecomWebhookUrl: string;
  headless: boolean;
  marketingEntranceTimeoutMs: number;
  confirmBeforeRun: boolean;
}

export const config: BaiduMarketingConfig = {
  loginUrl: 'https://kaidian.baidu.com/mallshop/merchantLogin?fromMerchant=8',
  orderPath: 'https://kaidian.baidu.com/mallplat/mallorder/order/orderStatistics',
  fundsPath: 'https://kaidian.baidu.com/mallplat/mallorder/asset/assetCenter',
  accountTemplatePath: path.resolve('账号模板.xlsx'),
  ownerMappingPath: path.resolve('通知映射.xlsx'),
  downloadRootDir: path.resolve('Download'),
  sessionRootDir: path.resolve('sessions'),
  sessionFailureStatePath: path.resolve('session-failures.json'),
  wecomWebhookUrl: process.env.WECOM_WEBHOOK_URL || '',
  headless: true,
  marketingEntranceTimeoutMs: 60000,
  confirmBeforeRun: true,
};

export function validateConfig(value: BaiduMarketingConfig = config): void {
  const missing: string[] = [];
  if (!value.loginUrl) missing.push('loginUrl');
  if (!value.orderPath) missing.push('orderPath');
  if (!value.fundsPath) missing.push('fundsPath');

  if (missing.length > 0) {
    throw new Error(
      `百度营销网址配置未填写：${missing.join('、')}。请先在 src/config.ts 中填写登录网址、订单页路径、资金页路径。`,
    );
  }
}
