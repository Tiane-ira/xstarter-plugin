import { bytesToHex } from './hash';

const utf8Encoder = new TextEncoder();
const utf8DecoderStrict = new TextDecoder('utf-8', { fatal: true });

export type CodecAlgorithm = 'base64' | 'url' | 'unicode' | 'html' | 'hex' | 'jwt' | 'hash';
export type CodecDirection = 'encode' | 'decode';

export interface CodecResult {
  ok: true;
  output: string;
}

export interface CodecError {
  ok: false;
  error: string;
}

export type CodecTransformResult = CodecResult | CodecError;

export function bytesToBase64(bytes: Uint8Array, urlSafe = false): string {
  // Chunked conversion avoids call-stack overflow on large buffers.
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  const b64 = btoa(binary);
  if (!urlSafe) return b64;
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64ToBytes(input: string): Uint8Array {
  const cleaned = input.replace(/\s+/g, '');
  if (!cleaned) return new Uint8Array(0);
  let normalized = cleaned.replace(/-/g, '+').replace(/_/g, '/');
  const mod = normalized.length % 4;
  if (mod === 1) {
    throw new Error('Invalid Base64 length');
  }
  if (mod > 0) {
    normalized += '='.repeat(4 - mod);
  }
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(normalized)) {
    throw new Error('Invalid Base64 characters');
  }
  const binary = atob(normalized);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function encodeBase64Text(input: string, urlSafe = false): string {
  return bytesToBase64(utf8Encoder.encode(input), urlSafe);
}

export function decodeBase64Text(input: string): string {
  const bytes = base64ToBytes(input);
  try {
    return utf8DecoderStrict.decode(bytes);
  } catch (err) {
    throw new Error('Decoded bytes are not valid UTF-8 text', { cause: err });
  }
}

export function encodeUrlText(input: string, mode: 'component' | 'uri' = 'component'): string {
  return mode === 'uri' ? encodeURI(input) : encodeURIComponent(input);
}

export function decodeUrlText(input: string, mode: 'component' | 'uri' = 'component'): string {
  return mode === 'uri' ? decodeURI(input) : decodeURIComponent(input);
}

export function encodeUnicodeText(input: string, escapeAscii = false): string {
  let out = '';
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (!escapeAscii && code >= 0x20 && code <= 0x7e) {
      out += input[i];
    } else {
      out += `\\u${code.toString(16).padStart(4, '0')}`;
    }
  }
  return out;
}

export function decodeUnicodeText(input: string): string {
  return input
    .replace(/\\u\{([0-9a-fA-F]{1,6})\}/g, (_, hex: string) => {
      const cp = Number.parseInt(hex, 16);
      if (cp > 0x10ffff) throw new Error(`Invalid Unicode code point: \\u{${hex}}`);
      return String.fromCodePoint(cp);
    })
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
}

const HTML_ENCODE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

const HTML_NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  copy: '\u00a9',
  reg: '\u00ae',
  trade: '\u2122',
  mdash: '\u2014',
  ndash: '\u2013',
  hellip: '\u2026',
  euro: '\u20ac',
  yen: '\u00a5',
  pound: '\u00a3',
};

export function encodeHtmlEntities(input: string): string {
  return input.replace(/[&<>"']/g, (ch) => HTML_ENCODE_MAP[ch] ?? ch);
}

export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (full, body: string) => {
    if (body.startsWith('#x') || body.startsWith('#X')) {
      const cp = Number.parseInt(body.slice(2), 16);
      return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
    }
    if (body.startsWith('#')) {
      const cp = Number.parseInt(body.slice(1), 10);
      return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
    }
    return HTML_NAMED_ENTITIES[body.toLowerCase()] ?? full;
  });
}

export function encodeHexText(input: string, options: { uppercase?: boolean; spaced?: boolean } = {}): string {
  const hex = bytesToHex(utf8Encoder.encode(input), Boolean(options.uppercase));
  if (!options.spaced) return hex;
  return hex.replace(/(.{2})(?=.)/g, '$1 ');
}

export function decodeHexText(input: string): string {
  const cleaned = input.replace(/0x/gi, '').replace(/[\s:,-]+/g, '');
  if (!cleaned) return '';
  if (cleaned.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(cleaned)) {
    throw new Error('Invalid Hex string (must be even number of hex digits)');
  }
  const bytes = new Uint8Array(cleaned.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
  }
  try {
    return utf8DecoderStrict.decode(bytes);
  } catch (err) {
    throw new Error('Decoded hex bytes are not valid UTF-8 text', { cause: err });
  }
}

