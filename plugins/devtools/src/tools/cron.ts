import { CronExpressionParser } from 'cron-parser';
import cronstrue from 'cronstrue';
import 'cronstrue/locales/zh_CN';
import { formatInTimeZone, resolveTimeZone } from './timestamp';

export type CronFieldCount = 5 | 6 | 7;
export type CronFieldKey = 'second' | 'minute' | 'hour' | 'dayOfMonth' | 'month' | 'dayOfWeek' | 'year';

export type CronRuleMode = 'every' | 'interval' | 'range' | 'specific' | 'unspec' | 'last' | 'weekday' | 'nth' | 'raw';

export interface CronFieldRule {
  mode: CronRuleMode;
  start: number;
  end: number;
  step: number;
  values: number[];
  raw: string;
}

export interface CronFieldMeta {
  key: CronFieldKey;
  min: number;
  max: number;
  labelZh: string;
  labelEn: string;
  allowUnspec?: boolean;
  allowLast?: boolean;
  allowWeekday?: boolean;
  allowNth?: boolean;
}

export const CRON_FIELD_META: Record<CronFieldKey, CronFieldMeta> = {
  second: { key: 'second', min: 0, max: 59, labelZh: '秒', labelEn: 'Second' },
  minute: { key: 'minute', min: 0, max: 59, labelZh: '分', labelEn: 'Minute' },
  hour: { key: 'hour', min: 0, max: 23, labelZh: '时', labelEn: 'Hour' },
  dayOfMonth: {
    key: 'dayOfMonth',
    min: 1,
    max: 31,
    labelZh: '日',
    labelEn: 'Day',
    allowUnspec: true,
    allowLast: true,
    allowWeekday: true,
  },
  month: { key: 'month', min: 1, max: 12, labelZh: '月', labelEn: 'Month' },
  dayOfWeek: {
    key: 'dayOfWeek',
    min: 0,
    max: 6,
    labelZh: '周',
    labelEn: 'Weekday',
    allowUnspec: true,
    allowLast: true,
    allowNth: true,
  },
  year: { key: 'year', min: 2020, max: 2099, labelZh: '年', labelEn: 'Year' },
};

export function getFieldKeysForCount(count: CronFieldCount): CronFieldKey[] {
  if (count === 5) return ['minute', 'hour', 'dayOfMonth', 'month', 'dayOfWeek'];
  if (count === 6) return ['second', 'minute', 'hour', 'dayOfMonth', 'month', 'dayOfWeek'];
  return ['second', 'minute', 'hour', 'dayOfMonth', 'month', 'dayOfWeek', 'year'];
}

export interface CronPreset {
  id: string;
  expression: string;
  fields: CronFieldCount;
  labelZh: string;
  labelEn: string;
}

export const CRON_PRESETS: readonly CronPreset[] = [
  { id: 'every-min', expression: '* * * * *', fields: 5, labelZh: '每分钟', labelEn: 'Every minute' },
  { id: 'every-5-min', expression: '*/5 * * * *', fields: 5, labelZh: '每 5 分钟', labelEn: 'Every 5 minutes' },
  { id: 'hourly', expression: '0 * * * *', fields: 5, labelZh: '每小时整点', labelEn: 'Every hour' },
  { id: 'daily-midnight', expression: '0 0 * * *', fields: 5, labelZh: '每天 00:00', labelEn: 'Daily at 00:00' },
  { id: 'weekday-9am', expression: '0 9 * * 1-5', fields: 5, labelZh: '工作日 09:00', labelEn: 'Weekdays at 09:00' },
  { id: 'monthly-1st', expression: '0 0 1 * *', fields: 5, labelZh: '每月 1 日 00:00', labelEn: '1st of month' },
  { id: 'every-10-sec', expression: '*/10 * * * * *', fields: 6, labelZh: '每 10 秒 (6位)', labelEn: 'Every 10s (6-field)' },
  { id: 'spring-noon', expression: '0 0 12 * * ?', fields: 6, labelZh: '每天中午 12:00 (Spring)', labelEn: 'Noon daily (Spring)' },
  { id: 'quartz-last-day', expression: '0 0 23 L * ? *', fields: 7, labelZh: '每月最后一天 23:00 (Quartz)', labelEn: 'Last day of month 23:00' },
  { id: 'quartz-nearest-weekday', expression: '0 30 9 15W * ? *', fields: 7, labelZh: '每月15号最近工作日 09:30', labelEn: 'Nearest weekday to 15th' },
  { id: 'quartz-nth-fri', expression: '0 0 10 ? * 5#3 *', fields: 7, labelZh: '每月第 3 个周五 10:00', labelEn: '3rd Friday at 10:00' },
];

