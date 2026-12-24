import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const libsDir = join(root, 'libs');
const targetTgz = join(libsDir, 'xstarter-plugin-sdk.tgz');
const metaPath = join(libsDir, 'sdk-version.json');
const workspacePath = join(root, 'pnpm-workspace.yaml');
const xstarterRoot = resolve(root, '..', 'xstarter');
const localSdkDir = join(xstarterRoot, 'packages', 'plugin-sdk');

const args = process.argv.slice(2);
const fromUrlIdx = args.indexOf('--from-url');
const fromUrl = fromUrlIdx >= 0 ? args[fromUrlIdx + 1] : undefined;

function setWorkspaceOverride(specifier) {
  const raw = readFileSync(workspacePath, 'utf8').replace(/\r\n/g, '\n');
  const line = `  "@xstarter/plugin-sdk": "${specifier}"`;
  const overrideLineRe = /^  "@xstarter\/plugin-sdk":.*$/m;
  let next;
  if (overrideLineRe.test(raw)) {
    next = raw.replace(overrideLineRe, line);
  } else if (/^overrides:/m.test(raw)) {
    next = raw.replace(/^overrides:\n/m, `overrides:\n${line}\n`);
  } else {
    next = `${raw.trimEnd()}\n\noverrides:\n${line}\n`;
  }
  writeFileSync(workspacePath, next, 'utf8');
}

function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

async function syncFromUrl(url) {
  console.log(`Downloading SDK lib package from ${url}...`);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to download ${url}: HTTP ${res.status}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  mkdirSync(libsDir, { recursive: true });
  writeFileSync(targetTgz, buf);
  const sha256 = sha256File(targetTgz);
  writeFileSync(
    metaPath,
    JSON.stringify(
      {
        name: '@xstarter/plugin-sdk',
        source: url,
        size: buf.length,
        sha256,
        syncedAt: new Date().toISOString(),
      },
      null,
      2,
    ) + '\n',
    'utf8',
  );
  setWorkspaceOverride('file:./libs/xstarter-plugin-sdk.tgz');
  console.log(`Synced -> ${targetTgz} (${buf.length} B, sha256=${sha256})`);
}

function syncFromLocalRepo() {
  if (!existsSync(localSdkDir)) {
    throw new Error(
      `Local xstarter SDK not found at ${localSdkDir}. Pass --from-url <tgz-url> to download from GitHub Releases.`,
    );
  }
  const sdkPkg = JSON.parse(readFileSync(join(localSdkDir, 'package.json'), 'utf8'));
  const tempPackDir = mkdtempSync(join(tmpdir(), 'xstarter-sdk-pack-'));
  try {
    console.log(`Building & packing @xstarter/plugin-sdk@${sdkPkg.version} from ${localSdkDir}...`);
    execFileSync('pnpm', ['--filter', '@xstarter/plugin-sdk', 'build'], {
      cwd: xstarterRoot,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    execFileSync(
      'pnpm',
      ['--filter', '@xstarter/plugin-sdk', 'pack', '--pack-destination', tempPackDir],
      {
        cwd: xstarterRoot,
        stdio: 'inherit',
        shell: process.platform === 'win32',
      },
    );

    const tgzName = readdirSync(tempPackDir).find((f) => f.endsWith('.tgz'));
    if (!tgzName) {
      throw new Error(`No .tgz artifact produced in ${tempPackDir}`);
    }

    mkdirSync(libsDir, { recursive: true });
    copyFileSync(join(tempPackDir, tgzName), targetTgz);
    const size = readFileSync(targetTgz).length;
    const sha256 = sha256File(targetTgz);

    writeFileSync(
      metaPath,
      JSON.stringify(
        {
          name: sdkPkg.name,
          version: sdkPkg.version,
          source: '../xstarter/packages/plugin-sdk',
          size,
          sha256,
          syncedAt: new Date().toISOString(),
        },
        null,
        2,
      ) + '\n',
      'utf8',
    );
    setWorkspaceOverride('file:./libs/xstarter-plugin-sdk.tgz');
    console.log(`Synced @xstarter/plugin-sdk@${sdkPkg.version} -> libs/xstarter-plugin-sdk.tgz (${size} B)`);
  } finally {
    rmSync(tempPackDir, { recursive: true, force: true });
  }
}

async function main() {
  if (fromUrl) {
    await syncFromUrl(fromUrl);
  } else {
    syncFromLocalRepo();
  }
  console.log('Run `pnpm install` to refresh workspace dependencies and lockfile.');
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
