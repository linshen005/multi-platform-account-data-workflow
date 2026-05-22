import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from 'playwright';
import { chromiumPasswordManagerDisabledArgs, disableChromiumPasswordManager } from './browserProfile.js';
import type { BaiduMarketingConfig } from './config.js';
import { convertDownloadedFileToXlsx, savePlaywrightDownloadAsPlatformFile } from './downloadSaver.js';
import type { AccountRow, DataKind, DownloadResult, MonthRange, StoreIdentity } from './types.js';

interface RunInput {
  account: AccountRow;
  month: MonthRange;
  config: BaiduMarketingConfig;
  kinds?: DataKind[];
  manualIntervention?: boolean;
  sessionProfileDir?: string;
  onStep?: (message: string) => void | Promise<void>;
  waitForManualContinue?: (reason: string) => Promise<void>;
  debugDir?: string;
}

export type BaiduMarketingRunInput = RunInput;

const DATA_KINDS: DataKind[] = ['订单', '资金'];
const DOWNLOAD_READY_TIMEOUT_MS = 6 * 60 * 1000;
const DOWNLOAD_LIST_REFRESH_INTERVAL_MS = 30 * 1000;

export function formatStepMessage(message: string, kind?: DataKind): string {
  return kind ? `${kind}：${message}` : message;
}

export function shouldWaitForManualContinue(input: { manualIntervention?: boolean; hasManualGate: boolean }): boolean {
  return Boolean(input.manualIntervention && input.hasManualGate);
}

export async function runBaiduMarketingDownload(input: RunInput): Promise<DownloadResult[]> {
  let browser: Browser | undefined;
  let context: BrowserContext | undefined;
  const dataKinds = input.kinds ?? DATA_KINDS;

  try {
    if (input.sessionProfileDir) {
      await disableChromiumPasswordManager(input.sessionProfileDir);
      context = await chromium.launchPersistentContext(input.sessionProfileDir, {
        headless: input.config.headless,
        acceptDownloads: true,
        args: chromiumPasswordManagerDisabledArgs(),
      });
    } else {
      browser = await chromium.launch({
        headless: input.config.headless,
        args: chromiumPasswordManagerDisabledArgs(),
      });
      context = await browser.newContext({ acceptDownloads: true });
    }

    context.setDefaultTimeout(60000);
    context.setDefaultNavigationTimeout(60000);
    const page = context.pages()[0] ?? await context.newPage();

    try {
      await login(page, input);
      const store = await extractStoreIdentity(page, input.account);

      const results: DownloadResult[] = [];
      for (const kind of dataKinds) {
        results.push(await downloadDataKind(page, input, store, kind));
      }

      return results;
    } catch (error) {
      await saveFailureScreenshot(page, input, 'login-or-store-failed.png');
      const message = formatError(error);
      return dataKinds.map((kind) => ({
        kind,
        ok: false,
        error: `登录或店铺信息识别失败：${message}`,
      }));
    }
  } finally {
    await context?.close();
    await browser?.close();
  }
}

async function login(page: Page, input: RunInput): Promise<void> {
  await reportStep(input, '打开百度营销登录页');
  await page.goto(input.config.loginUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => undefined);

  if (!isBaiduLoginUrl(page.url()) && !await page.locator('input[type="password"]:visible').first().isVisible().catch(() => false)) {
    await reportStep(input, '已复用登录态');
    return;
  }

  await reportStep(input, '等待百度营销账号入口');
  const entrance = await waitForMarketingEntrance(page, input.config.marketingEntranceTimeoutMs);
  await entrance.click();
  await page.locator('input[type="password"]:visible').first().waitFor({ state: 'visible', timeout: 30000 });

  await reportStep(input, '填写百度营销账号和密码');
  const passwordInput = page.locator('input[type="password"]:visible').first();
  const usernameInput = await findUsernameInputNearPassword(page, passwordInput);
  await typeIntoInput(usernameInput, input.account.username);
  await typeIntoInput(passwordInput, input.account.password);
  await acceptLoginAgreement(page);
  await assertVisibleInputWithValue(page, input.account.username, '账号输入框未接受目标账号');

  await Promise.all([
    page.waitForLoadState('networkidle', { timeout: 60000 }).catch(() => undefined),
    submitLoginForm(page, passwordInput),
  ]);

  await assertLoggedIn(page, input);
}

async function submitLoginForm(page: Page, passwordInput: Locator): Promise<void> {
  const loginButton = page.getByRole('button', { name: /^登录$/ }).first();
  if (await loginButton.isVisible().catch(() => false)) {
    await loginButton.click({ force: true });
    return;
  }

  await passwordInput.press('Enter');
}

