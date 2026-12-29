import { type PluginPlatform, type XStarterSDK } from '@xstarter/plugin-sdk';
export type PluginTheme = 'light' | 'dark';
export type PluginLanguage = 'zh-CN' | 'en-US';
export interface PlatformCapabilities {
    os: PluginPlatform;
    arch: string;
    isWindows: boolean;
    isMac: boolean;
    isLinux: boolean;
    /** Display label for the primary shortcut modifier ('⌘' on macOS, 'Ctrl' on Windows/Linux). */
    modKeyLabel: '⌘' | 'Ctrl';
    /** True when the platform's primary shortcut modifier is pressed (Cmd on macOS, Ctrl on Win/Linux). */
    isPrimaryModKey: (event: {
        ctrlKey: boolean;
        metaKey: boolean;
    }) => boolean;
}
export declare function detectFallbackPlatform(): PluginPlatform;
export declare function buildPlatformCapabilities(os?: string | null, arch?: string): PlatformCapabilities;
export declare function resolvePlatformCapabilities(sdk?: Pick<XStarterSDK, 'platform'> | null): Promise<PlatformCapabilities>;
export declare function applyHostTheme(theme: PluginTheme): void;
export declare function applyHostPlatform(os: PluginPlatform): void;
export declare function applyHostLanguage(lang: PluginLanguage, titles?: {
    zh: string;
    en: string;
}): void;
export declare function isImeComposing(event: {
    isComposing?: boolean;
    key?: string;
    keyCode?: number;
}): boolean;
export declare function formatShortcut(platform: Pick<PlatformCapabilities, 'isMac' | 'modKeyLabel'>, key: string, opts?: {
    shift?: boolean;
    alt?: boolean;
}): string;
/**
 * Triggers a client-side text file download safely across WebView2, WKWebView, and WebKitGTK.
 * Defers URL.revokeObjectURL because WebKit initiates downloads asynchronously and aborts
 * if the blob URL is revoked synchronously right after click().
 */
export declare function downloadTextFile(filename: string, content: string, mimeType?: string): boolean;
export interface RectLike {
    top: number;
    bottom: number;
    left: number;
    right: number;
    width: number;
    height: number;
}
export interface DropdownPlacement {
    placement: 'bottom' | 'top';
    top?: number;
    bottom?: number;
    left: number;
    minWidth: number;
    maxWidth: number;
    maxHeight: number;
}
/**
 * Computes viewport-aware fixed positioning for pure-DOM dropdown menus.
 * Flips above the trigger when bottom space is tight and clamps horizontal bounds inside the viewport.
 */
export declare function computeDropdownPlacement(triggerRect: RectLike, viewport: {
    width: number;
    height: number;
}, options?: {
    desiredHeight?: number;
    preferredWidth?: number;
    gap?: number;
    padding?: number;
}): DropdownPlacement;
