import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { bumpSemver, prependChangelogSection } from './changelog.js';
import { packDirectoryToXplugin } from './pack.js';
import { buildRegistrySite } from './registry.js';
import { loadAndValidateManifestFile } from './schema.js';
import { scaffoldPlugin } from './templates.js';
function findRepoRoot(start = process.cwd()) {
    let cur = resolve(start);
    for (let i = 0; i < 8; i++) {
        if (existsSync(join(cur, 'pnpm-workspace.yaml')))
            return cur;
        const parent = resolve(cur, '..');
        if (parent === cur)
            break;
        cur = parent;
    }
    return resolve(start);
}
function listPluginSlugs(repoRoot) {
    const pluginsDir = join(repoRoot, 'plugins');
    if (!existsSync(pluginsDir))
        return [];
    return readdirSync(pluginsDir)
        .filter((name) => existsSync(join(pluginsDir, name, 'manifest.json')))
        .sort((a, b) => a.localeCompare(b));
}
function getFlag(args, name) {
    const idx = args.indexOf(name);
    if (idx >= 0 && idx + 1 < args.length)
        return args[idx + 1];
    return undefined;
}
function runCommand(cmd, args, cwd, env) {
    return new Promise((resolveCode, reject) => {
        const child = spawn(cmd, args, {
            cwd,
            stdio: 'inherit',
            shell: process.platform === 'win32',
            env: { ...process.env, ...env },
        });
        child.on('error', reject);
        child.on('exit', (code) => resolveCode(code ?? 0));
    });
}
async function cmdValidate(repoRoot, targetSlug) {
    const slugs = targetSlug ? [targetSlug] : listPluginSlugs(repoRoot);
    if (slugs.length === 0) {
        console.log('No plugins found under plugins/.');
        return;
    }
    const seenIds = new Map();
    let hasError = false;
    for (const slug of slugs) {
        const pluginDir = join(repoRoot, 'plugins', slug);
        const manifestPath = join(pluginDir, 'manifest.json');
        const pkgPath = join(pluginDir, 'package.json');
        const res = loadAndValidateManifestFile(manifestPath, { assetRootDir: pluginDir });
        if (!res.valid || !res.manifest) {
            hasError = true;
            console.error(`FAIL [${slug}]:`);
            for (const err of res.errors)
                console.error(`  - ${err}`);
            continue;
        }
        const prev = seenIds.get(res.manifest.id);
        if (prev) {
            hasError = true;
            console.error(`FAIL [${slug}]: duplicate manifest.id '${res.manifest.id}' (already used by '${prev}')`);
            continue;
        }
        seenIds.set(res.manifest.id, slug);
        if (existsSync(pkgPath)) {
            const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
            if (pkg.version && pkg.version !== res.manifest.version) {
                hasError = true;
                console.error(`FAIL [${slug}]: package.json version (${pkg.version}) != manifest.json version (${res.manifest.version})`);
                continue;
            }
        }
        for (const warn of res.warnings) {
            console.warn(`WARN [${slug}]: ${warn}`);
        }
        console.log(`OK   [${slug}] ${res.manifest.id}@${res.manifest.version}`);
    }
    if (hasError) {
        process.exit(1);
    }
}
async function cmdPack(repoRoot, args) {
    const skipBuild = args.includes('--skip-build');
    const outDirArg = getFlag(args, '--out-dir');
    const slugArg = args.find((a) => !a.startsWith('--'));
    const slugs = slugArg ? [slugArg] : listPluginSlugs(repoRoot);
    if (slugs.length === 0) {
        throw new Error('No plugins found to pack.');
    }
    const outBase = outDirArg ? resolve(repoRoot, outDirArg) : join(repoRoot, 'dist-packages');
    for (const slug of slugs) {
        const pluginDir = join(repoRoot, 'plugins', slug);
        const manifestPath = join(pluginDir, 'manifest.json');
        const res = loadAndValidateManifestFile(manifestPath, { assetRootDir: pluginDir });
        if (!res.valid || !res.manifest) {
            throw new Error(`Invalid manifest for ${slug}:\n  - ${res.errors.join('\n  - ')}`);
        }
        if (!skipBuild && existsSync(join(pluginDir, 'package.json'))) {
            const code = await runCommand('pnpm', ['build'], pluginDir);
            if (code !== 0) {
                throw new Error(`Build failed for plugin '${slug}' (exit ${code})`);
            }
        }
        const sourceDir = existsSync(join(pluginDir, 'dist', 'manifest.json'))
            ? join(pluginDir, 'dist')
            : pluginDir;
        const builtValidation = loadAndValidateManifestFile(join(sourceDir, 'manifest.json'), {
            assetRootDir: sourceDir,
            checkBuiltEntries: true,
        });
        if (!builtValidation.valid) {
            throw new Error(`Built validation failed for ${slug}:\n  - ${builtValidation.errors.join('\n  - ')}`);
        }
        const manifest = res.manifest;
        const outFile = join(outBase, `${slug}-${manifest.version}.xplugin`);
        const packed = packDirectoryToXplugin(sourceDir, outFile);
        console.log(`PACKED [${slug}] -> ${packed.outFile}\n  files=${packed.fileCount} size=${packed.size}B sha256=${packed.sha256}`);
    }
}
async function cmdBump(repoRoot, args) {
    const [slug, releaseType = 'patch'] = args;
    if (!slug) {
        throw new Error('Usage: pnpm bump <slug> [patch|minor|major|x.y.z]');
    }
    const pluginDir = join(repoRoot, 'plugins', slug);
    const manifestPath = join(pluginDir, 'manifest.json');
    const pkgPath = join(pluginDir, 'package.json');
    if (!existsSync(manifestPath)) {
        throw new Error(`Plugin '${slug}' not found at ${pluginDir}`);
    }
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    const nextVersion = bumpSemver(manifest.version, releaseType);
    manifest.version = nextVersion;
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    if (existsSync(pkgPath)) {
        const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
        pkg.version = nextVersion;
        writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
    }
    prependChangelogSection(join(pluginDir, 'CHANGELOG.md'), nextVersion);
    console.log(`Bumped [${slug}] -> ${nextVersion}`);
    console.log(`Please update plugins/${slug}/CHANGELOG.md before committing and pushing to main.`);
}
async function cmdNew(repoRoot, args) {
    const slug = args.find((a) => !a.startsWith('--'));
    if (!slug) {
        throw new Error('Usage: pnpm new:plugin <slug> [--name "Display Name"] [--desc "Description"] [--template react|vanilla] [--mode view|inline|both]');
    }
    const template = (getFlag(args, '--template') ?? 'react');
    const mode = (getFlag(args, '--mode') ?? 'view');
    const name = getFlag(args, '--name') ?? slug.replace(/(^|-)([a-z])/g, (_, sep, ch) => (sep ? ' ' : '') + ch.toUpperCase());
    const description = getFlag(args, '--desc') ?? `${name} plugin for xstarter`;
    const created = scaffoldPlugin({ repoRoot, slug, name, description, template, mode });
    console.log(`Created new plugin at ${created}`);
    console.log('Next steps:');
    console.log('  1. pnpm install');
    console.log(`  2. pnpm dev ${slug}`);
}
async function cmdDev(repoRoot, args) {
    const slug = args.find((a) => !a.startsWith('--'));
    if (!slug) {
        throw new Error('Usage: pnpm dev <slug> [--port 5175] [--playground-port 5174]');
    }
    const pluginDir = join(repoRoot, 'plugins', slug);
    if (!existsSync(join(pluginDir, 'manifest.json'))) {
        throw new Error(`Plugin '${slug}' not found under plugins/${slug}`);
    }
    const pluginPort = getFlag(args, '--port') ?? '5175';
    const playgroundPort = getFlag(args, '--playground-port') ?? '5174';
    const playgroundDir = join(repoRoot, 'packages', 'dev-playground');
    console.log(`Starting plugin '${slug}' Vite dev server on http://localhost:${pluginPort}`);
    console.log(`Starting Host Mock Playground on http://localhost:${playgroundPort}`);
    const pluginProc = spawn('pnpm', ['exec', 'vite', '--port', pluginPort, '--strictPort'], {
        cwd: pluginDir,
        stdio: 'inherit',
        shell: process.platform === 'win32',
    });
    const playgroundProc = spawn('pnpm', ['exec', 'vite', '--port', playgroundPort, '--strictPort'], {
        cwd: playgroundDir,
        stdio: 'inherit',
        shell: process.platform === 'win32',
        env: {
            ...process.env,
            VITE_PLUGIN_SLUG: slug,
            VITE_PLUGIN_URL: `http://localhost:${pluginPort}`,
        },
    });
    const cleanup = () => {
        pluginProc.kill();
        playgroundProc.kill();
    };
    process.on('SIGINT', cleanup);
    process.on('SIGTERM', cleanup);
    await new Promise((resolveDone) => {
        pluginProc.on('exit', () => {
            playgroundProc.kill();
            resolveDone();
        });
        playgroundProc.on('exit', () => {
            pluginProc.kill();
            resolveDone();
        });
    });
}
async function cmdDevHost(repoRoot, args) {
    const slug = args.find((a) => !a.startsWith('--'));
    if (!slug) {
        throw new Error('Usage: pnpm dev:host <slug>');
    }
    const pluginDir = join(repoRoot, 'plugins', slug);
    if (!existsSync(join(pluginDir, 'manifest.json'))) {
        throw new Error(`Plugin '${slug}' not found under plugins/${slug}`);
    }
    const distDir = join(pluginDir, 'dist');
    console.log(`Watching and building '${slug}' -> ${distDir}`);
    console.log('');
    console.log('In xstarter Desktop:');
    console.log('  1. Open Settings -> General -> enable Developer Mode');
    console.log(`  2. Open Settings -> Plugins -> Mount Dev Directory -> select:\n     ${distDir}`);
    console.log('  3. Edits rebuild automatically into dist/ and load immediately on reopen/reload.');
    console.log('');
    const code = await runCommand('pnpm', ['exec', 'vite', 'build', '--watch'], pluginDir);
    if (code !== 0)
        process.exit(code);
}
async function cmdBuildRegistry(repoRoot, args) {
    const outDir = resolve(repoRoot, getFlag(args, '--out') ?? 'registry-dist');
    const releasesJsonPath = getFlag(args, '--releases-json');
    const repositoryUrl = getFlag(args, '--repo') ?? 'https://github.com/Tiane-ira/xstarter-plugin';
    const pagesBaseUrl = getFlag(args, '--pages-url') ?? 'https://tiane-ira.github.io/xstarter-plugin';
    let releases = {};
    if (releasesJsonPath && existsSync(releasesJsonPath)) {
        releases = JSON.parse(readFileSync(releasesJsonPath, 'utf8'));
    }
    const index = buildRegistrySite({
        repoRoot,
        outDir,
        repositoryUrl,
        pagesBaseUrl,
        releases,
    });
    console.log(`Built registry index with ${index.plugins.length} plugin(s) -> ${join(outDir, 'registry', 'index.json')}`);
}
export async function runCli(argv) {
    const repoRoot = findRepoRoot();
    const [command, ...rest] = argv;
    switch (command) {
        case 'new':
            return cmdNew(repoRoot, rest);
        case 'dev':
            return cmdDev(repoRoot, rest);
        case 'dev-host':
            return cmdDevHost(repoRoot, rest);
        case 'validate':
            return cmdValidate(repoRoot, rest[0]);
        case 'pack':
            return cmdPack(repoRoot, rest);
        case 'bump':
            return cmdBump(repoRoot, rest);
        case 'build-registry':
            return cmdBuildRegistry(repoRoot, rest);
        default:
            console.log(`xplugin CLI

Commands:
  new <slug>            Scaffold a new plugin under plugins/<slug>
  dev <slug>            Start Vite + Host Mock Playground in browser
  dev-host <slug>       Start watch build for mounting in real xstarter Desktop
  validate [slug]       Validate manifest.json and version alignment
  pack [slug]           Build and pack .xplugin archive(s) with SHA-256
  bump <slug> [type]    Bump plugin SemVer (patch|minor|major|x.y.z)
  build-registry        Generate registry/index.json, icons/, and catalog HTML`);
    }
}
//# sourceMappingURL=cli.js.map