async function waitForMarketingEntrance(page: Page, timeoutMs: number): Promise<Locator> {
  const entrance = page.getByText('百度营销账号', { exact: false }).first();
  const attempts = 3;
  const attemptTimeout = Math.max(10000, Math.floor(timeoutMs / attempts));

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    await entrance.waitFor({ state: 'visible', timeout: attemptTimeout }).catch(() => undefined);
    if (await entrance.isVisible().catch(() => false)) {
      return entrance;
    }

    if (attempt < attempts) {
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => undefined);
      await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => undefined);
    }
  }

  await page.screenshot({ path: 'debug-marketing-entrance-timeout.png', fullPage: true }).catch(() => undefined);
  throw new Error('等待百度营销账号入口超时');
}

async function typeIntoInput(input: Locator, value: string): Promise<void> {
  await input.click({ timeout: 5000 });
  await input.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
  await input.type(value, { delay: 80 });
}

async function acceptLoginAgreement(page: Page): Promise<void> {
  const checkboxLocator = page.locator('input[type="checkbox"]');
  if ((await checkboxLocator.count()) === 0) return;

  const checkbox = await firstVisible(checkboxLocator, '没有找到可见的登录协议复选框');

  const checked = await checkbox.isChecked().catch(() => true);
  if (!checked) {
    await checkbox.check({ force: true });
  }

  const checkedAfter = await checkbox.isChecked().catch(() => false);
  if (!checkedAfter) {
    throw new Error('登录协议复选框未成功勾选');
  }
}

async function assertVisibleInputWithValue(page: Page, expectedValue: string, message: string): Promise<void> {
  const inputs = page.locator('input:visible');
  const inspected: string[] = [];

  for (let index = 0; index < await inputs.count(); index += 1) {
    const input = inputs.nth(index);
    const actualValue = await input.inputValue({ timeout: 5000 }).catch(() => '');
    if (actualValue === expectedValue) return;

    const placeholder = await input.getAttribute('placeholder').catch(() => '');
    const name = await input.getAttribute('name').catch(() => '');
    const id = await input.getAttribute('id').catch(() => '');
    inspected.push(`value="${actualValue}" placeholder="${placeholder || ''}" name="${name || ''}" id="${id || ''}"`);
  }

  await page.screenshot({ path: 'debug-login-input-mismatch.png', fullPage: true }).catch(() => undefined);
  throw new Error(`${message}，已检查可见输入框：${inspected.join(' | ')}`);
}

function usernameInputLocator(page: Page): Locator {
  return page.locator(
    [
      'input[type="text"]',
      'input[type="tel"]',
      'input[type="email"]',
      'input[placeholder*="账号"]',
      'input[placeholder*="用户名"]',
      'input[placeholder*="手机号"]',
      'input[name*="user" i]',
      'input[name*="account" i]',
      'input[name*="login" i]',
      'input[id*="user" i]',
      'input[id*="account" i]',
    ].join(', '),
  );
}

async function findUsernameInputNearPassword(page: Page, passwordInput: Locator): Promise<Locator> {
  const passwordBox = await passwordInput.boundingBox();
  if (!passwordBox) {
    return firstVisible(usernameInputLocator(page), '没有找到可填写账号的输入框');
  }

  const candidates = usernameInputLocator(page);
  let bestInput: Locator | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (let index = 0; index < await candidates.count(); index += 1) {
    const candidate = candidates.nth(index);
    if (!await candidate.isVisible().catch(() => false)) continue;

    const existingValue = await candidate.inputValue().catch(() => '');
    if (existingValue.trim()) continue;

    const candidateBox = await candidate.boundingBox();
    if (!candidateBox) continue;

    const isAbovePassword = candidateBox.y <= passwordBox.y;
    const horizontalDistance = Math.abs(candidateBox.x - passwordBox.x);
    const verticalDistance = Math.abs(passwordBox.y - candidateBox.y);
    const distance = verticalDistance + horizontalDistance;

    if (isAbovePassword && distance < bestDistance) {
      bestInput = candidate;
      bestDistance = distance;
    }
  }

  if (!bestInput) {
    return firstVisible(candidates, '没有找到可填写账号的输入框');
  }

  return bestInput;
}

