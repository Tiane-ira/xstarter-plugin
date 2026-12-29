export type TimestampUnit = 'auto' | 's' | 'ms' | 'us' | 'ns';
export type ConcreteTimestampUnit = Exclude<TimestampUnit, 'auto'>;

export interface TimezoneOption {
  id: string;
  labelZh: string;
  labelEn: string;
}

export const COMMON_TIMEZONES: readonly TimezoneOption[] = [
  { id: 'local', labelZh: '本地时区', labelEn: 'Local Time' },
  { id: 'UTC', labelZh: 'UTC (协调世界时)', labelEn: 'UTC' },
  { id: 'Asia/Shanghai', labelZh: '上海 / 北京 (Asia/Shanghai)', labelEn: 'Shanghai (Asia/Shanghai)' },
  { id: 'Asia/Tokyo', labelZh: '东京 (Asia/Tokyo)', labelEn: 'Tokyo (Asia/Tokyo)' },
  { id: 'Asia/Singapore', labelZh: '新加坡 (Asia/Singapore)', labelEn: 'Singapore (Asia/Singapore)' },
  { id: 'Europe/London', labelZh: '伦敦 (Europe/London)', labelEn: 'London (Europe/London)' },
  { id: 'Europe/Berlin', labelZh: '柏林 (Europe/Berlin)', labelEn: 'Berlin (Europe/Berlin)' },
  { id: 'America/New_York', labelZh: '纽约 (America/New_York)', labelEn: 'New York (America/New_York)' },
  { id: 'America/Los_Angeles', labelZh: '洛杉矶 (America/Los_Angeles)', labelEn: 'Los Angeles (America/Los_Angeles)' },
  { id: 'Australia/Sydney', labelZh: '悉尼 (Australia/Sydney)', labelEn: 'Sydney (Australia/Sydney)' },
];

const validTimeZoneCache = new Map<string, boolean>();

function isValidTimeZone(tz: string): boolean {
  const cached = validTimeZoneCache.get(tz);
  if (cached !== undefined) return cached;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    validTimeZoneCache.set(tz, true);
    return true;
  } catch {
    validTimeZoneCache.set(tz, false);
    return false;
  }
}

export function resolveTimeZone(tz: string): string {
  if (!tz || tz === 'local') {
    try {
      const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (detected && isValidTimeZone(detected)) return detected;
    } catch {
      // Fallback to UTC on minimal Linux/ICU runtimes
    }
    return 'UTC';
  }
  return isValidTimeZone(tz) ? tz : 'UTC';
}

export function detectTimestampUnit(rawDigits: string): ConcreteTimestampUnit {
  const len = rawDigits.replace(/^-/, '').length;
  if (len <= 10) return 's';
  if (len <= 13) return 'ms';
  if (len <= 16) return 'us';
  return 'ns';
}

export interface ParsedInstant {
  ms: number;
  detectedUnit?: ConcreteTimestampUnit;
  sourceKind: 'timestamp' | 'datetime';
}

function getTimeZoneOffsetMs(timeZone: string, date: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const map: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = Number.parseInt(part.value, 10);
    }
  }
  const asUtc = Date.UTC(
    map.year ?? 1970,
    (map.month ?? 1) - 1,
    map.day ?? 1,
    map.hour ?? 0,
    map.minute ?? 0,
    map.second ?? 0,
    date.getUTCMilliseconds(),
  );
  return asUtc - date.getTime();
}

function wallClockToEpochMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  ms: number,
  timeZone: string,
): number {
  const guessUtc = Date.UTC(year, month - 1, day, hour, minute, second, ms);
  const offset1 = getTimeZoneOffsetMs(timeZone, new Date(guessUtc));
  const candidate = guessUtc - offset1;
  const offset2 = getTimeZoneOffsetMs(timeZone, new Date(candidate));
  return guessUtc - offset2;
}

