import { type PluginManifest } from '@xstarter/plugin-sdk';
export interface ManifestValidationResult {
    valid: boolean;
    errors: string[];
    warnings: string[];
    manifest?: PluginManifest;
}
export declare function validatePluginId(id: unknown): string | null;
export declare function isValidSemver(version: unknown): version is string;
export declare function validateManifestObject(raw: unknown, options?: {
    assetRootDir?: string;
    checkBuiltEntries?: boolean;
}): ManifestValidationResult;
export declare function loadAndValidateManifestFile(manifestPath: string, options?: {
    assetRootDir?: string;
    checkBuiltEntries?: boolean;
}): ManifestValidationResult;
