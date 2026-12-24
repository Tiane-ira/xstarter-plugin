import { useCallback, useEffect, useState } from 'react';
import {
  generateAsymmetricKeyPair,
  generateIdentifiers,
  generatePasswordSecret,
  generateSymmetricKey,
  type AsymmetricAlgorithm,
  type AsymmetricKeyPairResult,
  type KeygenCategory,
  type SymmetricAlgorithm,
  type SymmetricKeyResult,
} from '../tools/keygen';

export interface KeygenPanelProps {
  lang: 'zh-CN' | 'en-US';
  category: KeygenCategory;
  onCategoryChange: (cat: KeygenCategory) => void;
  onCopy: (text: string, label?: string) => void;
  onNotify: (msg: string, kind?: '' | 'ok' | 'error') => void;
}

const ASYMMETRIC_ALGS: readonly AsymmetricAlgorithm[] = [
  'RSA-2048',
  'RSA-3072',
  'RSA-4096',
  'ECDSA-P256',
  'ECDSA-P384',
  'ECDSA-P521',
  'ECDH-P256',
  'ECDH-P384',
  'Ed25519',
];

const SYMMETRIC_ALGS: readonly SymmetricAlgorithm[] = [
  'AES-128',
  'AES-192',
  'AES-256',
  'HMAC-256',
  'HMAC-384',
  'HMAC-512',
];

