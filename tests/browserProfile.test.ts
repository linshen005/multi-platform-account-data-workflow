import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { chromiumPasswordManagerDisabledArgs, disableChromiumPasswordManager } from '../src/browserProfile.js';

describe('chromiumPasswordManagerDisabledArgs', () => {
  it('disables the browser save-password bubble', () => {
    expect(chromiumPasswordManagerDisabledArgs()).toContain('--disable-save-password-bubble');
  });
});

describe('disableChromiumPasswordManager', () => {
  it('writes profile preferences that disable password saving', async () => {
    const profileDir = await fs.mkdtemp(path.join(os.tmpdir(), 'browser-profile-'));

    await disableChromiumPasswordManager(profileDir);

    const preferencesPath = path.join(profileDir, 'Default', 'Preferences');
    const preferences = JSON.parse(await fs.readFile(preferencesPath, 'utf8'));
    expect(preferences.credentials_enable_service).toBe(false);
    expect(preferences.profile.password_manager_enabled).toBe(false);
    expect(preferences.profile.password_manager_leak_detection).toBe(false);
  });
});
