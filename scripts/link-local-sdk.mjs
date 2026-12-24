import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const workspacePath = resolve(root, 'pnpm-workspace.yaml');
const localSdkDir = resolve(root, '..', 'xstarter', 'packages', 'plugin-sdk');
const mode = process.argv[2] ?? 'status';

const raw = readFileSync(workspacePath, 'utf8').replace(/\r\n/g, '\n');
const overrideLineRe = /^  "@xstarter\/plugin-sdk":.*$/m;

function writeOverride(specifier) {
  const line = `  "@xstarter/plugin-sdk": "${specifier}"`;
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

if (mode === 'link') {
  if (!existsSync(localSdkDir)) {
    console.error(`Local SDK directory not found: ${localSdkDir}`);
    process.exit(1);
  }
  writeOverride('file:../xstarter/packages/plugin-sdk');
  console.log('Linked @xstarter/plugin-sdk -> file:../xstarter/packages/plugin-sdk');
  console.log('Run `pnpm install` to apply.');
} else if (mode === 'unlink') {
  writeOverride('file:./libs/xstarter-plugin-sdk.tgz');
  console.log('Switched @xstarter/plugin-sdk -> vendored lib package (file:./libs/xstarter-plugin-sdk.tgz)');
  console.log('Run `pnpm install` to apply.');
} else {
  const m = raw.match(overrideLineRe);
  console.log(m ? `Current SDK source: ${m[0].trim()}` : 'No @xstarter/plugin-sdk override configured');
}
