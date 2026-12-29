import { useEffect, useMemo, useState } from 'react';
import { XsSelect } from '@xstarter-plugin/kit/react';
import {
  applyDateOffset,
  batchConvertTimestamps,
  calculateTimeDiff,
  COMMON_TIMEZONES,
  formatInTimeZone,
  formatInstantBundle,
  parseTimestampOrDate,
  type OffsetUnit,
  type TimestampUnit,
} from '../tools/timestamp';

export interface TimestampPanelProps {
  lang: 'zh-CN' | 'en-US';
  isActive?: boolean;
  input: string;
  onInputChange: (val: string) => void;
  timeZone: string;
  onTimeZoneChange: (tz: string) => void;
  onCopy: (text: string, label?: string) => void;
  onPaste: (cb: (text: string) => void) => void;
}

type TsSubMode = 'convert' | 'batch' | 'calc';

export function TimestampPanel({
  lang,
  isActive = true,
  input,
  onInputChange,
  timeZone,
  onTimeZoneChange,
  onCopy,
  onPaste,
}: TimestampPanelProps) {
  const isZh = lang === 'zh-CN';
  const [subMode, setSubMode] = useState<TsSubMode>('convert');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [paused, setPaused] = useState(false);
  const [unit, setUnit] = useState<TimestampUnit>('auto');

  // Batch conversion state
  const [batchInput, setBatchInput] = useState('');

  // Offset & Diff calculator state
  const [offsetBase, setOffsetBase] = useState(() => String(Math.floor(Date.now() / 1000)));
  const [offsetAmount, setOffsetAmount] = useState<number>(7);
  const [offsetSign, setOffsetSign] = useState<1 | -1>(1);
  const [offsetUnit, setOffsetUnit] = useState<OffsetUnit>('days');

  const [diffStart, setDiffStart] = useState(() => new Date(Date.now() - 86_400_000 * 3).toISOString().slice(0, 19).replace('T', ' '));
  const [diffEnd, setDiffEnd] = useState(() => new Date().toISOString().slice(0, 19).replace('T', ' '));

  useEffect(() => {
    if (paused || !isActive) return;

    let timer: number | null = null;
    const start = () => {
      if (timer !== null) return;
      setNowMs(Date.now());
      timer = window.setInterval(() => {
        setNowMs(Date.now());
      }, 250);
    };
    const stop = () => {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };

    const onVisibility = () => {
      if (document.hidden) {
        stop();
      } else {
        start();
      }
    };

    if (!document.hidden) {
      start();
    }
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [paused, isActive]);

  const unitOptions = useMemo(
    () => [
      { value: 'auto' as TimestampUnit, label: isZh ? '精度: 自动识别' : 'Unit: Auto' },
      { value: 's' as TimestampUnit, label: isZh ? '秒 (10位)' : 'Seconds (s)' },
      { value: 'ms' as TimestampUnit, label: isZh ? '毫秒 (13位)' : 'Milliseconds (ms)' },
      { value: 'us' as TimestampUnit, label: isZh ? '微秒 (16位)' : 'Microseconds (us)' },
      { value: 'ns' as TimestampUnit, label: isZh ? '纳秒 (19位)' : 'Nanoseconds (ns)' },
    ],
    [isZh],
  );

  const timeZoneOptions = useMemo(
    () =>
      COMMON_TIMEZONES.map((tz) => ({
        value: tz.id,
        label: isZh ? tz.labelZh : tz.labelEn,
      })),
    [isZh],
  );

  const offsetSignOptions = useMemo(
    () => [
      { value: 1 as const, label: isZh ? '+ 增加' : '+ Add' },
      { value: -1 as const, label: isZh ? '- 减去' : '- Subtract' },
    ],
    [isZh],
  );

  const offsetUnitOptions = useMemo(
    () => [
      { value: 'seconds' as OffsetUnit, label: isZh ? '秒' : 'Seconds' },
      { value: 'minutes' as OffsetUnit, label: isZh ? '分钟' : 'Minutes' },
      { value: 'hours' as OffsetUnit, label: isZh ? '小时' : 'Hours' },
      { value: 'days' as OffsetUnit, label: isZh ? '天' : 'Days' },
      { value: 'weeks' as OffsetUnit, label: isZh ? '周' : 'Weeks' },
      { value: 'months' as OffsetUnit, label: isZh ? '月' : 'Months' },
      { value: 'years' as OffsetUnit, label: isZh ? '年' : 'Years' },
    ],
    [isZh],
  );

  const parsedSingle = useMemo(() => {
    if (!input.trim()) return null;
    return parseTimestampOrDate(input, { unit, timeZone });
  }, [input, unit, timeZone]);

  const formattedSingle = useMemo(() => {
    if (!parsedSingle || !parsedSingle.ok) return null;
    return formatInstantBundle(parsedSingle.data.ms, {
      timeZone,
      lang,
      nowMs,
      detectedUnit: parsedSingle.data.detectedUnit,
    });
  }, [parsedSingle, timeZone, lang, nowMs]);

  const batchRows = useMemo(() => {
    if (subMode !== 'batch' || !batchInput.trim()) return [];
    return batchConvertTimestamps(batchInput, { unit, timeZone });
  }, [subMode, batchInput, unit, timeZone]);

  const offsetResult = useMemo(() => {
    const parsed = parseTimestampOrDate(offsetBase, { unit: 'auto', timeZone });
    if (!parsed.ok) return parsed;
    const targetMs = applyDateOffset(parsed.data.ms, offsetSign * offsetAmount, offsetUnit);
    return {
      ok: true as const,
      bundle: formatInstantBundle(targetMs, { timeZone, lang, nowMs }),
    };
  }, [offsetBase, offsetSign, offsetAmount, offsetUnit, timeZone, lang, nowMs]);

  const diffResult = useMemo(() => {
    const p1 = parseTimestampOrDate(diffStart, { unit: 'auto', timeZone });
    const p2 = parseTimestampOrDate(diffEnd, { unit: 'auto', timeZone });
    if (!p1.ok) return { ok: false as const, error: `Start: ${p1.error}` };
    if (!p2.ok) return { ok: false as const, error: `End: ${p2.error}` };
    return {
      ok: true as const,
      data: calculateTimeDiff(p1.data.ms, p2.data.ms, lang),
    };
  }, [diffStart, diffEnd, timeZone, lang]);

  const nowSec = String(Math.floor(nowMs / 1000));
  const nowMsStr = String(nowMs);

  return (
    <div className="dt-panel-inner">
      {/* Live Current Timestamp Banner */}
      <div className="dt-live-clock">
        <div className="dt-clock-values">
          <div className="dt-clock-item">
            <span className="dt-muted">{isZh ? '当前秒 (s)' : 'Now (s)'}</span>
            <span className="dt-clock-num">{nowSec}</span>
            <button type="button" className="xs-btn dt-btn-sm" onClick={() => onCopy(nowSec, 'Unix s')}>
              {isZh ? '复制' : 'Copy'}
            </button>
          </div>
          <div className="dt-clock-item">
            <span className="dt-muted">{isZh ? '毫秒 (ms)' : 'Now (ms)'}</span>
            <span className="dt-clock-num">{nowMsStr}</span>
            <button type="button" className="xs-btn dt-btn-sm" onClick={() => onCopy(nowMsStr, 'Unix ms')}>
              {isZh ? '复制' : 'Copy'}
            </button>
          </div>
        </div>

        <div className="xs-group">
          <button
            type="button"
            className="xs-btn dt-btn-sm"
            onClick={() => setPaused((p) => !p)}
          >
            {paused ? (isZh ? '▶ 继续' : '▶ Resume') : isZh ? '⏸ 暂停' : '⏸ Pause'}
          </button>
          <button
            type="button"
            className="xs-btn dt-btn-sm"
            onClick={() => onInputChange(nowSec)}
          >
            {isZh ? '填入当前' : 'Use Now'}
          </button>
        </div>
      </div>

      {/* Sub-mode & Timezone controls */}
      <div className="dt-row-between">
        <div className="dt-pills">
          <button
            type="button"
            className={`dt-pill ${subMode === 'convert' ? 'active' : ''}`}
            onClick={() => setSubMode('convert')}
          >
            {isZh ? '双向互转' : 'Convert'}
          </button>
          <button
            type="button"
            className={`dt-pill ${subMode === 'batch' ? 'active' : ''}`}
            onClick={() => setSubMode('batch')}
          >
            {isZh ? '批量转换' : 'Batch'}
          </button>
          <button
            type="button"
            className={`dt-pill ${subMode === 'calc' ? 'active' : ''}`}
            onClick={() => setSubMode('calc')}
          >
            {isZh ? '日期加减 / 差值' : 'Offset & Diff'}
          </button>
        </div>

        <div className="dt-row">
          <XsSelect
            ariaLabel={isZh ? '时间戳精度' : 'Timestamp unit'}
            value={unit}
            options={unitOptions}
            onChange={setUnit}
          />

          <XsSelect
            ariaLabel={isZh ? '时区' : 'Time zone'}
            value={timeZone}
            options={timeZoneOptions}
            onChange={onTimeZoneChange}
          />
        </div>
      </div>

      {/* Sub-mode 1: Bidirectional Converter */}
      {subMode === 'convert' && (
        <>
          <div className="dt-row">
            <input
              type="text"
              className="xs-input dt-input-mono"
              aria-label={isZh ? '输入时间戳或日期时间' : 'Timestamp or date input'}
              value={input}
              onChange={(e) => onInputChange(e.target.value)}
              placeholder={
                isZh
                  ? '输入时间戳（如 1735000000）或日期（如 2026-12-24 23:00:00 / ISO 8601）'
                  : 'Enter timestamp (1735000000) or date (2026-12-24 23:00:00 / ISO 8601)'
              }
            />
            <button type="button" className="xs-btn" onClick={() => onPaste(onInputChange)}>
              {isZh ? '粘贴' : 'Paste'}
            </button>
            <button type="button" className="xs-btn" onClick={() => onInputChange('')}>
              {isZh ? '清空' : 'Clear'}
            </button>
          </div>

          {parsedSingle && !parsedSingle.ok && parsedSingle.error !== 'EMPTY' && (
            <div className="dt-banner error">{parsedSingle.error}</div>
          )}

          {formattedSingle ? (
            <div className="dt-card">
              <div className="dt-row-between">
                <span className="dt-badge accent">
                  {formattedSingle.timeZoneLabel}
                  {formattedSingle.detectedUnit ? ` · ${isZh ? '识别单位' : 'Detected'}: ${formattedSingle.detectedUnit}` : ''}
                </span>
                <span className="dt-badge ok">{formattedSingle.relative}</span>
              </div>

              <div className="dt-kv-list">
                {(
                  [
                    [isZh ? '目标时区时间' : 'Target Timezone', formattedSingle.inTimeZone],
                    ['ISO 8601 (UTC)', formattedSingle.iso8601],
                    ['RFC 2822 (UTC)', formattedSingle.utcString],
                    [isZh ? 'Unix 秒 (s)' : 'Unix Seconds', formattedSingle.seconds],
                    [isZh ? 'Unix 毫秒 (ms)' : 'Unix Milliseconds', formattedSingle.milliseconds],
                    [isZh ? 'Unix 微秒 (us)' : 'Unix Microseconds', formattedSingle.microseconds],
                    [isZh ? 'Unix 纳秒 (ns)' : 'Unix Nanoseconds', formattedSingle.nanoseconds],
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
          ) : (
            <div className="dt-card">
              <div className="dt-muted">
                {isZh
                  ? `当前目标时区预览：${formatInTimeZone(nowMs, timeZone)}`
                  : `Current time in selected zone: ${formatInTimeZone(nowMs, timeZone)}`}
              </div>
            </div>
          )}
        </>
      )}

      {/* Sub-mode 2: Batch Converter */}
      {subMode === 'batch' && (
        <>
          <div className="dt-pane">
            <div className="dt-pane-header">
              <span>{isZh ? '每行输入一个时间戳或日期字符串' : 'One timestamp or date per line'}</span>
              <div className="xs-group">
                <button
                  type="button"
                  className="xs-btn dt-btn-sm"
                  onClick={() =>
                    setBatchInput(
                      `${nowSec}\n${nowMsStr}\n2026-01-01 00:00:00\n2026-12-24T15:00:00Z`,
                    )
                  }
                >
                  {isZh ? '填入示例' : 'Sample'}
                </button>
                <button type="button" className="xs-btn dt-btn-sm" onClick={() => setBatchInput('')}>
                  {isZh ? '清空' : 'Clear'}
                </button>
              </div>
            </div>
            <textarea
              className="dt-textarea compact"
              value={batchInput}
              onChange={(e) => setBatchInput(e.target.value)}
              placeholder={'1735000000\n1735000000000\n2026-12-24 23:00:00'}
            />
          </div>

          {batchRows.length > 0 && (
            <div className="dt-card">
              <div className="dt-row-between">
                <strong>
                  {isZh ? `转换结果（${batchRows.length} 行）` : `Results (${batchRows.length} rows)`}
                </strong>
                <button
                  type="button"
                  className="xs-btn dt-btn-sm"
                  onClick={() => {
                    const tsv = batchRows
                      .map((r) => (r.ok ? `${r.raw}\t${r.formatted}\t${r.seconds}\t${r.milliseconds}` : `${r.raw}\tERROR: ${r.error}`))
                      .join('\n');
                    onCopy(tsv, 'TSV');
                  }}
                >
                  {isZh ? '复制全部 (TSV)' : 'Copy All (TSV)'}
                </button>
              </div>
              <table className="dt-table">
                <thead>
                  <tr>
                    <th>{isZh ? '原始输入' : 'Input'}</th>
                    <th>{isZh ? '格式化时间' : 'Formatted'}</th>
                    <th>Unix (s)</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {batchRows.map((row) => (
                    <tr key={row.line}>
                      <td className="dt-mono">{row.raw}</td>
                      {row.ok ? (
                        <>
                          <td className="dt-mono">{row.formatted}</td>
                          <td className="dt-mono">{row.seconds}</td>
                          <td>
                            <button
                              type="button"
                              className="xs-btn dt-btn-sm"
                              onClick={() => onCopy(row.formatted ?? '')}
                            >
                              {isZh ? '复制' : 'Copy'}
                            </button>
                          </td>
                        </>
                      ) : (
                        <td colSpan={3} style={{ color: 'var(--xs-danger)' }}>
                          {row.error}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {/* Sub-mode 3: Date Offset & Two-Date Diff */}
      {subMode === 'calc' && (
        <div className="dt-split">
          <div className="dt-card">
            <strong>{isZh ? '日期加减偏移' : 'Date Offset Calculator'}</strong>
            <input
              type="text"
              className="xs-input dt-mono"
              value={offsetBase}
              onChange={(e) => setOffsetBase(e.target.value)}
              placeholder={isZh ? '基准时间戳或日期' : 'Base timestamp or date'}
            />
            <div className="dt-row">
              <XsSelect
                ariaLabel={isZh ? '偏移方向' : 'Offset direction'}
                value={offsetSign}
                options={offsetSignOptions}
                onChange={setOffsetSign}
              />
              <input
                type="number"
                className="xs-input dt-num-input"
                min={0}
                value={offsetAmount}
                onChange={(e) => setOffsetAmount(Math.max(0, Number(e.target.value) || 0))}
              />
              <XsSelect
                ariaLabel={isZh ? '偏移单位' : 'Offset unit'}
                value={offsetUnit}
                options={offsetUnitOptions}
                onChange={setOffsetUnit}
              />
            </div>

            {offsetResult.ok ? (
              <div className="dt-kv-list">
                <div className="dt-kv-row">
                  <span className="dt-kv-label">{isZh ? '结果时间' : 'Result'}</span>
                  <span className="dt-kv-value">{offsetResult.bundle.inTimeZone}</span>
                  <button
                    type="button"
                    className="xs-btn dt-btn-sm"
                    onClick={() => onCopy(offsetResult.bundle.inTimeZone)}
                  >
                    {isZh ? '复制' : 'Copy'}
                  </button>
                </div>
                <div className="dt-kv-row">
                  <span className="dt-kv-label">Unix (s)</span>
                  <span className="dt-kv-value">{offsetResult.bundle.seconds}</span>
                  <button
                    type="button"
                    className="xs-btn dt-btn-sm"
                    onClick={() => onCopy(offsetResult.bundle.seconds)}
                  >
                    {isZh ? '复制' : 'Copy'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="dt-banner error">{offsetResult.error}</div>
            )}
          </div>

          <div className="dt-card">
            <strong>{isZh ? '两时间差值计算' : 'Time Difference'}</strong>
            <input
              type="text"
              className="xs-input dt-mono"
              value={diffStart}
              onChange={(e) => setDiffStart(e.target.value)}
              placeholder={isZh ? '开始时间 / 时间戳' : 'Start time / timestamp'}
            />
            <input
              type="text"
              className="xs-input dt-mono"
              value={diffEnd}
              onChange={(e) => setDiffEnd(e.target.value)}
              placeholder={isZh ? '结束时间 / 时间戳' : 'End time / timestamp'}
            />

            {diffResult.ok ? (
              <div className="dt-kv-list">
                <div className="dt-kv-row">
                  <span className="dt-kv-label">{isZh ? '人类可读差值' : 'Duration'}</span>
                  <span className="dt-kv-value">{diffResult.data.humanized}</span>
                  <button
                    type="button"
                    className="xs-btn dt-btn-sm"
                    onClick={() => onCopy(diffResult.data.humanized)}
                  >
                    {isZh ? '复制' : 'Copy'}
                  </button>
                </div>
                <div className="dt-kv-row">
                  <span className="dt-kv-label">{isZh ? '总天数' : 'Total Days'}</span>
                  <span className="dt-kv-value">{diffResult.data.totalDays}</span>
                  <button
                    type="button"
                    className="xs-btn dt-btn-sm"
                    onClick={() => onCopy(String(diffResult.data.totalDays))}
                  >
                    {isZh ? '复制' : 'Copy'}
                  </button>
                </div>
                <div className="dt-kv-row">
                  <span className="dt-kv-label">{isZh ? '总小时' : 'Total Hours'}</span>
                  <span className="dt-kv-value">{diffResult.data.totalHours}</span>
                  <button
                    type="button"
                    className="xs-btn dt-btn-sm"
                    onClick={() => onCopy(String(diffResult.data.totalHours))}
                  >
                    {isZh ? '复制' : 'Copy'}
                  </button>
                </div>
                <div className="dt-kv-row">
                  <span className="dt-kv-label">{isZh ? '总秒数' : 'Total Seconds'}</span>
                  <span className="dt-kv-value">{diffResult.data.totalSeconds}</span>
                  <button
                    type="button"
                    className="xs-btn dt-btn-sm"
                    onClick={() => onCopy(String(diffResult.data.totalSeconds))}
                  >
                    {isZh ? '复制' : 'Copy'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="dt-banner error">{diffResult.error}</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