async function assertLoggedIn(page: Page, input: RunInput): Promise<void> {
  await page
    .waitForFunction(
      () => !/merchantLogin|login\.html/.test(window.location.href),
      undefined,
      { timeout: 60000 },
    )
    .catch(() => undefined);

  await page.waitForTimeout(2000);

  if (await isBaiduLoginPage(page)) {
    const bodyText = await page.locator('body').innerText({ timeout: 5000 }).catch(() => '');
    const platformMessage = extractLoginFailureMessage(bodyText);
    if (input.manualIntervention) {
      const reason = [
        '登录未完成，请人工处理验证、修改账号密码或点击登录。',
        platformMessage ? `当前平台提示：${platformMessage}` : undefined,
      ].filter(Boolean).join('\n');
      await reportStep(input, '等待人工处理登录验证');
      await page.bringToFront().catch(() => undefined);

      if (shouldWaitForManualContinue({ manualIntervention: input.manualIntervention, hasManualGate: Boolean(input.waitForManualContinue) })) {
        await input.waitForManualContinue?.(reason);
      } else {
        console.log(`${reason}\n程序会等待最多 10 分钟，登录成功后自动继续。`);
        await page
          .waitForFunction(
            () => !/merchantLogin|login\.html/.test(window.location.href),
            undefined,
            { timeout: 10 * 60 * 1000 },
          )
          .catch(() => undefined);
      }

      if (!await isBaiduLoginPage(page)) return;
    }

    await page.screenshot({ path: 'debug-login-failed.png', fullPage: true }).catch(() => undefined);
    const reason = platformMessage ? `平台提示：${platformMessage}` : '请检查账号密码，或确认页面是否出现验证码/额外验证。';
    throw new Error(`百度营销账号登录未成功，仍停留在登录页：${page.url()}。${reason}`);
  }
}

function isBaiduLoginUrl(url: string): boolean {
  return /merchantLogin|login\.html/.test(url);
}

export function isBaiduLoginPageSignal(url: string, bodyText: string): boolean {
  return isBaiduLoginUrl(url) || (/百度营销账号/.test(bodyText) && /请输入账号|请输入密码|登录/.test(bodyText));
}

async function isBaiduLoginPage(page: Page): Promise<boolean> {
  const bodyText = await page.locator('body').innerText({ timeout: 5000 }).catch(() => '');
  return isBaiduLoginPageSignal(page.url(), bodyText);
}

export function extractLoginFailureMessage(text: string): string | undefined {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  return lines.find((line) => /用户名密码错误|账号或密码错误|用户名或密码错误|密码错误|验证码错误|验证失败/.test(line));
}

async function extractStoreIdentity(page: Page, account: AccountRow): Promise<StoreIdentity> {
  const bodyText = await page.locator('body').innerText({ timeout: 10000 });
  const storeId = extractLabeledValue(bodyText, [
    '账户ID',
    '账号ID',
    '店铺ID',
    '主体ID',
    '客户ID',
    '推广账号ID',
  ]);
  const storeName = extractLabeledValue(bodyText, [
    '账户名称',
    '账号名称',
    '店铺名称',
    '主体名称',
    '客户名称',
    '推广账号名称',
  ]);

  return {
    storeId: storeId || account.username,
    storeName: storeName || account.username,
  };
}

function extractLabeledValue(text: string, labels: string[]): string | undefined {
  for (const label of labels) {
    const escapedLabel = escapeRegExp(label);
    const match = text.match(new RegExp(`${escapedLabel}\\s*[:：]?\\s*([^\\n\\r\\t|｜]+)`));
    const value = match?.[1]?.trim();
    if (value) return value;
  }

  return undefined;
}

async function downloadDataKind(
  page: Page,
  input: RunInput,
  store: StoreIdentity,
  kind: DataKind,
): Promise<DownloadResult> {
  try {
    const targetUrl = resolveKindUrl(input.config, kind);
    await reportStep(input, '进入页面', kind);
    await openDataPage(page, input, targetUrl, kind);

    await selectRequiredStatusCard(page, input, kind);

    await reportStep(input, `设置时间范围：${input.month.startText} 到 ${input.month.endText}`, kind);
    await setDateRange(page, input.month);

    await reportStep(input, '导出数据并进入下载中心获取文件', kind);
    const download = await triggerExportAndDownload(page, kind);
    const finalPath = await savePlaywrightDownloadAsPlatformFile({
      download,
      rootDir: input.config.downloadRootDir,
      platform: input.account.platform,
      monthLabel: input.month.label,
      store,
      kind,
    });

    return { kind, ok: true, finalPath };
  } catch (error) {
    await saveFailureScreenshot(page, input, `${kind}-failed.png`);
    return { kind, ok: false, error: formatError(error) };
  }
}

async function openDataPage(page: Page, input: RunInput, targetUrl: string, kind: DataKind): Promise<void> {
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    console.log(`进入${kind}页`);
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => undefined);
    await page.waitForTimeout(1000);

    if (!await isBaiduLoginPage(page)) return;

    if (attempt === 1) {
      console.log(`${kind}页跳回登录页，重新登录后继续`);
      await login(page, input);
      continue;
    }

    if (input.manualIntervention && await waitForManualDataPageLogin(page, targetUrl, kind, input)) {
      return;
    }

    await page.screenshot({ path: `debug-${kind}-login-redirect.png`, fullPage: true }).catch(() => undefined);
    throw new Error(`${kind}页仍然跳回登录页，请人工处理验证码、登录状态或账号权限`);
  }
}

