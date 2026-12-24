import { copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import type { PluginManifest, PluginRegistryEntry, PluginRegistryIndex } from '@xstarter/plugin-sdk';
import { extractChangelogForVersion } from './changelog.js';
import { loadAndValidateManifestFile } from './schema.js';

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

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function findPluginIconFile(pluginDir: string, iconRel: string): string | null {
  const clean = iconRel.replace(/^\/+/, '');
  for (const candidate of [join(pluginDir, 'public', clean), join(pluginDir, 'dist', clean), join(pluginDir, clean)]) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

function renderCatalogHtml(index: PluginRegistryIndex, pagesBaseUrl: string): string {
  const base = pagesBaseUrl.replace(/\/+$/, '');
  const cards = index.plugins
    .map(
      (p) => `
      <article class="card">
        <div class="card-head">
          ${p.iconUrl ? `<img class="icon" src="${escapeHtml(p.iconUrl)}" alt="${escapeHtml(p.name)}" />` : '<div class="icon placeholder">P</div>'}
          <div>
            <h2>${escapeHtml(p.name)} <span class="ver">v${escapeHtml(p.version)}</span></h2>
            <div class="id">${escapeHtml(p.id)}</div>
          </div>
        </div>
        <p class="desc">${escapeHtml(p.description)}</p>
        <div class="meta">
          <span>平台: ${(p.platforms && p.platforms.length > 0 ? p.platforms : ['windows', 'macos', 'linux']).join(' / ')}</span>
          ${p.minHostVersion ? `<span>最低宿主: v${escapeHtml(p.minHostVersion)}</span>` : ''}
        </div>
        <div class="actions">
          <a class="btn" href="${escapeHtml(p.downloadUrl)}">下载 .xplugin</a>
          ${p.homepage ? `<a class="btn ghost" href="${escapeHtml(p.homepage)}" target="_blank" rel="noreferrer">源码</a>` : ''}
        </div>
      </article>`,
    )
    .join('\n');

  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>xstarter 插件市场索引</title>
    <style>
      :root { color-scheme: light dark; font-family: system-ui, -apple-system, sans-serif; }
      body { max-width: 920px; margin: 0 auto; padding: 32px 20px; line-height: 1.5; }
      header { margin-bottom: 24px; }
      code { background: rgba(127,127,127,.15); padding: 2px 6px; border-radius: 4px; font-size: 0.9em; }
      .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 16px; }
      .card { border: 1px solid rgba(127,127,127,.25); border-radius: 12px; padding: 16px; display: flex; flex-direction: column; gap: 10px; }
      .card-head { display: flex; gap: 12px; align-items: center; }
      .icon { width: 40px; height: 40px; border-radius: 8px; object-fit: contain; }
      .icon.placeholder { display: grid; place-items: center; background: #4f46e5; color: #fff; font-weight: 700; }
      h2 { margin: 0; font-size: 16px; }
      .ver { font-size: 12px; opacity: 0.7; font-weight: 500; }
      .id { font-size: 12px; opacity: 0.65; font-family: ui-monospace, monospace; }
      .desc { margin: 0; font-size: 13.5px; opacity: 0.9; flex: 1; }
      .meta { font-size: 12px; opacity: 0.7; display: flex; gap: 12px; flex-wrap: wrap; }
      .actions { display: flex; gap: 8px; }
      .btn { text-decoration: none; font-size: 13px; padding: 6px 12px; border-radius: 6px; background: #4f46e5; color: #fff; }
      .btn.ghost { background: transparent; color: inherit; border: 1px solid rgba(127,127,127,.35); }
    </style>
  </head>
  <body>
    <header>
      <h1>xstarter 官方外置插件市场</h1>
      <p>索引地址：<code>${escapeHtml(base)}/registry/index.json</code> · 共 ${index.plugins.length} 个插件 · 更新时间：${escapeHtml(index.generatedAt)}</p>
    </header>
    <main class="grid">${cards}</main>
  </body>
</html>
`;
}

export function buildRegistrySite(options: BuildRegistryOptions): PluginRegistryIndex {
  const pluginsRoot = join(options.repoRoot, 'plugins');
  const outRegistryDir = join(options.outDir, 'registry');
  const outIconsDir = join(options.outDir, 'icons');
  mkdirSync(outRegistryDir, { recursive: true });
  mkdirSync(outIconsDir, { recursive: true });

  const pagesBase = options.pagesBaseUrl.replace(/\/+$/, '');
  const slugs = existsSync(pluginsRoot)
    ? readdirSync(pluginsRoot).sort((a, b) => a.localeCompare(b))
    : [];

  const entries: PluginRegistryEntry[] = [];

  for (const slug of slugs) {
    const pluginDir = join(pluginsRoot, slug);
    const manifestPath = join(pluginDir, 'manifest.json');
    if (!existsSync(manifestPath)) continue;

    const release = options.releases[slug];
    if (!release) {
      // Plugin has not been released yet; skip from published registry
      continue;
    }

    const res = loadAndValidateManifestFile(manifestPath, { assetRootDir: pluginDir });
    if (!res.valid || !res.manifest) {
      throw new Error(`Invalid manifest for ${slug}: ${res.errors.join('; ')}`);
    }
    const manifest: PluginManifest = res.manifest;

    let iconUrl: string | null = null;
    if (manifest.icon) {
      const iconFile = findPluginIconFile(pluginDir, manifest.icon);
      if (iconFile) {
        const ext = extname(iconFile) || '.svg';
        const iconOutName = `${manifest.id}${ext}`;
        copyFileSync(iconFile, join(outIconsDir, iconOutName));
        iconUrl = `${pagesBase}/icons/${iconOutName}`;
      }
    }

    const changelog =
      release.changelog?.trim() ||
      extractChangelogForVersion(join(pluginDir, 'CHANGELOG.md'), release.version) ||
      undefined;

    entries.push({
      id: manifest.id,
      slug,
      name: manifest.name,
      description: manifest.description,
      author: manifest.author,
      version: release.version,
      apiVersion: manifest.apiVersion,
      ...(manifest.minHostVersion ? { minHostVersion: manifest.minHostVersion } : {}),
      ...(manifest.platforms && manifest.platforms.length > 0 ? { platforms: manifest.platforms } : {}),
      modes: manifest.modes,
      permissions: manifest.permissions,
      ...(manifest.categories && manifest.categories.length > 0 ? { categories: manifest.categories } : {}),
      ...(manifest.tags && manifest.tags.length > 0 ? { tags: manifest.tags } : {}),
      homepage:
        manifest.homepage ??
        `${options.repositoryUrl.replace(/\/+$/, '')}/tree/main/plugins/${slug}`,
      iconUrl,
      downloadUrl: release.downloadUrl,
      sha256: release.sha256,
      size: release.size,
      publishedAt: release.publishedAt,
      ...(changelog ? { changelog } : {}),
    });
  }

  entries.sort((a, b) => a.slug.localeCompare(b.slug));

  const index: PluginRegistryIndex = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    repository: options.repositoryUrl,
    plugins: entries,
  };

  writeFileSync(join(outRegistryDir, 'index.json'), JSON.stringify(index, null, 2) + '\n', 'utf8');
  writeFileSync(join(options.outDir, 'index.html'), renderCatalogHtml(index, pagesBase), 'utf8');
  return index;
}
