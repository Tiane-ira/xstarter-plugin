import { useCallback, useEffect, useMemo, useState } from 'react';
import { XsSelect, usePluginHost } from '@xstarter-plugin/kit/react';
import { formatShortcut, isImeComposing } from '@xstarter-plugin/kit/runtime';
import { formatJsonText } from './format';

type StatusKind = '' | 'ok' | 'error';

export function App() {
  const [text, setText] = useState('');
  const [indent, setIndent] = useState<2 | 4>(2);
  const [status, setStatus] = useState<{ msg: string; kind: StatusKind }>({
    msg: '就绪（运行在 xplugin:// 沙箱中）',
    kind: '',
  });

  const { sdkRef, isZh, platform } = usePluginHost({
    titles: { zh: 'JSON 格式化 — xstarter Plugin', en: 'JSON Formatter — xstarter Plugin' },
    onTriggerInput: ({ query }) => {
      if (query.trim()) {
        setText(query);
        const res = formatJsonText(query, { indent });
        if (res.ok) {
          setText(res.output);
          setStatus({
            msg: isZh ? 'JSON 校验通过并已格式化' : 'Valid JSON formatted',
            kind: 'ok',
          });
        }
      }
    },
    onReady: (sdk) => {
      void Promise.all([
        sdk.storage.get<number>('indent').catch(() => null),
        sdk.plugin.getConfig<{ indent?: number }>().catch(() => ({}) as { indent?: number }),
      ]).then(([saved, cfg]) => {
        const resolved = saved === 2 || saved === 4 ? saved : cfg?.indent === 4 ? 4 : 2;
        setIndent(resolved);
      });
    },
  });

  const applyFormat = useCallback(
    (source: string, opts: { minify?: boolean; sortKeys?: boolean; customIndent?: 2 | 4 } = {}) => {
      const res = formatJsonText(source, {
        indent: opts.customIndent ?? indent,
        minify: opts.minify,
        sortKeys: opts.sortKeys,
      });
      if (!res.ok) {
        if (res.error === 'EMPTY') {
          setStatus({ msg: isZh ? '请输入 JSON 内容' : 'Please enter JSON content', kind: '' });
        } else {
          setStatus({
            msg: isZh ? `JSON 解析错误: ${res.error}` : `JSON parse error: ${res.error}`,
            kind: 'error',
          });
        }
        return;
      }
      setText(res.output);
      if (opts.minify) {
        setStatus({ msg: isZh ? '已压缩 JSON' : 'JSON minified', kind: 'ok' });
      } else if (opts.sortKeys) {
        setStatus({ msg: isZh ? '已按键名排序并格式化' : 'Keys sorted and formatted', kind: 'ok' });
      } else {
        setStatus({ msg: isZh ? 'JSON 校验通过并已格式化' : 'Valid JSON formatted', kind: 'ok' });
      }
    },
    [indent, isZh],
  );

  // Platform-aware Cmd/Ctrl+Enter (format) and Cmd/Ctrl+Shift+M (minify)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isImeComposing(e) || e.altKey) return;
      if (!platform.isPrimaryModKey(e)) return;
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        applyFormat(text);
      } else if (e.shiftKey && (e.key === 'm' || e.key === 'M')) {
        e.preventDefault();
        applyFormat(text, { minify: true });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [platform, applyFormat, text]);

  const indentOptions = useMemo(
    () => [
      { value: 2 as const, label: isZh ? '2 空格' : '2 spaces' },
      { value: 4 as const, label: isZh ? '4 空格' : '4 spaces' },
    ],
    [isZh],
  );

  const handlePaste = async () => {
    try {
      const clip = await sdkRef.current?.clipboard.readText();
      const val = clip ?? '';
      setText(val);
      applyFormat(val);
    } catch (err) {
      setStatus({
        msg: (isZh ? '读取剪贴板失败: ' : 'Clipboard read failed: ') + (err instanceof Error ? err.message : String(err)),
        kind: 'error',
      });
    }
  };

  const handleCopy = async () => {
    try {
      await sdkRef.current?.clipboard.writeText(text);
      setStatus({ msg: isZh ? '已复制到系统剪贴板' : 'Copied to clipboard', kind: 'ok' });
    } catch (err) {
      setStatus({
        msg: (isZh ? '写入剪贴板失败: ' : 'Clipboard write failed: ') + (err instanceof Error ? err.message : String(err)),
        kind: 'error',
      });
    }
  };

  const handleIndentChange = async (next: 2 | 4) => {
    setIndent(next);
    if (text.trim()) {
      applyFormat(text, { customIndent: next });
    }
    try {
      await sdkRef.current?.storage.set('indent', next);
    } catch {
      // Ignore optional storage write error
    }
  };

  return (
    <div className="xs-app">
      <div className="xs-toolbar">
        <div className="xs-group">
          <button
            type="button"
            className="xs-btn primary"
            title={formatShortcut(platform, 'Enter')}
            onClick={() => applyFormat(text)}
          >
            {isZh ? '格式化' : 'Format'}
          </button>
          <button
            type="button"
            className="xs-btn"
            title={formatShortcut(platform, 'M', { shift: true })}
            onClick={() => applyFormat(text, { minify: true })}
          >
            {isZh ? '压缩' : 'Minify'}
          </button>
          <button type="button" className="xs-btn" onClick={() => applyFormat(text, { sortKeys: true })}>
            {isZh ? '键排序' : 'Sort Keys'}
          </button>
          <button type="button" className="xs-btn" onClick={() => void handlePaste()}>
            {isZh ? '从剪贴板读取' : 'Paste'}
          </button>
          <XsSelect
            ariaLabel={isZh ? '缩进空格' : 'Indent spaces'}
            value={indent}
            options={indentOptions}
            onChange={(val) => void handleIndentChange(val)}
          />
        </div>

        <div className="xs-group">
          <button type="button" className="xs-btn" onClick={() => void handleCopy()}>
            {isZh ? '复制结果' : 'Copy'}
          </button>
          <button
            type="button"
            className="xs-btn"
            onClick={() => {
              setText('');
              setStatus({ msg: isZh ? '已清空' : 'Cleared', kind: '' });
            }}
          >
            {isZh ? '清空' : 'Clear'}
          </button>
        </div>
      </div>

      <textarea
        className="xs-textarea"
        aria-label={isZh ? 'JSON 内容输入框' : 'JSON content editor'}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={isZh ? '粘贴或输入 JSON，例如 {"hello": "xstarter"}' : 'Paste or type JSON, e.g. {"hello": "xstarter"}'}
      />

      <div className={`xs-status ${status.kind}`}>
        <span role="status" aria-live="polite">{status.msg}</span>
        <span>
          <kbd className="xs-kbd">{formatShortcut(platform, 'Enter')}</kbd>{' '}
          {isZh ? '格式化' : 'Format'} · {isZh ? `${text.length} 字符` : `${text.length} chars`}
        </span>
      </div>
    </div>
  );
}
