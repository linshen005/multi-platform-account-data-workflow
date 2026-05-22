import { stdin as input, stdout as output } from 'node:process';
import readline from 'node:readline/promises';
import { readLatestEnabledAccount } from './accountTemplate.js';
import { runBaiduMarketingDownload } from './baiduMarketingAutomation.js';
import { parseCliArgs } from './cliArgs.js';
import { config, validateConfig } from './config.js';
import { parseMonthExpression } from './monthParser.js';
import { findOwnerForAccount, readOwnerMappings } from './ownerMapping.js';
import { runGenericPlatformDownload } from './platformAutomation.js';
import { markSessionFailureNotified, recordSessionFailure, resetSessionFailure } from './sessionFailureStore.js';
import { accountSessionKey, buildSessionProfileDir, sessionFailureKey, shouldUseHeadedBrowser } from './sessionStore.js';
import type { AccountRow, DownloadResult, Platform } from './types.js';
import { buildSessionExpiredMessage, sendWeComTextMessage, shouldNotifySessionFailure } from './wecomNotifier.js';

async function ask(question: string): Promise<string> {
  const rl = readline.createInterface({ input, output });
  try {
    return await rl.question(question);
  } finally {
    rl.close();
  }
}

async function confirmRun(summary: string): Promise<boolean> {
  const answer = await ask(`${summary}\n是否继续？输入 y 继续，其他内容取消：`);
  return answer.trim().toLowerCase() === 'y';
}

export async function main(argv = process.argv.slice(2)): Promise<void> {
  try {
    validateConfig();

    const args = parseCliArgs(argv);
    const phrase = args.monthPhrase || (await ask('请输入要下载的月份，例如“四月份”“4月”“2026-04”“去年12月”：'));
    const month = parseMonthExpression(phrase);
    const account = readLatestEnabledAccount(config.accountTemplatePath, args.platform);
    const headed = shouldUseHeadedBrowser(args.platform, args.manualIntervention);
    const sessionProfileDir = buildSessionProfileDir(config.sessionRootDir, args.platform, account);

    const summary = [
      `即将执行${args.platform}数据下载：`,
      `平台：${account.platform}`,
      `账号：${account.username}`,
      `月份：${month.label}`,
      `数据类型：${args.kinds.join('、')}`,
      `人工介入：${headed ? '开启' : '关闭'}`,
      `开始时间：${month.startText}`,
      `结束时间：${month.endText}`,
    ].join('\n');

    if (config.confirmBeforeRun) {
      const approved = await confirmRun(summary);
      if (!approved) {
        console.log('已取消。');
        return;
      }
    } else {
      console.log(summary);
    }

    const runConfig = headed ? { ...config, headless: false } : config;
    const results = args.platform === '百度营销'
      ? await runBaiduMarketingDownload({
          account,
          month,
          config: runConfig,
          kinds: args.kinds,
          manualIntervention: headed,
          sessionProfileDir,
        })
      : await runGenericPlatformDownload({
          account,
          month,
          config: runConfig,
          kinds: args.kinds,
          manualIntervention: headed,
          sessionProfileDir,
        });
    let hasFailure = false;
    for (const result of results) {
      if (result.ok) {
        console.log(`${result.kind}下载成功：${result.finalPath}`);
      } else {
        hasFailure = true;
        console.error(`${result.kind}下载失败：${result.error}`);
      }
    }

    await updateSessionFailureTracking(args.platform, account, results);

    if (hasFailure) {
      process.exitCode = 1;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`执行失败：${message}`);
    process.exitCode = 1;
  }
}

main();

async function updateSessionFailureTracking(platform: Platform, account: AccountRow, results: DownloadResult[]): Promise<void> {
  const key = sessionFailureKey(platform, accountSessionKey(account));

  if (results.length > 0 && results.every((result) => result.ok)) {
    await resetSessionFailure(config.sessionFailureStatePath, key);
    return;
  }

  const sessionFailure = results.find((result) => !result.ok && isSessionRelatedFailure(result.error));
  if (!sessionFailure || sessionFailure.ok) return;

  const today = todayText();
  const state = await recordSessionFailure(config.sessionFailureStatePath, key, today);
  if (!shouldNotifySessionFailure({
    consecutiveFailures: state.consecutiveFailures,
    lastNotifiedDay: state.lastNotifiedDay,
    today,
  })) {
    return;
  }

  const owner = findOwnerForAccount(readOwnerMappings(config.ownerMappingPath), {
    platform,
    username: accountSessionKey(account),
  });
  const message = buildSessionExpiredMessage({
    platform,
    username: accountSessionKey(account),
    reason: sessionFailure.error,
    ownerMobile: owner?.ownerMobile,
  });

  if (!config.wecomWebhookUrl) {
    console.error('已达到企业微信通知条件，但未配置 WECOM_WEBHOOK_URL，暂未发送通知。');
    return;
  }

  try {
    await sendWeComTextMessage(config.wecomWebhookUrl, message);
    await markSessionFailureNotified(config.sessionFailureStatePath, key, today);
    console.log('已发送企业微信登录态失效通知。');
  } catch (error) {
    const messageText = error instanceof Error ? error.message : String(error);
    console.error(`企业微信通知发送失败：${messageText}`);
  }
}

function isSessionRelatedFailure(message: string): boolean {
  return /登录|登录态|账号密码|验证码|验证|扫码|二维码|cookie|人机/.test(message);
}

function todayText(): string {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });
}
