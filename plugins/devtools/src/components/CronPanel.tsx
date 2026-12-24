import { useMemo, useState } from 'react';
import {
  analyzeCronExpression,
  convertCronFieldCount,
  CRON_FIELD_META,
  CRON_PRESETS,
  detectFieldCount,
  getFieldKeysForCount,
  parseFieldToRule,
  serializeRuleToField,
  updateCronFieldToken,
  type CronFieldCount,
  type CronFieldKey,
  type CronFieldRule,
  type CronRuleMode,
} from '../tools/cron';
import { COMMON_TIMEZONES, parseTimestampOrDate } from '../tools/timestamp';

export interface CronPanelProps {
  lang: 'zh-CN' | 'en-US';
  expression: string;
  onExpressionChange: (expr: string) => void;
  defaultFieldCount: CronFieldCount;
  timeZone: string;
  onTimeZoneChange: (tz: string) => void;
  onCopy: (text: string, label?: string) => void;
}

const WEEKDAY_LABELS_ZH = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const WEEKDAY_LABELS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function CronPanel({
  lang,
  expression,
  onExpressionChange,
  defaultFieldCount,
  timeZone,
  onTimeZoneChange,
  onCopy,
}: CronPanelProps) {
  const isZh = lang === 'zh-CN';
  const [runCount, setRunCount] = useState<number>(10);
  const [customStart, setCustomStart] = useState<string>('');
  const [activeFieldIdx, setActiveFieldIdx] = useState<number>(0);

  const fieldCount: CronFieldCount = useMemo(
    () => (expression.trim() ? detectFieldCount(expression) : defaultFieldCount),
    [expression, defaultFieldCount],
  );

  const fieldKeys = useMemo(() => getFieldKeysForCount(fieldCount), [fieldCount]);
  const safeFieldIdx = Math.min(activeFieldIdx, fieldKeys.length - 1);
  const activeKey: CronFieldKey = fieldKeys[safeFieldIdx]!;
  const activeMeta = CRON_FIELD_META[activeKey];

  const normalizedParts = useMemo(
    () => convertCronFieldCount(expression || '* * * * *', fieldCount).split(/\s+/),
    [expression, fieldCount],
  );

  const activeToken = normalizedParts[safeFieldIdx] ?? '*';
  const activeRule: CronFieldRule = useMemo(
    () => parseFieldToRule(activeToken, activeKey),
    [activeToken, activeKey],
  );

  const startDate = useMemo(() => {
    if (!customStart.trim()) return new Date();
    const parsed = parseTimestampOrDate(customStart, { timeZone });
    return parsed.ok ? new Date(parsed.data.ms) : new Date();
  }, [customStart, timeZone]);

  const analysis = useMemo(
    () =>
      analyzeCronExpression(expression, {
        count: runCount,
        startDate,
        timeZone,
        lang,
      }),
    [expression, runCount, startDate, timeZone, lang],
  );

  const handleFieldCountSwitch = (nextCount: CronFieldCount) => {
    onExpressionChange(convertCronFieldCount(expression, nextCount));
    setActiveFieldIdx(0);
  };

  const applyRuleChange = (nextRule: CronFieldRule) => {
    const token = serializeRuleToField(nextRule, activeKey);
    let nextExpr = updateCronFieldToken(expression, fieldCount, safeFieldIdx, token);

    // Quartz mutual exclusion convenience: when setting ? on dom/dow in 6/7-field mode, keep valid
    if (fieldCount >= 6 && token !== '?' && (activeKey === 'dayOfMonth' || activeKey === 'dayOfWeek')) {
      const otherKey: CronFieldKey = activeKey === 'dayOfMonth' ? 'dayOfWeek' : 'dayOfMonth';
      const otherIdx = fieldKeys.indexOf(otherKey);
      const otherToken = nextExpr.split(/\s+/)[otherIdx];
      if (otherToken === '*' && (nextRule.mode === 'last' || nextRule.mode === 'weekday' || nextRule.mode === 'nth')) {
        nextExpr = updateCronFieldToken(nextExpr, fieldCount, otherIdx, '?');
      }
    }
    onExpressionChange(nextExpr);
  };

  const toggleSpecificValue = (val: number) => {
    const exists = activeRule.values.includes(val);
    const nextValues = exists
      ? activeRule.values.filter((v) => v !== val)
      : [...activeRule.values, val].sort((a, b) => a - b);
    applyRuleChange({ ...activeRule, mode: 'specific', values: nextValues.length > 0 ? nextValues : [activeMeta.min] });
  };

  const availableModes = useMemo(() => {
    const modes: Array<{ id: CronRuleMode; labelZh: string; labelEn: string }> = [
      { id: 'every', labelZh: '每 (*)', labelEn: 'Every (*)' },
      { id: 'interval', labelZh: '周期 (/)', labelEn: 'Interval (/)' },
      { id: 'range', labelZh: '范围 (-)', labelEn: 'Range (-)' },
      { id: 'specific', labelZh: '指定 (,)', labelEn: 'Specific (,)' },
    ];
    if (fieldCount >= 6 && activeMeta.allowUnspec) {
      modes.push({ id: 'unspec', labelZh: '不指定 (?)', labelEn: 'Unspecified (?)' });
    }
    if (activeMeta.allowLast) {
      modes.push({ id: 'last', labelZh: '最后 (L)', labelEn: 'Last (L)' });
    }
    if (activeMeta.allowWeekday) {
      modes.push({ id: 'weekday', labelZh: '最近工作日 (W)', labelEn: 'Nearest Weekday (W)' });
    }
    if (activeMeta.allowNth) {
      modes.push({ id: 'nth', labelZh: '第 N 个周几 (#)', labelEn: 'Nth Weekday (#)' });
    }
    return modes;
  }, [fieldCount, activeMeta]);

  const selectableNumbers = useMemo(() => {
    const maxItems = activeKey === 'year' ? 2036 : activeMeta.max;
    const minItem = activeKey === 'year' ? new Date().getFullYear() : activeMeta.min;
    return Array.from({ length: maxItems - minItem + 1 }, (_, i) => minItem + i);
  }, [activeKey, activeMeta]);

  return (
    <div className="dt-panel-inner">
      {/* Dialect & Input bar */}
      <div className="dt-row-between">
        <div className="dt-pills" role="group" aria-label={isZh ? 'Cron 位数模式' : 'Cron dialect'}>
          {([5, 6, 7] as const).map((cnt) => (
            <button
              key={cnt}
              type="button"
              className={`dt-pill ${fieldCount === cnt ? 'active' : ''}`}
              onClick={() => handleFieldCountSwitch(cnt)}
            >
              {cnt === 5
                ? isZh
                  ? '5 位 (Linux)'
                  : '5-field (Linux)'
                : cnt === 6
                  ? isZh
                    ? '6 位 (含秒/Spring)'
                    : '6-field (Seconds)'
                  : isZh
                    ? '7 位 (Quartz 含年)'
                    : '7-field (Quartz)'}
            </button>
          ))}
        </div>

        <select
          className="xs-select"
          aria-label={isZh ? '常用模板' : 'Common presets'}
          value=""
          onChange={(e) => {
            if (e.target.value) onExpressionChange(e.target.value);
          }}
        >
          <option value="">{isZh ? '快速选择常用模板...' : 'Load preset...'}</option>
          {CRON_PRESETS.map((p) => (
            <option key={p.id} value={p.expression}>
              {isZh ? p.labelZh : p.labelEn} — {p.expression}
            </option>
          ))}
        </select>
      </div>

      <div className="dt-row">
        <input
          type="text"
          className="xs-input dt-input-mono"
          aria-label="Cron expression"
          value={expression}
          onChange={(e) => onExpressionChange(e.target.value)}
          placeholder="*/5 * * * *"
        />
        <button type="button" className="xs-btn primary" onClick={() => onCopy(expression.trim(), 'Cron')}>
          {isZh ? '复制表达式' : 'Copy'}
        </button>
      </div>

      {/* Human-readable explanation */}
      {analysis.ok ? (
        <div className="dt-banner ok">
          <strong>{isZh ? '语义解读：' : 'Meaning: '}</strong>
          {analysis.description}
        </div>
      ) : (
        analysis.error !== 'EMPTY' && <div className="dt-banner error">{analysis.error}</div>
      )}

      {/* Visual Field Builder */}
      <div className="dt-card">
        <div className="dt-row-between">
          <div className="dt-pills">
            {fieldKeys.map((key, idx) => {
              const meta = CRON_FIELD_META[key];
              const tok = normalizedParts[idx] ?? '*';
              return (
                <button
                  key={key}
                  type="button"
                  className={`dt-pill ${safeFieldIdx === idx ? 'active' : ''}`}
                  onClick={() => setActiveFieldIdx(idx)}
                >
                  {isZh ? meta.labelZh : meta.labelEn} <span className="dt-mono">({tok})</span>
                </button>
              );
            })}
          </div>
          <span className="dt-muted">
            {activeMeta.min}–{activeMeta.max}
          </span>
        </div>

        <div className="dt-row">
          {availableModes.map((m) => (
            <label key={m.id} className="dt-check-label">
              <input
                type="radio"
                name={`cron-mode-${activeKey}`}
                checked={activeRule.mode === m.id}
                onChange={() => applyRuleChange({ ...activeRule, mode: m.id })}
              />
              {isZh ? m.labelZh : m.labelEn}
            </label>
          ))}
        </div>

        {activeRule.mode === 'interval' && (
          <div className="dt-row">
            <span className="dt-muted">{isZh ? '起始值' : 'Start'}</span>
            <input
              type="number"
              className="xs-input dt-num-input"
              min={activeMeta.min}
              max={activeMeta.max}
              value={activeRule.start}
              onChange={(e) => applyRuleChange({ ...activeRule, start: Number(e.target.value) || activeMeta.min })}
            />
            <span className="dt-muted">{isZh ? '步长 (每隔)' : 'Step (every)'}</span>
            <input
              type="number"
              className="xs-input dt-num-input"
              min={1}
              max={Math.max(1, activeMeta.max - activeMeta.min + 1)}
              value={activeRule.step}
              onChange={(e) => applyRuleChange({ ...activeRule, step: Math.max(1, Number(e.target.value) || 1) })}
            />
          </div>
        )}

        {activeRule.mode === 'range' && (
          <div className="dt-row">
            <span className="dt-muted">{isZh ? '从' : 'From'}</span>
            <input
              type="number"
              className="xs-input dt-num-input"
              min={activeMeta.min}
              max={activeMeta.max}
              value={activeRule.start}
              onChange={(e) => applyRuleChange({ ...activeRule, start: Number(e.target.value) })}
            />
            <span className="dt-muted">{isZh ? '到' : 'To'}</span>
            <input
              type="number"
              className="xs-input dt-num-input"
              min={activeMeta.min}
              max={activeMeta.max}
              value={activeRule.end}
              onChange={(e) => applyRuleChange({ ...activeRule, end: Number(e.target.value) })}
            />
          </div>
        )}

        {activeRule.mode === 'weekday' && (
          <div className="dt-row">
            <span className="dt-muted">{isZh ? '每月第几日最近的工作日' : 'Nearest weekday to day'}</span>
            <input
              type="number"
              className="xs-input dt-num-input"
              min={1}
              max={31}
              value={activeRule.start}
              onChange={(e) => applyRuleChange({ ...activeRule, start: Math.max(1, Math.min(31, Number(e.target.value) || 1)) })}
            />
          </div>
        )}

        {activeRule.mode === 'nth' && (
          <div className="dt-row">
            <span className="dt-muted">{isZh ? '每月第' : 'Nth'}</span>
            <input
              type="number"
              className="xs-input dt-num-input"
              min={1}
              max={5}
              value={Math.max(1, Math.min(5, activeRule.end))}
              onChange={(e) => applyRuleChange({ ...activeRule, end: Math.max(1, Math.min(5, Number(e.target.value) || 1)) })}
            />
            <span className="dt-muted">{isZh ? '个' : 'occurrence of'}</span>
            <select
              className="xs-select"
              value={Math.max(0, Math.min(6, activeRule.start))}
              onChange={(e) => applyRuleChange({ ...activeRule, start: Number(e.target.value) })}
            >
              {(isZh ? WEEKDAY_LABELS_ZH : WEEKDAY_LABELS_EN).map((lbl, idx) => (
                <option key={lbl} value={idx}>
                  {lbl} ({idx})
                </option>
              ))}
            </select>
          </div>
        )}

        {activeRule.mode === 'specific' && (
          <div className="dt-field-grid">
            {selectableNumbers.map((num) => {
              const selected = activeRule.values.includes(num);
              const label =
                activeKey === 'dayOfWeek'
                  ? `${isZh ? WEEKDAY_LABELS_ZH[num] : WEEKDAY_LABELS_EN[num]}(${num})`
                  : String(num);
              return (
                <button
                  key={num}
                  type="button"
                  className={`dt-chip-num ${selected ? 'selected' : ''}`}
                  onClick={() => toggleSpecificValue(num)}
                >
                  {label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Next N execution times */}
      <div className="dt-card">
        <div className="dt-row-between">
          <strong>{isZh ? '最近触发时间预览' : 'Next Scheduled Runs'}</strong>
          <div className="dt-row">
            <select
              className="xs-select"
              aria-label={isZh ? '时区' : 'Time zone'}
              value={timeZone}
              onChange={(e) => onTimeZoneChange(e.target.value)}
            >
              {COMMON_TIMEZONES.map((tz) => (
                <option key={tz.id} value={tz.id}>
                  {isZh ? tz.labelZh : tz.labelEn}
                </option>
              ))}
            </select>
            <select
              className="xs-select"
              aria-label={isZh ? '预览条数' : 'Run count'}
              value={runCount}
              onChange={(e) => setRunCount(Number(e.target.value))}
            >
              <option value={5}>{isZh ? '最近 5 次' : 'Next 5'}</option>
              <option value={10}>{isZh ? '最近 10 次' : 'Next 10'}</option>
              <option value={20}>{isZh ? '最近 20 次' : 'Next 20'}</option>
            </select>
            <input
              type="text"
              className="xs-input dt-mono"
              style={{ width: 175 }}
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              placeholder={isZh ? '基准时间 (留空=当前)' : 'Start time (empty=now)'}
            />
          </div>
        </div>

        {analysis.ok && analysis.nextRuns.length > 0 ? (
          <table className="dt-table">
            <thead>
              <tr>
                <th>#</th>
                <th>{isZh ? `触发时间 (${analysis.timeZone})` : `Scheduled (${analysis.timeZone})`}</th>
                <th>ISO 8601</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {analysis.nextRuns.map((run, idx) => (
                <tr key={`${run.ms}-${idx}`}>
                  <td className="dt-muted">{idx + 1}</td>
                  <td className="dt-mono">{run.formatted}</td>
                  <td className="dt-mono dt-muted">{run.iso8601}</td>
                  <td>
                    <button
                      type="button"
                      className="xs-btn dt-btn-sm"
                      onClick={() => onCopy(run.formatted)}
                    >
                      {isZh ? '复制' : 'Copy'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="dt-muted">
            {analysis.ok
              ? isZh
                ? '在有效年份范围内未找到后续触发时间'
                : 'No upcoming runs found within valid year range'
              : isZh
                ? '请输入有效的 Cron 表达式以查看触发计划'
                : 'Enter a valid Cron expression to preview schedule'}
          </div>
        )}
      </div>
    </div>
  );
}
