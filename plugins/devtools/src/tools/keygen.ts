import * as ed25519 from '@noble/ed25519';
import { base64ToBytes, bytesToBase64 } from './codec';
import { bytesToHex, sha256Bytes, sha512Bytes } from './hash';

function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((acc, a) => acc + a.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const arr of arrays) {
    out.set(arr, offset);
    offset += arr.length;
  }
  return out;
}

// Wire our pure-TS SHA-512 so @noble/ed25519 works even without crypto.subtle
ed25519.etc.sha512Sync = (...messages: Uint8Array[]) => sha512Bytes(concatBytes(...messages));

export type KeygenCategory = 'asymmetric' | 'symmetric' | 'identifier' | 'password';
export type AsymmetricAlgorithm = 'RSA-2048' | 'RSA-3072' | 'RSA-4096' | 'ECDSA-P256' | 'ECDSA-P384' | 'ECDSA-P521' | 'ECDH-P256' | 'ECDH-P384' | 'Ed25519';
export type SymmetricAlgorithm = 'AES-128' | 'AES-192' | 'AES-256' | 'HMAC-256' | 'HMAC-384' | 'HMAC-512';

export interface AsymmetricKeyPairResult {
  algorithm: AsymmetricAlgorithm;
  privatePem: string;
  publicPem: string;
  privateJwk: string;
  publicJwk: string;
  openSshPublic: string;
  fingerprintSha256: string;
  generatedMs: number;
  engine: 'webcrypto' | 'noble-fallback';
}

export interface SymmetricKeyResult {
  algorithm: SymmetricAlgorithm;
  bits: number;
  hexLower: string;
  hexUpper: string;
  base64: string;
  base64Url: string;
  jwk: string;
}

function getCryptoObj(): Crypto {
  if (typeof globalThis.crypto === 'undefined' || typeof globalThis.crypto.getRandomValues !== 'function') {
    throw new Error('Web Crypto CSPRNG (crypto.getRandomValues) is unavailable in this environment');
  }
  return globalThis.crypto;
}

export function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  getCryptoObj().getRandomValues(bytes);
  return bytes;
}

function derToPem(der: Uint8Array, label: string): string {
  const b64 = bytesToBase64(der, false);
  const lines = b64.match(/.{1,64}/g) ?? [];
  return `-----BEGIN ${label}-----\n${lines.join('\n')}\n-----END ${label}-----`;
}

function sshString(data: Uint8Array | string): Uint8Array {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const out = new Uint8Array(4 + bytes.length);
  new DataView(out.buffer).setUint32(0, bytes.length, false);
  out.set(bytes, 4);
  return out;
}

function sshMpint(unsignedBytes: Uint8Array): Uint8Array {
  let start = 0;
  while (start < unsignedBytes.length && unsignedBytes[start] === 0) {
    start += 1;
  }
  const trimmed = unsignedBytes.subarray(start);
  if (trimmed.length === 0) {
    return sshString(new Uint8Array(0));
  }
  if (trimmed[0]! & 0x80) {
    const padded = new Uint8Array(trimmed.length + 1);
    padded[0] = 0;
    padded.set(trimmed, 1);
    return sshString(padded);
  }
  return sshString(trimmed);
}

function buildOpenSshRsaPublic(jwk: JsonWebKey, comment: string): { keyLine: string; blob: Uint8Array } {
  const eBytes = base64ToBytes(jwk.e ?? '');
  const nBytes = base64ToBytes(jwk.n ?? '');
  const blob = concatBytes(sshString('ssh-rsa'), sshMpint(eBytes), sshMpint(nBytes));
  const suffix = comment.trim() ? ` ${comment.trim()}` : '';
  return { keyLine: `ssh-rsa ${bytesToBase64(blob, false)}${suffix}`, blob };
}

function buildOpenSshEcPublic(curve: 'P-256' | 'P-384' | 'P-521', jwk: JsonWebKey, comment: string): { keyLine: string; blob: Uint8Array } {
  const curveNameMap = {
    'P-256': 'nistp256',
    'P-384': 'nistp384',
    'P-521': 'nistp521',
  } as const;
  const nistName = curveNameMap[curve];
  const keyType = `ecdsa-sha2-${nistName}`;
  const xBytes = base64ToBytes(jwk.x ?? '');
  const yBytes = base64ToBytes(jwk.y ?? '');
  const qPoint = concatBytes(new Uint8Array([0x04]), xBytes, yBytes);
  const blob = concatBytes(sshString(keyType), sshString(nistName), sshString(qPoint));
  const suffix = comment.trim() ? ` ${comment.trim()}` : '';
  return { keyLine: `${keyType} ${bytesToBase64(blob, false)}${suffix}`, blob };
}