export interface JwtTimeClaim {
  key: 'iat' | 'nbf' | 'exp';
  epochSeconds: number;
  iso: string;
}

export interface DecodedJwt {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  headerJson: string;
  payloadJson: string;
  signature: string;
  algorithm: string;
  tokenType: string;
  timeClaims: JwtTimeClaim[];
  status: 'valid' | 'expired' | 'not-yet-valid' | 'no-exp';
}

export function decodeJwtToken(token: string, nowMs = Date.now()): { ok: true; data: DecodedJwt } | { ok: false; error: string } {
  const trimmed = token.trim().replace(/^Bearer\s+/i, '');
  if (!trimmed) {
    return { ok: false, error: 'EMPTY' };
  }
  const parts = trimmed.split('.');
  if (parts.length !== 3) {
    return { ok: false, error: 'JWT must have 3 dot-separated segments (header.payload.signature)' };
  }

  try {
    const headerRaw = decodeBase64Text(parts[0]!);
    const payloadRaw = decodeBase64Text(parts[1]!);
    const header = JSON.parse(headerRaw) as unknown;
    const payload = JSON.parse(payloadRaw) as unknown;
    if (!header || typeof header !== 'object' || Array.isArray(header)) {
      return { ok: false, error: 'JWT header must be a JSON object' };
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return { ok: false, error: 'JWT payload must be a JSON object' };
    }

    const hObj = header as Record<string, unknown>;
    const pObj = payload as Record<string, unknown>;
    const timeClaims: JwtTimeClaim[] = [];

    for (const key of ['iat', 'nbf', 'exp'] as const) {
      const val = pObj[key];
      if (typeof val === 'number' && Number.isFinite(val)) {
        timeClaims.push({
          key,
          epochSeconds: val,
          iso: new Date(val * 1000).toISOString(),
        });
      }
    }

    const nowSec = nowMs / 1000;
    const exp = typeof pObj.exp === 'number' ? pObj.exp : null;
    const nbf = typeof pObj.nbf === 'number' ? pObj.nbf : null;

    let status: DecodedJwt['status'] = 'no-exp';
    if (nbf !== null && nowSec < nbf) {
      status = 'not-yet-valid';
    } else if (exp !== null) {
      status = nowSec >= exp ? 'expired' : 'valid';
    }

    return {
      ok: true,
      data: {
        header: hObj,
        payload: pObj,
        headerJson: JSON.stringify(hObj, null, 2),
        payloadJson: JSON.stringify(pObj, null, 2),
        signature: parts[2]!,
        algorithm: typeof hObj.alg === 'string' ? hObj.alg : 'unknown',
        tokenType: typeof hObj.typ === 'string' ? hObj.typ : 'JWT',
        timeClaims,
        status,
      },
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export interface TransformCodecOptions {
  base64UrlSafe?: boolean;
  urlMode?: 'component' | 'uri';
  unicodeEscapeAscii?: boolean;
  hexUppercase?: boolean;
  hexSpaced?: boolean;
}

export function transformCodec(
  algorithm: Exclude<CodecAlgorithm, 'jwt' | 'hash'>,
  direction: CodecDirection,
  input: string,
  options: TransformCodecOptions = {},
): CodecTransformResult {
  if (!input) {
    return { ok: true, output: '' };
  }
  try {
    switch (algorithm) {
      case 'base64':
        return {
          ok: true,
          output: direction === 'encode' ? encodeBase64Text(input, options.base64UrlSafe) : decodeBase64Text(input),
        };
      case 'url':
        return {
          ok: true,
          output:
            direction === 'encode'
              ? encodeUrlText(input, options.urlMode ?? 'component')
              : decodeUrlText(input, options.urlMode ?? 'component'),
        };
      case 'unicode':
        return {
          ok: true,
          output:
            direction === 'encode' ? encodeUnicodeText(input, options.unicodeEscapeAscii) : decodeUnicodeText(input),
        };
      case 'html':
        return {
          ok: true,
          output: direction === 'encode' ? encodeHtmlEntities(input) : decodeHtmlEntities(input),
        };
      case 'hex':
        return {
          ok: true,
          output:
            direction === 'encode'
              ? encodeHexText(input, { uppercase: options.hexUppercase, spaced: options.hexSpaced })
              : decodeHexText(input),
        };
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
