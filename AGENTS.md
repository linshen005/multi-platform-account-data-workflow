# Codex Handoff Instructions

This repository is a local automation workflow for downloading account data from multiple platforms. Follow the spec before editing code.

Required reading order:

1. `docs/superpowers/specs/2026-05-22-codex-handoff-direct-run.md`
2. `README.md`
3. Relevant source files under `src/`

Hard rules:

- Do not commit, print, upload, or depend on real `账号模板.xlsx`, `通知映射.xlsx`, `.env`, `sessions/`, `Download/`, `downloads/`, `debug-*.png`, `notes/`, or `models/`.
- Keep `scripts/createAccountTemplate.ts` safe and fake. It is the source for the local Excel template.
- Preserve the workflow goal: make the project runnable quickly on a second computer, then finish the Baidu Marketing data download flow first.
- Follow the spec document strictly. If implementation and spec conflict, update the spec first or ask the user.
- Prefer small, verifiable changes. Run `npm run typecheck` and `npm test` or document why they cannot run.
- Keep account passwords out of web/API responses and logs.

Useful first commands on a fresh machine:

```bash
npm ci
npm run install:browsers
npm run template:create
npm run codex:run:baidu
```
