import type { UserConfig } from 'vite';
export interface PluginViteOptions {
    pluginDir: string;
    /** Enable @vitejs/plugin-react (default: true). Set false for Vanilla TS plugins. */
    react?: boolean;
    /** Optional custom Vite config overrides. */
    vite?: UserConfig;
}
export declare function createPluginViteConfig(options: PluginViteOptions): UserConfig;
