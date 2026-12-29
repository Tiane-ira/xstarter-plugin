import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { usePluginHost } from '@xstarter-plugin/kit/react';
import { formatShortcut, isImeComposing } from '@xstarter-plugin/kit/runtime';
import { CodecPanel } from './components/CodecPanel';
import { CronPanel } from './components/CronPanel';
import { KeygenPanel } from './components/KeygenPanel';
import { TimestampPanel } from './components/TimestampPanel';
import type { CodecAlgorithm } from './tools/codec';
import type { CronFieldCount } from './tools/cron';
import type { KeygenCategory } from './tools/keygen';
import { resolveTriggerRoute, type DevToolTab } from './tools/triggerRouter';

type StatusKind = '' | 'ok' | 'error';

interface PluginConfig {
  defaultTab?: 'last' | DevToolTab;
  defaultCronFields?: number;
  defaultTimezone?: string;
}

const TABS: ReadonlyArray<{ id: DevToolTab; labelZh: string; labelEn: string }> = [
  { id: 'codec', labelZh: '编解码 & 哈希', labelEn: 'Codec & Hash' },
  { id: 'cron', labelZh: 'Cron 表达式', labelEn: 'Cron' },
  { id: 'timestamp', labelZh: '时间戳', labelEn: 'Timestamp' },
  { id: 'keygen', labelZh: '密钥生成', labelEn: 'Key Generator' },
];

function isDevToolTab(val: unknown): val is DevToolTab {
  return val === 'codec' || val === 'cron' || val === 'timestamp' || val === 'keygen';
}

