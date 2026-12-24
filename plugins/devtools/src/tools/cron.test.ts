import { describe, expect, it } from 'vitest';
import {
  analyzeCronExpression,
  convertCronFieldCount,
  parseFieldToRule,
  serializeRuleToField,
  updateCronFieldToken,
} from './cron';

describe('cron tools', () => {
  it('parses 5-field standard Linux cron with zh-CN and en-US explanations', () => {
    const start = new Date('2026-01-01T00:00:00Z');
    const zh = analyzeCronExpression('*/15 * * * *', {
      count: 4,
      startDate: start,
      timeZone: 'UTC',
      lang: 'zh-CN',
    });
    expect(zh.ok).toBe(true);
    if (zh.ok) {
      expect(zh.fieldCount).toBe(5);
      expect(zh.description).toContain('15');
      expect(zh.nextRuns).toHaveLength(4);
      expect(zh.nextRuns[0]!.iso8601).toBe('2026-01-01T00:15:00.000Z');
      expect(zh.nextRuns[3]!.iso8601).toBe('2026-01-01T01:00:00.000Z');
    }

    const en = analyzeCronExpression('0 9 * * 1-5', {
      count: 3,
      startDate: start,
      timeZone: 'UTC',
      lang: 'en-US',
    });
    expect(en.ok).toBe(true);
    if (en.ok) {
      expect(en.description.toLowerCase()).toContain('monday');
      expect(en.nextRuns).toHaveLength(3);
    }
  });

  it('parses 6-field (seconds) and 7-field Quartz (year + W + L + #)', () => {
    const start = new Date('2026-01-01T00:00:00Z');

    const sec6 = analyzeCronExpression('*/10 * * * * *', {
      count: 3,
      startDate: start,
      timeZone: 'UTC',
    });
    expect(sec6.ok).toBe(true);
    if (sec6.ok) {
      expect(sec6.fieldCount).toBe(6);
      expect(sec6.nextRuns[0]!.iso8601).toBe('2026-01-01T00:00:10.000Z');
    }

    const quartzYear = analyzeCronExpression('0 0 12 1 1 ? 2028-2030', {
      count: 3,
      startDate: start,
      timeZone: 'UTC',
    });
    expect(quartzYear.ok).toBe(true);
    if (quartzYear.ok) {
      expect(quartzYear.fieldCount).toBe(7);
      expect(quartzYear.nextRuns.map((r) => r.iso8601)).toEqual([
        '2028-01-01T12:00:00.000Z',
        '2029-01-01T12:00:00.000Z',
        '2030-01-01T12:00:00.000Z',
      ]);
    }

    // Quartz 15W (nearest weekday to 15th: 2026-02-15 is Sunday -> Monday 2026-02-16)
    const quartzW = analyzeCronExpression('0 30 9 15W * ? 2026', {
      count: 2,
      startDate: new Date('2026-02-01T00:00:00Z'),
      timeZone: 'UTC',
    });
    expect(quartzW.ok).toBe(true);
    if (quartzW.ok) {
      expect(quartzW.nextRuns[0]!.iso8601).toBe('2026-02-16T09:30:00.000Z');
    }
  });

  it('converts field counts and round-trips visual builder rules', () => {
    expect(convertCronFieldCount('*/5 * * * *', 6)).toBe('0 */5 * * * *');
    expect(convertCronFieldCount('0 */5 * * * *', 7)).toBe('0 */5 * * * * *');
    expect(convertCronFieldCount('0 0 12 * * ? 2026', 5)).toBe('0 12 * * *');

    const rule = parseFieldToRule('1,5,10', 'minute');
    expect(rule.mode).toBe('specific');
    expect(rule.values).toEqual([1, 5, 10]);
    expect(serializeRuleToField(rule, 'minute')).toBe('1,5,10');

    expect(updateCronFieldToken('0 9 * * *', 5, 1, '18')).toBe('0 18 * * *');
  });

  it('rejects invalid expressions', () => {
    const bad = analyzeCronExpression('invalid cron');
    expect(bad.ok).toBe(false);
  });
});
