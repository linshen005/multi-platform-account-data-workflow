import { SUPPORTED_PLATFORMS, type DataKind, type Platform } from './types.js';

const ALL_KINDS: DataKind[] = ['订单', '资金'];
const KIND_OPTION_PATTERN = /^--(?:kind|type|only)=(.+)$/;
const PLATFORM_OPTION_PATTERN = /^--platform=(.+)$/;

export interface CliArgs {
  platform: Platform;
  monthPhrase: string;
  kinds: DataKind[];
  manualIntervention: boolean;
  loginOnly: boolean;
  allAccounts: boolean;
  allPlatforms: boolean;
}

export function parseCliArgs(argv: string[]): CliArgs {
  const monthParts: string[] = [];
  let platform: Platform = '百度营销';
  let kinds = ALL_KINDS;
  let manualIntervention = false;
  let loginOnly = false;
  let allAccounts = false;
  let allPlatforms = false;

  for (const arg of argv) {
    if (arg === '--all-accounts') {
      allAccounts = true;
      continue;
    }

    if (arg === '--all-platforms') {
      allPlatforms = true;
      continue;
    }

    if (arg === '--manual' || arg === '--headed') {
      manualIntervention = true;
      continue;
    }

    if (arg === '--login-only' || arg === '--prepare-login') {
      loginOnly = true;
      manualIntervention = true;
      continue;
    }

    const platformMatch = arg.match(PLATFORM_OPTION_PATTERN);
    if (platformMatch) {
      platform = parsePlatformOption(platformMatch[1]);
      continue;
    }

    const kindMatch = arg.match(KIND_OPTION_PATTERN);
    if (kindMatch) {
      kinds = parseKindOption(kindMatch[1]);
      continue;
    }

    monthParts.push(arg);
  }

  return {
    platform,
    monthPhrase: monthParts.join(' ').trim(),
    kinds,
    manualIntervention,
    loginOnly,
    allAccounts,
    allPlatforms,
  };
}

function parseKindOption(value: string): DataKind[] {
  if (value === 'all' || value === '全部') return ALL_KINDS;
  if (value === '订单' || value === '资金') return [value];

  throw new Error('数据类型仅支持：订单、资金、all');
}

function parsePlatformOption(value: string): Platform {
  if (SUPPORTED_PLATFORMS.includes(value as Platform)) return value as Platform;
  throw new Error(`平台仅支持：${SUPPORTED_PLATFORMS.join('、')}`);
}
