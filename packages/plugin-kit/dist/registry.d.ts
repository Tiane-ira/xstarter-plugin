import type { PluginRegistryIndex } from '@xstarter/plugin-sdk';
export interface ReleaseArtifactMeta {
    slug: string;
    version: string;
    downloadUrl: string;
    sha256: string;
    size: number;
    publishedAt: string;
    changelog?: string;
}
export interface BuildRegistryOptions {
    repoRoot: string;
    outDir: string;
    repositoryUrl: string;
    pagesBaseUrl: string;
    releases: Record<string, ReleaseArtifactMeta>;
}
export declare function buildRegistrySite(options: BuildRegistryOptions): PluginRegistryIndex;