async function waitForManualDataPageLogin(page: Page, targetUrl: string, kind: DataKind, input: RunInput): Promise<boolean> {
  await reportStep(input, '等待人工处理登录验证', kind);
  await page.bringToFront().catch(() => undefined);

  const reason = `${kind}页仍跳回登录页，请人工登录或处理验证。`;
  if (shouldWaitForManualContinue({ manualIntervention: input.manualIntervention, hasManualGate: Boolean(input.waitForManualContinue) })) {
    await input.waitForManualContinue?.(reason);
  } else {
    console.log(`${reason}程序会等待最多 10 分钟。`);
    await page
      .waitForFunction(
        () => !/百度营销账号/.test(document.body.innerText) || !/请输入账号|请输入密码|登录/.test(document.body.innerText),
        undefined,
        { timeout: 10 * 60 * 1000 },
      )
      .catch(() => undefined);
  }

  console.log(`重新进入${kind}页`);
  await page.goto(targetUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => undefined);
  await page.waitForTimeout(1000);

  return !await isBaiduLoginPage(page);
}

function resolveKindUrl(config: BaiduMarketingConfig, kind: DataKind): string {
  const targetPath = kind === '订单' ? config.orderPath : config.fundsPath;
  try {
    return new URL(targetPath, config.loginUrl).toString();
  } catch (error) {
    throw new Error(`${kind}页地址无法基于登录地址解析：${formatError(error)}`);
  }
}

async function setDateRange(page: Page, month: MonthRange): Promise<void> {
  if (await setSeparateDateRangePicker(page, month)) {
    await verifyPageShowsDateRange(page, month);
    return;
  }

  await openDateRangePicker(page);
  await fillDateRangeInputs(page, dateOverlayInputs(page), month);
  await confirmDateRangePicker(page);
  await verifyPageShowsDateRange(page, month);
}

async function setSeparateDateRangePicker(page: Page, month: MonthRange): Promise<boolean> {
  const titles = page.locator('.date-range-picker .one-date-picker-title');
  if ((await titles.count()) < 2) return false;

  await titles.nth(0).click();
  await chooseDateInOpenPicker(page, month.startText.slice(0, 10));
  await page.waitForTimeout(300);

  await titles.nth(1).click();
  await chooseDateInOpenPicker(page, month.endText.slice(0, 10));
  await page.waitForTimeout(300);

  const timeInputs = page.locator('.date-range-picker input[placeholder*="小时"]');
  if ((await timeInputs.count()) >= 2) {
    await fillInput(timeInputs.nth(0), month.startText.slice(11));
    await fillInput(timeInputs.nth(1), month.endText.slice(11));
    await page.keyboard.press('Escape').catch(() => undefined);
  }

  return true;
}

async function chooseDateInOpenPicker(page: Page, dateText: string): Promise<void> {
  const input = dateOverlayInputs(page).first();
  if (await input.isVisible().catch(() => false)) {
    await fillInput(input, dateText);
    await page.waitForTimeout(300);
  }

  const [yearText, monthText, dayText] = dateText.split('-');
  const expectedHeader = `${yearText}年${Number(monthText)}月`;
  const overlay = page.locator('.one-date-picker-overlay').last();
  await moveOpenPickerToMonth(overlay, Number(yearText), Number(monthText));

  const overlayText = await overlay.innerText({ timeout: 5000 });
  if (!overlayText.includes(expectedHeader)) {
    await page.screenshot({ path: `debug-date-picker-${dateText}.png`, fullPage: true }).catch(() => undefined);
    const overlayHtml = await overlay.innerHTML().catch(() => overlayText);
    await fs.writeFile(`debug-date-picker-${dateText}.html`, overlayHtml).catch(() => undefined);
    throw new Error(`日期选择器未切换到 ${expectedHeader}`);
  }

  const dayLabel = String(Number(dayText));
  const dayCandidates = overlay.locator('.one-date-picker-body-month-item');
  let clicked = false;
  for (let index = (await dayCandidates.count()) - 1; index >= 0; index -= 1) {
    const candidate = dayCandidates.nth(index);
    const className = await candidate.getAttribute('class').catch(() => '');
    const text = (await candidate.innerText().catch(() => '')).trim();
    if (
      text === dayLabel &&
      (await candidate.isVisible().catch(() => false)) &&
      !/disabled|outside|prev|next|read-only/.test(className || '')
    ) {
      await candidate.click();
      clicked = true;
      break;
    }
  }

  if (!clicked) {
    throw new Error(`日期选择器中没有找到可点击日期 ${dateText}`);
  }
}