function buildOpenSshEd25519Public(pubRaw32: Uint8Array, comment: string): { keyLine: string; blob: Uint8Array } {
  const blob = concatBytes(sshString('ssh-ed25519'), sshString(pubRaw32));
  const suffix = comment.trim() ? ` ${comment.trim()}` : '';
  return { keyLine: `ssh-ed25519 ${bytesToBase64(blob, false)}${suffix}`, blob };
}

function computeSshFingerprint(blob: Uint8Array): string {
  const digest = sha256Bytes(blob);
  return `SHA256:${bytesToBase64(digest, false).replace(/=+$/, '')}`;
}

// RFC 8410 DER prefixes for Ed25519 (OID 1.3.101.112)
const ED25519_PKCS8_PREFIX = new Uint8Array([
  0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20,
]);
const ED25519_SPKI_PREFIX = new Uint8Array([
  0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00,
]);

async function generateEd25519Fallback(comment: string, startMs: number): Promise<AsymmetricKeyPairResult> {
  const privRaw = ed25519.utils.randomPrivateKey();
  const pubRaw = ed25519.getPublicKey(privRaw);

  const pkcs8Der = concatBytes(ED25519_PKCS8_PREFIX, privRaw);
  const spkiDer = concatBytes(ED25519_SPKI_PREFIX, pubRaw);

  const dB64Url = bytesToBase64(privRaw, true);
  const xB64Url = bytesToBase64(pubRaw, true);

  const publicJwkObj = { kty: 'OKP', crv: 'Ed25519', x: xB64Url, ext: true, key_ops: ['verify'] };
  const privateJwkObj = { kty: 'OKP', crv: 'Ed25519', d: dB64Url, x: xB64Url, ext: true, key_ops: ['sign'] };

  const { keyLine, blob } = buildOpenSshEd25519Public(pubRaw, comment);
  const fingerprintSha256 = computeSshFingerprint(blob);

  return {
    algorithm: 'Ed25519',
    privatePem: derToPem(pkcs8Der, 'PRIVATE KEY'),
    publicPem: derToPem(spkiDer, 'PUBLIC KEY'),
    privateJwk: JSON.stringify(privateJwkObj, null, 2),
    publicJwk: JSON.stringify(publicJwkObj, null, 2),
    openSshPublic: keyLine,
    fingerprintSha256,
    generatedMs: Math.max(1, Math.round(performance.now() - startMs)),
    engine: 'noble-fallback',
  };
}

