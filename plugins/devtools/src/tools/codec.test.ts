import { describe, expect, it } from 'vitest';
import {
  decodeBase64Text,
  decodeHexText,
  decodeHtmlEntities,
  decodeJwtToken,
  decodeUnicodeText,
  decodeUrlText,
  encodeBase64Text,
  encodeHexText,
  encodeHtmlEntities,
  encodeUnicodeText,
  encodeUrlText,
  transformCodec,
} from './codec';
import { computeAllHashes } from './hash';

describe('hash (pure TS RFC vectors)', () => {
  it('computes standard digests for empty string and "abc"', () => {
    const empty = computeAllHashes('');
    expect(empty.md5).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(empty.sha1).toBe('da39a3ee5e6b4b0d3255bfef95601890afd80709');
    expect(empty.sha256).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(empty.sha512).toBe(
      'cf83e1357eefb8bdf1542850d66d8007d620e4050b5715dc83f4a921d36ce9ce47d0d13c5d85f2b0ff8318d2877eec2f63b931bd47417a81a538327af927da3e',
    );

    const abc = computeAllHashes('abc');
    expect(abc.md5).toBe('900150983cd24fb0d6963f7d28e17f72');
    expect(abc.sha1).toBe('a9993e364706816aba3e25717850c26c9cd0d89d');
    expect(abc.sha256).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(abc.sha512).toBe(
      'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f',
    );
  });

  it('supports UTF-8 input and uppercase formatting', () => {
    const res = computeAllHashes('你好 xstarter 🚀', true);
    expect(res.sha256).toMatch(/^[0-9A-F]{64}$/);
    expect(res.md5).toMatch(/^[0-9A-F]{32}$/);
  });
});

describe('codec tools', () => {
  it('round-trips Base64 and Base64URL with UTF-8', () => {
    const sample = 'Hello 世界 🚀?a=1&b=2';
    const b64 = encodeBase64Text(sample, false);
    const b64Url = encodeBase64Text(sample, true);
    expect(b64Url).not.toContain('+');
    expect(b64Url).not.toContain('/');
    expect(b64Url).not.toContain('=');
    expect(decodeBase64Text(b64)).toBe(sample);
    expect(decodeBase64Text(b64Url)).toBe(sample);
  });

  it('handles URL component and URI modes', () => {
    const url = 'https://example.com/search?q=你好 世界';
    expect(encodeUrlText(url, 'uri')).toBe('https://example.com/search?q=%E4%BD%A0%E5%A5%BD%20%E4%B8%96%E7%95%8C');
    expect(decodeUrlText(encodeUrlText(url, 'component'), 'component')).toBe(url);
  });

  it('encodes and decodes Unicode escapes', () => {
    expect(encodeUnicodeText('A中文')).toBe('A\\u4e2d\\u6587');
    expect(encodeUnicodeText('A', true)).toBe('\\u0041');
    expect(decodeUnicodeText('A\\u4e2d\\u6587\\u{1F680}')).toBe('A中文🚀');
  });

  it('encodes and decodes HTML entities', () => {
    const html = `<div class="a">'&'</div>`;
    const encoded = encodeHtmlEntities(html);
    expect(encoded).toBe('&lt;div class=&quot;a&quot;&gt;&#39;&amp;&#39;&lt;/div&gt;');
    expect(decodeHtmlEntities(encoded)).toBe(html);
    expect(decodeHtmlEntities('&#x1F680;&copy;')).toBe('🚀©');
  });

  it('encodes and decodes Hex text', () => {
    const hex = encodeHexText('Hi 你好', { uppercase: true, spaced: true });
    expect(hex).toBe('48 69 20 E4 BD A0 E5 A5 BD');
    expect(decodeHexText(hex)).toBe('Hi 你好');
    const bad = transformCodec('hex', 'decode', 'xyz');
    expect(bad.ok).toBe(false);
  });

  it('decodes JWT and checks expiration status', () => {
    const header = encodeBase64Text(JSON.stringify({ alg: 'HS256', typ: 'JWT' }), true);
    const payload = encodeBase64Text(JSON.stringify({ sub: '42', iat: 1700000000, exp: 1800000000 }), true);
    const token = `Bearer ${header}.${payload}.sig123`;

    const validRes = decodeJwtToken(token, 1750000000 * 1000);
    expect(validRes.ok).toBe(true);
    if (validRes.ok) {
      expect(validRes.data.algorithm).toBe('HS256');
      expect(validRes.data.status).toBe('valid');
      expect(validRes.data.timeClaims).toHaveLength(2);
    }

    const expiredRes = decodeJwtToken(token, 1850000000 * 1000);
    expect(expiredRes.ok).toBe(true);
    if (expiredRes.ok) {
      expect(expiredRes.data.status).toBe('expired');
    }
  });
});