async function moveOpenPickerToMonth(overlay: Locator, targetYear: number, targetMonth: number): Promise<void> {
  for (let step = 0; step < 36; step += 1) {
    const overlayText = await overlay.innerText({ timeout: 5000 });
    const current = overlayText.match(/(\d{4})年\s*(\d{1,2})月/);
    if (!current) return;

    const currentYear = Number(current[1]);
    const currentMonth = Number(current[2]);
    const diff = (targetYear - currentYear) * 12 + (targetMonth - currentMonth);
    if (diff === 0) return;

    const direction = diff > 0 ? 'next' : 'prev';
    const button = overlay.locator(`.one-date-picker-title-header-link-month-${direction}`).first();
    await button.click();
    await overlay.page().waitForTimeout(100);
  }
}

function dateOverlayInputs(page: Page): Locator {
  return page.locator(
    [
      '.one-date-picker-overlay input:not([type="radio"]):not([type="checkbox"]):not([type="hidden"])',
      '.one-picker-panel input:not([type="radio"]):not([type="checkbox"]):not([type="hidden"])',
      '.one-calendar-picker-container input:not([type="radio"]):not([type="checkbox"]):not([type="hidden"])',
      '.one-picker-dropdown input:not([type="radio"]):not([type="checkbox"]):not([type="hidden"])',
    ].join(', '),
  );
}

async function openDateRangePicker(page: Page): Promise<void> {
  const deadline = Date.now() + 60000;

  while (Date.now() < deadline) {
    const candidates = [
      page.locator('.date-range-picker').first(),
      page.locator('.left-operate').filter({ hasText: /动账时间/ }).first(),
      page.locator('.filter-content').filter({ hasText: /动账时间/ }).first(),
      page.locator('.one-form-item').filter({ hasText: /下单时间/ }).first(),
    ];

    for (const candidate of candidates) {
      if (await candidate.isVisible().catch(() => false)) {
        await candidate.click({ force: true });
        await page.waitForTimeout(500);
        return;
      }
    }

    await page.waitForTimeout(1000);
  }

  await page.screenshot({ path: 'debug-date-picker-not-found.png', fullPage: true }).catch(() => undefined);
  throw new Error('没有找到日期范围选择器');
}

async function confirmDateRangePicker(page: Page): Promise<void> {
  const confirmButton = page
    .locator('.one-picker-dropdown button, .one-calendar-picker-container button, [class*="picker"] button')
    .filter({ hasText: /确定|确认/ })
    .first();

  if (await confirmButton.isVisible().catch(() => false)) {
    await confirmButton.click();
    await page.waitForTimeout(500);
  } else {
    await page.keyboard.press('Enter').catch(() => undefined);
  }
}

async function fillDateRangeInputs(page: Page, inputs: Locator, month: MonthRange): Promise<void> {
  const count = await inputs.count();
  if (count < 2) {
    throw new Error('没有找到两个日期或时间输入框，无法设置开始时间和结束时间');
  }

  let lastError: unknown;

  if (count >= 4) {
    for (let index = 0; index <= count - 4; index += 1) {
      try {
        await fillInput(inputs.nth(index), month.startText);
        await fillInput(inputs.nth(index + 1), month.startText.slice(11));
        await fillInput(inputs.nth(index + 2), month.endText);
        await fillInput(inputs.nth(index + 3), month.endText.slice(11));
        return;
      } catch (error) {
        lastError = error;
      }
    }
  }

  for (let index = 0; index <= count - 2; index += 1) {
    const startInput = inputs.nth(index);
    const endInput = inputs.nth(index + 1);
    try {
      await fillInput(startInput, month.startText.slice(0, 10));
      await fillInput(endInput, month.endText.slice(0, 10));
      return;
    } catch (error) {
      lastError = error;
    }
  }

  throw new Error(`日期或时间输入框无法填入目标月份：${formatError(lastError)}`);
}

async function fillInput(input: Locator, value: string): Promise<void> {
  await input.click({ timeout: 5000, force: true }).catch(async () => {
    await input.focus();
  });
  await input.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
  await input.type(value, { delay: 20 });
  await input.press('Enter').catch(() => undefined);

  let actualValue = await input.inputValue({ timeout: 5000 });
  const acceptedValues = new Set([value, value.slice(0, 10), value.slice(11)]);
  if (!acceptedValues.has(actualValue)) {
    await input.fill(value);
    actualValue = await input.inputValue({ timeout: 5000 });
  }

  if (!acceptedValues.has(actualValue)) {
    throw new Error(`输入框未接受目标值，期望“${value}”，实际为“${actualValue}”`);
  }
}

