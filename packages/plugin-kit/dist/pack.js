import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { deflateRawSync } from 'node:zlib';
function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
        c ^= buf[i];
        for (let k = 0; k < 8; k++) {
            c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
        }
    }
    return (c ^ 0xffffffff) >>> 0;
}
export function collectFilesDeterministic(dir, base = dir) {
    const results = [];
    const names = readdirSync(dir).sort((a, b) => a.localeCompare(b));
    for (const name of names) {
        if (name === 'node_modules' || name === '.git' || name === '.DS_Store')
            continue;
        const full = join(dir, name);
        const st = statSync(full);
        if (st.isDirectory()) {
            results.push(...collectFilesDeterministic(full, base));
        }
        else if (st.isFile()) {
            results.push({
                relPath: relative(base, full).replace(/\\/g, '/'),
                data: readFileSync(full),
            });
        }
    }
    return results;
}
/**
 * Builds a deterministic DEFLATE-compressed ZIP archive compatible with Rust `zip` crate.
 * Uses fixed DOS timestamps (1980-01-01 00:00:00) and sorted paths so identical inputs produce identical SHA-256.
 */
export function buildDeterministicZip(entries) {
    const sorted = [...entries].sort((a, b) => a.relPath.localeCompare(b.relPath));
    const localParts = [];
    const centralParts = [];
    let offset = 0;
    for (const entry of sorted) {
        const nameBuf = Buffer.from(entry.relPath, 'utf8');
        const raw = entry.data;
        const deflated = deflateRawSync(raw, { level: 9 });
        const useDeflate = deflated.length < raw.length;
        const method = useDeflate ? 8 : 0; // 8 = DEFLATE, 0 = STORE
        const payload = useDeflate ? deflated : raw;
        const crc = crc32(raw);
        const localHeader = Buffer.alloc(30);
        localHeader.writeUInt32LE(0x04034b50, 0);
        localHeader.writeUInt16LE(20, 4); // version needed
        localHeader.writeUInt16LE(0x0800, 6); // UTF-8 flag
        localHeader.writeUInt16LE(method, 8);
        localHeader.writeUInt16LE(0, 10); // fixed mod time
        localHeader.writeUInt16LE(0x0021, 12); // fixed mod date (1980-01-01)
        localHeader.writeUInt32LE(crc, 14);
        localHeader.writeUInt32LE(payload.length, 18);
        localHeader.writeUInt32LE(raw.length, 22);
        localHeader.writeUInt16LE(nameBuf.length, 26);
        localHeader.writeUInt16LE(0, 28);
        localParts.push(localHeader, nameBuf, payload);
        const centralHeader = Buffer.alloc(46);
        centralHeader.writeUInt32LE(0x02014b50, 0);
        centralHeader.writeUInt16LE(20, 4); // version made by
        centralHeader.writeUInt16LE(20, 6); // version needed
        centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
        centralHeader.writeUInt16LE(method, 10);
        centralHeader.writeUInt16LE(0, 12);
        centralHeader.writeUInt16LE(0x0021, 14);
        centralHeader.writeUInt32LE(crc, 16);
        centralHeader.writeUInt32LE(payload.length, 20);
        centralHeader.writeUInt32LE(raw.length, 24);
        centralHeader.writeUInt16LE(nameBuf.length, 28);
        centralHeader.writeUInt16LE(0, 30);
        centralHeader.writeUInt16LE(0, 32);
        centralHeader.writeUInt16LE(0, 34);
        centralHeader.writeUInt16LE(0, 36);
        centralHeader.writeUInt32LE(0, 38);
        centralHeader.writeUInt32LE(offset, 42);
        centralParts.push(centralHeader, nameBuf);
        offset += localHeader.length + nameBuf.length + payload.length;
    }
    const centralDir = Buffer.concat(centralParts);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(sorted.length, 8);
    eocd.writeUInt16LE(sorted.length, 10);
    eocd.writeUInt32LE(centralDir.length, 12);
    eocd.writeUInt32LE(offset, 16);
    eocd.writeUInt16LE(0, 20);
    return Buffer.concat([...localParts, centralDir, eocd]);
}
export function sha256Hex(buf) {
    return createHash('sha256').update(buf).digest('hex');
}
export function packDirectoryToXplugin(sourceDir, outFile) {
    const files = collectFilesDeterministic(sourceDir);
    if (!files.some((f) => f.relPath === 'manifest.json')) {
        throw new Error(`Cannot pack ${sourceDir}: missing manifest.json at directory root`);
    }
    const zipBuf = buildDeterministicZip(files);
    mkdirSync(dirname(outFile), { recursive: true });
    writeFileSync(outFile, zipBuf);
    return {
        outFile,
        fileCount: files.length,
        size: zipBuf.length,
        sha256: sha256Hex(zipBuf),
        entries: files.map((f) => f.relPath),
    };
}
//# sourceMappingURL=pack.js.map