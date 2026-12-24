import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { createPluginViteConfig } from '@xstarter-plugin/kit/vite';

const pluginDir = dirname(fileURLToPath(import.meta.url));

export default defineConfig(
  createPluginViteConfig({
    pluginDir,
    react: true,
  }),
);