async function verifyPageShowsDateRange(page: Page, month: MonthRange): Promise<void> {
  const startDate = month.startText.slice(0, 10);
  const endDate = month.endText.slice(0, 10);
  await page.waitForTimeout(500);
  const pageDateText = await collectPageDateText(page);
  if (!pageDateText.includes(startDate) || !pageDateText.includes(endDate)) {
    await page.screenshot({ path: `debug-date-range-${startDate}-${endDate}.png`, fullPage: true }).catch(() => undefined);
    throw new Error(`页面未显示目标日期范围 ${startDate} ~ ${endDate}`);
  }
}

async function collectPageDateText(page: Page): Promise<string> {
  const parts = [await page.locator('body').innerText({ timeout: 10000 })];

  const titledDateElements = page.locator('.one-date-picker-title, [title]');
  for (let index = 0; index < await titledDateElements.count(); index += 1) {
    const title = await titledDateElements.nth(index).getAttribute('title').catch(() => undefined);
    if (title) parts.push(title);
  }

  const dateInputs = page.locator('input');
  for (let index = 0; index < await dateInputs.count(); index += 1) {
    const value = await dateInputs.nth(index).inputValue().catch(() => undefined);
    if (value) parts.push(value);
  }

  return parts.join('\n');
}

export function exportDownloadOptionLabelForKind(kind: DataKind): string | undefined {
  return kind === '订单' ? '快捷下载' : undefined;
}

export function primaryExportActionLabelForKind(kind: DataKind): string | undefined {
  return kind === '订单' ? '导出订单' : undefined;
}

export function orderStatusCardLabelForKind(kind: DataKind): string | undefined {
  return kind === '订单' ? '全部' : undefined;
}

export function exportDownloadListTabLabelsForKind(kind: DataKind): string[] {
  return kind === '订单' ? ['快速下载', '快捷下载'] : [];
}

export function exportDownloadListRefreshIntervalMs(): number {
  return DOWNLOAD_LIST_REFRESH_INTERVAL_MS;
}

async function selectRequiredStatusCard(page: Page, input: RunInput, kind: DataKind): Promise<void> {
  const label = orderStatusCardLabelForKind(kind);
  if (!label) return;

  await reportStep(input, `选择范围：${label}`, kind);
  const card = await waitForOrderStatusCard(page, label);
  await card.click({ force: true });
  await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => undefined);
  await page.waitForTimeout(500);
}

async function waitForOrderStatusCard(page: Page, label: string): Promise<Locator> {
  const deadline = Date.now() + 30000;

  while (Date.now() < deadline) {
    const card = await firstVisibleOptional(orderStatusCardLocator(page, label));
    if (card) return card;
    await page.waitForTimeout(500);
  }

  await page.screenshot({ path: `debug-order-status-card-${label}.png`, fullPage: true }).catch(() => undefined);
  throw new Error(`没有找到订单顶部“${label}”统计卡`);
}

function orderStatusCardLocator(page: Page, label: string): Locator {
  return page.getByText(label, { exact: true });
}

async function triggerExportAndDownload(page: Page, kind: DataKind) {
  const exportButton = page.getByRole('button', { name: /导出|下载/ }).first();
  await exportButton.waitFor({ state: 'visible', timeout: 10000 });

  const exportOptionLabel = exportDownloadOptionLabelForKind(kind);
  const primaryActionLabel = primaryExportActionLabelForKind(kind);
  let directDownload = page.waitForEvent('download', { timeout: 8000 }).catch(() => undefined);
  if (exportOptionLabel) {
    await exportButton.click();
    if (primaryActionLabel) {
      await (await waitForExportDownloadOption(page, primaryActionLabel)).click();
    }
    const option = await waitForExportDownloadOption(page, exportOptionLabel);
    await option.click();
    directDownload = page.waitForEvent('download', { timeout: 8000 }).catch(() => undefined);
    await confirmExportDialog(page);
  } else {
    await exportButton.click();
  }

  const immediateDownload = await directDownload;
  if (immediateDownload) {
    return immediateDownload;
  }

  console.log('导出任务已提交，查找导出列表或下载中心');
  await openExportList(page);
  await waitForExportListContent(page);
  await selectExportListTab(page, kind);

  const downloadTarget = await waitForDownloadCenterButton(page, kind);
  const readyDownloadButton = await waitForEnabledDownloadButton(downloadTarget.button, kind);

  const downloadPromise = page.waitForEvent('download', { timeout: 60000 }).catch(() => undefined);
  await readyDownloadButton.click();
  if (downloadTarget.optionLabelAfterClick) {
    await (await waitForExportDownloadOption(page, downloadTarget.optionLabelAfterClick)).click();
  }

  const download = await downloadPromise;
  if (!download) {
    throw new Error('点击下载中心的下载按钮后，60 秒内没有收到浏览器下载事件');
  }

  return download;
}

