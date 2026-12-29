import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  BridgeRequestMessage,
  BridgeResponseMessage,
  HostEventMessage,
  HostNetworkInfo,
  InlineResultItem,
  NetworkFetchResponse,
  PluginManifest,
  PluginReadyMessage,
} from '@xstarter/plugin-sdk';

const METHOD_PERMISSION_MAP: Record<string, string | null> = {
  'clipboard.readText': 'clipboard.read',
  'clipboard.writeText': 'clipboard.write',
  'storage.get': 'storage',
  'storage.set': 'storage',
  'storage.remove': 'storage',
  'shell.openUrl': 'shell.open',
  'ui.hideWindow': null,
  'plugin.getConfig': null,
  'platform.getInfo': null,
  'network.getInfo': 'network.read',
  'network.fetch': 'network.fetch',
};

function buildMockNetworkInfo(os: 'windows' | 'macos' | 'linux'): HostNetworkInfo {
  const wifiName = os === 'windows' ? 'Wi-Fi' : os === 'macos' ? 'en0' : 'wlan0';
  const ethName = os === 'windows' ? 'Ethernet' : os === 'macos' ? 'en1' : 'eth0';
  const virtualName = os === 'windows' ? 'vEthernet (WSL)' : os === 'macos' ? 'utun3' : 'docker0';
  const loopbackName = os === 'windows' ? 'Loopback Pseudo-Interface 1' : os === 'macos' ? 'lo0' : 'lo';

  return {
    hostname: `xstarter-${os}-dev`,
    primaryIpv4: '192.168.1.108',
    primaryIpv6: '240e:3b7:1234:5678::108',
    interfaces: [
      {
        name: wifiName,
        mac: 'A4:83:E7:2B:91:0F',
        isLoopback: false,
        isVirtual: false,
        ipv4: [{ address: '192.168.1.108', netmask: '255.255.255.0', prefixLength: 24 }],
        ipv6: [
          {
            address: '240e:3b7:1234:5678::108',
            netmask: 'ffff:ffff:ffff:ffff::',
            prefixLength: 64,
            isLinkLocal: false,
          },
          {
            address: 'fe80::a683:e7ff:fe2b:910f',
            netmask: 'ffff:ffff:ffff:ffff::',
            prefixLength: 64,
            isLinkLocal: true,
          },
        ],
      },
      {
        name: ethName,
        mac: '00:1A:2B:3C:4D:5E',
        isLoopback: false,
        isVirtual: false,
        ipv4: [{ address: '10.0.12.42', netmask: '255.255.0.0', prefixLength: 16 }],
        ipv6: [],
      },
      {
        name: virtualName,
        mac: '00:15:5D:8A:1F:2C',
        isLoopback: false,
        isVirtual: true,
        ipv4: [{ address: '172.24.160.1', netmask: '255.255.240.0', prefixLength: 20 }],
        ipv6: [
          {
            address: 'fe80::215:5dff:fe8a:1f2c',
            netmask: 'ffff:ffff:ffff:ffff::',
            prefixLength: 64,
            isLinkLocal: true,
          },
        ],
      },
      {
        name: loopbackName,
        mac: null,
        isLoopback: true,
        isVirtual: false,
        ipv4: [{ address: '127.0.0.1', netmask: '255.0.0.0', prefixLength: 8 }],
        ipv6: [
          {
            address: '::1',
            netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff',
            prefixLength: 128,
            isLinkLocal: false,
          },
        ],
      },
    ],
  };
}

interface RpcLogEntry {
  id: string;
  time: string;
  method: string;
  ok: boolean;
  detail: string;
}

