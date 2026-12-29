import type {
  HostNetworkInfo,
  NetworkFetchOptions,
  NetworkFetchResponse,
  NetworkInterfaceInfo,
  NetworkIpv4Address,
  NetworkIpv6Address,
} from '@xstarter/plugin-sdk';

export interface PublicIpInfo {
  ip: string;
  version: 'IPv4' | 'IPv6';
  country?: string;
  region?: string;
  city?: string;
  isp?: string;
  asn?: string;
  source: string;
}

export interface PublicIpFetchResult {
  info: PublicIpInfo | null;
  errors: string[];
}

export type NetworkFetcher = (
  url: string,
  options?: NetworkFetchOptions,
) => Promise<NetworkFetchResponse>;

export interface InterfaceFilterState {
  query: string;
  showLoopback: boolean;
  showVirtual: boolean;
  showIpv6: boolean;
  showLinkLocal: boolean;
}

export interface FilteredInterface extends NetworkInterfaceInfo {
  isPrimary: boolean;
  visibleIpv4: NetworkIpv4Address[];
  visibleIpv6: NetworkIpv6Address[];
}

export interface FilterSummary {
  items: FilteredInterface[];
  totalInterfaces: number;
  hiddenLoopbackCount: number;
  hiddenVirtualCount: number;
}

const TRIGGER_KEYWORDS = [
  '本机ip',
  '公网ip',
  '局域网',
  '网卡',
  'localip',
  'myip',
  'net',
  'ip',
];

export function isLikelyIpAddress(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 45) return false;
  if (trimmed.includes(':')) {
    return /^[0-9a-fA-F:]+$/.test(trimmed) && trimmed.includes(':');
  }
  const parts = trimmed.split('.');
  if (parts.length !== 4) return false;
  return parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
}

export function detectIpVersion(ip: string): 'IPv4' | 'IPv6' {
  return ip.includes(':') ? 'IPv6' : 'IPv4';
}