async function waitForExportDownloadOption(page: Page, label: string): Promise<Locator> {
  const deadline = Date.now() + 10000;

  while (Date.now() < deadline) {
    const option = await firstVisibleOptional(exportDownloadOptionLocator(page, label));
    if (option) return option;
    await page.waitForTimeout(300);
  }

  await page.screenshot({ path: `debug-export-option-${label}.png`, fullPage: true }).catch(() => undefined);
  throw new Error(`没有找到“${label}”选项，已停止以避免下载加密文件`);
}

async function confirmExportDialog(page: Page): Promise<void> {
  const confirmButton = page.getByRole('button', { name: /^确定$/ }).last();
  await confirmButton.waitFor({ state: 'visible', timeout: 10000 });
  await confirmButton.click();
  await page.waitForTimeout(1000);
  await closeExportDialogIfStillVisible(page);
}

async function closeExportDialogIfStillVisible(page: Page): Promise<void> {
  const dialog = page.locator('[role="dialog"], .one-dialog, .one-modal, .one-dialog-wrapper').filter({ hasText: /导出订单|下载类型/ }).last();
  if (!await dialog.isVisible().catch(() => false)) return;

  await page.keyboard.press('Escape').catch(() => undefined);
  await page.waitForTimeout(500);

  if (!await dialog.isVisible().catch(() => false)) return;

  const closeButton = page.locator('[class*="dialog"] [class*="close"], [class*="modal"] [class*="close"]').last();
  if (await closeButton.isVisible().catch(() => false)) {
    await closeButton.click({ force: true }).catch(() => undefined);
    await page.waitForTimeout(500);
  }
}

function exportDownloadOptionLocator(page: Page, label: string): Locator {
  return page.locator('button, [role="menuitem"], [role="option"], li, div, span, a').filter({ hasText: new RegExp(`^\\s*${escapeRegExp(label)}\\s*$`) });
}

interface DownloadCenterTarget {
  button: Locator;
  optionLabelAfterClick?: string;
}

async function selectExportListTab(page: Page, kind: DataKind): Promise<void> {
  const labels = exportDownloadListTabLabelsForKind(kind);
  if (labels.length === 0) return;

  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    for (const label of labels) {
      const tab = await firstVisibleOptional(exportListTabLocator(page, label));
      if (tab) {
        console.log(`切换导出列表：${label}`);
        await tab.click({ force: true });
        await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => undefined);
        await page.waitForTimeout(500);
        return;
      }
    }

    await page.waitForTimeout(1000);
  }

  await page.screenshot({ path: 'debug-export-list-tab-not-found.png', fullPage: true }).catch(() => undefined);
  throw new Error(`导出列表没有找到“${labels.join(' / ')}”标签`);
}

async function waitForExportListContent(page: Page): Promise<void> {
  await page
    .waitForFunction(
      () => /加密下载|快速下载|快捷下载|下载/.test(document.body.innerText),
      undefined,
      { timeout: 60000 },
    )
    .catch(async () => {
      await page.screenshot({ path: 'debug-export-list-content-timeout.png', fullPage: true }).catch(() => undefined);
    });
}

function exportListTabLocator(page: Page, label: string): Locator {
  return page
    .locator('button, [role="tab"], [class*="tab"], div, span, a')
    .filter({ hasText: new RegExp(`^\\s*${escapeRegExp(label)}\\s*$`) });
}

async function waitForDownloadCenterButton(page: Page, kind: DataKind): Promise<DownloadCenterTarget> {
  const quickDownloadLabel = exportDownloadOptionLabelForKind(kind);
  const rows = await waitForDownloadRows(page);
  if (rows) {
    if (quickDownloadLabel) {
      const quickDownloadButtons = rows.locator('button, [role="button"], a').filter({ hasText: new RegExp(quickDownloadLabel) });
      if ((await quickDownloadButtons.count()) > 0) return { button: quickDownloadButtons };
    }

    const rowDownloadButton = rows.locator('button, [role="button"], a').filter({ hasText: /^下载$/ });
    if ((await rowDownloadButton.count()) > 0) {
      return {
        button: rowDownloadButton,
        optionLabelAfterClick: quickDownloadLabel,
      };
    }
  }

  if (quickDownloadLabel) {
    const quickDownloadButton = await firstVisibleOptional(
      page.locator('button, [role="button"], a').filter({ hasText: new RegExp(quickDownloadLabel) }),
    );
    if (quickDownloadButton) return { button: quickDownloadButton };
  }

  return {
    button: page.locator('button:not([disabled])').filter({ hasText: /^下载$/ }).first(),
    optionLabelAfterClick: quickDownloadLabel,
  };
}