export async function generateAsymmetricKeyPair(
  algorithm: AsymmetricAlgorithm,
  comment = 'devtools@xstarter',
): Promise<AsymmetricKeyPairResult> {
  const startMs = performance.now();
  const subtle = globalThis.crypto?.subtle;

  if (algorithm === 'Ed25519') {
    if (subtle) {
      try {
        const pair = (await subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
        const [pkcs8Buf, spkiBuf, privJwk, pubJwk] = await Promise.all([
          subtle.exportKey('pkcs8', pair.privateKey),
          subtle.exportKey('spki', pair.publicKey),
          subtle.exportKey('jwk', pair.privateKey),
          subtle.exportKey('jwk', pair.publicKey),
        ]);
        const pubRaw = base64ToBytes(pubJwk.x ?? '');
        const { keyLine, blob } = buildOpenSshEd25519Public(pubRaw, comment);
        const fingerprintSha256 = computeSshFingerprint(blob);
        return {
          algorithm,
          privatePem: derToPem(new Uint8Array(pkcs8Buf), 'PRIVATE KEY'),
          publicPem: derToPem(new Uint8Array(spkiBuf), 'PUBLIC KEY'),
          privateJwk: JSON.stringify(privJwk, null, 2),
          publicJwk: JSON.stringify(pubJwk, null, 2),
          openSshPublic: keyLine,
          fingerprintSha256,
          generatedMs: Math.max(1, Math.round(performance.now() - startMs)),
          engine: 'webcrypto',
        };
      } catch {
        return generateEd25519Fallback(comment, startMs);
      }
    }
    return generateEd25519Fallback(comment, startMs);
  }

  if (!subtle) {
    throw new Error('Web Crypto API (crypto.subtle) requires a secure context to generate RSA/EC keys');
  }

  if (algorithm.startsWith('RSA-')) {
    const modulusLength = Number.parseInt(algorithm.slice(4), 10);
    const pair = await subtle.generateKey(
      {
        name: 'RSASSA-PKCS1-v1_5',
        modulusLength,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-256',
      },
      true,
      ['sign', 'verify'],
    );
    const [pkcs8Buf, spkiBuf, privJwk, pubJwk] = await Promise.all([
      subtle.exportKey('pkcs8', pair.privateKey),
      subtle.exportKey('spki', pair.publicKey),
      subtle.exportKey('jwk', pair.privateKey),
      subtle.exportKey('jwk', pair.publicKey),
    ]);
    const { keyLine, blob } = buildOpenSshRsaPublic(pubJwk, comment);
    const fingerprintSha256 = computeSshFingerprint(blob);
    return {
      algorithm,
      privatePem: derToPem(new Uint8Array(pkcs8Buf), 'PRIVATE KEY'),
      publicPem: derToPem(new Uint8Array(spkiBuf), 'PUBLIC KEY'),
      privateJwk: JSON.stringify(privJwk, null, 2),
      publicJwk: JSON.stringify(pubJwk, null, 2),
      openSshPublic: keyLine,
      fingerprintSha256,
      generatedMs: Math.max(1, Math.round(performance.now() - startMs)),
      engine: 'webcrypto',
    };
  }

  const isEcdh = algorithm.startsWith('ECDH-');
  const curvePart = algorithm.split('-')[1]!;
  const namedCurve = `P-${curvePart.slice(1)}` as 'P-256' | 'P-384' | 'P-521';
  const pair = await subtle.generateKey(
    { name: isEcdh ? 'ECDH' : 'ECDSA', namedCurve },
    true,
    isEcdh ? ['deriveKey', 'deriveBits'] : ['sign', 'verify'],
  );

  const [pkcs8Buf, spkiBuf, privJwk, pubJwk] = await Promise.all([
    subtle.exportKey('pkcs8', pair.privateKey),
    subtle.exportKey('spki', pair.publicKey),
    subtle.exportKey('jwk', pair.privateKey),
    subtle.exportKey('jwk', pair.publicKey),
  ]);
  const { keyLine, blob } = buildOpenSshEcPublic(namedCurve, pubJwk, comment);
  const fingerprintSha256 = computeSshFingerprint(blob);

  return {
    algorithm,
    privatePem: derToPem(new Uint8Array(pkcs8Buf), 'PRIVATE KEY'),
    publicPem: derToPem(new Uint8Array(spkiBuf), 'PUBLIC KEY'),
    privateJwk: JSON.stringify(privJwk, null, 2),
    publicJwk: JSON.stringify(pubJwk, null, 2),
    openSshPublic: keyLine,
    fingerprintSha256,
    generatedMs: Math.max(1, Math.round(performance.now() - startMs)),
    engine: 'webcrypto',
  };
}

const SYMMETRIC_SPECS: Record<SymmetricAlgorithm, { bits: number; jwkAlg: string }> = {
  'AES-128': { bits: 128, jwkAlg: 'A128GCM' },
  'AES-192': { bits: 192, jwkAlg: 'A192GCM' },
  'AES-256': { bits: 256, jwkAlg: 'A256GCM' },
  'HMAC-256': { bits: 256, jwkAlg: 'HS256' },
  'HMAC-384': { bits: 384, jwkAlg: 'HS384' },
  'HMAC-512': { bits: 512, jwkAlg: 'HS512' },
};

export function generateSymmetricKey(algorithm: SymmetricAlgorithm): SymmetricKeyResult {
  const spec = SYMMETRIC_SPECS[algorithm];
  const raw = randomBytes(spec.bits / 8);
  const base64Url = bytesToBase64(raw, true);
  const jwkObj = {
    kty: 'oct',
    alg: spec.jwkAlg,
    k: base64Url,
    ext: true,
  };
  return {
    algorithm,
    bits: spec.bits,
    hexLower: bytesToHex(raw, false),
    hexUpper: bytesToHex(raw, true),
    base64: bytesToBase64(raw, false),
    base64Url,
    jwk: JSON.stringify(jwkObj, null, 2),
  };
}

// --- UUID v4 & ULID ---
export function generateUuidV4(options: { uppercase?: boolean; hyphens?: boolean } = {}): string {
  const cryptoObj = getCryptoObj();
  let uuid: string;
  if (typeof cryptoObj.randomUUID === 'function') {
    uuid = cryptoObj.randomUUID();
  } else {
    const b = randomBytes(16);
    b[6] = (b[6]! & 0x0f) | 0x40;
    b[8] = (b[8]! & 0x3f) | 0x80;
    const h = bytesToHex(b, false);
    uuid = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }
  if (options.hyphens === false) uuid = uuid.replace(/-/g, '');
  if (options.uppercase) uuid = uuid.toUpperCase();
  return uuid;
}

const CROCKFORD_BASE32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function generateUlid(nowMs = Date.now(), options: { lowercase?: boolean } = {}): string {
  // 48-bit timestamp -> 10 Crockford Base32 chars
  let time = Math.max(0, Math.floor(nowMs));
  let timeChars = '';
  for (let i = 0; i < 10; i += 1) {
    timeChars = CROCKFORD_BASE32[time % 32]! + timeChars;
    time = Math.floor(time / 32);
  }
  // 80-bit randomness -> 16 Crockford Base32 chars (5 bits each)
  const rand = randomBytes(10);
  let randBits = 0n;
  for (let i = 0; i < rand.length; i += 1) {
    randBits = (randBits << 8n) | BigInt(rand[i]!);
  }
  let randChars = '';
  for (let i = 0; i < 16; i += 1) {
    randChars = CROCKFORD_BASE32[Number(randBits & 31n)]! + randChars;
    randBits >>= 5n;
  }
  const ulid = timeChars + randChars;
  return options.lowercase ? ulid.toLowerCase() : ulid;
}

export function generateIdentifiers(
  kind: 'uuid' | 'ulid',
  count: number,
  options: { uppercase?: boolean; hyphens?: boolean } = {},
): string[] {
  const safeCount = Math.max(1, Math.min(count, 100));
  const now = Date.now();
  return Array.from({ length: safeCount }, () =>
    kind === 'uuid'
      ? generateUuidV4(options)
      : generateUlid(now, { lowercase: options.uppercase === false }),
  );
}

// --- Password & API Secret Generator ---
export interface PasswordOptions {
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  digits: boolean;
  symbols: boolean;
  excludeAmbiguous: boolean;
  prefix?: string;
}

export interface GeneratedPasswordResult {
  value: string;
  entropyBits: number;
  charsetSize: number;
}

const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const DIGITS = '0123456789';
const SYMBOLS = '!@#$%^&*()-_=+[]{}|;:,.<>?';
const AMBIGUOUS = new Set(['0', 'O', 'o', '1', 'l', 'I']);

function randomIntUnbiased(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
  const buf = new Uint32Array(1);
  const cryptoObj = getCryptoObj();
  while (true) {
    cryptoObj.getRandomValues(buf);
    const val = buf[0]!;
    if (val < limit) return val % maxExclusive;
  }
}

export function generatePasswordSecret(options: PasswordOptions): GeneratedPasswordResult {
  const filterAmbiguous = (chars: string) =>
    options.excludeAmbiguous ? [...chars].filter((c) => !AMBIGUOUS.has(c)).join('') : chars;

  const pools: string[] = [];
  if (options.uppercase) pools.push(filterAmbiguous(UPPER));
  if (options.lowercase) pools.push(filterAmbiguous(LOWER));
  if (options.digits) pools.push(filterAmbiguous(DIGITS));
  if (options.symbols) pools.push(SYMBOLS);

  const activePools = pools.filter((p) => p.length > 0);
  if (activePools.length === 0) {
    throw new Error('Select at least one character set');
  }

  const allChars = activePools.join('');
  const length = Math.max(4, Math.min(256, Math.floor(options.length)));
  const chars: string[] = [];

  // Guarantee at least one char from each selected pool when length allows
  for (let i = 0; i < activePools.length && chars.length < length; i += 1) {
    const pool = activePools[i]!;
    chars.push(pool[randomIntUnbiased(pool.length)]!);
  }
  while (chars.length < length) {
    chars.push(allChars[randomIntUnbiased(allChars.length)]!);
  }

  // Fisher-Yates shuffle with unbiased CSPRNG
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomIntUnbiased(i + 1);
    const tmp = chars[i]!;
    chars[i] = chars[j]!;
    chars[j] = tmp;
  }

  const prefix = options.prefix?.trim() ?? '';
  const entropyBits = Math.round(length * Math.log2(allChars.length));

  return {
    value: prefix + chars.join(''),
    entropyBits,
    charsetSize: allChars.length,
  };
}
