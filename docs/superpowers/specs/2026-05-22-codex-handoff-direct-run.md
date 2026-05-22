# Codex Handoff Direct-Run Spec

Date: 2026-05-22

## Goal

The user wants to upload this workflow to GitHub, clone it on another computer, and let Codex run and continue the project there because the current computer is out of memory.

The second computer must be able to:

1. Install dependencies from the repository.
2. Create a local account template from the committed safe example.
3. Run the project with a visible browser for first login.
4. Continue development without guessing the user's requirements.
5. Follow this spec before making code changes.

## Today Outcome

The user needs visible progress by the afternoon of 2026-05-22. Prioritize runnable workflow over broad architecture work.

Minimum acceptable result:

- Fresh clone can run `npm ci`.
- Fresh clone can run `npm run install:browsers`.
- Fresh clone can run `npm run template:create` to create `账号模板.xlsx`.
- Codex or the user can run `npm run codex:run:baidu` and get a visible browser/manual-login flow.
- Downloaded outputs go under local `Download/`, not Git.
- Real account data and browser sessions stay local.

## Non-Goals For Today

- Do not upload `node_modules`.
- Do not upload real account templates, sessions, downloads, screenshots, notes, models, or local state.
- Do not build every supported platform before the Baidu Marketing path is stable.
- Do not introduce cloud databases, secret managers, or account encryption unless the user explicitly shifts scope.

## Required Local Files

Committed:

- `package.json`
- `package-lock.json`
- `README.md`
- `AGENTS.md`
- `scripts/createAccountTemplate.ts`
- `src/**`
- `tests/**`
- `docs/dependency-risk.md`
- this spec

Local-only:

- `账号模板.xlsx`
- `通知映射.xlsx`
- `.env`
- `sessions/`
- `Download/`
- `downloads/`
- `session-failures.json`
- `debug-*.png`
- `notes/`
- `models/`

## Runtime Commands

Fresh machine setup:

```bash
npm ci
npm run install:browsers
npm run template:create
```

First login/manual run:

```bash
npm run codex:run:baidu
```

Normal CLI run:

```bash
npm run dev -- 4月 --platform=百度营销
```

Optional local web spike:

```bash
npm run spike:web
```

Validation:

```bash
npm run typecheck
npm test
```

## Product Requirements

The workflow reads an Excel account template, selects enabled accounts, opens the platform backend, downloads selected natural-month data, and saves files with consistent local paths.

Supported platform names in code:

- `百度营销`
- `小红书`
- `抖店`
- `视频号助手`

Current priority:

1. 百度营销 order download.
2. 百度营销 funds download.
3. Login/session reuse and manual intervention reliability.
4. Batch and web-spike ergonomics.
5. Other platforms after Baidu path is stable.

## Account Template Requirements

`账号模板.xlsx` must have these columns:

- `平台`
- `账号`
- `密码`
- `启用状态`
- `备注`

Optional columns that code may use:

- `账号识别名`
- `店铺名`
- `负责人`

Rules:

- Only rows with `启用状态` equal to `是` are runnable.
- Baidu Marketing requires account and password.
- Scan-login platforms may have an empty password.
- The latest enabled matching account is used by default unless a batch/web path selects another account.

## Security Requirements

- Never commit real passwords, cookies, browser profiles, screenshots from authenticated pages, downloaded platform data, or webhook URLs.
- Web/API responses must not expose `password`.
- Logs should describe steps without printing secrets.
- `sessions/` is useful for speed but must stay local because it can contain login state.

## Behavioral Requirements

Manual login:

- `--manual` or `--headed` must open a visible browser.
- The user may handle captcha, QR scan, or platform verification.
- After successful login, later runs may reuse local session data if available.

Downloads:

- Save platform files under `Download/`.
- Keep original downloaded file format when possible.
- Rename and organize files using platform, month, store/account identity, and data kind.

Failure handling:

- Login/session-related failures should be recognizable.
- If Enterprise WeChat webhook is configured, session failure notification may be sent after the configured threshold.
- Missing webhook must not crash the run.

## Development Rules

- Start from this spec and existing tests.
- Keep changes scoped to the current priority.
- Add or adjust tests for account parsing, CLI parsing, path building, session handling, download saving, and web API safety when touched.
- Do not rewrite the project into another framework before the user sees the Baidu workflow run.
- If a dependency install or Playwright browser install fails on the new computer, fix setup documentation or package scripts before changing product code.

## Known Current Constraints

- The committed template generator only creates fake example data; the real template must be filled locally.
- The current computer may not be a reliable test environment because of memory and local dependency issues.
- A fresh machine should rebuild `node_modules`; do not copy it from this computer.
