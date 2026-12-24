import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  VALID_PLUGIN_PERMISSIONS,
  VALID_PLUGIN_PLATFORMS,
  type PluginManifest,
  type PluginMode,
} from '@xstarter/plugin-sdk';

const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const PLUGIN_ID_RE = /^[a-z0-9._-]+$/;
const VALID_MODES: readonly PluginMode[] = ['inline', 'view'];
const VALID_SETTING_TYPES = ['string', 'number', 'boolean', 'select', 'string-list'] as const;

export interface ManifestValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  manifest?: PluginManifest;
}

export function validatePluginId(id: unknown): string | null {
  if (typeof id !== 'string' || id.length === 0 || id.length > 80) {
    return 'manifest.id must be a non-empty string (1..80 chars)';
  }
  if (id.startsWith('builtin.')) {
    return "manifest.id cannot start with 'builtin.'";
  }
  if (!PLUGIN_ID_RE.test(id) || id.includes('..')) {
    return "manifest.id may only contain lowercase ASCII letters, digits, '.', '-', '_' and no '..'";
  }
  return null;
}

export function isValidSemver(version: unknown): version is string {
  return typeof version === 'string' && SEMVER_RE.test(version.trim());
}

export function validateManifestObject(
  raw: unknown,
  options?: { assetRootDir?: string; checkBuiltEntries?: boolean },
): ManifestValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, errors: ['manifest.json root must be a JSON object'], warnings };
  }

  const m = raw as Record<string, unknown>;
  const idErr = validatePluginId(m.id);
  if (idErr) errors.push(idErr);

  if (typeof m.name !== 'string' || !m.name.trim()) {
    errors.push('manifest.name is required');
  }

  if (!isValidSemver(m.version)) {
    errors.push(`manifest.version must be a valid SemVer string (got ${JSON.stringify(m.version)})`);
  }

  if (typeof m.apiVersion !== 'string' || !m.apiVersion.trim()) {
    errors.push('manifest.apiVersion is required (e.g. "1")');
  }

  if (m.minHostVersion !== undefined && m.minHostVersion !== null && m.minHostVersion !== '') {
    if (!isValidSemver(m.minHostVersion)) {
      errors.push(`manifest.minHostVersion must be a valid SemVer string (got ${JSON.stringify(m.minHostVersion)})`);
    }
  }

  if (typeof m.description !== 'string' || !m.description.trim()) {
    errors.push('manifest.description is required');
  }

  if (typeof m.author !== 'string' || !m.author.trim()) {
    errors.push('manifest.author is required');
  }

  if (!Array.isArray(m.modes) || m.modes.length === 0) {
    errors.push("manifest.modes must be a non-empty array containing 'inline' and/or 'view'");
  } else {
    for (const mode of m.modes) {
      if (!VALID_MODES.includes(mode as PluginMode)) {
        errors.push(`Unsupported mode '${String(mode)}' in manifest.modes`);
      }
    }
  }

  if (m.platforms !== undefined) {
    if (!Array.isArray(m.platforms)) {
      errors.push('manifest.platforms must be an array when specified');
    } else {
      for (const p of m.platforms) {
        if (typeof p !== 'string' || !VALID_PLUGIN_PLATFORMS.includes(p.toLowerCase() as (typeof VALID_PLUGIN_PLATFORMS)[number])) {
          errors.push(`Unsupported platform '${String(p)}' (allowed: ${VALID_PLUGIN_PLATFORMS.join(', ')})`);
        }
      }
    }
  }

  if (!Array.isArray(m.permissions)) {
    errors.push('manifest.permissions must be an array');
  } else {
    for (const perm of m.permissions) {
      if (typeof perm !== 'string') {
        errors.push('Each permission must be a string');
      } else if (!VALID_PLUGIN_PERMISSIONS.includes(perm as (typeof VALID_PLUGIN_PERMISSIONS)[number])) {
        warnings.push(`Permission '${perm}' is not in the current SDK standard list (${VALID_PLUGIN_PERMISSIONS.join(', ')})`);
      }
    }
  }

  const modes = Array.isArray(m.modes) ? (m.modes as string[]) : [];
  const entry = (m.entry && typeof m.entry === 'object' ? (m.entry as Record<string, unknown>) : null);
  if (modes.includes('view') && (!entry || typeof entry.view !== 'string' || !entry.view.trim())) {
    errors.push("manifest.entry.view is required when 'view' mode is declared");
  }
  if (modes.includes('inline') && (!entry || typeof entry.worker !== 'string' || !entry.worker.trim())) {
    errors.push("manifest.entry.worker is required when 'inline' mode is declared");
  }

  if (!Array.isArray(m.triggers)) {
    errors.push('manifest.triggers must be an array');
  } else {
    for (const [idx, trigger] of m.triggers.entries()) {
      if (!trigger || typeof trigger !== 'object') {
        errors.push(`manifest.triggers[${idx}] must be an object`);
        continue;
      }
      const tr = trigger as Record<string, unknown>;
      if (typeof tr.id !== 'string' || !tr.id.trim()) errors.push(`manifest.triggers[${idx}].id is required`);
      if (typeof tr.label !== 'string' || !tr.label.trim()) errors.push(`manifest.triggers[${idx}].label is required`);
      if (!Array.isArray(tr.keywords)) errors.push(`manifest.triggers[${idx}].keywords must be an array`);
      if (!VALID_MODES.includes(tr.mode as PluginMode)) {
        errors.push(`manifest.triggers[${idx}].mode must be 'inline' or 'view'`);
      }
      if (typeof tr.regex === 'string' && tr.regex.length > 0) {
        try {
          new RegExp(tr.regex);
        } catch (err) {
          errors.push(`manifest.triggers[${idx}].regex is invalid: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    }
  }

  if (!Array.isArray(m.settingsSchema)) {
    errors.push('manifest.settingsSchema must be an array');
  } else {
    for (const [idx, field] of m.settingsSchema.entries()) {
      if (!field || typeof field !== 'object') {
        errors.push(`manifest.settingsSchema[${idx}] must be an object`);
        continue;
      }
      const f = field as Record<string, unknown>;
      if (typeof f.key !== 'string' || !f.key.trim()) errors.push(`manifest.settingsSchema[${idx}].key is required`);
      if (typeof f.label !== 'string' || !f.label.trim()) errors.push(`manifest.settingsSchema[${idx}].label is required`);
      if (!VALID_SETTING_TYPES.includes(f.type as (typeof VALID_SETTING_TYPES)[number])) {
        errors.push(`manifest.settingsSchema[${idx}].type is unsupported: ${String(f.type)}`);
      }
    }
  }

  if (options?.assetRootDir) {
    if (typeof m.icon === 'string' && m.icon.trim()) {
      const iconRel = m.icon.replace(/^\/+/, '');
      const directPath = join(options.assetRootDir, iconRel);
      const publicPath = join(options.assetRootDir, 'public', iconRel);
      if (!existsSync(directPath) && !existsSync(publicPath)) {
        errors.push(`Declared icon '${m.icon}' not found in ${options.assetRootDir} (or public/)`);
      }
    }
    if (options.checkBuiltEntries && entry) {
      if (typeof entry.view === 'string' && entry.view.trim()) {
        const viewPath = join(options.assetRootDir, entry.view.replace(/^\/+/, ''));
        if (!existsSync(viewPath)) {
          errors.push(`Built view entry '${entry.view}' not found in ${options.assetRootDir}`);
        }
      }
      if (typeof entry.worker === 'string' && entry.worker.trim()) {
        const workerPath = join(options.assetRootDir, entry.worker.replace(/^\/+/, ''));
        if (!existsSync(workerPath)) {
          errors.push(`Built worker entry '${entry.worker}' not found in ${options.assetRootDir}`);
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    manifest: errors.length === 0 ? (raw as PluginManifest) : undefined,
  };
}

export function loadAndValidateManifestFile(
  manifestPath: string,
  options?: { assetRootDir?: string; checkBuiltEntries?: boolean },
): ManifestValidationResult {
  if (!existsSync(manifestPath)) {
    return { valid: false, errors: [`manifest.json not found at ${manifestPath}`], warnings: [] };
  }
  try {
    const raw = JSON.parse(readFileSync(manifestPath, 'utf8')) as unknown;
    return validateManifestObject(raw, options);
  } catch (err) {
    return {
      valid: false,
      errors: [`Failed to parse ${manifestPath}: ${err instanceof Error ? err.message : String(err)}`],
      warnings: [],
    };
  }
}