export function App() {
  const tabButtonRefs = useRef<Record<DevToolTab, HTMLButtonElement | null>>({
    codec: null,
    cron: null,
    timestamp: null,
    keygen: null,
  });

  const [activeTab, setActiveTab] = useState<DevToolTab>('codec');
  const [status, setStatus] = useState<{ msg: string; kind: StatusKind }>({
    msg: '就绪',
    kind: '',
  });

  // Per-tool lifted states so trigger-input can route & prefill directly
  const [codecAlg, setCodecAlg] = useState<CodecAlgorithm>('base64');
  const [codecInput, setCodecInput] = useState('');
  const [cronExpr, setCronExpr] = useState('*/5 * * * *');
  const [defaultCronFields, setDefaultCronFields] = useState<CronFieldCount>(5);
  const [timestampInput, setTimestampInput] = useState('');
  const [timeZone, setTimeZone] = useState<string>('local');
  const [keygenCategory, setKeygenCategory] = useState<KeygenCategory>('asymmetric');

  const notify = useCallback((msg: string, kind: StatusKind = '') => {
    setStatus({ msg, kind });
  }, []);

  const { sdkRef, lang, isZh, platform } = usePluginHost({
    titles: { zh: '开发工具箱 — xstarter Plugin', en: 'DevTools — xstarter Plugin' },
    onTriggerInput: ({ query, triggerId }) => {
      const route = resolveTriggerRoute(query ?? '', triggerId);
      if (route.tab) {
        selectTab(route.tab, true);
      }
      if (route.codecAlgorithm) {
        setCodecAlg(route.codecAlgorithm);
      }
      if (route.keygenCategory) {
        setKeygenCategory(route.keygenCategory);
      }
      if (route.prefill) {
        if (route.tab === 'codec') setCodecInput(route.prefill);
        if (route.tab === 'cron') setCronExpr(route.prefill);
        if (route.tab === 'timestamp') setTimestampInput(route.prefill);
      }
    },
    onReady: (sdk) => {
      void Promise.all([
        sdk.storage.get<string>('lastTab').catch(() => null),
        sdk.storage.get<string>('timeZone').catch(() => null),
        sdk.plugin.getConfig<PluginConfig>().catch(() => ({}) as PluginConfig),
      ]).then(([savedTab, savedTz, cfg]) => {
        if (cfg?.defaultCronFields === 5 || cfg?.defaultCronFields === 6 || cfg?.defaultCronFields === 7) {
          setDefaultCronFields(cfg.defaultCronFields);
        }
        if (typeof savedTz === 'string' && savedTz.trim()) {
          setTimeZone(savedTz);
        } else if (typeof cfg?.defaultTimezone === 'string' && cfg.defaultTimezone.trim()) {
          setTimeZone(cfg.defaultTimezone);
        }

        if (cfg?.defaultTab && cfg.defaultTab !== 'last' && isDevToolTab(cfg.defaultTab)) {
          setActiveTab(cfg.defaultTab);
        } else if (isDevToolTab(savedTab)) {
          setActiveTab(savedTab);
        }
      });
    },
  });

  const selectTab = useCallback(
    (tab: DevToolTab, persist = true) => {
      setActiveTab(tab);
      const btn = tabButtonRefs.current[tab];
      if (btn && typeof btn.scrollIntoView === 'function') {
        btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
      if (persist) {
        void sdkRef.current?.storage.set('lastTab', tab).catch(() => {});
      }
    },
    [sdkRef],
  );

  const handleTimeZoneChange = useCallback(
    (nextTz: string) => {
      setTimeZone(nextTz);
      void sdkRef.current?.storage.set('timeZone', nextTz).catch(() => {});
    },
    [sdkRef],
  );

  // Platform-aware Cmd/Ctrl + 1..4 tab switching
  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (isImeComposing(e) || e.altKey || e.shiftKey) return;
      if (!platform.isPrimaryModKey(e)) return;
      const num = Number.parseInt(e.key, 10);
      if (num >= 1 && num <= TABS.length) {
        const target = TABS[num - 1];
        if (target) {
          e.preventDefault();
          selectTab(target.id, true);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [platform, selectTab]);

  const handleCopy = useCallback(
    async (text: string, label?: string) => {
      if (!text) return;
      try {
        await sdkRef.current?.clipboard.writeText(text);
        notify(
          isZh
            ? `已复制${label ? ` ${label}` : ''}到剪贴板`
            : `Copied${label ? ` ${label}` : ''} to clipboard`,
          'ok',
        );
      } catch (err) {
        notify(
          (isZh ? '复制失败: ' : 'Copy failed: ') + (err instanceof Error ? err.message : String(err)),
          'error',
        );
      }
    },
    [isZh, notify, sdkRef],
  );

  const handlePaste = useCallback(
    async (onValue: (text: string) => void) => {
      try {
        const text = (await sdkRef.current?.clipboard.readText()) ?? '';
        onValue(text);
        notify(isZh ? '已从剪贴板读取' : 'Pasted from clipboard', 'ok');
      } catch (err) {
        notify(
          (isZh ? '读取剪贴板失败: ' : 'Paste failed: ') + (err instanceof Error ? err.message : String(err)),
          'error',
        );
      }
    },
    [isZh, notify, sdkRef],
  );

  const handleTabKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const idx = TABS.findIndex((t) => t.id === activeTab);
    if (idx === -1) return;
    let nextIdx = idx;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = TABS.length - 1;
    else return;

    e.preventDefault();
    const nextTab = TABS[nextIdx]!.id;
    selectTab(nextTab, true);
    tabButtonRefs.current[nextTab]?.focus();
  };

  return (
    <div className="dt-app">
      <header className="dt-header">
        <div
          role="tablist"
          aria-label={isZh ? '开发工具导航' : 'Developer tools navigation'}
          className="dt-tablist"
          onKeyDown={handleTabKeyDown}
        >
          {TABS.map((tab, idx) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabButtonRefs.current[tab.id] = el;
                }}
                type="button"
                role="tab"
                id={`dt-tab-${tab.id}`}
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                title={`${isZh ? tab.labelZh : tab.labelEn} (${formatShortcut(platform, String(idx + 1))})`}
                className="dt-tab"
                onClick={() => selectTab(tab.id, true)}
              >
                {isZh ? tab.labelZh : tab.labelEn}
              </button>
            );
          })}
        </div>
      </header>

      <main className="dt-main">
        <div
          role="tabpanel"
          aria-labelledby="dt-tab-codec"
          className="dt-tabpanel"
          hidden={activeTab !== 'codec'}
        >
          <CodecPanel
            lang={lang}
            algorithm={codecAlg}
            onAlgorithmChange={setCodecAlg}
            input={codecInput}
            onInputChange={setCodecInput}
            onCopy={(text, label) => void handleCopy(text, label)}
            onPaste={(cb) => void handlePaste(cb)}
          />
        </div>

        <div
          role="tabpanel"
          aria-labelledby="dt-tab-cron"
          className="dt-tabpanel"
          hidden={activeTab !== 'cron'}
        >
          <CronPanel
            lang={lang}
            expression={cronExpr}
            onExpressionChange={setCronExpr}
            defaultFieldCount={defaultCronFields}
            timeZone={timeZone}
            onTimeZoneChange={handleTimeZoneChange}
            onCopy={(text, label) => void handleCopy(text, label)}
          />
        </div>

        <div
          role="tabpanel"
          aria-labelledby="dt-tab-timestamp"
          className="dt-tabpanel"
          hidden={activeTab !== 'timestamp'}
        >
          <TimestampPanel
            lang={lang}
            isActive={activeTab === 'timestamp'}
            input={timestampInput}
            onInputChange={setTimestampInput}
            timeZone={timeZone}
            onTimeZoneChange={handleTimeZoneChange}
            onCopy={(text, label) => void handleCopy(text, label)}
            onPaste={(cb) => void handlePaste(cb)}
          />
        </div>

        <div
          role="tabpanel"
          aria-labelledby="dt-tab-keygen"
          className="dt-tabpanel"
          hidden={activeTab !== 'keygen'}
        >
          <KeygenPanel
            lang={lang}
            category={keygenCategory}
            onCategoryChange={setKeygenCategory}
            onCopy={(text, label) => void handleCopy(text, label)}
            onNotify={notify}
          />
        </div>
      </main>

      <footer className="dt-footer">
        <div className={`xs-status ${status.kind}`}>
          <span role="status" aria-live="polite">{status.msg}</span>
          <span>
            <kbd className="xs-kbd">{formatShortcut(platform, '1–4')}</kbd>{' '}
            {isZh ? '切页' : 'Tabs'} · DevTools
          </span>
        </div>
      </footer>
    </div>
  );
}
