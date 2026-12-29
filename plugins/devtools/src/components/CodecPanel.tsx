import { useMemo, useState } from 'react';
import { XsSelect } from '@xstarter-plugin/kit/react';
import {
  decodeJwtToken,
  transformCodec,
  type CodecAlgorithm,
  type CodecDirection,
} from '../tools/codec';
import { computeAllHashes } from '../tools/hash';

export interface CodecPanelProps {
  lang: 'zh-CN' | 'en-US';
  algorithm: CodecAlgorithm;
  onAlgorithmChange: (alg: CodecAlgorithm) => void;
  input: string;
  onInputChange: (val: string) => void;
  onCopy: (text: string, label?: string) => void;
  onPaste: (cb: (text: string) => void) => void;
}

const ALGORITHMS: ReadonlyArray<{ id: CodecAlgorithm; labelZh: string; labelEn: string }> = [
  { id: 'base64', labelZh: 'Base64', labelEn: 'Base64' },
  { id: 'url', labelZh: 'URL', labelEn: 'URL' },
  { id: 'unicode', labelZh: 'Unicode', labelEn: 'Unicode' },
  { id: 'html', labelZh: 'HTML 实体', labelEn: 'HTML' },
  { id: 'hex', labelZh: 'Hex', labelEn: 'Hex' },
  { id: 'jwt', labelZh: 'JWT 解析', labelEn: 'JWT' },
  { id: 'hash', labelZh: 'Hash 摘要', labelEn: 'Hash' },
];

const URL_MODE_OPTIONS = [
  { value: 'component' as const, label: 'encodeURIComponent' },
  { value: 'uri' as const, label: 'encodeURI' },
];

