## 本机 IP v0.1.0

- 初始版本：基于 `@xstarter/plugin-sdk` v0.2.0 `network.read` 与 `network.fetch` 实现跨平台本机 IP 查看器
- 支持高亮展示当前默认活跃局域网 IP（IPv4/IPv6）与主机名
- 支持查看完整网卡列表（IPv4/IPv6、子网掩码/CIDR、MAC 地址、虚拟/回环标签）
- 支持公网出口 IP 与归属地/运营商查询（多源自动回退，默认打开自动查询且可在设置中关闭）
- 支持回环/虚拟网卡/IPv6/链路本地地址筛选、关键词搜索、一键复制、快捷键（Enter 复制主 IP、R 刷新）与中英双语/深浅色主题

- Plugin ID: `com.xstarter.ip-viewer`
- SHA-256: `3b5f96ce19ea5ec3fb432eb1b89aec9c0028c877c4393259297e925532a82574`
