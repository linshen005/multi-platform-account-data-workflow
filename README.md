# 多平台账号数据工作流

## 给另一台电脑上的 Codex

先读：

1. `AGENTS.md`
2. `docs/superpowers/specs/2026-05-22-codex-handoff-direct-run.md`

今天的目标是先让项目在新电脑能跑起来，再继续按 spec 完成百度营销数据下载流程。不要上传或依赖本机的 `sessions/`、`Download/`、真实 `账号模板.xlsx`、调试截图或临时 notes/models。

这个项目用于按账号模板自动进入平台后台，下载指定月份的订单和资金数据。

## 不上传到 GitHub 的本地数据

以下文件和目录可能包含账号、登录态、下载结果或调试信息，已经被 `.gitignore` 忽略：

- `账号模板.xlsx`
- `通知映射.xlsx`
- `sessions/`
- `Download/`
- `session-failures.json`
- `debug-*.png`
- `.env`

第一次换电脑运行时，需要在新电脑本地重新准备这些数据。

## 新电脑运行步骤

1. 安装 Node.js 22 或更新版本。
2. 拉取仓库后进入项目目录。
3. 安装依赖：

```bash
npm ci
```

如果 `npm ci` 因本机环境失败，再用：

```bash
npm install
```

4. 安装浏览器运行环境：

```bash
npm run install:browsers
```

5. 生成或新建账号模板：

```bash
npm run template:create
```

然后打开 `账号模板.xlsx`，填入真实账号信息。至少需要这些列：

- `平台`
- `账号`
- `密码`
- `启用状态`
- `备注`

`启用状态` 填 `是` 的账号会被程序读取。

6. 首次登录建议用可视模式，让浏览器打开后手动处理验证码或扫码：

```bash
npm run dev -- 4月 --platform=百度营销 --manual
```

登录成功后，登录态会保存在本机 `sessions/` 目录。这个目录不要上传。

7. 后续下载可以直接运行：

```bash
npm run dev -- 4月 --platform=百度营销
```

给 Codex 的快捷手动首跑命令：

```bash
npm run codex:run:baidu
```

只下载某一种数据：

```bash
npm run dev -- 4月 --platform=百度营销 --kind=订单
npm run dev -- 4月 --platform=百度营销 --kind=资金
```

## 可选：企业微信通知

如果需要登录态失效通知，在运行前设置环境变量：

```bash
export WECOM_WEBHOOK_URL=你的企业微信机器人地址
```

也可以只对单次运行生效：

```bash
WECOM_WEBHOOK_URL=你的企业微信机器人地址 npm run dev -- 4月 --platform=百度营销
```

不要把包含真实地址的 `.env` 文件上传到 GitHub。

## 本地检查

```bash
npm run check
```
