import { describe, expect, it, vi } from 'vitest';
import type { HostNetworkInfo, NetworkFetchResponse } from '@xstarter/plugin-sdk';
import {
  fetchPublicIp,
  filterInterfaces,
  formatCidr,
  formatLocation,
  isLikelyIpAddress,
  resolveInitialFilterQuery,
  type InterfaceFilterState,
  type NetworkFetcher,
} from './ipUtils';

const SAMPLE_NET_INFO: HostNetworkInfo = {
  hostname: 'workstation',
  primaryIpv4: '192.168.1.25',
  primaryIpv6: '240e:3b7::25',
  interfaces: [
    {
      name: 'Wi-Fi',
      mac: 'AA:BB:CC:DD:EE:FF',
      isLoopback: false,
      isVirtual: false,
      ipv4: [{ address: '192.168.1.25', netmask: '255.255.255.0', prefixLength: 24 }],
      ipv6: [
        { address: '240e:3b7::25', netmask: 'ffff:ffff:ffff:ffff::', prefixLength: 64, isLinkLocal: false },
        { address: 'fe80::1', netmask: 'ffff:ffff:ffff:ffff::', prefixLength: 64, isLinkLocal: true },
      ],
    },
    {
      name: 'vEthernet (WSL)',
      mac: '00:15:5D:00:00:01',
      isLoopback: false,
      isVirtual: true,
      ipv4: [{ address: '172.24.0.1', netmask: '255.255.240.0', prefixLength: 20 }],
      ipv6: [{ address: 'fe80::2', netmask: null, prefixLength: 64, isLinkLocal: true }],
    },
    {
      name: 'Loopback',
      mac: null,
      isLoopback: true,
      isVirtual: false,
      ipv4: [{ address: '127.0.0.1', netmask: '255.0.0.0', prefixLength: 8 }],
      ipv6: [{ address: '::1', netmask: null, prefixLength: 128, isLinkLocal: false }],
    },
  ],
};

const DEFAULT_FILTERS: InterfaceFilterState = {
  query: '',
  showLoopback: false,
  showVirtual: true,
  showIpv6: true,
  showLinkLocal: false,
};

describe('ipUtils', () => {
  it('validates IPv4 and IPv6 strings', () => {
    expect(isLikelyIpAddress('192.168.1.1')).toBe(true);
    expect(isLikelyIpAddress('240e:3b7::1')).toBe(true);
    expect(isLikelyIpAddress('999.1.1.1')).toBe(false);
    expect(isLikelyIpAddress('<html>error</html>')).toBe(false);
  });

  it('hides loopback and link-local IPv6 by default and supports toggling', () => {
    const res = filterInterfaces(SAMPLE_NET_INFO, DEFAULT_FILTERS);
    expect(res.items.map((i) => i.name)).toEqual(['Wi-Fi', 'vEthernet (WSL)']);
    expect(res.hiddenLoopbackCount).toBe(1);
    expect(res.items[0]!.isPrimary).toBe(true);
    expect(res.items[0]!.visibleIpv6.map((a) => a.address)).toEqual(['240e:3b7::25']);
    expect(res.items[1]!.visibleIpv6).toEqual([]);

    const withAll = filterInterfaces(SAMPLE_NET_INFO, {
      ...DEFAULT_FILTERS,
      showLoopback: true,
      showLinkLocal: true,
    });
    expect(withAll.items).toHaveLength(3);
    expect(withAll.items[0]!.visibleIpv6).toHaveLength(2);

    const noVirtual = filterInterfaces(SAMPLE_NET_INFO, {
      ...DEFAULT_FILTERS,
      showVirtual: false,
    });
    expect(noVirtual.items.map((i) => i.name)).toEqual(['Wi-Fi']);
    expect(noVirtual.hiddenVirtualCount).toBe(1);
  });

  it('filters by interface name, IP, CIDR, and MAC', () => {
    const byIp = filterInterfaces(SAMPLE_NET_INFO, { ...DEFAULT_FILTERS, query: '172.24' });
    expect(byIp.items.map((i) => i.name)).toEqual(['vEthernet (WSL)']);

    const byMac = filterInterfaces(SAMPLE_NET_INFO, { ...DEFAULT_FILTERS, query: 'aa:bb:cc' });
    expect(byMac.items.map((i) => i.name)).toEqual(['Wi-Fi']);
  });

  it('falls back across public IP providers until one succeeds', async () => {
    const fetcher = vi.fn<NetworkFetcher>(async (url: string): Promise<NetworkFetchResponse> => {
      if (url.includes('ip.sb')) {
        throw new Error('timeout');
      }
      if (url.includes('ipwho.is')) {
        return {
          status: 503,
          statusText: 'Service Unavailable',
          ok: false,
          url,
          headers: {},
          body: '',
        };
      }
      if (url.includes('ip-api.com')) {
        return {
          status: 200,
          statusText: 'OK',
          ok: true,
          url,
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            status: 'success',
            query: '203.0.113.42',
            country: 'China',
            regionName: 'Shanghai',
            city: 'Shanghai',
            isp: 'China Telecom',
            as: 'AS4134 CHINANET-BACKBONE',
          }),
        };
      }
      throw new Error('unexpected call');
    });

    const result = await fetchPublicIp(fetcher);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(result.info).toEqual({
      ip: '203.0.113.42',
      version: 'IPv4',
      country: 'China',
      region: 'Shanghai',
      city: 'Shanghai',
      isp: 'China Telecom',
      asn: 'AS4134',
      source: 'ip-api.com',
    });
    expect(formatLocation(result.info!)).toBe('China · Shanghai');
  });

  it('strips leading trigger keywords when deriving initial filter query', () => {
    expect(resolveInitialFilterQuery('ip')).toBe('');
    expect(resolveInitialFilterQuery('本机ip')).toBe('');
    expect(resolveInitialFilterQuery('ip wifi')).toBe('wifi');
    expect(resolveInitialFilterQuery('本机ip 192.168')).toBe('192.168');
    expect(resolveInitialFilterQuery('docker')).toBe('docker');
  });

  it('formats CIDR notation cleanly', () => {
    expect(formatCidr('192.168.1.10', 24)).toBe('192.168.1.10/24');
    expect(formatCidr('192.168.1.10', null)).toBe('192.168.1.10');
  });
});
