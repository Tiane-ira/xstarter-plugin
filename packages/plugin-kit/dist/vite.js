import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import reactPlugin from '@vitejs/plugin-react';
import { build as esbuild } from 'esbuild';
import { loadAndValidateManifestFile } from './schema.js';
function findWorkerSource(pluginDir) {
    for (const candidate of ['src/worker.ts', 'src/worker.js', 'src/worker.mts']) {
        const full = join(pluginDir, candidate);
        if (existsSync(full))
            return full;
    }
    return null;
}
function xstarterManifestAndWorkerPlugin(pluginDir) {
    const manifestPath = join(pluginDir, 'manifest.json');
    let outDir = join(pluginDir, 'dist');
    let isBuild = false;
    return {
        name: 'xstarter-plugin-bundle',
        configResolved(config) {
            isBuild = config.command === 'build' && !process.env.VITEST;
            outDir = resolve(config.root, config.build.outDir);
        },
        configureServer(server) {
            server.middlewares.use('/manifest.json', (_req, res, next) => {
                if (!existsSync(manifestPath))
                    return next();
                res.setHeader('Content-Type', 'application/json; charset=utf-8');
                res.setHeader('Access-Control-Allow-Origin', '*');
                res.end(readFileSync(manifestPath, 'utf8'));
            });
            server.middlewares.use('/__xplugin_worker.js', async (_req, res, next) => {
                const workerSrc = findWorkerSource(pluginDir);
                if (!workerSrc)
                    return next();
                try {
                    const built = await esbuild({
                        entryPoints: [workerSrc],
                        bundle: true,
                        write: false,
                        format: 'esm',
                        platform: 'browser',
                        target: 'es2022',
                    });
                    res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
                    res.setHeader('Access-Control-Allow-Origin', '*');
                    res.end(built.outputFiles[0]?.text ?? '');
                }
                catch (err) {
                    res.statusCode = 500;
                    res.end(`// Worker build error: ${err instanceof Error ? err.message : String(err)}`);
                }
            });
        },
        async closeBundle() {
            if (!isBuild)
                return;
            if (!existsSync(manifestPath)) {
                throw new Error(`Missing manifest.json in ${pluginDir}`);
            }
            mkdirSync(outDir, { recursive: true });
            const distManifestPath = join(outDir, 'manifest.json');
            copyFileSync(manifestPath, distManifestPath);
            const parsed = JSON.parse(readFileSync(manifestPath, 'utf8'));
            const workerRel = parsed.entry?.worker?.trim();
            if (workerRel) {
                const workerSrc = findWorkerSource(pluginDir);
                if (workerSrc) {
                    const workerOut = join(outDir, workerRel.replace(/^\/+/, ''));
                    mkdirSync(dirname(workerOut), { recursive: true });
                    await esbuild({
                        entryPoints: [workerSrc],
                        bundle: true,
                        minify: true,
                        format: 'esm',
                        platform: 'browser',
                        target: 'es2022',
                        outfile: workerOut,
                    });
                }
            }
            const validation = loadAndValidateManifestFile(distManifestPath, {
                assetRootDir: outDir,
                checkBuiltEntries: true,
            });
            if (!validation.valid) {
                throw new Error(`Built plugin validation failed for ${pluginDir}:\n  - ${validation.errors.join('\n  - ')}`);
            }
        },
    };
}
export function createPluginViteConfig(options) {
    const pluginDir = resolve(options.pluginDir);
    const useReact = options.react ?? true;
    const plugins = [
        ...(useReact ? [reactPlugin()] : []),
        xstarterManifestAndWorkerPlugin(pluginDir),
        ...(options.vite?.plugins ?? []),
    ];
    return {
        root: pluginDir,
        base: './',
        ...options.vite,
        plugins,
        server: {
            cors: true,
            ...options.vite?.server,
        },
        build: {
            outDir: 'dist',
            emptyOutDir: true,
            target: 'es2022',
            ...options.vite?.build,
        },
    };
}
//# sourceMappingURL=vite.js.map