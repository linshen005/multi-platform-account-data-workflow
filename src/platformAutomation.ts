import { chromium, type BrowserContext, type Locator, type Page } from 'playwright';
import { chromiumPasswordManagerDisabledArgs, disableChromiumPasswordManager } from './browserProfile.js';
import type { BaiduMarketingConfig } from './config.js';
import { savePlaywrightDownloadAsPlatformFile } from './downloadSaver.js';
import type { AccountRow, DataKind, DownloadResult, MonthRange, Platform, StoreIdentity } from './types.js';

interface PlatformRunInput {
  account: AccountRow;
  month: MonthRange;
  config: BaiduMarketingConfig;
  kinds: DataKind[];
  manualIntervention: boolean;
  sessionProfileDir: string;
}

interface GenericPlatformConfig {
  platform: Exclude<Platform, '百度营销'>;
  loginUrl: string;
  orderUrl: string;
  fundsUrl: string;
  manualLoginRequired: boolean;
  loginUrlPatterns: RegExp[];
  loginTextMarkers: RegExp[];
  orderExportLabels: RegExp[];
  fundsExportLabels: RegExp[];
  downloadCenterLabels: RegExp[];
}

const PLATFORM_CONFIGS: Record<Exclude<Platform, '百度营销'>, GenericPlatformConfig> = {
  小红书: {
    platform: '小红书',
    loginUrl: 'https://customer.xiaohongshu.com/login?service=https://ark.xiaohongshu.com/app-merchant/order-settle/order?from=ark-login',
    orderUrl: 'https://ark.xiaohongshu.com/app-datacenter/business-order',
    fundsUrl: 'https://ark.xiaohongshu.com/app-merchant/third-settle/account',
    manualLoginRequired: true,
    loginUrlPatterns: [/\/login\b/, /passport\.xiaohongshu\.com/],
    loginTextMarkers: [/小红书商家登录/, /验证码登录/, /密码登录/, /请输入手机号/, /扫码登录/],
    orderExportLabels: [/下载数据/, /导出订单/, /导出明细/, /^导出$/],
    fundsExportLabels: [/导出/, /导出明细/],
    downloadCenterLabels: [/下载中心/, /历史报表/, /下载报表/, /查看导出/],
  },
  抖店: {
    platform: '抖店',
    loginUrl: 'https://fxg.jinritemai.com/ffa/mshop/homepage/index?channel=zhaoshang',
    orderUrl: 'https://fxg.jinritemai.com/ffa/morder/order/list',
    fundsUrl: 'https://fxg.jinritemai.com/ffa/fund-control/account-flow-history',
    manualLoginRequired: true,
    loginUrlPatterns: [/\/login\b/, /sso\.jinritemai\.com/, /passport\.douyin\.com/],
    loginTextMarkers: [/抖店登录/, /扫码登录/, /手机验证码登录/, /账号登录/, /请使用抖音扫码/],
    orderExportLabels: [/导出查询订单/, /导出订单/, /^导出$/],
    fundsExportLabels: [/导出/, /下载报表/],
    downloadCenterLabels: [/历史报表/, /下载报表/, /导出记录/],
  },
  视频号助手: {
    platform: '视频号助手',
    loginUrl: 'https://store.weixin.qq.com/shop?fromScene=6',
    orderUrl: 'https://store.weixin.qq.com/shop/order/list',
    fundsUrl: 'https://store.weixin.qq.com/shop/funds/moneyManage',
    manualLoginRequired: true,
    loginUrlPatterns: [/\/login\b/, /channels\.weixin\.qq\.com\/login/],
    loginTextMarkers: [/扫码进入我的小店/, /请使用微信扫码登录/, /微信扫码登录/],
    orderExportLabels: [/批量导出/, /导出订单/, /^导出$/],
    fundsExportLabels: [/导出资金流水/, /导出/, /下载/],
    downloadCenterLabels: [/下载中心/, /历史报表/, /导出记录/],
  },
};

export function platformAutomationConfigFor(platform: Exclude<Platform, '百度营销'>): GenericPlatformConfig {
  return PLATFORM_CONFIGS[platform];
}