function cleanString(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

interface PublicIpProvider {
  name: string;
  url: string;
  parse: (body: string) => PublicIpInfo | null;
}

export const PUBLIC_IP_PROVIDERS: readonly PublicIpProvider[] = [
  {
    name: 'ip.sb',
    url: 'https://api.ip.sb/geoip',
    parse(body) {
      const data = JSON.parse(body) as Record<string, unknown>;
      const ip = cleanString(data.ip);
      if (!ip || !isLikelyIpAddress(ip)) return null;
      const asnNum =
        typeof data.asn === 'number' || typeof data.asn === 'string'
          ? `AS${String(data.asn).replace(/^AS/i, '')}`
          : undefined;
      return {
        ip,
        version: detectIpVersion(ip),
        country: cleanString(data.country),
        region: cleanString(data.region),
        city: cleanString(data.city),
        isp: cleanString(data.isp) ?? cleanString(data.organization) ?? cleanString(data.asn_organization),
        asn: asnNum,
        source: 'ip.sb',
      };
    },
  },
  {
    name: 'ipwho.is',
    url: 'https://ipwho.is/',
    parse(body) {
      const data = JSON.parse(body) as Record<string, unknown>;
      if (data.success === false) return null;
      const ip = cleanString(data.ip);
      if (!ip || !isLikelyIpAddress(ip)) return null;
      const conn = (data.connection && typeof data.connection === 'object'
        ? data.connection
        : null) as Record<string, unknown> | null;
      const asnVal = conn?.asn;
      const asn =
        typeof asnVal === 'number' || typeof asnVal === 'string'
          ? `AS${String(asnVal).replace(/^AS/i, '')}`
          : undefined;
      return {
        ip,
        version: detectIpVersion(ip),
        country: cleanString(data.country),
        region: cleanString(data.region),
        city: cleanString(data.city),
        isp: cleanString(conn?.isp) ?? cleanString(conn?.org),
        asn,
        source: 'ipwho.is',
      };
    },
  },
  {
    name: 'ip-api.com',
    url: 'http://ip-api.com/json/?fields=status,query,country,regionName,city,isp,org,as',
    parse(body) {
      const data = JSON.parse(body) as Record<string, unknown>;
      if (data.status && data.status !== 'success') return null;
      const ip = cleanString(data.query);
      if (!ip || !isLikelyIpAddress(ip)) return null;
      const rawAs = cleanString(data.as);
      const asn = rawAs ? rawAs.split(/\s+/)[0] : undefined;
      return {
        ip,
        version: detectIpVersion(ip),
        country: cleanString(data.country),
        region: cleanString(data.regionName),
        city: cleanString(data.city),
        isp: cleanString(data.isp) ?? cleanString(data.org),
        asn,
        source: 'ip-api.com',
      };
    },
  },
  {
    name: 'ipify',
    url: 'https://api64.ipify.org?format=json',
    parse(body) {
      const data = JSON.parse(body) as Record<string, unknown>;
      const ip = cleanString(data.ip);
      if (!ip || !isLikelyIpAddress(ip)) return null;
      return {
        ip,
        version: detectIpVersion(ip),
        source: 'ipify',
      };
    },
  },
];

export async function fetchPublicIp(
  fetcher: NetworkFetcher,
  timeoutMs = 5_000,
): Promise<PublicIpFetchResult> {
  const errors: string[] = [];

  for (const provider of PUBLIC_IP_PROVIDERS) {
    try {
      const res = await fetcher(provider.url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        timeoutMs,
      });
      if (!res.ok) {
        errors.push(`${provider.name}: HTTP ${res.status}`);
        continue;
      }
      const parsed = provider.parse(res.body);
      if (parsed) {
        return { info: parsed, errors };
      }
      errors.push(`${provider.name}: invalid payload`);
    } catch (err) {
      errors.push(`${provider.name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return { info: null, errors };
}

export function formatCidr(address: string, prefixLength: number | null | undefined): string {
  return typeof prefixLength === 'number' ? `${address}/${prefixLength}` : address;
}

export function formatLocation(info: PublicIpInfo): string {
  const parts: string[] = [];
  for (const part of [info.country, info.region, info.city]) {
    if (part && !parts.includes(part)) {
      parts.push(part);
    }
  }
  return parts.join(' · ');
}

export function isPrimaryInterface(
  iface: NetworkInterfaceInfo,
  primaryIpv4: string | null,
  primaryIpv6: string | null,
): boolean {
  if (primaryIpv4 && iface.ipv4.some((a) => a.address === primaryIpv4)) {
    return true;
  }
  if (!primaryIpv4 && primaryIpv6 && iface.ipv6.some((a) => a.address === primaryIpv6)) {
    return true;
  }
  return false;
}

export function filterInterfaces(
  info: HostNetworkInfo | null,
  filters: InterfaceFilterState,
): FilterSummary {
  if (!info) {
    return {
      items: [],
      totalInterfaces: 0,
      hiddenLoopbackCount: 0,
      hiddenVirtualCount: 0,
    };
  }

  const query = filters.query.trim().toLowerCase();
  let hiddenLoopbackCount = 0;
  let hiddenVirtualCount = 0;
  const items: FilteredInterface[] = [];

  for (const iface of info.interfaces) {
    if (iface.isLoopback && !filters.showLoopback) {
      hiddenLoopbackCount++;
      continue;
    }
    if (iface.isVirtual && !filters.showVirtual) {
      hiddenVirtualCount++;
      continue;
    }

    const ipv6Candidates = filters.showIpv6
      ? iface.ipv6.filter((addr) => filters.showLinkLocal || !addr.isLinkLocal)
      : [];

    const nameOrMacMatched =
      !query ||
      iface.name.toLowerCase().includes(query) ||
      (iface.mac?.toLowerCase().includes(query) ?? false);

    const visibleIpv4 = query && !nameOrMacMatched
      ? iface.ipv4.filter(
          (a) =>
            a.address.toLowerCase().includes(query) ||
            formatCidr(a.address, a.prefixLength).toLowerCase().includes(query) ||
            (a.netmask?.toLowerCase().includes(query) ?? false),
        )
      : iface.ipv4;

    const visibleIpv6 = query && !nameOrMacMatched
      ? ipv6Candidates.filter(
          (a) =>
            a.address.toLowerCase().includes(query) ||
            formatCidr(a.address, a.prefixLength).toLowerCase().includes(query),
        )
      : ipv6Candidates;

    if (query) {
      if (!nameOrMacMatched && visibleIpv4.length === 0 && visibleIpv6.length === 0) {
        continue;
      }
    } else if (visibleIpv4.length === 0 && visibleIpv6.length === 0) {
      continue;
    }

    items.push({
      ...iface,
      isPrimary: isPrimaryInterface(iface, info.primaryIpv4, info.primaryIpv6),
      visibleIpv4,
      visibleIpv6,
    });
  }

  return {
    items,
    totalInterfaces: info.interfaces.length,
    hiddenLoopbackCount,
    hiddenVirtualCount,
  };
}

export function resolveInitialFilterQuery(triggerQuery: string): string {
  const trimmed = triggerQuery.trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();

  for (const kw of TRIGGER_KEYWORDS) {
    if (lower === kw) return '';
    if (lower.startsWith(`${kw} `)) {
      return trimmed.slice(kw.length).trim();
    }
  }
  return trimmed;
}
