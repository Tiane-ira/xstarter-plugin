# xstarter-plugin

[xstarter](https://github.com/Tiane-ira/xstarter) 官方外置插件开发与发布仓库。

- **在线插件市场索引**：`https://tiane-ira.github.io/xstarter-plugin/registry/index.json`
- **备用 CDN 索引**：`https://cdn.jsdelivr.net/gh/Tiane-ira/xstarter-plugin@registry/registry/index.json`

## 目录结构

- `libs/xstarter-plugin-sdk.tgz`：随仓引入的 `@xstarter/plugin-sdk` 预构建 lib 包（无需发布 npm，离线与 CI 均可直接安装）
- `plugins/<slug>/`：各个独立版本的官方外置插件（包含 `manifest.json`、`CHANGELOG.md`、`src/`、`public/`）
- `packages/plugin-kit/`：共享 Vite 构建预设、主题 CSS 变量、Manifest 校验、确定性 `.xplugin` 打包器与 CLI
- `packages/dev-playground/`：浏览器 Host Mock 调试壳（Vite HMR + 主题/语言/触发词/权限/Worker 模拟）
- `.github/workflows/`：PR 自动校验 + 主分支增量自动发版（GitHub Releases + GitHub Pages + `registry` 分支）

## 日常开发工作流

```bash
# 1. 安装依赖（直接从 libs/xstarter-plugin-sdk.tgz 引入 SDK，无需 npm 账号）
pnpm install

# 2. 创建新插件（支持 --template react|vanilla 与 --mode view|inline|both）
pnpm new:plugin color-picker --name "取色器" --template react --mode view

# 3. 浏览器 Host Mock 调试（Vite HMR 秒级热更新）
pnpm dev json-formatter

# 4. 真实 xstarter 桌面端热联调（自动 watch 构建到 plugins/<slug>/dist）
pnpm dev:host json-formatter

# 5. 全仓校验、类型检查、测试与打包
pnpm validate
pnpm typecheck
pnpm test
pnpm pack:plugin json-formatter

# 6. 升级目标插件版本并合入 main 分支触发 CI 自动发布
pnpm bump json-formatter minor
# 编辑 plugins/json-formatter/CHANGELOG.md 后提交并推送 main
```

## 更新 / 联调 `@xstarter/plugin-sdk`（Lib 包模式）

- **同步最新 SDK lib 包**：当 `../xstarter/packages/plugin-sdk` 更新后，执行：
  ```bash
  pnpm sync:sdk && pnpm install
  ```
  会自动在 `../xstarter` 构建并打包最新 `.tgz` 覆盖到 `libs/xstarter-plugin-sdk.tgz`（同时支持 `pnpm sync:sdk --from-url <github-release-tgz-url>` 从 GitHub Release 拉取）。
- **实时源码联调**：如需边改 `../xstarter/packages/plugin-sdk` 边调试，可执行 `pnpm link:sdk && pnpm install`；联调结束后执行 `pnpm sync:sdk && pnpm install`（或 `pnpm unlink:sdk && pnpm install`）切回仓内 lib 包再提交。