async function waitForDownloadRows(page: Page): Promise<Locator | undefined> {
  const rows = page.locator('tbody tr, .one-table-row, [class*="table-row"]').filter({
    has: page.locator('button, [role="button"], a'),
  });
  const deadline = Date.now() + 30000;

  while (Date.now() < deadline) {
    const row = await firstVisibleOptional(rows);
    if (row) return row;
    await page.waitForTimeout(500);
  }

  return undefined;
}

async function waitForEnabledDownloadButton(button: Locator, kind: DataKind): Promise<Locator> {
  const deadline = Date.now() + DOWNLOAD_READY_TIMEOUT_MS;
  let lastRefreshAt = Date.now();

  while (Date.now() < deadline) {
    for (let index = 0; index < await button.count(); index += 1) {
      const candidate = button.nth(index);
      if (await candidate.isVisible().catch(() => false)) {
        const disabledAttribute = await candidate.getAttribute('disabled').catch(() => undefined);
        const ariaDisabled = await candidate.getAttribute('aria-disabled').catch(() => undefined);
        const className = await candidate.getAttribute('class').catch(() => '');
        if (isDownloadButtonEnabled({ disabledAttribute, ariaDisabled, className })) {
          return candidate;
        }
      }
    }

    if (Date.now() - lastRefreshAt >= exportDownloadListRefreshIntervalMs()) {
      console.log('导出列表下载按钮暂不可点，刷新列表后继续等待');
      await refreshExportListPage(button.page(), kind);
      lastRefreshAt = Date.now();
    } else {
      await button.page().waitForTimeout(2000);
    }
  }

  await button.page().screenshot({ path: 'debug-download-button-disabled.png', fullPage: true }).catch(() => undefined);
  throw new Error('导出任务已提交，但下载按钮在 6 分钟内仍不可点击。可能是平台同类下载冷却中，请稍后重试');
}

async function refreshExportListPage(page: Page, kind: DataKind): Promise<void> {
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => undefined);
  await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => undefined);
  await waitForExportListContent(page);
  await selectExportListTab(page, kind);
}

interface DownloadButtonState {
  disabledAttribute: string | null | undefined;
  ariaDisabled: string | null | undefined;
  className: string | null | undefined;
}

export function isDownloadButtonEnabled(state: DownloadButtonState): boolean {
  return state.disabledAttribute === null && state.ariaDisabled !== 'true' && !/disabled/.test(state.className || '');
}

async function openExportList(page: Page): Promise<void> {
  let downloadCenterEntry = await firstVisibleOptional(page.getByText(/导出列表|下载中心/, { exact: false }));
  if (!downloadCenterEntry) {
    const exportButton = page.getByRole('button', { name: /导出|下载/ }).first();
    if (await exportButton.isVisible().catch(() => false)) {
      await exportButton.click();
      await page.waitForTimeout(500);
    }
    downloadCenterEntry = await firstVisibleOptional(page.getByText(/导出列表|下载中心/, { exact: false }));
  }

  if (!downloadCenterEntry) {
    throw new Error('没有找到导出列表或下载中心入口');
  }

  await Promise.all([
    page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => undefined),
    downloadCenterEntry.click(),
  ]);
}

async function firstVisible(locator: Locator, errorMessage: string): Promise<Locator> {
  const count = await locator.count();
  for (let index = 0; index < count; index += 1) {
    const candidate = locator.nth(index);
    if (await candidate.isVisible().catch(() => false)) {
      return candidate;
    }
  }

  throw new Error(errorMessage);
}

async function firstVisibleOptional(locator: Locator): Promise<Locator | undefined> {
  const count = await locator.count();
  for (let index = 0; index < count; index += 1) {
    const candidate = locator.nth(index);
    if (await candidate.isVisible().catch(() => false)) {
      return candidate;
    }
  }

  return undefined;
}

async function reportStep(input: RunInput, message: string, kind?: DataKind): Promise<void> {
  const formatted = formatStepMessage(message, kind);
  console.log(formatted);
  await input.onStep?.(formatted);
}

async function saveFailureScreenshot(page: Page, input: RunInput, filename: string): Promise<void> {
  if (!input.debugDir) return;

  await fs.mkdir(input.debugDir, { recursive: true }).catch(() => undefined);
  await page.screenshot({
    path: path.join(input.debugDir, filename),
    fullPage: true,
  }).catch(() => undefined);
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
