import { existsSync, readFileSync, writeFileSync } from 'node:fs';
/**
 * Extracts the release notes body for a specific SemVer version from CHANGELOG.md.
 * Expects headings like `## 1.1.0` or `## [1.1.0] - 2026-12-24`.
 */
export function extractChangelogForVersion(changelogPath, version) {
    if (!existsSync(changelogPath))
        return '';
    const content = readFileSync(changelogPath, 'utf8').replace(/\r\n/g, '\n');
    const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const headerRe = new RegExp(`^##\\s+\\[?v?${escaped}\\]?(?:\\s|$).*$`, 'm');
    const match = headerRe.exec(content);
    if (!match)
        return '';
    const afterHeader = content.slice(match.index + match[0].length);
    const nextHeading = afterHeader.search(/^##\s+/m);
    const section = nextHeading >= 0 ? afterHeader.slice(0, nextHeading) : afterHeader;
    return section.trim();
}
export function bumpSemver(current, releaseType) {
    if (/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(releaseType)) {
        return releaseType;
    }
    const core = current.split('-')[0] ?? '0.0.0';
    const [major = 0, minor = 0, patch = 0] = core.split('.').map((n) => Number.parseInt(n, 10) || 0);
    if (releaseType === 'major')
        return `${major + 1}.0.0`;
    if (releaseType === 'minor')
        return `${major}.${minor + 1}.0`;
    if (releaseType === 'patch')
        return `${major}.${minor}.${patch + 1}`;
    throw new Error(`Invalid bump target '${releaseType}'. Use patch, minor, major, or an explicit SemVer (e.g. 1.2.0).`);
}
export function prependChangelogSection(changelogPath, version) {
    const today = new Date().toISOString().slice(0, 10);
    const header = `## ${version} (${today})\n\n- TODO: 描述本次更新内容\n`;
    if (!existsSync(changelogPath)) {
        writeFileSync(changelogPath, `# Changelog\n\n${header}`, 'utf8');
        return;
    }
    const existing = readFileSync(changelogPath, 'utf8').replace(/\r\n/g, '\n');
    if (new RegExp(`^##\\s+\\[?v?${version.replace(/\./g, '\\.')}\\]?(?:\\s|$)`, 'm').test(existing)) {
        return;
    }
    if (existing.startsWith('# ')) {
        const firstNewline = existing.indexOf('\n');
        const title = existing.slice(0, firstNewline + 1);
        const rest = existing.slice(firstNewline + 1).replace(/^\n+/, '');
        writeFileSync(changelogPath, `${title}\n${header}\n${rest}`, 'utf8');
    }
    else {
        writeFileSync(changelogPath, `# Changelog\n\n${header}\n${existing}`, 'utf8');
    }
}
//# sourceMappingURL=changelog.js.map