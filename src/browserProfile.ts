import fs from 'node:fs/promises';
import path from 'node:path';

const PASSWORD_MANAGER_DISABLED_ARGS = [
  '--disable-save-password-bubble',
  '--disable-features=PasswordManagerOnboarding,PasswordLeakDetection,AutofillServerCommunication',
];

export function chromiumPasswordManagerDisabledArgs(): string[] {
  return [...PASSWORD_MANAGER_DISABLED_ARGS];
}

export async function disableChromiumPasswordManager(profileDir: string): Promise<void> {
  const preferencesPath = path.join(profileDir, 'Default', 'Preferences');
  const preferences = await readPreferences(preferencesPath);

  preferences.credentials_enable_service = false;
  preferences.profile = {
    ...(isPlainObject(preferences.profile) ? preferences.profile : {}),
    password_manager_enabled: false,
    password_manager_leak_detection: false,
  };

  await fs.mkdir(path.dirname(preferencesPath), { recursive: true });
  await fs.writeFile(preferencesPath, JSON.stringify(preferences, null, 2));
}

async function readPreferences(preferencesPath: string): Promise<Record<string, unknown>> {
  try {
    const text = await fs.readFile(preferencesPath, 'utf8');
    const parsed = JSON.parse(text);
    return isPlainObject(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