function triggerFileDownload(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function KeygenPanel({
  lang,
  category,
  onCategoryChange,
  onCopy,
  onNotify,
}: KeygenPanelProps) {
  const isZh = lang === 'zh-CN';

  // Asymmetric state
  const [asymAlg, setAsymAlg] = useState<AsymmetricAlgorithm>('RSA-2048');
  const [sshComment, setSshComment] = useState('devtools@xstarter');
  const [asymFormat, setAsymFormat] = useState<'pem' | 'jwk' | 'openssh'>('pem');
  const [asymResult, setAsymResult] = useState<AsymmetricKeyPairResult | null>(null);
  const [asymBusy, setAsymBusy] = useState(false);
  const [asymError, setAsymError] = useState<string | null>(null);

  // Symmetric state
  const [symAlg, setSymAlg] = useState<SymmetricAlgorithm>('AES-256');
  const [symResult, setSymResult] = useState<SymmetricKeyResult>(() => generateSymmetricKey('AES-256'));

  // Identifier state (UUID / ULID)
  const [idKind, setIdKind] = useState<'uuid' | 'ulid'>('uuid');
  const [idCount, setIdCount] = useState<number>(5);
  const [idUpper, setIdUpper] = useState(false);
  const [idHyphens, setIdHyphens] = useState(true);
  const [idList, setIdList] = useState<string[]>(() => generateIdentifiers('uuid', 5, { uppercase: false, hyphens: true }));

  // Password / Secret state
  const [pwLength, setPwLength] = useState<number>(32);
  const [pwUpper, setPwUpper] = useState(true);
  const [pwLower, setPwLower] = useState(true);
  const [pwDigits, setPwDigits] = useState(true);
  const [pwSymbols, setPwSymbols] = useState(true);
  const [pwExcludeAmbiguous, setPwExcludeAmbiguous] = useState(true);
  const [pwPrefix, setPwPrefix] = useState('');
  const [pwResults, setPwResults] = useState<Array<{ value: string; entropyBits: number }>>(() => {
    const r = generatePasswordSecret({
      length: 32,
      uppercase: true,
      lowercase: true,
      digits: true,
      symbols: true,
      excludeAmbiguous: true,
      prefix: '',
    });
    return [r];
  });
  const [pwError, setPwError] = useState<string | null>(null);

  const handleGenerateAsymmetric = useCallback(async () => {
    setAsymBusy(true);
    setAsymError(null);
    try {
      const pair = await generateAsymmetricKeyPair(asymAlg, sshComment);
      setAsymResult(pair);
      onNotify(
        isZh
          ? `已生成 ${asymAlg} 密钥对（耗时 ${pair.generatedMs}ms）`
          : `Generated ${asymAlg} key pair (${pair.generatedMs}ms)`,
        'ok',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setAsymError(msg);
      onNotify(msg, 'error');
    } finally {
      setAsymBusy(false);
    }
  }, [asymAlg, sshComment, isZh, onNotify]);

  const handleGenerateSymmetric = useCallback(
    (nextAlg?: SymmetricAlgorithm) => {
      const target = nextAlg ?? symAlg;
      const res = generateSymmetricKey(target);
      setSymResult(res);
      onNotify(isZh ? `已生成 ${target} 对称密钥` : `Generated ${target} key`, 'ok');
    },
    [symAlg, isZh, onNotify],
  );

  const handleGenerateIds = useCallback(() => {
    const list = generateIdentifiers(idKind, idCount, {
      uppercase: idKind === 'ulid' ? !idUpper : idUpper,
      hyphens: idHyphens,
    });
    setIdList(list);
  }, [idKind, idCount, idUpper, idHyphens]);

  const handleGeneratePasswords = useCallback(
    (batchSize = 1) => {
      setPwError(null);
      try {
        const items = Array.from({ length: batchSize }, () =>
          generatePasswordSecret({
            length: pwLength,
            uppercase: pwUpper,
            lowercase: pwLower,
            digits: pwDigits,
            symbols: pwSymbols,
            excludeAmbiguous: pwExcludeAmbiguous,
            prefix: pwPrefix,
          }),
        );
        setPwResults(items);
      } catch (err) {
        setPwError(err instanceof Error ? err.message : String(err));
      }
    },
    [pwLength, pwUpper, pwLower, pwDigits, pwSymbols, pwExcludeAmbiguous, pwPrefix],
  );

  useEffect(() => {
    setIdList(
      generateIdentifiers(idKind, idCount, {
        uppercase: idKind === 'ulid' ? !idUpper : idUpper,
        hyphens: idHyphens,
      }),
    );
  }, [idKind, idCount, idUpper, idHyphens]);

  const baseFilePrefix = asymResult ? asymResult.algorithm.toLowerCase() : 'key';

  return (
    <div className="dt-panel-inner">
      <div className="dt-pills" role="group" aria-label={isZh ? '密钥生成类别' : 'Keygen categories'}>
        {(
          [
            ['asymmetric', '非对称密钥 (RSA / EC / Ed25519)', 'Asymmetric (RSA / EC / Ed25519)'],
            ['symmetric', '对称密钥 (AES / HMAC)', 'Symmetric (AES / HMAC)'],
            ['identifier', 'UUID / ULID', 'UUID / ULID'],
            ['password', '密码 / API Secret', 'Password / API Secret'],
          ] as const
        ).map(([id, zh, en]) => (
          <button
            key={id}
            type="button"
            className={`dt-pill ${category === id ? 'active' : ''}`}
            onClick={() => onCategoryChange(id)}
          >
            {isZh ? zh : en}
          </button>
        ))}
      </div>

      {/* Category 1: Asymmetric Key Pair */}
      {category === 'asymmetric' && (
        <>
          <div className="dt-row-between">
            <div className="dt-row">
              <select
                className="xs-select"
                aria-label={isZh ? '非对称算法' : 'Asymmetric algorithm'}
                value={asymAlg}
                onChange={(e) => setAsymAlg(e.target.value as AsymmetricAlgorithm)}
              >
                {ASYMMETRIC_ALGS.map((alg) => (
                  <option key={alg} value={alg}>
                    {alg}
                  </option>
                ))}
              </select>

              <input
                type="text"
                className="xs-input dt-mono"
                style={{ width: 170 }}
                aria-label={isZh ? 'OpenSSH 注释' : 'OpenSSH comment'}
                value={sshComment}
                onChange={(e) => setSshComment(e.target.value)}
                placeholder="user@host"
              />

              <button
                type="button"
                className="xs-btn primary"
                disabled={asymBusy}
                onClick={() => void handleGenerateAsymmetric()}
              >
                {asymBusy
                  ? isZh
                    ? '生成中...'
                    : 'Generating...'
                  : isZh
                    ? '生成密钥对'
                    : 'Generate Key Pair'}
              </button>
            </div>

            {asymResult && (
              <div className="dt-pills">
                <button
                  type="button"
                  className={`dt-pill ${asymFormat === 'pem' ? 'active' : ''}`}
                  onClick={() => setAsymFormat('pem')}
                >
                  PEM (PKCS#8 / SPKI)
                </button>
                <button
                  type="button"
                  className={`dt-pill ${asymFormat === 'jwk' ? 'active' : ''}`}
                  onClick={() => setAsymFormat('jwk')}
                >
                  JWK
                </button>
                <button
                  type="button"
                  className={`dt-pill ${asymFormat === 'openssh' ? 'active' : ''}`}
                  onClick={() => setAsymFormat('openssh')}
                >
                  OpenSSH
                </button>
              </div>
            )}
          </div>

          {asymError && <div className="dt-banner error">{asymError}</div>}

          {!asymResult ? (
            <div className="dt-card">
              <div className="dt-muted">
                {isZh
                  ? '点击「生成密钥对」在本地沙箱内实时生成高强度密钥（私钥不会离开本地设备）。支持 PEM、JWK 与 OpenSSH 公钥导出。'
                  : 'Click "Generate Key Pair" to generate cryptographic keys locally (private keys never leave your device). Exports PEM, JWK, and OpenSSH.'}
              </div>
            </div>
          ) : (
            <>
              <div className="dt-row">
                <span className="dt-badge accent">{asymResult.algorithm}</span>
                <span className="dt-badge ok">{asymResult.generatedMs}ms</span>
                <span className="dt-badge">{asymResult.fingerprintSha256}</span>
                <span className="dt-muted">
                  ({asymResult.engine === 'webcrypto' ? 'Web Crypto' : 'Noble Ed25519'})
                </span>
              </div>

              {asymFormat === 'pem' && (
                <div className="dt-split">
                  <div className="dt-pane">
                    <div className="dt-pane-header">
                      <span>{isZh ? '私钥 (PKCS#8 PEM)' : 'Private Key (PKCS#8 PEM)'}</span>
                      <div className="xs-group">
                        <button
                          type="button"
                          className="xs-btn dt-btn-sm"
                          onClick={() => onCopy(asymResult.privatePem, 'Private PEM')}
                        >
                          {isZh ? '复制' : 'Copy'}
                        </button>
                        <button
                          type="button"
                          className="xs-btn dt-btn-sm"
                          onClick={() => triggerFileDownload(`${baseFilePrefix}_private.pem`, asymResult.privatePem + '\n')}
                        >
                          {isZh ? '下载' : 'Download'}
                        </button>
                      </div>
                    </div>
                    <textarea className="dt-textarea" readOnly value={asymResult.privatePem} />
                  </div>

                  <div className="dt-pane">
                    <div className="dt-pane-header">
                      <span>{isZh ? '公钥 (SPKI PEM)' : 'Public Key (SPKI PEM)'}</span>
                      <div className="xs-group">
                        <button
                          type="button"
                          className="xs-btn dt-btn-sm"
                          onClick={() => onCopy(asymResult.publicPem, 'Public PEM')}
                        >
                          {isZh ? '复制' : 'Copy'}
                        </button>
                        <button
                          type="button"
                          className="xs-btn dt-btn-sm"
                          onClick={() => triggerFileDownload(`${baseFilePrefix}_public.pem`, asymResult.publicPem + '\n')}
                        >
                          {isZh ? '下载' : 'Download'}
                        </button>
                      </div>
                    </div>
                    <textarea className="dt-textarea" readOnly value={asymResult.publicPem} />
                  </div>
                </div>
              )}

              {asymFormat === 'jwk' && (
                <div className="dt-split">
                  <div className="dt-pane">
                    <div className="dt-pane-header">
                      <span>{isZh ? '私钥 (JWK)' : 'Private JWK'}</span>
                      <div className="xs-group">
                        <button
                          type="button"
                          className="xs-btn dt-btn-sm"
                          onClick={() => onCopy(asymResult.privateJwk, 'Private JWK')}
                        >
                          {isZh ? '复制' : 'Copy'}
                        </button>
                        <button
                          type="button"
                          className="xs-btn dt-btn-sm"
                          onClick={() => triggerFileDownload(`${baseFilePrefix}_private.jwk.json`, asymResult.privateJwk + '\n')}
                        >
                          {isZh ? '下载' : 'Download'}
                        </button>
                      </div>
                    </div>
                    <textarea className="dt-textarea" readOnly value={asymResult.privateJwk} />
                  </div>

                  <div className="dt-pane">
                    <div className="dt-pane-header">
                      <span>{isZh ? '公钥 (JWK)' : 'Public JWK'}</span>
                      <div className="xs-group">
                        <button
                          type="button"
                          className="xs-btn dt-btn-sm"
                          onClick={() => onCopy(asymResult.publicJwk, 'Public JWK')}
                        >
                          {isZh ? '复制' : 'Copy'}
                        </button>
                        <button
                          type="button"
                          className="xs-btn dt-btn-sm"
                          onClick={() => triggerFileDownload(`${baseFilePrefix}_public.jwk.json`, asymResult.publicJwk + '\n')}
                        >
                          {isZh ? '下载' : 'Download'}
                        </button>
                      </div>
                    </div>
                    <textarea className="dt-textarea" readOnly value={asymResult.publicJwk} />
                  </div>
                </div>
              )}

              {asymFormat === 'openssh' && (
                <div className="dt-card">
                  <div className="dt-pane-header">
                    <span>{isZh ? 'OpenSSH 公钥 (.pub)' : 'OpenSSH Public Key (.pub)'}</span>
                    <div className="xs-group">
                      <button
                        type="button"
                        className="xs-btn dt-btn-sm"
                        onClick={() => onCopy(asymResult.openSshPublic, 'OpenSSH Public')}
                      >
                        {isZh ? '复制' : 'Copy'}
                      </button>
                      <button
                        type="button"
                        className="xs-btn dt-btn-sm"
                        onClick={() => triggerFileDownload(`${baseFilePrefix}.pub`, asymResult.openSshPublic + '\n')}
                      >
                        {isZh ? '下载 .pub' : 'Download .pub'}
                      </button>
                    </div>
                  </div>
                  <textarea className="dt-textarea compact" readOnly value={asymResult.openSshPublic} />
                  <div className="dt-kv-row">
                    <span className="dt-kv-label">SSH Fingerprint</span>
                    <span className="dt-kv-value">{asymResult.fingerprintSha256}</span>
                    <button
                      type="button"
                      className="xs-btn dt-btn-sm"
                      onClick={() => onCopy(asymResult.fingerprintSha256, 'Fingerprint')}
                    >
                      {isZh ? '复制' : 'Copy'}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* Category 2: Symmetric Key (AES / HMAC) */}
      {category === 'symmetric' && (
        <>
          <div className="dt-row">
            <select
              className="xs-select"
              aria-label={isZh ? '对称密钥算法' : 'Symmetric algorithm'}
              value={symAlg}
              onChange={(e) => {
                const next = e.target.value as SymmetricAlgorithm;
                setSymAlg(next);
                handleGenerateSymmetric(next);
              }}
            >
              {SYMMETRIC_ALGS.map((alg) => (
                <option key={alg} value={alg}>
                  {alg}
                </option>
              ))}
            </select>
            <button type="button" className="xs-btn primary" onClick={() => handleGenerateSymmetric()}>
              {isZh ? '重新生成' : 'Regenerate'}
            </button>
            <span className="dt-badge accent">{symResult.bits} bit</span>
          </div>

          <div className="dt-card">
            <div className="dt-kv-list">
              {(
                [
                  ['Hex (lowercase)', symResult.hexLower],
                  ['Hex (UPPERCASE)', symResult.hexUpper],
                  ['Base64', symResult.base64],
                  ['Base64URL', symResult.base64Url],
                ] as const
              ).map(([label, val]) => (
                <div key={label} className="dt-kv-row">
                  <span className="dt-kv-label">{label}</span>
                  <span className="dt-kv-value">{val}</span>
                  <button type="button" className="xs-btn dt-btn-sm" onClick={() => onCopy(val, label)}>
                    {isZh ? '复制' : 'Copy'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="dt-pane">
            <div className="dt-pane-header">
              <span>JWK (oct)</span>
              <button type="button" className="xs-btn dt-btn-sm" onClick={() => onCopy(symResult.jwk, 'JWK')}>
                {isZh ? '复制' : 'Copy'}
              </button>
            </div>
            <textarea className="dt-textarea compact" readOnly value={symResult.jwk} />
          </div>
        </>
      )}

      {/* Category 3: UUID v4 / ULID */}
      {category === 'identifier' && (
        <>
          <div className="dt-row-between">
            <div className="dt-row">
              <select
                className="xs-select"
                value={idKind}
                onChange={(e) => setIdKind(e.target.value === 'ulid' ? 'ulid' : 'uuid')}
              >
                <option value="uuid">UUID v4</option>
                <option value="ulid">ULID (Crockford Base32)</option>
              </select>

              <select
                className="xs-select"
                value={idCount}
                onChange={(e) => setIdCount(Number(e.target.value))}
              >
                {[1, 5, 10, 20, 50].map((n) => (
                  <option key={n} value={n}>
                    {isZh ? `生成 ${n} 个` : `${n} items`}
                  </option>
                ))}
              </select>

              <label className="dt-check-label">
                <input
                  type="checkbox"
                  checked={idUpper}
                  onChange={(e) => setIdUpper(e.target.checked)}
                />
                {idKind === 'ulid'
                  ? isZh
                    ? '小写'
                    : 'Lowercase'
                  : isZh
                    ? '大写'
                    : 'Uppercase'}
              </label>

              {idKind === 'uuid' && (
                <label className="dt-check-label">
                  <input
                    type="checkbox"
                    checked={idHyphens}
                    onChange={(e) => setIdHyphens(e.target.checked)}
                  />
                  {isZh ? '包含连字符 (-)' : 'Hyphens (-)'}
                </label>
              )}
            </div>

            <div className="xs-group">
              <button type="button" className="xs-btn primary" onClick={handleGenerateIds}>
                {isZh ? '重新生成' : 'Generate'}
              </button>
              <button
                type="button"
                className="xs-btn"
                onClick={() => onCopy(idList.join('\n'), idKind.toUpperCase())}
              >
                {isZh ? '复制全部' : 'Copy All'}
              </button>
            </div>
          </div>

          <div className="dt-card">
            <div className="dt-kv-list">
              {idList.map((val, idx) => (
                <div key={`${val}-${idx}`} className="dt-kv-row">
                  <span className="dt-kv-label">#{idx + 1}</span>
                  <span className="dt-kv-value">{val}</span>
                  <button type="button" className="xs-btn dt-btn-sm" onClick={() => onCopy(val)}>
                    {isZh ? '复制' : 'Copy'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Category 4: Password / API Secret */}
      {category === 'password' && (
        <>
          <div className="dt-card">
            <div className="dt-row-between">
              <div className="dt-row">
                <span className="dt-muted">{isZh ? '长度' : 'Length'}:</span>
                <input
                  type="range"
                  min={8}
                  max={128}
                  value={pwLength}
                  onChange={(e) => setPwLength(Number(e.target.value))}
                />
                <input
                  type="number"
                  className="xs-input dt-num-input"
                  min={8}
                  max={128}
                  value={pwLength}
                  onChange={(e) => setPwLength(Math.max(8, Math.min(128, Number(e.target.value) || 16)))}
                />
                <input
                  type="text"
                  className="xs-input dt-mono"
                  style={{ width: 130 }}
                  value={pwPrefix}
                  onChange={(e) => setPwPrefix(e.target.value)}
                  placeholder={isZh ? '前缀 (如 sk_live_)' : 'Prefix (e.g. sk_)'}
                />
              </div>

              <div className="xs-group">
                <button type="button" className="xs-btn primary" onClick={() => handleGeneratePasswords(1)}>
                  {isZh ? '生成 1 个' : 'Generate'}
                </button>
                <button type="button" className="xs-btn" onClick={() => handleGeneratePasswords(5)}>
                  {isZh ? '批量 5 个' : 'Batch ×5'}
                </button>
              </div>
            </div>

            <div className="dt-row">
              <label className="dt-check-label">
                <input type="checkbox" checked={pwUpper} onChange={(e) => setPwUpper(e.target.checked)} />
                A-Z
              </label>
              <label className="dt-check-label">
                <input type="checkbox" checked={pwLower} onChange={(e) => setPwLower(e.target.checked)} />
                a-z
              </label>
              <label className="dt-check-label">
                <input type="checkbox" checked={pwDigits} onChange={(e) => setPwDigits(e.target.checked)} />
                0-9
              </label>
              <label className="dt-check-label">
                <input type="checkbox" checked={pwSymbols} onChange={(e) => setPwSymbols(e.target.checked)} />
                {isZh ? '特殊符号 (!@#$...)' : 'Symbols (!@#$...)'}
              </label>
              <label className="dt-check-label">
                <input
                  type="checkbox"
                  checked={pwExcludeAmbiguous}
                  onChange={(e) => setPwExcludeAmbiguous(e.target.checked)}
                />
                {isZh ? '排除易混淆字符 (0O1lI)' : 'Exclude ambiguous (0O1lI)'}
              </label>
            </div>
          </div>

          {pwError && <div className="dt-banner error">{pwError}</div>}

          <div className="dt-card">
            <div className="dt-kv-list">
              {pwResults.map((item, idx) => (
                <div key={`${item.value}-${idx}`} className="dt-kv-row">
                  <span className="dt-kv-label">
                    <span
                      className={`dt-badge ${
                        item.entropyBits >= 100 ? 'ok' : item.entropyBits >= 64 ? 'accent' : 'warn'
                      }`}
                    >
                      {item.entropyBits} bit
                    </span>
                  </span>
                  <span className="dt-kv-value">{item.value}</span>
                  <button type="button" className="xs-btn dt-btn-sm" onClick={() => onCopy(item.value, 'Secret')}>
                    {isZh ? '复制' : 'Copy'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
