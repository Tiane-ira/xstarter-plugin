/**
 * Extracts the release notes body for a specific SemVer version from CHANGELOG.md.
 * Expects headings like `## 1.1.0` or `## [1.1.0] - 2026-12-24`.
 */
export declare function extractChangelogForVersion(changelogPath: string, version: string): string;
export declare function bumpSemver(current: string, releaseType: string): string;
export declare function prependChangelogSection(changelogPath: string, version: string): void;