const PREDEFINED_MAP: Record<string, string> = {
  '@yearly': '0 0 1 1 *',
  '@annually': '0 0 1 1 *',
  '@monthly': '0 0 1 * *',
  '@weekly': '0 0 * * 0',
  '@daily': '0 0 * * *',
  '@midnight': '0 0 * * *',
  '@hourly': '0 * * * *',
};

export function detectFieldCount(expression: string): CronFieldCount {
  const trimmed = expression.trim();
  if (trimmed.toLowerCase() in PREDEFINED_MAP) return 5;
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length === 7) return 7;
  if (parts.length === 6) return 6;
  return 5;
}

export function convertCronFieldCount(expression: string, target: CronFieldCount): string {
  const trimmed = expression.trim();
  const expanded = PREDEFINED_MAP[trimmed.toLowerCase()] ?? trimmed;
  const parts = expanded.split(/\s+/).filter(Boolean);

  if (parts.length === target) return expanded;

  let sec = '0';
  let min = '*';
  let hour = '*';
  let dom = '*';
  let month = '*';
  let dow = '*';
  let year = '*';

  if (parts.length === 5) {
    [min, hour, dom, month, dow] = parts as [string, string, string, string, string];
  } else if (parts.length === 6) {
    [sec, min, hour, dom, month, dow] = parts as [string, string, string, string, string, string];
  } else if (parts.length >= 7) {
    [sec, min, hour, dom, month, dow, year] = parts as [string, string, string, string, string, string, string];
  }

  if (target === 5) {
    const cleanDom = dom === '?' ? '*' : dom;
    const cleanDow = dow === '?' ? '*' : dow;
    return [min, hour, cleanDom, month, cleanDow].join(' ');
  }
  if (target === 6) {
    return [sec, min, hour, dom, month, dow].join(' ');
  }
  return [sec, min, hour, dom, month, dow, year].join(' ');
}

function parseYearSet(yearToken: string, minYear: number, maxYear = 2099): Set<number> | null {
  const trimmed = yearToken.trim();
  if (trimmed === '*') return null; // any year
  const set = new Set<number>();
  const segments = trimmed.split(',');
  for (const seg of segments) {
    const s = seg.trim();
    if (!s) throw new Error(`Invalid year segment: "${yearToken}"`);
    const stepMatch = /^(\*|\d{4}|\d{4}-\d{4})\/(\d+)$/.exec(s);
    if (stepMatch) {
      const base = stepMatch[1]!;
      const step = Number.parseInt(stepMatch[2]!, 10);
      if (step <= 0) throw new Error(`Invalid year step: "${s}"`);
      let start = minYear;
      let end = maxYear;
      if (base.includes('-')) {
        const [a, b] = base.split('-').map((x) => Number.parseInt(x, 10));
        start = a!;
        end = b!;
      } else if (base !== '*') {
        start = Number.parseInt(base, 10);
      }
      if (start < 1970 || end > 2099 || start > end) {
        throw new Error(`Year range out of bounds (1970-2099): "${s}"`);
      }
      for (let y = start; y <= end; y += step) {
        set.add(y);
      }
      continue;
    }
    const rangeMatch = /^(\d{4})-(\d{4})$/.exec(s);
    if (rangeMatch) {
      const start = Number.parseInt(rangeMatch[1]!, 10);
      const end = Number.parseInt(rangeMatch[2]!, 10);
      if (start < 1970 || end > 2099 || start > end) {
        throw new Error(`Year range out of bounds (1970-2099): "${s}"`);
      }
      for (let y = start; y <= end; y += 1) set.add(y);
      continue;
    }
    if (/^\d{4}$/.test(s)) {
      const y = Number.parseInt(s, 10);
      if (y < 1970 || y > 2099) throw new Error(`Year out of bounds (1970-2099): "${s}"`);
      set.add(y);
      continue;
    }
    throw new Error(`Invalid year expression: "${s}"`);
  }
  return set;
}