export function parseTimestampOrDate(
  input: string,
  options: { unit?: TimestampUnit; timeZone?: string } = {},
): { ok: true; data: ParsedInstant } | { ok: false; error: string } {
  const trimmed = input.trim();
  if (!trimmed) {
    return { ok: false, error: 'EMPTY' };
  }

  const unitOpt = options.unit ?? 'auto';
  const tz = resolveTimeZone(options.timeZone ?? 'local');

  // Numeric timestamp (integer or decimal)
  if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    const intPart = trimmed.split('.')[0]!;
    const unit: ConcreteTimestampUnit = unitOpt === 'auto' ? detectTimestampUnit(intPart) : unitOpt;

    let ms: number;
    if (!trimmed.includes('.') && (unit === 'us' || unit === 'ns')) {
      const big = BigInt(trimmed);
      ms = unit === 'us' ? Number(big / 1_000n) : Number(big / 1_000_000n);
    } else {
      const num = Number(trimmed);
      if (!Number.isFinite(num)) {
        return { ok: false, error: 'Invalid numeric timestamp' };
      }
      switch (unit) {
        case 's':
          ms = Math.round(num * 1000);
          break;
        case 'ms':
          ms = Math.round(num);
          break;
        case 'us':
          ms = Math.round(num / 1000);
          break;
        case 'ns':
          ms = Math.round(num / 1_000_000);
          break;
      }
    }

    if (!Number.isFinite(ms) || Math.abs(ms) > 8.64e15) {
      return { ok: false, error: 'Timestamp out of valid Date range' };
    }
    return {
      ok: true,
      data: { ms, detectedUnit: unit, sourceKind: 'timestamp' },
    };
  }

  // Wall-clock date/time without explicit timezone offset: interpret in selected IANA timezone
  const localMatch =
    /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s](\d{1,2}):(\d{1,2})(?::(\d{1,2})(?:\.(\d{1,3}))?)?)?$/.exec(trimmed);
  if (localMatch) {
    const year = Number.parseInt(localMatch[1]!, 10);
    const month = Number.parseInt(localMatch[2]!, 10);
    const day = Number.parseInt(localMatch[3]!, 10);
    const hour = localMatch[4] ? Number.parseInt(localMatch[4], 10) : 0;
    const minute = localMatch[5] ? Number.parseInt(localMatch[5], 10) : 0;
    const second = localMatch[6] ? Number.parseInt(localMatch[6], 10) : 0;
    const frac = localMatch[7] ? Number.parseInt(localMatch[7].padEnd(3, '0'), 10) : 0;

    if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
      return { ok: false, error: 'Date/time component out of range' };
    }
    const ms = wallClockToEpochMs(year, month, day, hour, minute, second, frac, tz);
    return { ok: true, data: { ms, sourceKind: 'datetime' } };
  }

  // Fallback to native Date.parse (ISO 8601 with Z/+HH:MM, RFC 2822, etc.)
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) {
    return { ok: false, error: 'Unable to parse timestamp or date string' };
  }
  return { ok: true, data: { ms: parsed, sourceKind: 'datetime' } };
}

export function formatInTimeZone(ms: number, timeZone: string): string {
  const tz = resolveTimeZone(timeZone);
  const date = new Date(ms);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }
  const msStr = String(Math.abs(date.getUTCMilliseconds())).padStart(3, '0');
  const offsetMin = Math.round(getTimeZoneOffsetMs(tz, date) / 60000);
  const sign = offsetMin >= 0 ? '+' : '-';
  const absMin = Math.abs(offsetMin);
  const offH = String(Math.floor(absMin / 60)).padStart(2, '0');
  const offM = String(absMin % 60).padStart(2, '0');

  return `${map.year}-${map.month}-${map.day} ${map.hour}:${map.minute}:${map.second}.${msStr} (${sign}${offH}:${offM})`;
}

