import { describe, expect, it } from 'vitest';
import { formatJsonText } from './format';

describe('formatJsonText', () => {
  it('prettifies valid JSON with requested indent', () => {
    const res = formatJsonText('{"b":1,"a":2}', { indent: 2 });
    expect(res).toEqual({ ok: true, output: '{\n  "b": 1,\n  "a": 2\n}' });
  });

  it('supports minifying and recursive key sorting', () => {
    const res = formatJsonText('{"b":1,"a":{"d":4,"c":3}}', { minify: true, sortKeys: true });
    expect(res).toEqual({ ok: true, output: '{"a":{"c":3,"d":4},"b":1}' });
  });

  it('returns error on invalid JSON', () => {
    const res = formatJsonText('{bad json}');
    expect(res.ok).toBe(false);
  });
});