function getDatePartsInTz(date: Date, timeZone: string): { year: number; month: number; day: number; dow: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
  }).formatToParts(date);
  let year = date.getUTCFullYear();
  let month = date.getUTCMonth() + 1;
  let day = date.getUTCDate();
  let dow = date.getUTCDay();
  const wdMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  for (const p of parts) {
    if (p.type === 'year') year = Number.parseInt(p.value, 10);
    if (p.type === 'month') month = Number.parseInt(p.value, 10);
    if (p.type === 'day') day = Number.parseInt(p.value, 10);
    if (p.type === 'weekday' && p.value in wdMap) dow = wdMap[p.value]!;
  }
  return { year, month, day, dow };
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function nearestWeekdayOfMonth(year: number, month: number, targetDay: number): number {
  const maxDay = daysInMonth(year, month);
  const clamped = Math.min(targetDay, maxDay);
  const dow = new Date(Date.UTC(year, month - 1, clamped)).getUTCDay();
  if (dow === 6) {
    // Saturday -> Friday unless 1st -> Monday
    return clamped === 1 ? 3 : clamped - 1;
  }
  if (dow === 0) {
    // Sunday -> Monday unless last day -> Friday
    return clamped === maxDay ? clamped - 2 : clamped + 1;
  }
  return clamped;
}

function matchesQuartzDomToken(year: number, month: number, day: number, token: string): boolean {
  const upper = token.trim().toUpperCase();
  const maxDay = daysInMonth(year, month);
  if (upper === 'LW') {
    return day === nearestWeekdayOfMonth(year, month, maxDay);
  }
  const lastOffset = /^L-(\d+)$/.exec(upper);
  if (lastOffset) {
    const offset = Number.parseInt(lastOffset[1]!, 10);
    return day === Math.max(1, maxDay - offset);
  }
  const weekdayMatch = /^(\d{1,2})W$/.exec(upper);
  if (weekdayMatch) {
    const target = Number.parseInt(weekdayMatch[1]!, 10);
    if (target < 1 || target > 31) throw new Error(`Invalid weekday day-of-month: "${token}"`);
    return day === nearestWeekdayOfMonth(year, month, target);
  }
  return true;
}

function hasSpecialQuartzDom(domToken: string): boolean {
  const upper = domToken.trim().toUpperCase();
  return upper === 'LW' || /^L-\d+$/.test(upper) || /^\d{1,2}W$/.test(upper);
}

export interface CronNextOccurrence {
  ms: number;
  formatted: string;
  iso8601: string;
}

export interface CronAnalysisSuccess {
  ok: true;
  normalized: string;
  fieldCount: CronFieldCount;
  description: string;
  nextRuns: CronNextOccurrence[];
  timeZone: string;
}

export interface CronAnalysisError {
  ok: false;
  error: string;
}

export type CronAnalysisResult = CronAnalysisSuccess | CronAnalysisError;