export async function runGenericPlatformDownload(input: PlatformRunInput): Promise<DownloadResult[]> {
  const platformConfig = platformAutomationConfigFor(input.account.platform as Exclude<Platform, '百度营销'>);
  let context: BrowserContext | undefined;

  try {
    await disableChromiumPasswordManager(input.sessionProfileDir);
    context = await chromium.launchPersistentContext(input.sessionProfileDir, {
      headless: input.config.headless,
      acceptDownloads: true,
      args: chromiumPasswordManagerDisabledArgs(),
    });
    context.setDefaultTimeout(60000);
    context.setDefaultNavigationTimeout(60000);
    const page = context.pages()[0] ?? await context.newPage();

    await ensurePlatformLoggedIn(page, platformConfig, input);
    const store = await extractGenericStoreIdentity(page, input.account);

    const results: DownloadResult[] = [];
    for (const kind of input.kinds) {
      results.push(await downloadGenericDataKind(page, platformConfig, input, store, kind));
    }
    return results;
  } catch (error) {
    const message = formatError(error);
    return input.kinds.map((kind) => ({
      kind,
      ok: false,
      error: `登录或页面下载失败：${message}`,
    }));
  } finally {
    await context?.close();
  }
}

async function ensurePlatformLoggedIn(page: Page, platformConfig: GenericPlatformConfig, input: PlatformRunInput): Promise<void> {
  console.log(`打开${platformConfig.platform}后台`);
  await page.goto(platformConfig.loginUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => undefined);

  if (!await looksLikeLoginPage(page, platformConfig)) {
    console.log('已复用本地登录态');
    return;
  }

  if (!platformConfig.manualLoginRequired && input.account.password) {
    await tryFillAccountPasswordLogin(page, input.account).catch(() => undefined);
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => undefined);
    if (!await looksLikeLoginPage(page, platformConfig)) return;
  }

  if (!input.manualIntervention) {
    throw new Error(`${platformConfig.platform}需要登录或扫码，请加 --manual 后人工处理`);
  }

  console.log(`${platformConfig.platform}需要人工登录/扫码，请在打开的浏览器中处理。程序会等待最多 10 分钟。`);
  await page
    .waitForFunction(
      ({ loginUrlPatterns, loginTextMarkers }) => {
        const text = document.body.innerText;
        const href = window.location.href;
        return !loginUrlPatterns.some((pattern) => new RegExp(pattern).test(href)) &&
          !loginTextMarkers.some((pattern) => new RegExp(pattern).test(text));
      },
      {
        loginUrlPatterns: platformConfig.loginUrlPatterns.map((pattern) => pattern.source),
        loginTextMarkers: platformConfig.loginTextMarkers.map((pattern) => pattern.source),
      },
      { timeout: 10 * 60 * 1000 },
    )
    .catch(() => undefined);

  if (await looksLikeLoginPage(page, platformConfig)) {
    throw new Error(`${platformConfig.platform}人工登录等待超时`);
  }
}

async function looksLikeLoginPage(page: Page, platformConfig: GenericPlatformConfig): Promise<boolean> {
  const pageText = await page.locator('body').innerText({ timeout: 10000 }).catch(() => '');
  return looksLikePlatformLoginSignal(page.url(), pageText, platformConfig);
}

export function looksLikePlatformLoginSignal(url: string, pageText: string, platformConfig: GenericPlatformConfig): boolean {
  return platformConfig.loginUrlPatterns.some((pattern) => pattern.test(url)) ||
    platformConfig.loginTextMarkers.some((pattern) => pattern.test(pageText));
}

async function tryFillAccountPasswordLogin(page: Page, account: AccountRow): Promise<void> {
  const password = page.locator('input[type="password"]:visible').first();
  if (!await password.isVisible().catch(() => false)) return;
  const inputs = page.locator('input:visible');
  let username: Locator | undefined;
  for (let index = 0; index < await inputs.count(); index += 1) {
    const candidate = inputs.nth(index);
    if (await candidate.evaluate((el) => (el as HTMLInputElement).type === 'password').catch(() => false)) continue;
    username = candidate;
    break;
  }
  if (!username) return;
  await fillInput(username, account.username);
  await fillInput(password, account.password);
  await page.locator('input[type="checkbox"]').first().check({ force: true }).catch(() => undefined);
  await page.getByRole('button', { name: /登录|进入/ }).first().click({ timeout: 5000 }).catch(() => undefined);
}

