export interface ZipEntry {
    relPath: string;
    data: Buffer;
}
export interface PackResult {
    outFile: string;
    fileCount: number;
    size: number;
    sha256: string;
    entries: string[];
}
export declare function collectFilesDeterministic(dir: string, base?: string): ZipEntry[];
/**
 * Builds a deterministic DEFLATE-compressed ZIP archive compatible with Rust `zip` crate.
 * Uses fixed DOS timestamps (1980-01-01 00:00:00) and sorted paths so identical inputs produce identical SHA-256.
 */
export declare function buildDeterministicZip(entries: ZipEntry[]): Buffer;
export declare function sha256Hex(buf: Buffer): string;
export declare function packDirectoryToXplugin(sourceDir: string, outFile: string): PackResult;