export function analyzeCronExpression(
  expression: string,
  options: {
    count?: number;
    startDate?: Date;
    timeZone?: string;
    lang?: 'zh-CN' | 'en-US';
  } = {},
): CronAnalysisResult {
  const trimmed = expression.trim();
  if (!trimmed) {
    return { ok: false, error: 'EMPTY' };
  }

  const count = Math.max(1, Math.min(options.count ?? 10, 50));
  const tz = resolveTimeZone(options.timeZone ?? 'local');
  const lang = options.lang ?? 'zh-CN';
  const startDate = options.startDate ?? new Date();

  const expanded = PREDEFINED_MAP[trimmed.toLowerCase()] ?? trimmed;
  const parts = expanded.split(/\s+/).filter(Boolean);
  if (parts.length < 5 || parts.length > 7) {
    return {
      ok: false,
      error:
        lang === 'zh-CN'
          ? `Cron 表达式需要 5、6 或 7 个字段（当前为 ${parts.length} 个）`
          : `Cron expression must have 5, 6, or 7 fields (got ${parts.length})`,
    };
  }

  const fieldCount = parts.length as CronFieldCount;
  let yearSet: Set<number> | null = null;
  let baseParts = parts;

  try {
    if (fieldCount === 7) {
      yearSet = parseYearSet(parts[6]!, 1970, 2099);
      baseParts = parts.slice(0, 6);
    }

    // Human-readable description via cronstrue
    const description = cronstrue.toString(expanded, {
      locale: lang === 'zh-CN' ? 'zh_CN' : 'en',
      use24HourTimeFormat: true,
      throwExceptionOnParseError: true,
    });

    // Determine whether we need a post-filter for Quartz W / L-N in day-of-month
    const domIndex = baseParts.length === 6 ? 3 : 2;
    const rawDom = baseParts[domIndex]!;
    const useCustomDomFilter = hasSpecialQuartzDom(rawDom);

    // Prepare cron-parser expression: replace ? with * when needed only if custom dom filter is active,
    // and replace W / L-N with * so cron-parser iterates every day cleanly while we filter exact matches.
    const parserParts = [...baseParts];
    if (useCustomDomFilter) {
      parserParts[domIndex] = '*';
    }
    const parserExpr = parserParts.join(' ');

    const maxYear = yearSet ? Math.max(...yearSet) : startDate.getUTCFullYear() + 30;
    const endDate = new Date(Date.UTC(Math.min(maxYear, 2099), 11, 31, 23, 59, 59));

    const results: CronNextOccurrence[] = [];
    let cursor = new Date(startDate.getTime());
    let guard = 0;
    const MAX_GUARD = 10_000;

    let interval = CronExpressionParser.parse(parserExpr, {
      currentDate: cursor,
      endDate,
      tz,
    });

    while (results.length < count && guard < MAX_GUARD) {
      guard += 1;
      if (!interval.hasNext()) break;
      const nextDate = interval.next().toDate();
      const tzParts = getDatePartsInTz(nextDate, tz);

      if (yearSet && !yearSet.has(tzParts.year)) {
        const nextAllowedYear = [...yearSet].filter((y) => y > tzParts.year).sort((a, b) => a - b)[0];
        if (!nextAllowedYear) break;
        cursor = new Date(Date.UTC(nextAllowedYear, 0, 1, 0, 0, 0) - 86_400_000);
        interval = CronExpressionParser.parse(parserExpr, {
          currentDate: cursor,
          endDate,
          tz,
        });
        continue;
      }

      if (useCustomDomFilter && !matchesQuartzDomToken(tzParts.year, tzParts.month, tzParts.day, rawDom)) {
        continue;
      }

      const ms = nextDate.getTime();
      results.push({
        ms,
        formatted: formatInTimeZone(ms, tz),
        iso8601: nextDate.toISOString(),
      });
    }

    return {
      ok: true,
      normalized: expanded,
      fieldCount,
      description,
      nextRuns: results,
      timeZone: tz,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function parseFieldToRule(token: string, key: CronFieldKey): CronFieldRule {
  const meta = CRON_FIELD_META[key];
  const t = token.trim().toUpperCase();

  if (t === '*') {
    return { mode: 'every', start: meta.min, end: meta.max, step: 1, values: [meta.min], raw: t };
  }
  if (t === '?' && meta.allowUnspec) {
    return { mode: 'unspec', start: meta.min, end: meta.max, step: 1, values: [], raw: t };
  }
  if (t === 'L' && meta.allowLast) {
    return { mode: 'last', start: meta.min, end: meta.max, step: 1, values: [], raw: t };
  }
  const weekdayMatch = /^(\d{1,2})W$/.exec(t);
  if (weekdayMatch && meta.allowWeekday) {
    const start = Number.parseInt(weekdayMatch[1]!, 10);
    return { mode: 'weekday', start, end: meta.max, step: 1, values: [start], raw: t };
  }
  const nthMatch = /^(\d)#(\d)$/.exec(t);
  if (nthMatch && meta.allowNth) {
    const dow = Number.parseInt(nthMatch[1]!, 10);
    const nth = Number.parseInt(nthMatch[2]!, 10);
    return { mode: 'nth', start: dow, end: nth, step: 1, values: [dow], raw: t };
  }
  const stepMatch = /^(\*|\d+)\/(\d+)$/.exec(t);
  if (stepMatch) {
    const start = stepMatch[1] === '*' ? meta.min : Number.parseInt(stepMatch[1]!, 10);
    const step = Math.max(1, Number.parseInt(stepMatch[2]!, 10));
    return { mode: 'interval', start, end: meta.max, step, values: [start], raw: t };
  }
  const rangeMatch = /^(\d+)-(\d+)$/.exec(t);
  if (rangeMatch) {
    const start = Number.parseInt(rangeMatch[1]!, 10);
    const end = Number.parseInt(rangeMatch[2]!, 10);
    return { mode: 'range', start, end, step: 1, values: [start], raw: t };
  }
  if (/^\d+(,\d+)*$/.test(t)) {
    const values = Array.from(new Set(t.split(',').map((v) => Number.parseInt(v, 10)))).sort((a, b) => a - b);
    return {
      mode: 'specific',
      start: values[0] ?? meta.min,
      end: values[values.length - 1] ?? meta.max,
      step: 1,
      values,
      raw: t,
    };
  }

  return { mode: 'raw', start: meta.min, end: meta.max, step: 1, values: [], raw: token.trim() };
}

export function serializeRuleToField(rule: CronFieldRule, key: CronFieldKey): string {
  const meta = CRON_FIELD_META[key];
  switch (rule.mode) {
    case 'every':
      return '*';
    case 'unspec':
      return '?';
    case 'last':
      return 'L';
    case 'weekday':
      return `${Math.max(1, Math.min(31, rule.start))}W`;
    case 'nth':
      return `${Math.max(0, Math.min(6, rule.start))}#${Math.max(1, Math.min(5, rule.end))}`;
    case 'interval': {
      const step = Math.max(1, rule.step);
      return rule.start <= meta.min ? `*/${step}` : `${rule.start}/${step}`;
    }
    case 'range': {
      const start = Math.max(meta.min, Math.min(meta.max, rule.start));
      const end = Math.max(start, Math.min(meta.max, rule.end));
      return `${start}-${end}`;
    }
    case 'specific': {
      const unique = Array.from(new Set(rule.values)).sort((a, b) => a - b);
      return unique.length > 0 ? unique.join(',') : String(meta.min);
    }
    case 'raw':
      return rule.raw || '*';
  }
}

export function updateCronFieldToken(expression: string, fieldCount: CronFieldCount, fieldIndex: number, token: string): string {
  const normalized = convertCronFieldCount(expression, fieldCount);
  const parts = normalized.split(/\s+/);
  const updated = parts.map((part, idx) => (idx === fieldIndex ? token : part));
  return updated.join(' ');
}
