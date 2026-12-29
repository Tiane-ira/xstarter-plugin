import { describe, expect, it } from 'vitest';
import {
  applyDateOffset,
  batchConvertTimestamps,
  calculateTimeDiff,
  detectTimestampUnit,
  formatInstantBundle,
  parseTimestampOrDate,
  resolveTimeZone,
} from './timestamp';

describe('timestamp tools', () => {
  it('auto-detects seconds, milliseconds, microseconds, nanoseconds', () => {
    expect(detectTimestampUnit('1735000000')).toBe('s');
    expect(detectTimestampUnit('1735000000000')).toBe('ms');
    expect(detectTimestampUnit('1735000000000000')).toBe('us');
    expect(detectTimestampUnit('1735000000000000000')).toBe('ns');

    const s = parseTimestampOrDate('1735000000');
    const ms = parseTimestampOrDate('1735000000000');
    const ns = parseTimestampOrDate('1735000000000000000');
    expect(s.ok && ms.ok && ns.ok).toBe(true);
    if (s.ok && ms.ok && ns.ok) {
      expect(s.data.ms).toBe(1735000000000);
      expect(ms.data.ms).toBe(1735000000000);
      expect(ns.data.ms).toBe(1735000000000);
    }
  });

  it('interprets wall-clock dates in selected IANA timezone', () => {
    const shanghai = parseTimestampOrDate('2026-01-01 08:00:00', { timeZone: 'Asia/Shanghai' });
    expect(shanghai.ok).toBe(true);
    if (shanghai.ok) {
      expect(new Date(shanghai.data.ms).toISOString()).toBe('2026-01-01T00:00:00.000Z');
      const bundle = formatInstantBundle(shanghai.data.ms, { timeZone: 'Asia/Shanghai', lang: 'zh-CN' });
      expect(bundle.inTimeZone).toContain('2026-01-01 08:00:00.000 (+08:00)');
    }
  });

  it('handles batch conversion, date offsets, and time differences', () => {
    const rows = batchConvertTimestamps('1735000000\nnot-a-date\n2026-01-01T00:00:00Z', { timeZone: 'UTC' });
    expect(rows).toHaveLength(3);
    expect(rows[0]!.ok).toBe(true);
    expect(rows[1]!.ok).toBe(false);
    expect(rows[2]!.ok).toBe(true);

    const base = Date.UTC(2026, 0, 1, 0, 0, 0);
    const plus7Days = applyDateOffset(base, 7, 'days');
    expect(plus7Days).toBe(Date.UTC(2026, 0, 8, 0, 0, 0));

    const diff = calculateTimeDiff(base, plus7Days + 3_660_000, 'en-US');
    expect(diff.days).toBe(7);
    expect(diff.hours).toBe(1);
    expect(diff.minutes).toBe(1);
    expect(diff.totalSeconds).toBe(7 * 86400 + 3660);
  });

  it('gracefully falls back to UTC for invalid or unsupported time zones', () => {
    expect(resolveTimeZone('Invalid/Timezone_Name')).toBe('UTC');
    expect(resolveTimeZone(':/etc/localtime')).toBe('UTC');
    expect(resolveTimeZone('Asia/Shanghai')).toBe('Asia/Shanghai');

    const bundle = formatInstantBundle(Date.UTC(2026, 0, 1, 0, 0, 0), {
      timeZone: 'Invalid/Timezone_Name',
      lang: 'zh-CN',
    });
    expect(bundle.timeZoneLabel).toBe('UTC');
    expect(bundle.inTimeZone).toContain('2026-01-01 00:00:00.000 (+00:00)');
  });
});