export function CodecPanel({
  lang,
  algorithm,
  onAlgorithmChange,
  input,
  onInputChange,
  onCopy,
  onPaste,
}: CodecPanelProps) {
  const isZh = lang === 'zh-CN';
  const [direction, setDirection] = useState<CodecDirection>('encode');
  const [base64UrlSafe, setBase64UrlSafe] = useState(false);
  const [urlMode, setUrlMode] = useState<'component' | 'uri'>('component');
  const [unicodeEscapeAscii, setUnicodeEscapeAscii] = useState(false);
  const [hexUppercase, setHexUppercase] = useState(false);
  const [hexSpaced, setHexSpaced] = useState(false);
  const [hashUppercase, setHashUppercase] = useState(false);

  const codecResult = useMemo(() => {
    if (algorithm === 'jwt' || algorithm === 'hash') return null;
    return transformCodec(algorithm, direction, input, {
      base64UrlSafe,
      urlMode,
      unicodeEscapeAscii,
      hexUppercase,
      hexSpaced,
    });
  }, [algorithm, direction, input, base64UrlSafe, urlMode, unicodeEscapeAscii, hexUppercase, hexSpaced]);

  const jwtResult = useMemo(() => {
    if (algorithm !== 'jwt') return null;
    return decodeJwtToken(input);
  }, [algorithm, input]);

  const hashResult = useMemo(() => {
    if (algorithm !== 'hash') return null;
    return computeAllHashes(input, hashUppercase);
  }, [algorithm, input, hashUppercase]);

  const handleSwap = () => {
    if (!codecResult || !codecResult.ok) return;
    onInputChange(codecResult.output);
    setDirection((d) => (d === 'encode' ? 'decode' : 'encode'));
  };

  return (
    <div className="dt-panel-inner">
      <div className="dt-row-between">
        <div className="dt-pills" role="group" aria-label={isZh ? '编解码算法' : 'Codec algorithms'}>
          {ALGORITHMS.map((alg) => (
            <button
              key={alg.id}
              type="button"
              className={`dt-pill ${algorithm === alg.id ? 'active' : ''}`}
              onClick={() => onAlgorithmChange(alg.id)}
            >
              {isZh ? alg.labelZh : alg.labelEn}
            </button>
          ))}
        </div>

        <div className="xs-group">
          <button type="button" className="xs-btn dt-btn-sm" onClick={() => onPaste(onInputChange)}>
            {isZh ? '粘贴' : 'Paste'}
          </button>
          <button type="button" className="xs-btn dt-btn-sm" onClick={() => onInputChange('')}>
            {isZh ? '清空' : 'Clear'}
          </button>
        </div>
      </div>

      {/* Algorithm-specific options bar */}
      {algorithm !== 'jwt' && algorithm !== 'hash' && (
        <div className="dt-row-between">
          <div className="xs-group">
            <button
              type="button"
              className={`xs-btn ${direction === 'encode' ? 'primary' : ''}`}
              onClick={() => setDirection('encode')}
            >
              {isZh ? '编码 (Encode)' : 'Encode'}
            </button>
            <button
              type="button"
              className={`xs-btn ${direction === 'decode' ? 'primary' : ''}`}
              onClick={() => setDirection('decode')}
            >
              {isZh ? '解码 (Decode)' : 'Decode'}
            </button>
            <button
              type="button"
              className="xs-btn"
              onClick={handleSwap}
              disabled={!codecResult?.ok || !codecResult.output}
            >
              {isZh ? '⇅ 互换' : '⇅ Swap'}
            </button>
          </div>

          <div className="dt-row">
            {algorithm === 'base64' && direction === 'encode' && (
              <label className="dt-check-label">
                <input
                  type="checkbox"
                  checked={base64UrlSafe}
                  onChange={(e) => setBase64UrlSafe(e.target.checked)}
                />
                Base64URL (无填充)
              </label>
            )}
            {algorithm === 'url' && (
              <XsSelect
                ariaLabel={isZh ? 'URL 编码模式' : 'URL encoding mode'}
                value={urlMode}
                options={URL_MODE_OPTIONS}
                onChange={setUrlMode}
              />
            )}
            {algorithm === 'unicode' && direction === 'encode' && (
              <label className="dt-check-label">
                <input
                  type="checkbox"
                  checked={unicodeEscapeAscii}
                  onChange={(e) => setUnicodeEscapeAscii(e.target.checked)}
                />
                {isZh ? '同时转义 ASCII' : 'Escape ASCII too'}
              </label>
            )}
            {algorithm === 'hex' && direction === 'encode' && (
              <>
                <label className="dt-check-label">
                  <input
                    type="checkbox"
                    checked={hexUppercase}
                    onChange={(e) => setHexUppercase(e.target.checked)}
                  />
                  {isZh ? '大写' : 'Uppercase'}
                </label>
                <label className="dt-check-label">
                  <input
                    type="checkbox"
                    checked={hexSpaced}
                    onChange={(e) => setHexSpaced(e.target.checked)}
                  />
                  {isZh ? '空格分隔' : 'Space separated'}
                </label>
              </>
            )}
          </div>
        </div>
      )}

      {/* Bidirectional codec dual-pane */}
      {algorithm !== 'jwt' && algorithm !== 'hash' && (
        <div className="dt-split">
          <div className="dt-pane">
            <div className="dt-pane-header">
              <span>{isZh ? '输入' : 'Input'}</span>
              <span>{input.length} {isZh ? '字符' : 'chars'}</span>
            </div>
            <textarea
              className="dt-textarea"
              value={input}
              onChange={(e) => onInputChange(e.target.value)}
              placeholder={
                direction === 'encode'
                  ? isZh
                    ? '输入待编码内容...'
                    : 'Enter text to encode...'
                  : isZh
                    ? '输入待解码内容...'
                    : 'Enter encoded text to decode...'
              }
            />
          </div>

          <div className="dt-pane">
            <div className="dt-pane-header">
              <span>{isZh ? '结果' : 'Output'}</span>
              <button
                type="button"
                className="xs-btn dt-btn-sm"
                disabled={!codecResult?.ok || !codecResult.output}
                onClick={() => codecResult?.ok && onCopy(codecResult.output)}
              >
                {isZh ? '复制结果' : 'Copy'}
              </button>
            </div>
            {codecResult && !codecResult.ok ? (
              <div className="dt-banner error">{codecResult.error}</div>
            ) : (
              <textarea
                className="dt-textarea"
                readOnly
                value={codecResult?.ok ? codecResult.output : ''}
                placeholder={isZh ? '转换结果将实时显示在此...' : 'Output appears here in real time...'}
              />
            )}
          </div>
        </div>
      )}

      {/* JWT Inspector */}
      {algorithm === 'jwt' && (
        <>
          <div className="dt-pane">
            <div className="dt-pane-header">
              <span>JWT Token</span>
              <span className="dt-muted">{isZh ? '支持自动剥离 Bearer 前缀' : 'Bearer prefix auto-stripped'}</span>
            </div>
            <textarea
              className="dt-textarea compact"
              value={input}
              onChange={(e) => onInputChange(e.target.value)}
              placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IngtZGV2dG9vbHMiLCJpYXQiOjE3MzUwMDAwMDB9.signature"
            />
          </div>

          {jwtResult && !jwtResult.ok && jwtResult.error !== 'EMPTY' && (
            <div className="dt-banner error">{jwtResult.error}</div>
          )}

          {jwtResult?.ok && (
            <>
              <div className="dt-row">
                <span className="dt-badge accent">alg: {jwtResult.data.algorithm}</span>
                <span className="dt-badge">typ: {jwtResult.data.tokenType}</span>
                {jwtResult.data.status === 'valid' && (
                  <span className="dt-badge ok">{isZh ? '未过期' : 'Valid'}</span>
                )}
                {jwtResult.data.status === 'expired' && (
                  <span className="dt-badge error">{isZh ? '已过期' : 'Expired'}</span>
                )}
                {jwtResult.data.status === 'not-yet-valid' && (
                  <span className="dt-badge warn">{isZh ? '尚未生效 (nbf)' : 'Not yet valid'}</span>
                )}
                {jwtResult.data.status === 'no-exp' && (
                  <span className="dt-badge">{isZh ? '无 exp 字段' : 'No exp claim'}</span>
                )}
              </div>

              <div className="dt-split">
                <div className="dt-pane">
                  <div className="dt-pane-header">
                    <span>Header</span>
                    <button
                      type="button"
                      className="xs-btn dt-btn-sm"
                      onClick={() => onCopy(jwtResult.data.headerJson, 'JWT Header')}
                    >
                      {isZh ? '复制' : 'Copy'}
                    </button>
                  </div>
                  <textarea className="dt-textarea" readOnly value={jwtResult.data.headerJson} />
                </div>

                <div className="dt-pane">
                  <div className="dt-pane-header">
                    <span>Payload</span>
                    <button
                      type="button"
                      className="xs-btn dt-btn-sm"
                      onClick={() => onCopy(jwtResult.data.payloadJson, 'JWT Payload')}
                    >
                      {isZh ? '复制' : 'Copy'}
                    </button>
                  </div>
                  <textarea className="dt-textarea" readOnly value={jwtResult.data.payloadJson} />
                </div>
              </div>

              {jwtResult.data.timeClaims.length > 0 && (
                <div className="dt-card">
                  <div className="dt-pane-header">
                    <span>{isZh ? '时间声明解读' : 'Time Claims'}</span>
                  </div>
                  <div className="dt-kv-list">
                    {jwtResult.data.timeClaims.map((claim) => (
                      <div key={claim.key} className="dt-kv-row">
                        <span className="dt-kv-label">{claim.key}</span>
                        <span className="dt-kv-value">
                          {claim.iso} ({claim.epochSeconds})
                        </span>
                        <button
                          type="button"
                          className="xs-btn dt-btn-sm"
                          onClick={() => onCopy(claim.iso, claim.key)}
                        >
                          {isZh ? '复制' : 'Copy'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="dt-kv-row">
                <span className="dt-kv-label">Signature</span>
                <span className="dt-kv-value">{jwtResult.data.signature || '(empty)'}</span>
                <button
                  type="button"
                  className="xs-btn dt-btn-sm"
                  disabled={!jwtResult.data.signature}
                  onClick={() => onCopy(jwtResult.data.signature, 'Signature')}
                >
                  {isZh ? '复制' : 'Copy'}
                </button>
              </div>
            </>
          )}
        </>
      )}

      {/* Hash Digest Panel */}
      {algorithm === 'hash' && hashResult && (
        <>
          <div className="dt-row-between">
            <span className="dt-muted">
              {isZh ? '纯 TypeScript 计算 UTF-8 文本摘要（实时更新）' : 'Real-time UTF-8 digest (pure TypeScript)'}
            </span>
            <label className="dt-check-label">
              <input
                type="checkbox"
                checked={hashUppercase}
                onChange={(e) => setHashUppercase(e.target.checked)}
              />
              {isZh ? '大写十六进制' : 'Uppercase Hex'}
            </label>
          </div>

          <textarea
            className="dt-textarea compact"
            value={input}
            onChange={(e) => onInputChange(e.target.value)}
            placeholder={isZh ? '输入待计算哈希摘要的文本...' : 'Enter text to hash...'}
          />

          <div className="dt-card">
            <div className="dt-kv-list">
              {(
                [
                  ['MD5 (128-bit)', hashResult.md5, 'MD5'],
                  ['SHA-1 (160-bit)', hashResult.sha1, 'SHA-1'],
                  ['SHA-256 (256-bit)', hashResult.sha256, 'SHA-256'],
                  ['SHA-512 (512-bit)', hashResult.sha512, 'SHA-512'],
                ] as const
              ).map(([label, val, tag]) => (
                <div key={tag} className="dt-kv-row">
                  <span className="dt-kv-label">{label}</span>
                  <span className="dt-kv-value">{val}</span>
                  <button type="button" className="xs-btn dt-btn-sm" onClick={() => onCopy(val, tag)}>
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
