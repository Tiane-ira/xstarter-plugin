import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareSemver } from '@xstarter/plugin-sdk';
import {
  buildRegistrySite,
  extractChangelogForVersion,
  loadAndValidateManifestFile,
  packDirectoryToXplugin,
  sha256Hex,
} from '../packages/plugin-kit/dist/index.js';

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const repoSlug = process.env.GITHUB_REPOSITORY || 'Tiane-ira/xstarter-plugin';
const [owner = 'Tiane-ira', repoName = 'xstarter-plugin'] = repoSlug.split('/');
const repositoryUrl = `https://github.com/${repoSlug}`;
const pagesBaseUrl = `https://${owner.toLowerCase()}.github.io/${repoName}`;
const reindexOnly = String(process.env.REINDEX_ONLY || 'false').toLowerCase() === 'true';

function ghJson(args) {
  const out = execFileSync('gh', args, { cwd: repoRoot, encoding: 'utf8' });
  return JSON.parse(out);
}

async function fetchBuffer(url) {
  const headers = {};
  if (process.env.GH_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GH_TOKEN}`;
  }
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`Failed to fetch ${url}: HTTP ${res.status}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

async function main() {
  const allReleases = ghJson(['api', '--paginate', '--slurp', `repos/${repoSlug}/releases`]).flat();
  const tagRe = /^([a-z0-9-]+)@(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/;

  // Map slug -> highest existing GitHub release
  const existingLatest = new Map();
  for (const rel of allReleases) {
    if (rel.draft) continue;
    const match = tagRe.exec(rel.tag_name || '');
    if (!match) continue;
    const [, slug, version] = match;
    const prev = existingLatest.get(slug);
    if (!prev || compareSemver(version, prev.version) > 0) {
      existingLatest.set(slug, { version, release: rel });
    }
  }

  const pluginsDir = join(repoRoot, 'plugins');
  const slugs = existsSync(pluginsDir)
    ? readdirSync(pluginsDir)
        .filter((d) => existsSync(join(pluginsDir, d, 'manifest.json')))
        .sort((a, b) => a.localeCompare(b))
    : [];

  const outPackagesDir = join(repoRoot, 'dist-packages');
  mkdirSync(outPackagesDir, { recursive: true });

  const registryReleases = {};

  for (const slug of slugs) {
    const pluginDir = join(pluginsDir, slug);
    const validation = loadAndValidateManifestFile(join(pluginDir, 'manifest.json'), {
      assetRootDir: pluginDir,
    });
    if (!validation.valid || !validation.manifest) {
      throw new Error(`Invalid manifest for ${slug}: ${validation.errors.join('; ')}`);
    }

    const manifest = validation.manifest;
    const currentVersion = manifest.version;
    const prev = existingLatest.get(slug);

    if (prev && compareSemver(currentVersion, prev.version) < 0) {
      throw new Error(
        `Version regression detected for '${slug}': manifest (${currentVersion}) < latest release (${prev.version})`,
      );
    }

    const needsRelease = !reindexOnly && (!prev || compareSemver(currentVersion, prev.version) > 0);

    if (needsRelease) {
      console.log(`==> Publishing ${slug}@${currentVersion}...`);
      execFileSync('pnpm', ['build'], { cwd: pluginDir, stdio: 'inherit' });

      const builtDir = existsSync(join(pluginDir, 'dist', 'manifest.json'))
        ? join(pluginDir, 'dist')
        : pluginDir;

      const assetName = `${slug}-${currentVersion}.xplugin`;
      const xpluginPath = join(outPackagesDir, assetName);
      const packed = packDirectoryToXplugin(builtDir, xpluginPath);

      const shaFilePath = `${xpluginPath}.sha256`;
      writeFileSync(shaFilePath, `${packed.sha256}  ${assetName}\n`, 'utf8');

      const changelog =
        extractChangelogForVersion(join(pluginDir, 'CHANGELOG.md'), currentVersion) ||
        `Release ${manifest.name} v${currentVersion}`;

      const tag = `${slug}@${currentVersion}`;
      const notesPath = join(outPackagesDir, `${slug}-${currentVersion}.notes.md`);
      writeFileSync(
        notesPath,
        `## ${manifest.name} v${currentVersion}\n\n${changelog}\n\n- Plugin ID: \`${manifest.id}\`\n- SHA-256: \`${packed.sha256}\`\n`,
        'utf8',
      );

      execFileSync(
        'gh',
        [
          'release',
          'create',
          tag,
          xpluginPath,
          shaFilePath,
          '--repo',
          repoSlug,
          '--title',
          `${manifest.name} v${currentVersion}`,
          '--notes-file',
          notesPath,
        ],
        { cwd: repoRoot, stdio: 'inherit' },
      );

      const downloadUrl = `${repositoryUrl}/releases/download/${tag}/${assetName}`;
      registryReleases[slug] = {
        slug,
        version: currentVersion,
        downloadUrl,
        sha256: packed.sha256,
        size: packed.size,
        publishedAt: new Date().toISOString(),
        changelog,
      };
    } else if (prev) {
      const rel = prev.release;
      const xpluginAsset = (rel.assets || []).find((a) => a.name.endsWith('.xplugin'));
      if (!xpluginAsset) {
        console.warn(`WARN: Existing release ${rel.tag_name} has no .xplugin asset, skipping.`);
        continue;
      }

      const shaAsset = (rel.assets || []).find((a) => a.name === `${xpluginAsset.name}.sha256`);
      let sha256 = '';
      if (shaAsset) {
        const rawSha = (await fetchBuffer(shaAsset.browser_download_url)).toString('utf8').trim();
        sha256 = rawSha.split(/\s+/)[0] || '';
      }
      if (!/^[a-f0-9]{64}$/i.test(sha256)) {
        const buf = await fetchBuffer(xpluginAsset.browser_download_url);
        sha256 = sha256Hex(buf);
      }

      registryReleases[slug] = {
        slug,
        version: prev.version,
        downloadUrl: xpluginAsset.browser_download_url,
        sha256,
        size: xpluginAsset.size,
        publishedAt: rel.published_at || rel.created_at || new Date().toISOString(),
        changelog: extractChangelogForVersion(join(pluginDir, 'CHANGELOG.md'), prev.version),
      };
    }
  }

  const outDir = join(repoRoot, 'registry-dist');
  const index = buildRegistrySite({
    repoRoot,
    outDir,
    repositoryUrl,
    pagesBaseUrl,
    releases: registryReleases,
  });

  console.log(`Built registry index (${index.plugins.length} plugin(s)) -> ${join(outDir, 'registry', 'index.json')}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
