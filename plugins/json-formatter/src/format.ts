export interface FormatOptions {
  indent?: number;
  minify?: boolean;
  sortKeys?: boolean;
}

export type FormatResult =
  | { ok: true; output: string }
  | { ok: false; error: string };

function sortValueKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortValueKeys);
  }
  if (value !== null && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort((a, b) => a.localeCompare(b))) {
      sorted[key] = sortValueKeys((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

export function formatJsonText(raw: string, options: FormatOptions = {}): FormatResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'EMPTY' };
  }
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    const normalized = options.sortKeys ? sortValueKeys(parsed) : parsed;
    const indent = options.minify ? 0 : (options.indent ?? 2);
    return { ok: true, output: JSON.stringify(normalized, null, indent) };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
