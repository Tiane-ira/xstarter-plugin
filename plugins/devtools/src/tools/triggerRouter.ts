import type { CodecAlgorithm } from './codec';
import type { KeygenCategory } from './keygen';

export type DevToolTab = 'codec' | 'cron' | 'timestamp' | 'keygen';

export interface ResolvedTriggerRoute {
  tab?: DevToolTab;
  codecAlgorithm?: CodecAlgorithm;
  keygenCategory?: KeygenCategory;
  prefill?: string;
}

const JWT_RE = /^\s*eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*\s*$/;
const TIMESTAMP_RE = /^\s*-?\d{10}(?:\d{3}|\d{6}|\d{9})?\s*$/;
const CRON_RE =
  /^\s*(?:@(?:yearly|annually|monthly|weekly|daily|midnight|hourly)|(?:[0-9*/,-]+\s+){2}(?:[0-9*/?,LW#-]+\s+){0,2}[0-9,-]*[*?/][0-9*/?,LW#-]*|(?:[0-9*/,-]+\s+){2}[0-9,-]*[*?/][0-9*/?,LW#-]*\s+[0-9*/?,LW#-]+(?:\s+[0-9*/?,LW#-]+){1,3}|(?:[0-9*/,-]+\s+){3}[0-9,-]*[*?/][0-9*/?,LW#-]*\s+[0-9*/?,LW#-]+(?:\s+[0-9*/?,LW#-]+){0,2}|(?:[0-9*/,-]+\s+){4}[0-9,-]*[*?/][0-9*/?,LW#-]*\s+[0-9*/?,LW#-]+(?:\s+[0-9*/?,LW#-]+)?|(?:[0-9*/,-]+\s+){5}[0-9,-]*[*?/][0-9*/?,LW#-]*\s+[0-9*/,-]+)\s*$/;

const TRIGGER_KEYWORDS = new Set([
  'devtools',
  'dev',
  '开发工具',
  '工具箱',
  'codec',
  'encode',
  'decode',
  'base64',
  'url',
  'urlencode',
  'unicode',
  'html',
  'hex',
  'jwt',
  'hash',
  'md5',
  'sha1',
  'sha256',
  'sha512',
  '编解码',
  '哈希',
  'cron',
  'crontab',
  '定时',
  '定时任务',
  'ts',
  'timestamp',
  'time',
  'epoch',
  'unix',
  '时间戳',
  'keygen',
  'key',
  'rsa',
  'ecdsa',
  'ecdh',
  'ed25519',
  'aes',
  'hmac',
  'uuid',
  'ulid',
  'password',
  'secret',
  '密钥',
  '密码',
]);

export function resolveTriggerRoute(query: string, triggerId?: string): ResolvedTriggerRoute {
  const trimmed = query.trim();
  const lower = trimmed.toLowerCase();

  // Direct content pattern recognition takes priority when query is actual payload
  if (JWT_RE.test(trimmed)) {
    return { tab: 'codec', codecAlgorithm: 'jwt', prefill: trimmed };
  }
  if (TIMESTAMP_RE.test(trimmed)) {
    return { tab: 'timestamp', prefill: trimmed };
  }
  if (CRON_RE.test(trimmed)) {
    return { tab: 'cron', prefill: trimmed };
  }

  // Extract optional payload after a leading trigger keyword (e.g. "base64 hello world")
  const firstSpace = trimmed.indexOf(' ');
  const firstWord = (firstSpace === -1 ? trimmed : trimmed.slice(0, firstSpace)).toLowerCase();
  const rest = firstSpace === -1 ? '' : trimmed.slice(firstSpace + 1).trim();
  const effectivePayload = TRIGGER_KEYWORDS.has(firstWord) ? rest : trimmed;

  // Map specific keyword shortcuts to sub-modes
  if (['base64'].includes(firstWord)) {
    return { tab: 'codec', codecAlgorithm: 'base64', prefill: effectivePayload || undefined };
  }
  if (['url', 'urlencode'].includes(firstWord)) {
    return { tab: 'codec', codecAlgorithm: 'url', prefill: effectivePayload || undefined };
  }
  if (firstWord === 'unicode') {
    return { tab: 'codec', codecAlgorithm: 'unicode', prefill: effectivePayload || undefined };
  }
  if (firstWord === 'html') {
    return { tab: 'codec', codecAlgorithm: 'html', prefill: effectivePayload || undefined };
  }
  if (firstWord === 'hex') {
    return { tab: 'codec', codecAlgorithm: 'hex', prefill: effectivePayload || undefined };
  }
  if (firstWord === 'jwt') {
    return { tab: 'codec', codecAlgorithm: 'jwt', prefill: effectivePayload || undefined };
  }
  if (['hash', 'md5', 'sha1', 'sha256', 'sha512', '哈希'].includes(firstWord)) {
    return { tab: 'codec', codecAlgorithm: 'hash', prefill: effectivePayload || undefined };
  }
  if (['rsa', 'ecdsa', 'ecdh', 'ed25519'].includes(firstWord)) {
    return { tab: 'keygen', keygenCategory: 'asymmetric' };
  }
  if (['aes', 'hmac'].includes(firstWord)) {
    return { tab: 'keygen', keygenCategory: 'symmetric' };
  }
  if (['uuid', 'ulid'].includes(firstWord)) {
    return { tab: 'keygen', keygenCategory: 'identifier' };
  }
  if (['password', 'secret', '密码'].includes(firstWord)) {
    return { tab: 'keygen', keygenCategory: 'password' };
  }

  // Fallback to explicit triggerId from manifest.triggers
  if (triggerId === 'codec') {
    return { tab: 'codec', prefill: effectivePayload || undefined };
  }
  if (triggerId === 'cron') {
    return { tab: 'cron', prefill: effectivePayload || undefined };
  }
  if (triggerId === 'timestamp') {
    return { tab: 'timestamp', prefill: effectivePayload || undefined };
  }
  if (triggerId === 'keygen') {
    return { tab: 'keygen' };
  }

  // Pure keyword check when triggerId is missing (e.g. dev-playground mock)
  if (lower === 'cron' || lower === 'crontab') return { tab: 'cron' };
  if (lower === 'ts' || lower === 'timestamp') return { tab: 'timestamp' };
  if (lower === 'keygen' || lower === 'key') return { tab: 'keygen' };

  return {};
}
