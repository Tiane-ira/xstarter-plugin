import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
export function scaffoldPlugin(options) {
    const { repoRoot, slug, name, description, template, mode } = options;
    if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) {
        throw new Error(`Invalid slug '${slug}': use lowercase letters, digits, and hyphens only.`);
    }
    const pluginDir = join(repoRoot, 'plugins', slug);
    if (existsSync(pluginDir)) {
        throw new Error(`Plugin directory already exists: ${pluginDir}`);
    }
    mkdirSync(join(pluginDir, 'src'), { recursive: true });
    mkdirSync(join(pluginDir, 'public'), { recursive: true });
    const hasView = mode === 'view' || mode === 'both';
    const hasInline = mode === 'inline' || mode === 'both';
    const modes = [...(hasInline ? ['inline'] : []), ...(hasView ? ['view'] : [])];
    const manifest = {
        id: `com.xstarter.${slug}`,
        name,
        version: '0.1.0',
        apiVersion: '1',
        minHostVersion: '0.0.1',
        description,
        author: 'Tiane-ira',
        icon: 'icon.svg',
        categories: ['utilities'],
        tags: [slug],
        homepage: `https://github.com/Tiane-ira/xstarter-plugin/tree/main/plugins/${slug}`,
        platforms: ['windows', 'macos', 'linux'],
        modes,
        entry: {
            ...(hasView ? { view: 'index.html' } : {}),
            ...(hasInline ? { worker: 'worker.js' } : {}),
        },
        triggers: [
            {
                id: 'main',
                label: name,
                keywords: [slug],
                mode: hasView ? 'view' : 'inline',
            },
        ],
        permissions: ['clipboard.write', 'storage'],
        settingsSchema: [],
    };
    writeFileSync(join(pluginDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    const today = new Date().toISOString().slice(0, 10);
    writeFileSync(join(pluginDir, 'CHANGELOG.md'), `# Changelog\n\n## 0.1.0 (${today})\n\n- Initial release of ${name}\n`, 'utf8');
    writeFileSync(join(pluginDir, 'public', 'icon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <rect width="64" height="64" rx="14" fill="#4f46e5" />
  <text x="32" y="41" text-anchor="middle" fill="#ffffff" font-family="system-ui, sans-serif" font-size="26" font-weight="700">${slug.slice(0, 2).toUpperCase()}</text>
</svg>
`, 'utf8');
    const pkg = {
        name: `@xstarter-plugin/${slug}`,
        version: '0.1.0',
        private: true,
        type: 'module',
        scripts: {
            dev: 'vite',
            build: 'vite build',
            typecheck: 'tsc -p tsconfig.json --noEmit',
            test: 'vitest run --passWithNoTests',
        },
        dependencies: {
            '@xstarter/plugin-sdk': '^0.1.0',
            ...(template === 'react' ? { react: '^19.0.0', 'react-dom': '^19.0.0' } : {}),
        },
        devDependencies: {
            '@xstarter-plugin/kit': 'workspace:*',
            ...(template === 'react'
                ? { '@types/react': '^19.0.0', '@types/react-dom': '^19.0.0' }
                : {}),
            typescript: '^5.8.0',
            vite: '^6.2.0',
            vitest: '^3.1.0',
        },
    };
    writeFileSync(join(pluginDir, 'package.json'), JSON.stringify(pkg, null, 2) + '\n', 'utf8');
    const tsconfig = {
        extends: '../../tsconfig.base.json',
        compilerOptions: {
            ...(template === 'react' ? { jsx: 'react-jsx' } : {}),
            noEmit: true,
        },
        include: ['src'],
    };
    writeFileSync(join(pluginDir, 'tsconfig.json'), JSON.stringify(tsconfig, null, 2) + '\n', 'utf8');
    writeFileSync(join(pluginDir, 'vite.config.ts'), `import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { createPluginViteConfig } from '@xstarter-plugin/kit/vite';

const pluginDir = dirname(fileURLToPath(import.meta.url));

export default defineConfig(
  createPluginViteConfig({
    pluginDir,
    react: ${template === 'react' ? 'true' : 'false'},
  }),
);
`, 'utf8');
    if (hasView) {
        const entryScript = template === 'react' ? '/src/main.tsx' : '/src/main.ts';
        writeFileSync(join(pluginDir, 'index.html'), `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="light dark" />
    <title>${name} — xstarter Plugin</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="${entryScript}"></script>
  </body>
</html>
`, 'utf8');
        if (template === 'react') {
            writeFileSync(join(pluginDir, 'src', 'main.tsx'), `import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@xstarter-plugin/kit/theme.css';
import { PluginErrorBoundary } from '@xstarter-plugin/kit/react';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PluginErrorBoundary pluginName="${name}">
      <App />
    </PluginErrorBoundary>
  </StrictMode>,
);
`, 'utf8');
            writeFileSync(join(pluginDir, 'src', 'App.tsx'), `import { useState } from 'react';
import { usePluginHost } from '@xstarter-plugin/kit/react';

export function App() {
  const [input, setInput] = useState('');
  const [status, setStatus] = useState('就绪');

  const { sdkRef, isZh } = usePluginHost({
    titles: { zh: '${name} — xstarter Plugin', en: '${name} — xstarter Plugin' },
    onTriggerInput: ({ query }) => {
      if (query.trim()) setInput(query);
    },
  });

  const handleCopy = async () => {
    try {
      await sdkRef.current?.clipboard.writeText(input);
      setStatus(isZh ? '已复制到剪贴板' : 'Copied to clipboard');
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="xs-app">
      <div className="xs-toolbar">
        <div className="xs-group">
          <strong>${name}</strong>
        </div>
        <div className="xs-group">
          <button type="button" className="xs-btn primary" onClick={() => void handleCopy()}>
            {isZh ? '复制内容' : 'Copy'}
          </button>
        </div>
      </div>
      <textarea
        className="xs-textarea"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder={isZh ? '输入内容...' : 'Enter content...'}
      />
      <div className="xs-status">
        <span role="status" aria-live="polite">{status}</span>
        <span>{isZh ? \`\${input.length} 字符\` : \`\${input.length} chars\`}</span>
      </div>
    </div>
  );
}
`, 'utf8');
        }
        else {
            writeFileSync(join(pluginDir, 'src', 'main.ts'), `import '@xstarter-plugin/kit/theme.css';
import { createPluginClient } from '@xstarter/plugin-sdk';
import {
  applyHostLanguage,
  applyHostPlatform,
  applyHostTheme,
  resolvePlatformCapabilities,
} from '@xstarter-plugin/kit/runtime';

const sdk = createPluginClient();
const root = document.getElementById('root')!;
root.innerHTML = \`
  <div class="xs-app">
    <div class="xs-toolbar">
      <strong>${name}</strong>
      <button id="copy-btn" class="xs-btn primary">复制</button>
    </div>
    <textarea id="input" class="xs-textarea" placeholder="输入内容..."></textarea>
    <div class="xs-status"><span id="status" role="status" aria-live="polite">就绪</span></div>
  </div>
\`;

const textarea = document.getElementById('input') as HTMLTextAreaElement;
const status = document.getElementById('status')!;

sdk.onThemeChange((theme) => {
  applyHostTheme(theme);
});
sdk.onLanguageChange((lang) => {
  applyHostLanguage(lang);
});
void resolvePlatformCapabilities(sdk).then((caps) => {
  applyHostPlatform(caps.os);
});
sdk.onTriggerInput(({ query }) => {
  if (query.trim()) textarea.value = query;
});

document.getElementById('copy-btn')?.addEventListener('click', async () => {
  try {
    await sdk.clipboard.writeText(textarea.value);
    status.textContent = '已复制到剪贴板';
  } catch (err) {
    status.textContent = err instanceof Error ? err.message : String(err);
  }
});
`, 'utf8');
        }
    }
    if (hasInline) {
        writeFileSync(join(pluginDir, 'src', 'worker.ts'), `import type { InlineResultItem } from '@xstarter/plugin-sdk';

interface WorkerQueryMessage {
  id: string;
  type: 'query';
  query: string;
}

self.addEventListener('message', (event: MessageEvent<WorkerQueryMessage>) => {
  const { id, type, query } = event.data ?? {};
  if (type !== 'query') return;
  const trimmed = (query ?? '').trim();
  const items: InlineResultItem[] = trimmed
    ? [
        {
          id: 'echo',
          title: \`${name}: \${trimmed}\`,
          subtitle: '回车复制结果',
          copyText: trimmed,
          score: 70,
        },
      ]
    : [];
  self.postMessage({ id, items });
});
`, 'utf8');
    }
    return pluginDir;
}
//# sourceMappingURL=templates.js.map