export function App() {
  const pluginSlug = (import.meta.env.VITE_PLUGIN_SLUG as string | undefined) || 'plugin';
  const pluginUrl = (import.meta.env.VITE_PLUGIN_URL as string | undefined) || 'http://localhost:5175';

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [manifest, setManifest] = useState<PluginManifest | null>(null);
  const [manifestErr, setManifestErr] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [language, setLanguage] = useState<'zh-CN' | 'en-US'>('zh-CN');
  const [platformOs, setPlatformOs] = useState<'windows' | 'macos' | 'linux'>('windows');
  const [triggerQuery, setTriggerQuery] = useState('{"hello":"xstarter","items":[1,2,3]}');
  const [liveQuery, setLiveQuery] = useState('');
  const [clipboardText, setClipboardText] = useState('{"from":"mock-clipboard"}');
  const [strictPerms, setStrictPerms] = useState(true);
  const [logs, setLogs] = useState<RpcLogEntry[]>([]);
  const [workerQuery, setWorkerQuery] = useState('');
  const [workerItems, setWorkerItems] = useState<InlineResultItem[]>([]);
  const [workerElapsed, setWorkerElapsed] = useState<number | null>(null);
  const [frameKey, setFrameKey] = useState(0);

  const storagePrefix = useMemo(
    () => `xstarter_mock_storage:${manifest?.id ?? pluginSlug}:`,
    [manifest?.id, pluginSlug],
  );

  const pushLog = useCallback((method: string, ok: boolean, detail: string) => {
    const time = new Date().toLocaleTimeString();
    setLogs((prev) => [{ id: `${Date.now()}_${Math.random()}`, time, method, ok, detail }, ...prev].slice(0, 40));
  }, []);

  useEffect(() => {
    let active = true;
    fetch(`${pluginUrl}/manifest.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data: PluginManifest) => {
        if (active) {
          setManifest(data);
          setManifestErr(null);
        }
      })
      .catch((err) => {
        if (active) setManifestErr(err instanceof Error ? err.message : String(err));
      });
    return () => {
      active = false;
    };
  }, [pluginUrl, frameKey]);

  const postHostEvent = useCallback((event: HostEventMessage['event'], payload: unknown) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage({ channel: 'xstarter:host:event', event, payload } satisfies HostEventMessage, '*');
  }, []);

  useEffect(() => {
    if (ready) postHostEvent('theme-change', theme);
  }, [ready, theme, postHostEvent]);

  useEffect(() => {
    if (ready) postHostEvent('language-change', language);
  }, [ready, language, postHostEvent]);

  useEffect(() => {
    if (ready) postHostEvent('query-change', liveQuery);
  }, [ready, liveQuery, postHostEvent]);

  useEffect(() => {
    const allowedPerms = new Set(manifest?.permissions ?? []);

    const onMessage = async (event: MessageEvent) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      const data = event.data as BridgeRequestMessage | PluginReadyMessage | null;
      if (!data || typeof data !== 'object') return;

      if (data.channel === 'xstarter:plugin:ready') {
        setReady(true);
        postHostEvent('theme-change', theme);
        postHostEvent('language-change', language);
        postHostEvent('trigger-input', { query: triggerQuery });
        pushLog('plugin:ready', true, 'Handshake complete');
        return;
      }

      if (data.channel === 'xstarter:bridge:req') {
        const respond = (res: Omit<BridgeResponseMessage, 'channel' | 'id'>) => {
          iframeRef.current?.contentWindow?.postMessage(
            { channel: 'xstarter:bridge:res', id: data.id, ...res } satisfies BridgeResponseMessage,
            '*',
          );
        };

        if (!(data.method in METHOD_PERMISSION_MAP)) {
          const error = `Unsupported bridge method: ${data.method}`;
          pushLog(data.method, false, error);
          respond({ ok: false, error });
          return;
        }

        const neededPerm = METHOD_PERMISSION_MAP[data.method];
        if (strictPerms && neededPerm && !allowedPerms.has(neededPerm)) {
          const error = `Permission denied: manifest did not declare '${neededPerm}'`;
          pushLog(data.method, false, error);
          respond({ ok: false, error });
          return;
        }

        try {
          let result: unknown = null;
          switch (data.method) {
            case 'clipboard.readText':
              result = clipboardText;
              break;
            case 'clipboard.writeText':
              setClipboardText(String(data.params?.text ?? ''));
              break;
            case 'storage.get': {
              const raw = localStorage.getItem(storagePrefix + String(data.params?.key ?? ''));
              result = raw ? JSON.parse(raw) : null;
              break;
            }
            case 'storage.set':
              localStorage.setItem(
                storagePrefix + String(data.params?.key ?? ''),
                JSON.stringify(data.params?.value ?? null),
              );
              break;
            case 'storage.remove':
              localStorage.removeItem(storagePrefix + String(data.params?.key ?? ''));
              break;
            case 'shell.openUrl':
              window.open(String(data.params?.url ?? ''), '_blank', 'noopener');
              break;
            case 'ui.hideWindow':
              break;
            case 'plugin.getConfig': {
              const defaults: Record<string, unknown> = {};
              for (const field of manifest?.settingsSchema ?? []) {
                if (field.default !== undefined) defaults[field.key] = field.default;
              }
              result = defaults;
              break;
            }
            case 'platform.getInfo':
              result = { os: platformOs, arch: 'x86_64' };
              break;
            case 'network.getInfo':
              result = buildMockNetworkInfo(platformOs);
              break;
            case 'network.fetch': {
              const url = String(data.params?.url ?? '').trim();
              if (!/^https?:\/\//i.test(url)) {
                throw new Error('Only http:// and https:// URLs are allowed');
              }
              const method = String(data.params?.method ?? 'GET').toUpperCase();
              const headers = (data.params?.headers as Record<string, string> | undefined) ?? undefined;
              const body = typeof data.params?.body === 'string' ? data.params.body : undefined;
              const timeoutMs = Math.min(Math.max(Number(data.params?.timeoutMs ?? 10_000), 500), 30_000);
              const controller = new AbortController();
              const timer = setTimeout(() => controller.abort(), timeoutMs);
              try {
                const res = await fetch(url, { method, headers, body, signal: controller.signal });
                const resHeaders: Record<string, string> = {};
                res.headers.forEach((v, k) => {
                  resHeaders[k.toLowerCase()] = v;
                });
                const text = await res.text();
                result = {
                  status: res.status,
                  statusText: res.statusText,
                  ok: res.ok,
                  url: res.url || url,
                  headers: resHeaders,
                  body: text,
                } satisfies NetworkFetchResponse;
              } finally {
                clearTimeout(timer);
              }
              break;
            }
          }
          pushLog(data.method, true, JSON.stringify(data.params ?? {}));
          respond({ ok: true, result });
        } catch (err) {
          const error = err instanceof Error ? err.message : String(err);
          pushLog(data.method, false, error);
          respond({ ok: false, error });
        }
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [manifest, strictPerms, clipboardText, platformOs, theme, language, triggerQuery, storagePrefix, postHostEvent, pushLog]);

  const runWorkerTest = async () => {
    const start = performance.now();
    try {
      const code = await fetch(`${pluginUrl}/__xplugin_worker.js`).then((r) => {
        if (!r.ok) throw new Error(`No dev worker available (HTTP ${r.status})`);
        return r.text();
      });
      const blobUrl = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      const worker = new Worker(blobUrl, { type: 'module' });
      const reqId = `dev_${Date.now()}`;
      const items = await new Promise<InlineResultItem[]>((resolve) => {
        const timer = setTimeout(() => {
          worker.terminate();
          URL.revokeObjectURL(blobUrl);
          pushLog('worker.query', false, 'Timed out (>300ms host fuse)');
          resolve([]);
        }, 300);
        worker.addEventListener('message', (ev) => {
          if (ev.data?.id !== reqId) return;
          clearTimeout(timer);
          worker.terminate();
          URL.revokeObjectURL(blobUrl);
          resolve(Array.isArray(ev.data.items) ? ev.data.items : []);
        });
        worker.postMessage({ id: reqId, type: 'query', query: workerQuery });
      });
      const elapsed = Math.round(performance.now() - start);
      setWorkerElapsed(elapsed);
      setWorkerItems(items);
      pushLog('worker.query', true, `${items.length} item(s) in ${elapsed}ms`);
    } catch (err) {
      pushLog('worker.query', false, err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '1fr 340px',
        height: '100vh',
        margin: 0,
        fontFamily: 'system-ui, sans-serif',
        background: theme === 'dark' ? '#0f1117' : '#f3f4f6',
        color: theme === 'dark' ? '#f3f4f6' : '#111827',
      }}
    >
      <main style={{ display: 'flex', flexDirection: 'column', padding: 16, gap: 12 }}>
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <strong>xstarter Host Mock Playground</strong>
            <span style={{ marginLeft: 10, opacity: 0.7, fontSize: 12 }}>
              {manifest ? `${manifest.name} (${manifest.id} v${manifest.version})` : pluginSlug}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setReady(false);
              setFrameKey((k) => k + 1);
            }}
            style={{ padding: '4px 10px', cursor: 'pointer' }}
          >
            Reload Plugin
          </button>
        </header>

        {manifestErr && (
          <div style={{ padding: 10, borderRadius: 8, background: '#7f1d1d', color: '#fecaca', fontSize: 12 }}>
            Failed to load manifest.json from {pluginUrl}: {manifestErr}
          </div>
        )}

        <div
          style={{
            flex: 1,
            borderRadius: 12,
            overflow: 'hidden',
            border: '1px solid rgba(127,127,127,0.3)',
            boxShadow: '0 10px 30px rgba(0,0,0,0.2)',
            background: theme === 'dark' ? '#14151a' : '#ffffff',
          }}
        >
          <iframe
            key={frameKey}
            ref={iframeRef}
            title="Plugin Sandbox Preview"
            src={pluginUrl}
            sandbox="allow-scripts allow-forms allow-same-origin allow-downloads"
            style={{ width: '100%', height: '100%', border: 'none' }}
          />
        </div>
      </main>

      <aside
        style={{
          borderLeft: '1px solid rgba(127,127,127,0.25)',
          padding: 14,
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          fontSize: 12.5,
        }}
      >
        <section style={{ display: 'grid', gap: 6 }}>
          <strong>Host Environment</strong>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
              Theme: {theme}
            </button>
            <button type="button" onClick={() => setLanguage(language === 'zh-CN' ? 'en-US' : 'zh-CN')}>
              Lang: {language}
            </button>
            <select
              value={platformOs}
              onChange={(e) => {
                setPlatformOs(e.target.value as 'windows' | 'macos' | 'linux');
                setReady(false);
                setFrameKey((k) => k + 1);
              }}
            >
              <option value="windows">windows</option>
              <option value="macos">macos</option>
              <option value="linux">linux</option>
            </select>
          </div>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" checked={strictPerms} onChange={(e) => setStrictPerms(e.target.checked)} />
            Strict permission guard ({manifest?.permissions.join(', ') || 'none'})
          </label>
        </section>

        <section style={{ display: 'grid', gap: 6 }}>
          <strong>Trigger Input / Live Query</strong>
          <textarea
            rows={2}
            value={triggerQuery}
            onChange={(e) => setTriggerQuery(e.target.value)}
            style={{ width: '100%', fontFamily: 'monospace', fontSize: 12 }}
          />
          <button type="button" onClick={() => postHostEvent('trigger-input', { query: triggerQuery })}>
            Send trigger-input
          </button>
          <input
            type="text"
            placeholder="Live query-change..."
            value={liveQuery}
            onChange={(e) => setLiveQuery(e.target.value)}
          />
        </section>

        <section style={{ display: 'grid', gap: 6 }}>
          <strong>Mock Clipboard &amp; Storage</strong>
          <textarea
            rows={2}
            value={clipboardText}
            onChange={(e) => setClipboardText(e.target.value)}
            style={{ width: '100%', fontFamily: 'monospace', fontSize: 12 }}
          />
          <button
            type="button"
            onClick={() => {
              Object.keys(localStorage)
                .filter((k) => k.startsWith(storagePrefix))
                .forEach((k) => localStorage.removeItem(k));
              pushLog('storage.clear', true, 'Cleared mock storage');
            }}
          >
            Clear Plugin Storage
          </button>
        </section>

        {manifest?.entry?.worker && (
          <section style={{ display: 'grid', gap: 6 }}>
            <strong>Inline Worker Tester ({manifest.entry.worker})</strong>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                type="text"
                style={{ flex: 1 }}
                placeholder="Query worker..."
                value={workerQuery}
                onChange={(e) => setWorkerQuery(e.target.value)}
              />
              <button type="button" onClick={() => void runWorkerTest()}>
                Run
              </button>
            </div>
            {workerElapsed !== null && (
              <div style={{ opacity: 0.75 }}>
                Elapsed: {workerElapsed}ms · {workerItems.length} item(s)
              </div>
            )}
            {workerItems.map((it) => (
              <div key={it.id} style={{ padding: 6, border: '1px solid rgba(127,127,127,0.3)', borderRadius: 6 }}>
                <div><strong>{it.title}</strong></div>
                {it.subtitle && <div style={{ opacity: 0.7 }}>{it.subtitle}</div>}
              </div>
            ))}
          </section>
        )}

        <section style={{ display: 'grid', gap: 4 }}>
          <strong>Bridge RPC Log</strong>
          <div style={{ maxHeight: 220, overflowY: 'auto', fontFamily: 'monospace', fontSize: 11.5 }}>
            {logs.map((entry) => (
              <div
                key={entry.id}
                style={{
                  padding: '3px 0',
                  borderBottom: '1px dashed rgba(127,127,127,0.2)',
                  color: entry.ok ? 'inherit' : '#f87171',
                }}
              >
                [{entry.time}] {entry.method}: {entry.detail}
              </div>
            ))}
          </div>
        </section>
      </aside>
    </div>
  );
}
