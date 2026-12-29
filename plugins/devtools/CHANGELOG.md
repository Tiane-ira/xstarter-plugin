# Changelog

## 0.1.1 (2026-12-29)

- Adopted `@xstarter-plugin/kit` shared `usePluginHost`, `PluginErrorBoundary`, and pure-DOM `XsSelect` dropdowns for better cross-platform WebView stability (Windows/macOS/Linux)
- Improved cross-platform keyboard shortcuts, IME composition handling, and WebKit-safe key file downloads
- Hardened timestamp timezone, relative time, and duration formatting with graceful fallbacks on minimal ICU runtimes

## 0.1.0 (2026-12-24)

- Initial release of DevTools (`开发工具箱`) plugin
- Added Codec & Hash tool (Base64/Base64URL, URL Component/URI, Unicode, HTML Entities, Hex, JWT decode, MD5/SHA-1/SHA-256/SHA-512)
- Added Cron Expression tool (5/6/7-field Linux/Spring/Quartz support, visual field builder, zh-CN/en-US explanation, next execution times, presets)
- Added Timestamp & Timezone tool (live clock, auto-precision bidirectional conversion, IANA timezones, batch conversion, date offset & difference calculator)
- Added Key & Secret Generator tool (RSA, ECDSA, ECDH, Ed25519 with PEM/JWK/OpenSSH, AES/HMAC symmetric keys, UUID v4/ULID, strong password & API secret generator)