export function formatRelativeTime(targetMs: number, nowMs: number, lang: 'zh-CN' | 'en-US'): string {
  const diffSec = Math.round((targetMs - nowMs) / 1000);
  const abs = Math.abs(diffSec);
  if (abs < 5) {
    return lang === 'zh-CN' ? '刚刚' : 'just now';
  }

  const units: ReadonlyArray<[Intl.RelativeTimeFormatUnit, number]> = [
    ['year', 31_536_000],
    ['month', 2_592_000],
    ['day', 86_400],
    ['hour', 3_600],
    ['minute', 60],
    ['second', 1],
  ];

  try {
    const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
    for (const [unit, size] of units) {
      if (abs >= size) {
        return rtf.format(Math.trunc(diffSec / size), unit);
      }
    }
    return rtf.format(diffSec, 'second');
  } catch {
    const secs = Math.trunc(diffSec);
    return lang === 'zh-CN' ? `${secs} 秒` : `${secs}s`;
  }
}

export interface FormattedInstantBundle {
  ms: number;
  seconds: string;
  milliseconds: string;
  microseconds: string;
  nanoseconds: string;
  inTimeZone: string;
  iso8601: string;
  utcString: string;
  relative: string;
  timeZoneLabel: string;
  detectedUnit?: ConcreteTimestampUnit;
}

export function formatInstantBundle(
  ms: number,
  options: { timeZone?: string; lang?: 'zh-CN' | 'en-US'; nowMs?: number; detectedUnit?: ConcreteTimestampUnit } = {},
): FormattedInstantBundle {
  const tz = resolveTimeZone(options.timeZone ?? 'local');
  const lang = options.lang ?? 'zh-CN';
  const nowMs = options.nowMs ?? Date.now();
  const date = new Date(ms);
  const bigMs = BigInt(Math.trunc(ms));

  return {
    ms,
    seconds: String(Math.trunc(ms / 1000)),
    milliseconds: String(Math.trunc(ms)),
    microseconds: (bigMs * 1000n).toString(),
    nanoseconds: (bigMs * 1_000_000n).toString(),
    inTimeZone: formatInTimeZone(ms, tz),
    iso8601: date.toISOString(),
    utcString: date.toUTCString(),
    relative: formatRelativeTime(ms, nowMs, lang),
    timeZoneLabel: tz,
    detectedUnit: options.detectedUnit,
  };
}

export interface BatchConvertRow {
  line: number;
  raw: string;
  ok: boolean;
  formatted?: string;
  seconds?: string;
  milliseconds?: string;
  iso8601?: string;
  error?: string;
}

export function batchConvertTimestamps(
  text: string,
  options: { unit?: TimestampUnit; timeZone?: string } = {},
): BatchConvertRow[] {
  const lines = text.split(/\r?\n/);
  const rows: BatchConvertRow[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i]!.trim();
    if (!raw) continue;
    const res = parseTimestampOrDate(raw, options);
    if (!res.ok) {
      rows.push({ line: i + 1, raw, ok: false, error: res.error });
    } else {
      const tz = resolveTimeZone(options.timeZone ?? 'local');
      rows.push({
        line: i + 1,
        raw,
        ok: true,
        formatted: formatInTimeZone(res.data.ms, tz),
        seconds: String(Math.trunc(res.data.ms / 1000)),
        milliseconds: String(Math.trunc(res.data.ms)),
        iso8601: new Date(res.data.ms).toISOString(),
      });
    }
  }
  return rows;
}

export type OffsetUnit = 'years' | 'months' | 'weeks' | 'days' | 'hours' | 'minutes' | 'seconds';

export function applyDateOffset(baseMs: number, amount: number, unit: OffsetUnit): number {
  const d = new Date(baseMs);
  switch (unit) {
    case 'years':
      d.setUTCFullYear(d.getUTCFullYear() + amount);
      return d.getTime();
    case 'months':
      d.setUTCMonth(d.getUTCMonth() + amount);
      return d.getTime();
    case 'weeks':
      return baseMs + amount * 7 * 86_400_000;
    case 'days':
      return baseMs + amount * 86_400_000;
    case 'hours':
      return baseMs + amount * 3_600_000;
    case 'minutes':
      return baseMs + amount * 60_000;
    case 'seconds':
      return baseMs + amount * 1_000;
  }
}