async function downloadGenericDataKind(
  page: Page,
  platformConfig: GenericPlatformConfig,
  input: PlatformRunInput,
  store: StoreIdentity,
  kind: DataKind,
): Promise<DownloadResult> {
  try {
    const targetUrl = kind === '订单' ? platformConfig.orderUrl : platformConfig.fundsUrl;
    console.log(`进入${platformConfig.platform}${kind}页`);
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => undefined);
    await ensureMonthRange(page, input.month, input.manualIntervention);
    await clickSearchIfPresent(page);

    console.log(`导出${platformConfig.platform}${kind}数据`);
    const download = await triggerGenericExport(page, platformConfig, kind, input.manualIntervention);
    const finalPath = await savePlaywrightDownloadAsPlatformFile({
      download,
      rootDir: input.config.downloadRootDir,
      platform: platformConfig.platform,
      monthLabel: input.month.label,
      store,
      kind,
    });
    return { kind, ok: true, finalPath };
  } catch (error) {
    return { kind, ok: false, error: formatError(error) };
  }
}

async function ensureMonthRange(page: Page, month: MonthRange, manualIntervention: boolean): Promise<void> {
  await clickFirstVisible(page, [/自定义/, /下单时间/, /支付时间/, /动账时间/, /时间/]).catch(() => undefined);
  await fillVisibleDateInputs(page, month).catch(() => undefined);

  if (await pageShowsMonthRange(page, month)) return;
  if (!manualIntervention) {
    throw new Error(`页面未显示目标月份 ${month.startText.slice(0, 10)} ~ ${month.endText.slice(0, 10)}`);
  }

  console.log(`请在浏览器中把日期设置为 ${month.startText} 到 ${month.endText}，程序会等待页面显示目标日期。`);
  await page
    .waitForFunction(
      ([startDate, endDate]) => document.body.innerText.includes(startDate) && document.body.innerText.includes(endDate),
      [month.startText.slice(0, 10), month.endText.slice(0, 10)],
      { timeout: 10 * 60 * 1000 },
    )
    .catch(() => undefined);
}

async function fillVisibleDateInputs(page: Page, month: MonthRange): Promise<void> {
  const inputs = page.locator('input:visible');
  const candidates: Locator[] = [];
  for (let index = 0; index < await inputs.count(); index += 1) {
    const input = inputs.nth(index);
    const value = await input.inputValue().catch(() => '');
    const placeholder = await input.getAttribute('placeholder').catch(() => '');
    if (/\d{4}-\d{2}-\d{2}|时间|日期|开始|结束|请选择/.test(`${value} ${placeholder}`)) {
      candidates.push(input);
    }
  }

  if (candidates.length >= 2) {
    await fillInput(candidates[0], month.startText.slice(0, 10));
    await fillInput(candidates[1], month.endText.slice(0, 10));
    await page.keyboard.press('Enter').catch(() => undefined);
  }
}

async function pageShowsMonthRange(page: Page, month: MonthRange): Promise<boolean> {
  const textParts = [await page.locator('body').innerText({ timeout: 10000 }).catch(() => '')];
  const inputs = page.locator('input');
  for (let index = 0; index < await inputs.count(); index += 1) {
    const value = await inputs.nth(index).inputValue().catch(() => '');
    if (value) textParts.push(value);
  }
  const text = textParts.join('\n');
  return text.includes(month.startText.slice(0, 10)) && text.includes(month.endText.slice(0, 10));
}

async function clickSearchIfPresent(page: Page): Promise<void> {
  await clickFirstVisible(page, [/^查询$/, /搜索/, /筛选/]).catch(() => undefined);
  await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => undefined);
}

