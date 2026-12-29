import { normalizePlatformName, } from '@xstarter/plugin-sdk';
export function detectFallbackPlatform() {
    if (typeof navigator === 'undefined')
        return 'windows';
    const nav = navigator;
    const raw = `${nav.userAgentData?.platform ?? ''} ${navigator.platform ?? ''} ${navigator.userAgent ?? ''}`.toLowerCase();
    if (raw.includes('mac') || raw.includes('darwin'))
        return 'macos';
    if (raw.includes('linux') || raw.includes('x11'))
        return 'linux';
    return 'windows';
}
export function buildPlatformCapabilities(os, arch = 'unknown') {
    const normalized = normalizePlatformName(os) ?? detectFallbackPlatform();
    const isMac = normalized === 'macos';
    const isLinux = normalized === 'linux';
    const isWindows = normalized === 'windows';
    return {
        os: normalized,
        arch: arch || 'unknown',
        isWindows,
        isMac,
        isLinux,
        modKeyLabel: isMac ? '⌘' : 'Ctrl',
        isPrimaryModKey: (event) => (isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey),
    };
}
export async function resolvePlatformCapabilities(sdk) {
    if (!sdk?.platform?.getInfo) {
        return buildPlatformCapabilities();
    }
    try {
        const info = await sdk.platform.getInfo();
        return buildPlatformCapabilities(info?.os, info?.arch);
    }
    catch {
        return buildPlatformCapabilities();
    }
}
export function applyHostTheme(theme) {
    if (typeof document === 'undefined')
        return;
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) {
        meta.content = theme;
    }
    document.documentElement.style.colorScheme = theme;
    document.documentElement.dataset.theme = theme;
}
export function applyHostPlatform(os) {
    if (typeof document === 'undefined')
        return;
    document.documentElement.dataset.platform = os;
}
export function applyHostLanguage(lang, titles) {
    if (typeof document === 'undefined')
        return;
    document.documentElement.lang = lang;
    if (titles) {
        document.title = lang === 'zh-CN' ? titles.zh : titles.en;
    }
}
export function isImeComposing(event) {
    return Boolean(event.isComposing || event.key === 'Process' || event.keyCode === 229);
}
export function formatShortcut(platform, key, opts) {
    if (platform.isMac) {
        const displayKey = key === 'Enter' ? '↩' : key;
        return `${opts?.alt ? '⌥' : ''}${opts?.shift ? '⇧' : ''}${platform.modKeyLabel}${displayKey}`;
    }
    const parts = [platform.modKeyLabel];
    if (opts?.shift)
        parts.push('Shift');
    if (opts?.alt)
        parts.push('Alt');
    parts.push(key);
    return parts.join('+');
}
/**
 * Triggers a client-side text file download safely across WebView2, WKWebView, and WebKitGTK.
 * Defers URL.revokeObjectURL because WebKit initiates downloads asynchronously and aborts
 * if the blob URL is revoked synchronously right after click().
 */
export function downloadTextFile(filename, content, mimeType = 'text/plain;charset=utf-8') {
    if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof Blob === 'undefined') {
        return false;
    }
    try {
        const blob = new Blob([content], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = filename;
        anchor.rel = 'noopener';
        anchor.style.display = 'none';
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => {
            URL.revokeObjectURL(url);
        }, 4_000);
        return true;
    }
    catch {
        return false;
    }
}
/**
 * Computes viewport-aware fixed positioning for pure-DOM dropdown menus.
 * Flips above the trigger when bottom space is tight and clamps horizontal bounds inside the viewport.
 */
export function computeDropdownPlacement(triggerRect, viewport, options = {}) {
    const gap = options.gap ?? 4;
    const padding = options.padding ?? 8;
    const desiredHeight = options.desiredHeight ?? 260;
    const spaceBelow = Math.max(0, viewport.height - triggerRect.bottom - gap - padding);
    const spaceAbove = Math.max(0, triggerRect.top - gap - padding);
    const openBelow = spaceBelow >= Math.min(desiredHeight, 160) || spaceBelow >= spaceAbove;
    const availableVertical = openBelow ? spaceBelow : spaceAbove;
    const maxHeight = Math.max(96, Math.min(desiredHeight, availableVertical));
    const maxWidth = Math.max(120, viewport.width - padding * 2);
    const minWidth = Math.min(Math.max(triggerRect.width, 96), maxWidth);
    const estimatedWidth = Math.min(Math.max(options.preferredWidth ?? minWidth, minWidth), maxWidth);
    let left = triggerRect.left;
    if (left + estimatedWidth > viewport.width - padding) {
        left = viewport.width - padding - estimatedWidth;
    }
    if (left < padding) {
        left = padding;
    }
    if (openBelow) {
        return {
            placement: 'bottom',
            top: Math.round(triggerRect.bottom + gap),
            left: Math.round(left),
            minWidth: Math.round(minWidth),
            maxWidth: Math.round(maxWidth),
            maxHeight: Math.round(maxHeight),
        };
    }
    return {
        placement: 'top',
        bottom: Math.round(viewport.height - triggerRect.top + gap),
        left: Math.round(left),
        minWidth: Math.round(minWidth),
        maxWidth: Math.round(maxWidth),
        maxHeight: Math.round(maxHeight),
    };
}
//# sourceMappingURL=runtime.js.map