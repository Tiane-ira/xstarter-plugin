import { useCallback, useEffect, useRef, useState } from 'react';
import { createPluginClient, type XStarterSDK } from '@xstarter/plugin-sdk';
import { formatJsonText } from './format';

type StatusKind = '' | 'ok' | 'error';

export function App() {
  const sdkRef = useRef<XStarterSDK | null>(null);
  const [text, setText] = useState('');
  const [indent, setIndent] = useState<2 | 4>(2);
  const [lang, setLang] = useState<'zh-CN' | 'en-US'>('zh-CN');
  const [status, setStatus] = useState<{ msg: string; kind: StatusKind }>({
    msg: '就绪（运行在 xplugin:// 沙箱中）',
    kind: '',
  });

  const isZh = lang === 'zh-CN';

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

  useEffect(() => {
    const sdk = createPluginClient();
    sdkRef.current = sdk;

    const offTheme = sdk.onThemeChange((theme) => {
      const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
      if (meta) meta.content = theme;
      document.documentElement.style.colorScheme = theme;
    });

    const offLang = sdk.onLanguageChange((nextLang) => {
      setLang(nextLang);
    });

    const offTrigger = sdk.onTriggerInput(({ query }) => {
      if (query.trim()) {
        setText(query);
        const res = formatJsonText(query, { indent });
        if (res.ok) {
          setText(res.output);
          setStatus({ msg: 'JSON 校验通过并已格式化', kind: 'ok' });
        }
      }
    });

    void Promise.all([
      sdk.storage.get<number>('indent').catch(() => null),
      sdk.plugin.getConfig<{ indent?: number }>().catch(() => ({}) as { indent?: number }),
    ]).then(([saved, cfg]) => {
      const resolved = saved === 2 || saved === 4 ? saved : cfg?.indent === 4 ? 4 : 2;
      setIndent(resolved);
    });

    return () => {
      offTheme();
      offLang();
      offTrigger();
      sdk.destroy();
    };
  }, []);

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
          <button type="button" className="xs-btn primary" onClick={() => applyFormat(text)}>
            {isZh ? '格式化' : 'Format'}
          </button>
          <button type="button" className="xs-btn" onClick={() => applyFormat(text, { minify: true })}>
            {isZh ? '压缩' : 'Minify'}
          </button>
          <button type="button" className="xs-btn" onClick={() => applyFormat(text, { sortKeys: true })}>
            {isZh ? '键排序' : 'Sort Keys'}
          </button>
          <button type="button" className="xs-btn" onClick={() => void handlePaste()}>
            {isZh ? '从剪贴板读取' : 'Paste'}
          </button>
          <select
            className="xs-select"
            aria-label={isZh ? '缩进空格' : 'Indent spaces'}
            value={indent}
            onChange={(e) => void handleIndentChange(Number(e.target.value) === 4 ? 4 : 2)}
          >
            <option value={2}>{isZh ? '2 空格' : '2 spaces'}</option>
            <option value={4}>{isZh ? '4 空格' : '4 spaces'}</option>
          </select>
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
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={isZh ? '粘贴或输入 JSON，例如 {"hello": "xstarter"}' : 'Paste or type JSON, e.g. {"hello": "xstarter"}'}
      />

      <div className={`xs-status ${status.kind}`}>
        <span>{status.msg}</span>
        <span>{isZh ? `${text.length} 字符` : `${text.length} chars`}</span>
      </div>
    </div>
  );
}