async function triggerGenericExport(
  page: Page,
  platformConfig: GenericPlatformConfig,
  kind: DataKind,
  manualIntervention: boolean,
) {
  const labels = kind === '订单' ? platformConfig.orderExportLabels : platformConfig.fundsExportLabels;
  const downloadPromise = page.waitForEvent('download', { timeout: 15000 }).catch(() => undefined);

  await clickFirstVisible(page, labels);
  await page.waitForTimeout(1000);
  await clickFirstVisible(page, [/^导出$/, /^确定$/, /^确认$/, /下载报表/]).catch(() => undefined);
  await handleQrConfirmationIfPresent(page, manualIntervention);

  const immediateDownload = await downloadPromise;
  if (immediateDownload) return immediateDownload;

  await openGenericDownloadCenter(page, platformConfig);
  const centerDownload = page.waitForEvent('download', { timeout: 10 * 60 * 1000 });
  await clickFirstEnabledDownload(page);
  return await centerDownload;
}

async function openGenericDownloadCenter(page: Page, platformConfig: GenericPlatformConfig): Promise<void> {
  if (await clickFirstVisible(page, platformConfig.downloadCenterLabels).then(() => true).catch(() => false)) {
    await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => undefined);
    return;
  }

  for (const url of [page.url(), platformConfig.orderUrl, platformConfig.fundsUrl]) {
    if (/export|download|report|history/.test(url)) return;
  }
}

async function clickFirstEnabledDownload(page: Page): Promise<void> {
  const deadline = Date.now() + 10 * 60 * 1000;
  const locator = page.locator('button, a, [role="button"]').filter({ hasText: /下载|下载报表/ });
  while (Date.now() < deadline) {
    for (let index = 0; index < await locator.count(); index += 1) {
      const candidate = locator.nth(index);
      if (!await candidate.isVisible().catch(() => false)) continue;
      const disabled = await candidate.getAttribute('disabled').catch(() => undefined);
      const ariaDisabled = await candidate.getAttribute('aria-disabled').catch(() => undefined);
      const className = await candidate.getAttribute('class').catch(() => '');
      if (disabled === null && ariaDisabled !== 'true' && !/disabled/.test(className || '')) {
        await candidate.click({ force: true });
        return;
      }
    }
    await page.waitForTimeout(2000);
  }
  throw new Error('下载中心 10 分钟内没有可点击的下载按钮');
}

async function handleQrConfirmationIfPresent(page: Page, manualIntervention: boolean): Promise<void> {
  const hasQr = await page.getByText(/扫码验证|扫码确认|二维码/, { exact: false }).first().isVisible().catch(() => false);
  if (!hasQr) return;
  if (!manualIntervention) throw new Error('平台要求扫码确认，请加 --manual 后处理');

  console.log('平台要求扫码确认，请在浏览器中扫码。程序会等待弹窗消失。');
  await page
    .waitForFunction(() => !/扫码验证|扫码确认|二维码/.test(document.body.innerText), undefined, { timeout: 10 * 60 * 1000 })
    .catch(() => undefined);
}

async function clickFirstVisible(page: Page, labels: RegExp[]): Promise<void> {
  for (const label of labels) {
    const locator = page.locator('button, a, span, div, [role="button"]').filter({ hasText: label });
    for (let index = 0; index < await locator.count(); index += 1) {
      const candidate = locator.nth(index);
      if (await candidate.isVisible().catch(() => false)) {
        await candidate.click({ force: true });
        return;
      }
    }
  }
  throw new Error(`没有找到按钮：${labels.map((label) => label.source).join(' / ')}`);
}

async function fillInput(input: Locator, value: string): Promise<void> {
  await input.click({ force: true });
  await input.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
  await input.type(value, { delay: 20 });
}

async function extractGenericStoreIdentity(page: Page, account: AccountRow): Promise<StoreIdentity> {
  const bodyText = await page.locator('body').innerText({ timeout: 10000 }).catch(() => '');
  const storeName = bodyText.match(/店铺名称\s*[:：]?\s*([^\n\r]+)/)?.[1]?.trim();
  const storeId = bodyText.match(/店铺ID\s*[:：]?\s*([^\n\r]+)/)?.[1]?.trim();
  return {
    storeId: storeId || account.username,
    storeName: storeName || account.username,
  };
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
