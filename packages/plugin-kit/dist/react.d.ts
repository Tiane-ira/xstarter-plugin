import { Component, type ErrorInfo, type ReactNode, type RefObject } from 'react';
import { type TriggerInputPayload, type XStarterSDK } from '@xstarter/plugin-sdk';
import { type PlatformCapabilities, type PluginLanguage, type PluginTheme } from './runtime.js';
export interface XsSelectOption<T extends string | number = string> {
    value: T;
    label: string;
    disabled?: boolean;
}
export interface XsSelectProps<T extends string | number = string> {
    value: T | '';
    options: ReadonlyArray<XsSelectOption<T>>;
    onChange: (value: T) => void;
    placeholder?: string;
    ariaLabel?: string;
    id?: string;
    className?: string;
    disabled?: boolean;
    maxMenuHeight?: number;
}
/**
 * Pure-DOM accessible dropdown selector designed for cross-platform xstarter WebViews.
 *
 * Avoids native `<select>` elements because on Linux (Tauri / WebKitGTK), native `<select>`
 * spawns an unmanaged GTK popup window (`GtkMenu`), which steals OS focus from frameless
 * hide-on-blur launcher windows (hiding the plugin page while leaving an orphaned dropdown)
 * and can trigger WebKitGTK DMA-BUF / iframe compositing blank screens.
 */
export declare function XsSelect<T extends string | number = string>({ value, options, onChange, placeholder, ariaLabel, id, className, disabled, maxMenuHeight, }: XsSelectProps<T>): import("react").JSX.Element;
export interface PluginErrorBoundaryProps {
    children: ReactNode;
    pluginName?: string;
}
interface PluginErrorBoundaryState {
    error: Error | null;
}
/**
 * Catches unexpected runtime errors so plugins never white-screen inside the host WebView.
 */
export declare class PluginErrorBoundary extends Component<PluginErrorBoundaryProps, PluginErrorBoundaryState> {
    state: PluginErrorBoundaryState;
    static getDerivedStateFromError(error: Error): PluginErrorBoundaryState;
    componentDidCatch(error: Error, info: ErrorInfo): void;
    private handleReset;
    render(): ReactNode;
}
export interface UsePluginHostOptions {
    titles?: {
        zh: string;
        en: string;
    };
    onTriggerInput?: (payload: TriggerInputPayload) => void;
    onQueryChange?: (query: string) => void;
    onReady?: (sdk: XStarterSDK) => void;
}
export interface PluginHostState {
    sdkRef: RefObject<XStarterSDK | null>;
    lang: PluginLanguage;
    isZh: boolean;
    theme: PluginTheme;
    platform: PlatformCapabilities;
}
/**
 * Shared React hook that initializes the xstarter SDK bridge, syncs host theme/language/platform
 * onto `<html>` (`data-theme`, `data-platform`, `lang`, `color-scheme`), and exposes stable callbacks.
 */
export declare function usePluginHost(options?: UsePluginHostOptions): PluginHostState;
export {};