export interface TimeDiffResult {
  diffMs: number;
  sign: -1 | 0 | 1;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  milliseconds: number;
  totalDays: number;
  totalHours: number;
  totalMinutes: number;
  totalSeconds: number;
  humanized: string;
}

interface DurationFormatLike {
  format(duration: { days?: number; hours?: number; minutes?: number; seconds?: number; milliseconds?: number }): string;
}

function formatDurationLocalized(
  parts: { days: number; hours: number; minutes: number; seconds: number; milliseconds: number },
  lang: 'zh-CN' | 'en-US',
): string {
  const IntlWithDuration = Intl as unknown as {
    DurationFormat?: new (locale: string, opts: { style: string }) => DurationFormatLike;
  };
  if (typeof IntlWithDuration.DurationFormat === 'function') {
    try {
      const df = new IntlWithDuration.DurationFormat(lang, { style: 'long' });
      const filtered: Record<string, number> = {};
      if (parts.days) filtered.days = parts.days;
      if (parts.hours) filtered.hours = parts.hours;
      if (parts.minutes) filtered.minutes = parts.minutes;
      if (parts.seconds) filtered.seconds = parts.seconds;
      if (!parts.days && !parts.hours && !parts.minutes && !parts.seconds) {
        filtered.milliseconds = parts.milliseconds;
      }
      return df.format(filtered);
    } catch {
      // Fallback to manual localized string formatting
    }
  }
  const chunks: string[] = [];
  if (lang === 'zh-CN') {
    if (parts.days) chunks.push(`${parts.days} 天`);
    if (parts.hours) chunks.push(`${parts.hours} 小时`);
    if (parts.minutes) chunks.push(`${parts.minutes} 分钟`);
    if (parts.seconds) chunks.push(`${parts.seconds} 秒`);
    if (chunks.length === 0) chunks.push(`${parts.milliseconds} 毫秒`);
    return chunks.join(' ');
  }
  if (parts.days) chunks.push(`${parts.days}d`);
  if (parts.hours) chunks.push(`${parts.hours}h`);
  if (parts.minutes) chunks.push(`${parts.minutes}m`);
  if (parts.seconds) chunks.push(`${parts.seconds}s`);
  if (chunks.length === 0) chunks.push(`${parts.milliseconds}ms`);
  return chunks.join(' ');
}

export function calculateTimeDiff(startMs: number, endMs: number, lang: 'zh-CN' | 'en-US' = 'zh-CN'): TimeDiffResult {
  const diffMs = endMs - startMs;
  const sign: -1 | 0 | 1 = diffMs > 0 ? 1 : diffMs < 0 ? -1 : 0;
  let rem = Math.abs(diffMs);

  const days = Math.floor(rem / 86_400_000);
  rem -= days * 86_400_000;
  const hours = Math.floor(rem / 3_600_000);
  rem -= hours * 3_600_000;
  const minutes = Math.floor(rem / 60_000);
  rem -= minutes * 60_000;
  const seconds = Math.floor(rem / 1_000);
  const milliseconds = rem - seconds * 1_000;

  const baseHuman = formatDurationLocalized({ days, hours, minutes, seconds, milliseconds }, lang);
  const humanized = sign < 0 ? `-${baseHuman}` : baseHuman;

  return {
    diffMs,
    sign,
    days,
    hours,
    minutes,
    seconds,
    milliseconds,
    totalDays: Number((diffMs / 86_400_000).toFixed(4)),
    totalHours: Number((diffMs / 3_600_000).toFixed(4)),
    totalMinutes: Number((diffMs / 60_000).toFixed(4)),
    totalSeconds: Number((diffMs / 1_000).toFixed(3)),
    humanized,
  };
}
