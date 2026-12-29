import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bumpSemver, extractChangelogForVersion } from './changelog.js';
import { buildDeterministicZip, packDirectoryToXplugin, sha256Hex } from './pack.js';
import { buildPlatformCapabilities, computeDropdownPlacement, formatShortcut, isImeComposing, } from './runtime.js';
import { validateManifestObject, validatePluginId } from './schema.js';
describe('schema validation', () => {
    it('enforces plugin id rules matching xstarter host', () => {
        expect(validatePluginId('com.xstarter.json-formatter')).toBeNull();
        expect(validatePluginId('builtin.evil')).not.toBeNull();
        expect(validatePluginId('../escape')).not.toBeNull();
        expect(validatePluginId('UpperCase')).not.toBeNull();
    });
    it('validates a full plugin manifest with minHostVersion', () => {
        const res = validateManifestObject({
            id: 'com.xstarter.sample',
            name: 'Sample',
            version: '1.0.0',
            apiVersion: '1',
            minHostVersion: '0.1.0',
            description: 'Sample plugin',
            author: 'Tiane-ira',
            platforms: ['windows', 'macos', 'linux'],
            modes: ['view'],
            entry: { view: 'index.html' },
            triggers: [{ id: 'open', label: 'Sample', keywords: ['sample'], mode: 'view' }],
            permissions: ['storage'],
            settingsSchema: [],
        });
        expect(res.valid).toBe(true);
        expect(res.errors).toEqual([]);
    });
    it('rejects missing view entry when view mode is declared', () => {
        const res = validateManifestObject({
            id: 'com.xstarter.bad',
            name: 'Bad',
            version: '1.0.0',
            apiVersion: '1',
            description: 'Bad',
            author: 'Tiane-ira',
            modes: ['view'],
            triggers: [],
            permissions: [],
            settingsSchema: [],
        });
        expect(res.valid).toBe(false);
        expect(res.errors.some((e) => e.includes('entry.view'))).toBe(true);
    });
});
describe('deterministic xplugin packager', () => {
    it('produces identical SHA-256 across repeated builds', () => {
        const entries = [
            { relPath: 'b.txt', data: Buffer.from('hello world '.repeat(50)) },
            { relPath: 'manifest.json', data: Buffer.from('{"id":"com.test.a"}') },
        ];
        const z1 = buildDeterministicZip(entries);
        const z2 = buildDeterministicZip([...entries].reverse());
        expect(sha256Hex(z1)).toBe(sha256Hex(z2));
        // ZIP local header signature PK\x03\x04
        expect(z1.readUInt32LE(0)).toBe(0x04034b50);
    });
    it('packs a directory and reports sha256 and entries', () => {
        const dir = mkdtempSync(join(tmpdir(), 'xplugin-pack-'));
        try {
            writeFileSync(join(dir, 'manifest.json'), '{"id":"com.test.p"}');
            writeFileSync(join(dir, 'index.html'), '<h1>ok</h1>');
            const out = join(dir, 'out.xplugin');
            const res = packDirectoryToXplugin(dir, out);
            expect(res.fileCount).toBe(2);
            expect(res.sha256).toHaveLength(64);
            expect(res.entries).toEqual(['index.html', 'manifest.json']);
        }
        finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
describe('changelog and semver helpers', () => {
    it('bumps semver versions properly', () => {
        expect(bumpSemver('1.2.3', 'patch')).toBe('1.2.4');
        expect(bumpSemver('1.2.3', 'minor')).toBe('1.3.0');
        expect(bumpSemver('1.2.3', 'major')).toBe('2.0.0');
        expect(bumpSemver('1.2.3', '2.5.0-beta.1')).toBe('2.5.0-beta.1');
    });
    it('extracts matching version section from CHANGELOG.md', () => {
        const dir = mkdtempSync(join(tmpdir(), 'xplugin-cl-'));
        try {
            const p = join(dir, 'CHANGELOG.md');
            writeFileSync(p, `# Changelog\n\n## 1.1.0 (2026-12-24)\n\n- Added tree view\n- Fixed theme sync\n\n## 1.0.0 (2026-12-01)\n\n- Initial\n`);
            expect(extractChangelogForVersion(p, '1.1.0')).toBe('- Added tree view\n- Fixed theme sync');
            expect(extractChangelogForVersion(p, '1.0.0')).toBe('- Initial');
        }
        finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
describe('cross-platform runtime utilities', () => {
    it('normalizes OS capabilities and primary modifier keys', () => {
        const mac = buildPlatformCapabilities('darwin', 'arm64');
        expect(mac.os).toBe('macos');
        expect(mac.isMac).toBe(true);
        expect(mac.modKeyLabel).toBe('⌘');
        expect(mac.isPrimaryModKey({ metaKey: true, ctrlKey: false })).toBe(true);
        expect(mac.isPrimaryModKey({ metaKey: false, ctrlKey: true })).toBe(false);
        expect(formatShortcut(mac, 'Enter')).toBe('⌘↩');
        expect(formatShortcut(mac, 'M', { shift: true })).toBe('⇧⌘M');
        const linux = buildPlatformCapabilities('linux', 'x86_64');
        expect(linux.os).toBe('linux');
        expect(linux.isLinux).toBe(true);
        expect(linux.modKeyLabel).toBe('Ctrl');
        expect(linux.isPrimaryModKey({ metaKey: false, ctrlKey: true })).toBe(true);
        expect(formatShortcut(linux, 'Enter')).toBe('Ctrl+Enter');
        expect(formatShortcut(linux, 'M', { shift: true })).toBe('Ctrl+Shift+M');
    });
    it('detects IME composition across browsers/WebViews', () => {
        expect(isImeComposing({ isComposing: true })).toBe(true);
        expect(isImeComposing({ key: 'Process' })).toBe(true);
        expect(isImeComposing({ keyCode: 229 })).toBe(true);
        expect(isImeComposing({ isComposing: false, key: 'Enter', keyCode: 13 })).toBe(false);
    });
    it('positions pure-DOM dropdown below trigger and flips above near viewport bottom', () => {
        const below = computeDropdownPlacement({ top: 40, bottom: 72, left: 20, right: 160, width: 140, height: 32 }, { width: 800, height: 600 });
        expect(below.placement).toBe('bottom');
        expect(below.top).toBe(76);
        expect(below.left).toBe(20);
        expect(below.minWidth).toBe(140);
        const flipped = computeDropdownPlacement({ top: 520, bottom: 552, left: 680, right: 790, width: 110, height: 32 }, { width: 800, height: 600 }, { preferredWidth: 200 });
        expect(flipped.placement).toBe('top');
        expect(flipped.bottom).toBe(84);
        expect(flipped.left).toBe(592);
        expect(flipped.maxHeight).toBeLessThanOrEqual(260);
    });
});
//# sourceMappingURL=kit.test.js.map