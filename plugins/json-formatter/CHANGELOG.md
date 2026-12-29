# Changelog

## 1.1.1 (2026-12-29)

- 接入 `@xstarter-plugin/kit` 统一的 `usePluginHost`、`PluginErrorBoundary` 与纯 DOM `XsSelect` 下拉组件，提升跨平台 WebView 稳定性
- 新增跨平台快捷键支持（`Ctrl/⌘+Enter` 格式化、`Ctrl/⌘+Shift+M` 压缩）并优化输入法组合键与无障碍状态提示

## 1.1.0 (2026-12-24)

- 迁移至独立外置插件仓库，使用 TypeScript + React + `@xstarter/plugin-sdk` 重构
- 新增按 Key 递归排序功能与中英文界面自动同步
- 接入统一主题样式变量，实时同步宿主浅/深色主题

## 1.0.0 (2026-12-01)

- 初始版本：支持 JSON 校验、美化、压缩、剪贴板读写与缩进偏好存储
