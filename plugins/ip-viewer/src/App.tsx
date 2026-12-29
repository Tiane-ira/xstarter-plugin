import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { HostNetworkInfo } from '@xstarter/plugin-sdk';
import { usePluginHost } from '@xstarter-plugin/kit/react';
import { isImeComposing } from '@xstarter-plugin/kit/runtime';
import {
  fetchPublicIp,
  filterInterfaces,
  formatCidr,
  formatLocation,
  resolveInitialFilterQuery,
  type InterfaceFilterState,
  type PublicIpInfo,
} from './ipUtils';

type StatusKind = '' | 'ok' | 'error';

interface PluginConfig {
  autoFetchPublicIp?: boolean;
  hideWindowOnCopy?: boolean;
  showVirtualByDefault?: boolean;
  showIpv6ByDefault?: boolean;
}

interface PersistedFilterPrefs {
  showLoopback?: boolean;
  showVirtual?: boolean;
  showIpv6?: boolean;
  showLinkLocal?: boolean;
}

const FILTER_PREFS_KEY = 'filterPrefs';

function RefreshIcon({ spinning }: { spinning: boolean }) {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={spinning ? 'ip-spinning' : undefined}
    >
      <path d="M21 12a9 9 0 1 1-2.64-6.36" />
      <path d="M21 3v6h-6" />
    </svg>
  );
}

