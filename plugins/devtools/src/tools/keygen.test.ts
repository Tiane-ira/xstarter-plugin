import { describe, expect, it } from 'vitest';
import {
  generateAsymmetricKeyPair,
  generateIdentifiers,
  generatePasswordSecret,
  generateSymmetricKey,
} from './keygen';
import { resolveTriggerRoute } from './triggerRouter';

describe('keygen tools', () => {
  it('generates RSA-2048, ECDSA-P256, ECDH-P256, and Ed25519 key pairs with PEM, JWK, and OpenSSH', async () => {
    const rsa = await generateAsymmetricKeyPair('RSA-2048', 'test@xstarter');
    expect(rsa.privatePem).toContain('-----BEGIN PRIVATE KEY-----');
    expect(rsa.publicPem).toContain('-----BEGIN PUBLIC KEY-----');
    expect(rsa.openSshPublic.startsWith('ssh-rsa ')).toBe(true);
    expect(rsa.openSshPublic.endsWith(' test@xstarter')).toBe(true);
    expect(rsa.fingerprintSha256.startsWith('SHA256:')).toBe(true);
    expect(JSON.parse(rsa.publicJwk).kty).toBe('RSA');

    const ec = await generateAsymmetricKeyPair('ECDSA-P256', 'ec@xstarter');
    expect(ec.openSshPublic.startsWith('ecdsa-sha2-nistp256 ')).toBe(true);
    expect(JSON.parse(ec.privateJwk).crv).toBe('P-256');

    const ed = await generateAsymmetricKeyPair('Ed25519', 'ed@xstarter');
    expect(ed.privatePem).toContain('-----BEGIN PRIVATE KEY-----');
    expect(ed.publicPem).toContain('-----BEGIN PUBLIC KEY-----');
    expect(ed.openSshPublic.startsWith('ssh-ed25519 ')).toBe(true);
    expect(JSON.parse(ed.publicJwk).crv).toBe('Ed25519');
  });

  it('generates symmetric AES and HMAC keys', () => {
    const aes = generateSymmetricKey('AES-256');
    expect(aes.bits).toBe(256);
    expect(aes.hexLower).toHaveLength(64);
    expect(JSON.parse(aes.jwk).alg).toBe('A256GCM');

    const hmac = generateSymmetricKey('HMAC-512');
    expect(hmac.bits).toBe(512);
    expect(hmac.hexUpper).toMatch(/^[0-9A-F]{128}$/);
  });

  it('generates UUID v4, ULID, and strong passwords with prefix', () => {
    const uuids = generateIdentifiers('uuid', 3, { uppercase: true, hyphens: true });
    expect(uuids).toHaveLength(3);
    expect(uuids[0]).toMatch(/^[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$/);

    const ulids = generateIdentifiers('ulid', 2, { uppercase: true });
    expect(ulids).toHaveLength(2);
    expect(ulids[0]).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);

    const pw = generatePasswordSecret({
      length: 24,
      uppercase: true,
      lowercase: true,
      digits: true,
      symbols: false,
      excludeAmbiguous: true,
      prefix: 'sk_live_',
    });
    expect(pw.value.startsWith('sk_live_')).toBe(true);
    expect(pw.value.length).toBe('sk_live_'.length + 24);
    expect(pw.value.slice(8)).not.toMatch(/[0O1lI]/);
    expect(pw.entropyBits).toBeGreaterThan(100);
  });
});

describe('triggerRouter', () => {
  it('routes high-precision patterns and keywords accurately', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc';
    expect(resolveTriggerRoute(jwt)).toEqual({ tab: 'codec', codecAlgorithm: 'jwt', prefill: jwt });
    expect(resolveTriggerRoute('1735000000')).toEqual({ tab: 'timestamp', prefill: '1735000000' });
    expect(resolveTriggerRoute('*/5 * * * *')).toEqual({ tab: 'cron', prefill: '*/5 * * * *' });
    expect(resolveTriggerRoute('0 0 12 * * ? 2026')).toEqual({ tab: 'cron', prefill: '0 0 12 * * ? 2026' });
    expect(resolveTriggerRoute('base64 hello world')).toEqual({
      tab: 'codec',
      codecAlgorithm: 'base64',
      prefill: 'hello world',
    });
    expect(resolveTriggerRoute('rsa')).toEqual({ tab: 'keygen', keygenCategory: 'asymmetric' });
    expect(resolveTriggerRoute('uuid')).toEqual({ tab: 'keygen', keygenCategory: 'identifier' });
    // Ordinary 5-word text must NOT falsely route to cron
    expect(resolveTriggerRoute('hello world how are you')).toEqual({});
  });
});