function CopyIcon({ copied }: { copied: boolean }) {
  if (copied) {
    return (
      <svg
        width="12"
        height="12"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M20 6 9 17l-5-5" />
      </svg>
    );
  }
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

export function App() {
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideWindowOnCopyRef = useRef(false);
  const publicReqSeqRef = useRef(0);
  const searchInputId = useId();

  const [netInfo, setNetInfo] = useState<HostNetworkInfo | null>(null);
  const [localLoading, setLocalLoading] = useState(true);
  const [localError, setLocalError] = useState<string | null>(null);

  const [publicIp, setPublicIp] = useState<PublicIpInfo | null>(null);
  const [publicLoading, setPublicLoading] = useState(false);
  const [publicError, setPublicError] = useState<string | null>(null);
  const [publicQueried, setPublicQueried] = useState(false);

  const [filters, setFilters] = useState<InterfaceFilterState>({
    query: '',
    showLoopback: false,
    showVirtual: true,
    showIpv6: true,
    showLinkLocal: false,
  });

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [status, setStatus] = useState<{ msg: string; kind: StatusKind }>({
    msg: '就绪',
    kind: '',
  });

  const { sdkRef, isZh, platform } = usePluginHost({
    titles: { zh: '本机 IP — xstarter Plugin', en: 'Local IP — xstarter Plugin' },
    onTriggerInput: ({ query }) => {
      const derived = resolveInitialFilterQuery(query ?? '');
      if (derived) {
        setFilters((prev) => ({ ...prev, query: derived }));
      }
    },
    onReady: (sdk) => {
      void loadLocalInfo();

      void Promise.all([
        sdk.plugin.getConfig<PluginConfig>().catch(() => ({}) as PluginConfig),
        sdk.storage.get<PersistedFilterPrefs>(FILTER_PREFS_KEY).catch(() => null),
      ]).then(([cfg, savedPrefs]) => {
        hideWindowOnCopyRef.current = Boolean(cfg?.hideWindowOnCopy);

        setFilters((prev) => ({
          ...prev,
          showVirtual:
            typeof savedPrefs?.showVirtual === 'boolean'
              ? savedPrefs.showVirtual
              : typeof cfg?.showVirtualByDefault === 'boolean'
                ? cfg.showVirtualByDefault
                : prev.showVirtual,
          showIpv6:
            typeof savedPrefs?.showIpv6 === 'boolean'
              ? savedPrefs.showIpv6
              : typeof cfg?.showIpv6ByDefault === 'boolean'
                ? cfg.showIpv6ByDefault
                : prev.showIpv6,
          showLoopback:
            typeof savedPrefs?.showLoopback === 'boolean'
              ? savedPrefs.showLoopback
              : prev.showLoopback,
          showLinkLocal:
            typeof savedPrefs?.showLinkLocal === 'boolean'
              ? savedPrefs.showLinkLocal
              : prev.showLinkLocal,
        }));

        const autoFetch = cfg?.autoFetchPublicIp !== false;
        if (autoFetch) {
          void loadPublicInfo();
        }
      });
    },
  });

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    };
  }, []);

  const notify = useCallback((msg: string, kind: StatusKind = '') => {
    setStatus({ msg, kind });
  }, []);

  const loadLocalInfo = useCallback(async () => {
    const sdk = sdkRef.current;
    if (!sdk) return;
    setLocalLoading(true);
    setLocalError(null);
    try {
      const info = await sdk.network.getInfo();
      setNetInfo(info);
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      setLocalError(detail);
    } finally {
      setLocalLoading(false);
    }
  }, []);

  const loadPublicInfo = useCallback(async () => {
    const sdk = sdkRef.current;
    if (!sdk) return;
    const seq = ++publicReqSeqRef.current;
    setPublicLoading(true);
    setPublicError(null);
    setPublicQueried(true);
    try {
      const res = await fetchPublicIp((url, opts) => sdk.network.fetch(url, opts));
      if (seq !== publicReqSeqRef.current) return;
      if (res.info) {
        setPublicIp(res.info);
        setPublicError(null);
      } else {
        setPublicIp(null);
        setPublicError(res.errors[0] || 'Unavailable');
      }
    } catch (err) {
      if (seq !== publicReqSeqRef.current) return;
      setPublicIp(null);
      setPublicError(err instanceof Error ? err.message : String(err));
    } finally {
      if (seq === publicReqSeqRef.current) {
        setPublicLoading(false);
      }
    }
  }, []);

  const handleRefreshAll = useCallback(
    async (includePublic = true) => {
      await Promise.all([
        loadLocalInfo(),
        includePublic ? loadPublicInfo() : Promise.resolve(),
      ]);
      notify(isZh ? '网络信息已刷新' : 'Network info refreshed', 'ok');
    },
    [isZh, loadLocalInfo, loadPublicInfo, notify],
  );

  const handleCopy = useCallback(
    async (key: string, value: string, label?: string) => {
      if (!value) return;
      try {
        await sdkRef.current?.clipboard.writeText(value);
        setCopiedKey(key);
        if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = setTimeout(() => setCopiedKey(null), 1600);
        notify(
          isZh
            ? `已复制${label ? ` ${label}` : ''}：${value}`
            : `Copied${label ? ` ${label}` : ''}: ${value}`,
          'ok',
        );
        if (hideWindowOnCopyRef.current) {
          void sdkRef.current?.ui.hideWindow().catch(() => {});
        }
      } catch (err) {
        notify(
          (isZh ? '复制失败: ' : 'Copy failed: ') +
            (err instanceof Error ? err.message : String(err)),
          'error',
        );
      }
    },
    [isZh, notify],
  );

  const toggleFilter = useCallback(
    (field: 'showLoopback' | 'showVirtual' | 'showIpv6' | 'showLinkLocal') => {
      setFilters((prev) => {
        const next = { ...prev, [field]: !prev[field] };
        const prefs: PersistedFilterPrefs = {
          showLoopback: next.showLoopback,
          showVirtual: next.showVirtual,
          showIpv6: next.showIpv6,
          showLinkLocal: next.showLinkLocal,
        };
        void sdkRef.current?.storage.set(FILTER_PREFS_KEY, prefs).catch(() => {});
        return next;
      });
    },
    [],
  );

  const primaryLanIp = netInfo?.primaryIpv4 ?? netInfo?.primaryIpv6 ?? null;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isImeComposing(event)) return;

      if (platform.isPrimaryModKey(event) && !event.altKey && !event.shiftKey) {
        if (event.key === 'k' || event.key === 'K') {
          event.preventDefault();
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
          return;
        }
        if (event.key === 'r' || event.key === 'R') {
          event.preventDefault();
          void handleRefreshAll(publicQueried || Boolean(publicIp));
          return;
        }
      }

      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      const inEditable =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target?.isContentEditable;

      if (inEditable) {
        if (event.key === 'Escape' && target === searchInputRef.current) {
          if (filters.query) {
            event.preventDefault();
            event.stopPropagation();
            setFilters((prev) => ({ ...prev, query: '' }));
          } else {
            searchInputRef.current?.blur();
          }
        }
        return;
      }

      if (event.key === '/') {
        event.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (event.key === 'r' || event.key === 'R') {
        event.preventDefault();
        void handleRefreshAll(publicQueried || Boolean(publicIp));
      } else if (
        event.key === 'Enter' &&
        primaryLanIp &&
        !(target instanceof HTMLButtonElement) &&
        !(target instanceof HTMLAnchorElement)
      ) {
        event.preventDefault();
        void handleCopy('primary-lan', primaryLanIp, isZh ? '主局域网 IP' : 'Primary LAN IP');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [filters.query, handleCopy, handleRefreshAll, isZh, platform, primaryLanIp, publicIp, publicQueried]);

  const filtered = useMemo(() => filterInterfaces(netInfo, filters), [netInfo, filters]);
  const publicLocation = useMemo(() => (publicIp ? formatLocation(publicIp) : ''), [publicIp]);
  const isRefreshing = localLoading || publicLoading;

  return (
    <div className="ip-app">
      <header className="ip-header">
        <div className="ip-title-group">
          <h1 className="ip-title">{isZh ? '本机 IP' : 'Local IP'}</h1>
          {netInfo?.hostname && (
            <span className="ip-hostname" title={netInfo.hostname}>
              {netInfo.hostname}
            </span>
          )}
        </div>
        <button
          type="button"
          className="ip-action-btn"
          onClick={() => void handleRefreshAll(true)}
          disabled={isRefreshing}
          aria-label={isZh ? '刷新局域网与公网 IP 信息' : 'Refresh local and public IP info'}
        >
          <RefreshIcon spinning={isRefreshing} />
          <span>{isZh ? '刷新' : 'Refresh'}</span>
        </button>
      </header>

      <main className="ip-main">
        {localError && (
          <div role="alert" className="ip-error-banner">
            {isZh
              ? `无法读取本机网卡信息：${localError}（请确认 xstarter 宿主版本 >= 0.0.3）`
              : `Failed to read local network interfaces: ${localError} (requires xstarter host >= 0.0.3)`}
          </div>
        )}

        {/* Hero Summary Cards */}
        <section className="ip-hero-grid" aria-label={isZh ? '核心 IP 概览' : 'IP Summary'}>
          {/* Primary Local LAN Card */}
          <div className="ip-hero-card primary-lan">
            <div className="ip-hero-top">
              <span className="ip-hero-label">
                {isZh ? '当前活跃局域网 IP' : 'Primary Local IP'}
              </span>
              {netInfo?.primaryIpv4 && <span className="ip-badge accent">IPv4</span>}
            </div>

            <div className="ip-hero-value-row">
              <span className={`ip-hero-ip ${!primaryLanIp ? 'muted' : ''}`}>
                {localLoading && !netInfo
                  ? isZh
                    ? '正在检测…'
                    : 'Detecting…'
                  : primaryLanIp ?? (isZh ? '未检测到活跃地址' : 'No active address')}
              </span>
              {primaryLanIp && (
                <button
                  type="button"
                  className={`ip-action-btn primary ${copiedKey === 'primary-lan' ? 'copied' : ''}`}
                  aria-label={
                    isZh
                      ? `复制主局域网 IP ${primaryLanIp}`
                      : `Copy primary local IP ${primaryLanIp}`
                  }
                  onClick={() =>
                    void handleCopy('primary-lan', primaryLanIp, isZh ? '主局域网 IP' : 'Local IP')
                  }
                >
                  <CopyIcon copied={copiedKey === 'primary-lan'} />
                  <span>
                    {copiedKey === 'primary-lan'
                      ? isZh
                        ? '已复制'
                        : 'Copied'
                      : isZh
                        ? '复制'
                        : 'Copy'}
                  </span>
                </button>
              )}
            </div>

            <div className="ip-hero-meta">
              {netInfo?.primaryIpv6 && netInfo.primaryIpv6 !== primaryLanIp ? (
                <button
                  type="button"
                  className="ip-secondary-chip"
                  aria-label={
                    isZh
                      ? `复制主 IPv6 地址 ${netInfo.primaryIpv6}`
                      : `Copy primary IPv6 ${netInfo.primaryIpv6}`
                  }
                  onClick={() =>
                    void handleCopy(
                      'primary-v6',
                      netInfo.primaryIpv6!,
                      isZh ? '主 IPv6' : 'Primary IPv6',
                    )
                  }
                >
                  <span className="ip-badge muted">IPv6</span>
                  <span>{netInfo.primaryIpv6}</span>
                </button>
              ) : (
                <span>
                  {netInfo
                    ? isZh
                      ? `共检测到 ${netInfo.interfaces.length} 个网卡`
                      : `${netInfo.interfaces.length} network interface(s) detected`
                    : isZh
                      ? '本地网卡实时检测'
                      : 'Live local interface detection'}
                </span>
              )}
            </div>
          </div>

          {/* Public Exit IP Card */}
          <div className="ip-hero-card">
            <div className="ip-hero-top">
              <span className="ip-hero-label">
                {isZh ? '公网出口 IP' : 'Public Exit IP'}
              </span>
              {publicIp && <span className="ip-badge ok">{publicIp.source}</span>}
            </div>

            <div className="ip-hero-value-row">
              {publicLoading ? (
                <span className="ip-hero-ip muted" role="progressbar" aria-busy="true">
                  {isZh ? '正在查询公网 IP…' : 'Querying public IP…'}
                </span>
              ) : publicIp ? (
                <>
                  <span className="ip-hero-ip">{publicIp.ip}</span>
                  <button
                    type="button"
                    className={`ip-action-btn ${copiedKey === 'public-ip' ? 'copied' : ''}`}
                    aria-label={
                      isZh
                        ? `复制公网 IP ${publicIp.ip}`
                        : `Copy public IP ${publicIp.ip}`
                    }
                    onClick={() =>
                      void handleCopy('public-ip', publicIp.ip, isZh ? '公网 IP' : 'Public IP')
                    }
                  >
                    <CopyIcon copied={copiedKey === 'public-ip'} />
                    <span>
                      {copiedKey === 'public-ip'
                        ? isZh
                          ? '已复制'
                          : 'Copied'
                        : isZh
                          ? '复制'
                          : 'Copy'}
                    </span>
                  </button>
                </>
              ) : (
                <>
                  <span className="ip-hero-ip muted">
                    {publicError
                      ? isZh
                        ? '公网查询失败'
                        : 'Lookup failed'
                      : isZh
                        ? '尚未查询'
                        : 'Not queried'}
                  </span>
                  <button
                    type="button"
                    className="ip-action-btn primary"
                    onClick={() => void loadPublicInfo()}
                  >
                    {publicError
                      ? isZh
                        ? '重试'
                        : 'Retry'
                      : isZh
                        ? '获取公网 IP'
                        : 'Fetch Public IP'}
                  </button>
                </>
              )}
            </div>

            <div className="ip-hero-meta">
              {publicIp ? (
                <>
                  {publicLocation && <span>{publicLocation}</span>}
                  {publicIp.isp && <span className="ip-badge muted">{publicIp.isp}</span>}
                  {publicIp.asn && <span className="ip-badge muted">{publicIp.asn}</span>}
                </>
              ) : publicError ? (
                <span title={publicError}>
                  {isZh ? '请检查网络连接或代理设置' : 'Check network or proxy settings'}
                </span>
              ) : (
                <span>
                  {isZh
                    ? '支持在插件设置中开关自动查询'
                    : 'Auto-fetch can be configured in plugin settings'}
                </span>
              )}
            </div>
          </div>
        </section>

        {/* Network Interfaces Section */}
        <section className="ip-section">
          <div className="ip-section-header">
            <h2 className="ip-section-title">
              <span>{isZh ? '全部网卡' : 'Network Interfaces'}</span>
              <span className="ip-badge muted">
                {filtered.items.length} / {filtered.totalInterfaces}
              </span>
            </h2>

            <div className="ip-pills" role="group" aria-label={isZh ? '网卡筛选' : 'Interface filters'}>
              <button
                type="button"
                className="ip-pill"
                aria-pressed={filters.showIpv6}
                onClick={() => toggleFilter('showIpv6')}
              >
                IPv6
              </button>
              <button
                type="button"
                className="ip-pill"
                aria-pressed={filters.showLinkLocal}
                onClick={() => toggleFilter('showLinkLocal')}
              >
                {isZh ? '链路本地 (fe80)' : 'Link-Local (fe80)'}
              </button>
              <button
                type="button"
                className="ip-pill"
                aria-pressed={filters.showVirtual}
                onClick={() => toggleFilter('showVirtual')}
              >
                {isZh ? '虚拟 / VPN' : 'Virtual / VPN'}
              </button>
              <button
                type="button"
                className="ip-pill"
                aria-pressed={filters.showLoopback}
                onClick={() => toggleFilter('showLoopback')}
              >
                {isZh ? '回环' : 'Loopback'}
              </button>
            </div>
          </div>

          <div className="ip-filter-bar">
            <div className="ip-search-wrap">
              <label htmlFor={searchInputId} className="visually-hidden">
                {isZh ? '搜索网卡名、IP 或 MAC 地址' : 'Filter by interface name, IP, or MAC'}
              </label>
              <input
                ref={searchInputRef}
                id={searchInputId}
                type="search"
                className="ip-search-input"
                value={filters.query}
                onChange={(e) => setFilters((prev) => ({ ...prev, query: e.target.value }))}
                placeholder={
                  isZh
                    ? '搜索网卡名称、IP、子网或 MAC…（按 / 聚焦）'
                    : 'Filter by interface, IP, subnet, or MAC… (press /)'
                }
              />
            </div>
          </div>

          {filtered.items.length === 0 ? (
            <div className="ip-empty">
              <span>
                {localLoading
                  ? isZh
                    ? '正在加载网卡列表…'
                    : 'Loading interfaces…'
                  : isZh
                    ? '没有匹配的网卡地址'
                    : 'No matching network interfaces'}
              </span>
              {(filtered.hiddenLoopbackCount > 0 || filtered.hiddenVirtualCount > 0) && (
                <button
                  type="button"
                  className="ip-action-btn"
                  onClick={() =>
                    setFilters((prev) => ({
                      ...prev,
                      showLoopback: true,
                      showVirtual: true,
                      showIpv6: true,
                      showLinkLocal: true,
                    }))
                  }
                >
                  {isZh ? '显示全部网卡与地址' : 'Show all interfaces & addresses'}
                </button>
              )}
            </div>
          ) : (
            <ul role="list" className="ip-iface-list">
              {filtered.items.map((iface) => {
                const macKey = `mac:${iface.name}`;
                return (
                  <li
                    key={iface.name}
                    className={`ip-iface-card ${iface.isPrimary ? 'is-primary' : ''}`}
                  >
                    <div className="ip-iface-head">
                      <div className="ip-iface-title">
                        <span>{iface.name}</span>
                        {iface.isPrimary && (
                          <span className="ip-badge accent">
                            {isZh ? '主网卡' : 'Primary'}
                          </span>
                        )}
                        {iface.isVirtual && (
                          <span className="ip-badge warn">
                            {isZh ? '虚拟' : 'Virtual'}
                          </span>
                        )}
                        {iface.isLoopback && (
                          <span className="ip-badge muted">
                            {isZh ? '回环' : 'Loopback'}
                          </span>
                        )}
                      </div>

                      {iface.mac && (
                        <button
                          type="button"
                          className={`ip-mac-btn ${copiedKey === macKey ? 'copied' : ''}`}
                          aria-label={
                            isZh
                              ? `复制 ${iface.name} 的 MAC 地址 ${iface.mac}`
                              : `Copy MAC address ${iface.mac} for ${iface.name}`
                          }
                          onClick={() =>
                            void handleCopy(macKey, iface.mac!, `${iface.name} MAC`)
                          }
                        >
                          <CopyIcon copied={copiedKey === macKey} />
                          <span>{iface.mac}</span>
                        </button>
                      )}
                    </div>

                    <div className="ip-addr-rows">
                      {iface.visibleIpv4.map((addr) => {
                        const key = `v4:${iface.name}:${addr.address}`;
                        return (
                          <div key={key} className="ip-addr-row">
                            <div className="ip-addr-main">
                              <span className="ip-proto-tag v4">IPv4</span>
                              <span className="ip-addr-value">{addr.address}</span>
                              {addr.prefixLength !== null && (
                                <span className="ip-addr-sub">
                                  /{addr.prefixLength}
                                  {addr.netmask ? ` (${addr.netmask})` : ''}
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              className={`ip-action-btn ${copiedKey === key ? 'copied' : ''}`}
                              aria-label={
                                isZh
                                  ? `复制 ${iface.name} IPv4 地址 ${addr.address}`
                                  : `Copy IPv4 ${addr.address} from ${iface.name}`
                              }
                              onClick={() =>
                                void handleCopy(
                                  key,
                                  addr.address,
                                  `${iface.name} (${formatCidr(addr.address, addr.prefixLength)})`,
                                )
                              }
                            >
                              <CopyIcon copied={copiedKey === key} />
                              <span>
                                {copiedKey === key
                                  ? isZh
                                    ? '已复制'
                                    : 'Copied'
                                  : isZh
                                    ? '复制'
                                    : 'Copy'}
                              </span>
                            </button>
                          </div>
                        );
                      })}

                      {iface.visibleIpv6.map((addr) => {
                        const key = `v6:${iface.name}:${addr.address}`;
                        return (
                          <div key={key} className="ip-addr-row">
                            <div className="ip-addr-main">
                              <span className="ip-proto-tag">IPv6</span>
                              <span className="ip-addr-value">{addr.address}</span>
                              {addr.prefixLength !== null && (
                                <span className="ip-addr-sub">/{addr.prefixLength}</span>
                              )}
                              {addr.isLinkLocal && (
                                <span className="ip-badge muted">
                                  {isZh ? '链路本地' : 'Link-Local'}
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              className={`ip-action-btn ${copiedKey === key ? 'copied' : ''}`}
                              aria-label={
                                isZh
                                  ? `复制 ${iface.name} IPv6 地址 ${addr.address}`
                                  : `Copy IPv6 ${addr.address} from ${iface.name}`
                              }
                              onClick={() =>
                                void handleCopy(key, addr.address, `${iface.name} IPv6`)
                              }
                            >
                              <CopyIcon copied={copiedKey === key} />
                              <span>
                                {copiedKey === key
                                  ? isZh
                                    ? '已复制'
                                    : 'Copied'
                                  : isZh
                                    ? '复制'
                                    : 'Copy'}
                              </span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </main>

      <footer className="ip-footer">
        <div className={`xs-status ${status.kind}`}>
          <span role="status" aria-live="polite">
            {status.msg}
          </span>
          <span className="ip-kbd-hints">
            <span>
              <kbd>Enter</kbd> {isZh ? '复制主 IP' : 'Copy Primary'}
            </span>
            <span>
              <kbd>R</kbd> {isZh ? '刷新' : 'Refresh'}
            </span>
            <span>
              <kbd>/</kbd> {isZh ? '搜索' : 'Filter'}
            </span>
          </span>
        </div>
      </footer>
    </div>
  );
}
