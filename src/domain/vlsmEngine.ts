import type {
  DepartmentEntity,
  VlsmAllocationEntity,
  VlsmConfigEntity,
} from './models';

export interface ParsedCidr {
  rawIpUnsigned: number;
  networkUnsigned: number;
  prefix: number;
  wasNormalized: boolean;
  normalizedCidr: string;
  networkAddress: string;
  totalAddresses: number;
}

export type ParseCidrResult =
  | { ok: true; value: ParsedCidr }
  | { ok: false; error: string };

export type AllocationKind = VlsmAllocationEntity['kind'];

export interface VlsmRequest {
  departmentId: string | null;
  label: string;
  kind: AllocationKind;
  neededHosts: number;
  dataVlanId: number | null;
  voiceVlanId: number | null;
}

export interface ComputedSubnetAllocation {
  order: number;
  departmentId: string | null;
  label: string;
  kind: AllocationKind;
  neededHosts: number;
  allocatedHosts: number;
  blockSize: number;
  cidrPrefix: number;
  subnetMask: string;
  wildcardMask: string;
  binarySubnetMask: string;
  networkAddress: string;
  networkUnsigned: number;
  gatewayIp: string;
  firstUsableIp: string;
  lastUsableIp: string;
  broadcastAddress: string;
  broadcastUnsigned: number;
  dataVlanId: number | null;
  voiceVlanId: number | null;
  utilizationPct: number;
}

export type VlsmCalculationResult =
  | {
      status: 'invalid_input';
      inputCidr: string;
      message: string;
    }
  | {
      status: 'empty';
      baseCidr: string;
      wasNormalized: boolean;
      availableAddresses: number;
      message: string;
    }
  | {
      status: 'overflow';
      baseCidr: string;
      wasNormalized: boolean;
      availableAddresses: number;
      requiredAddresses: number;
      recommendedPrefix: number;
      recommendedBaseCidr: string;
      requestCount: number;
    }
  | {
      status: 'success';
      baseCidr: string;
      wasNormalized: boolean;
      allocations: ComputedSubnetAllocation[];
      usedAddresses: number;
      totalAddresses: number;
      remainingAddresses: number;
    };

export function unsignedToIpv4(value: number): string {
  const u = value >>> 0;
  return `${(u >>> 24) & 0xff}.${(u >>> 16) & 0xff}.${(u >>> 8) & 0xff}.${u & 0xff}`;
}

export function unsignedToBinaryIpv4(value: number): string {
  const u = value >>> 0;
  const octets = [
    (u >>> 24) & 0xff,
    (u >>> 16) & 0xff,
    (u >>> 8) & 0xff,
    u & 0xff,
  ];
  return octets.map((octet) => octet.toString(2).padStart(8, '0')).join('.');
}

export function prefixToMaskUnsigned(prefix: number): number {
  if (prefix <= 0) return 0;
  if (prefix >= 32) return 0xffffffff >>> 0;
  return (0xffffffff << (32 - prefix)) >>> 0;
}

export function parseCidr(input: string): ParseCidrResult {
  const trimmed = input.trim();
  const parts = trimmed.split('/');
  if (parts.length !== 2) {
    return { ok: false, error: 'Use IPv4 CIDR format A.B.C.D/P (e.g., 192.168.10.0/24).' };
  }

  const prefixText = parts[1].trim();
  if (!/^\d+$/.test(prefixText)) {
    return { ok: false, error: 'Prefix length must be a whole number between /8 and /30.' };
  }
  const prefix = Number(prefixText);
  if (prefix < 8 || prefix > 30) {
    return { ok: false, error: 'Prefix length must be between /8 and /30.' };
  }

  const octets = parts[0].trim().split('.');
  if (octets.length !== 4) {
    return { ok: false, error: 'IPv4 address must contain exactly 4 octets.' };
  }

  let rawIp = 0;
  for (const octetStr of octets) {
    if (!/^\d+$/.test(octetStr)) {
      return { ok: false, error: 'Each IPv4 octet must be a number from 0 to 255.' };
    }
    const octet = Number(octetStr);
    if (octet < 0 || octet > 255) {
      return { ok: false, error: 'Each IPv4 octet must be between 0 and 255.' };
    }
    rawIp = ((rawIp << 8) | octet) >>> 0;
  }

  const mask = prefixToMaskUnsigned(prefix);
  const networkUnsigned = (rawIp & mask) >>> 0;
  const networkAddress = unsignedToIpv4(networkUnsigned);
  const totalAddresses = 2 ** (32 - prefix);

  return {
    ok: true,
    value: {
      rawIpUnsigned: rawIp,
      networkUnsigned,
      prefix,
      wasNormalized: rawIp !== networkUnsigned,
      normalizedCidr: `${networkAddress}/${prefix}`,
      networkAddress,
      totalAddresses,
    },
  };
}

export function minHostBitsForNeededHosts(neededHosts: number): number {
  let hostBits = 2;
  while (2 ** hostBits - 2 < neededHosts && hostBits < 30) {
    hostBits += 1;
  }
  return hostBits;
}

export function minPrefixForTotalAddresses(totalAddresses: number): number {
  let bits = 2;
  while (2 ** bits < totalAddresses && bits < 24) {
    bits += 1;
  }
  return Math.max(8, Math.min(30, 32 - bits));
}

/**
 * Pure 32-bit unsigned bitwise VLSM allocation engine.
 * - Filters out 0-user departments (uses projectedUsers, falling back to currentPcs if projectedUsers is 0)
 * - Applies optional growth buffer
 * - Assigns sequential Data VLANs (10, 20, 30...) and Voice VLAN (shared 100 or per-department)
 * - Adds Management VLAN and WAN P2P /30 links when configured
 * - Sorts strictly descending by neededHosts with deterministic tie-breaking by label
 * - Allocates sequential power-of-2 aligned non-overlapping subnets using >>> 0 unsigned arithmetic
 */
export function calculateVlsm(
  baseCidr: string,
  departments: DepartmentEntity[],
  config: VlsmConfigEntity,
): VlsmCalculationResult {
  const parsed = parseCidr(baseCidr);
  if (!parsed.ok) {
    return {
      status: 'invalid_input',
      inputCidr: baseCidr,
      message: parsed.error,
    };
  }

  const { networkUnsigned: baseStart, totalAddresses: baseSize, normalizedCidr, wasNormalized } =
    parsed.value;
  const baseEnd = baseStart + baseSize - 1;

  // Filter out 0-user rows (projectedUsers > 0, else currentPcs > 0)
  const activeDepartments = departments
    .map((dept) => {
      const effectiveUsers = dept.projectedUsers > 0 ? dept.projectedUsers : dept.currentPcs;
      return { dept, effectiveUsers };
    })
    .filter(({ effectiveUsers }) => effectiveUsers > 0);

  if (activeDepartments.length === 0) {
    return {
      status: 'empty',
      baseCidr: normalizedCidr,
      wasNormalized,
      availableAddresses: baseSize,
      message: 'Add at least one department with active users in Tab 1 to calculate VLSM subnets.',
    };
  }

  const safeGrowthBuffer = Number.isFinite(config.growthBufferPercent)
    ? Math.max(0, Math.min(200, config.growthBufferPercent))
    : 0;
  const vlanStart = Math.max(2, Math.floor(config.vlanStartId || 10));
  const vlanStep = Math.max(1, Math.floor(config.vlanStep || 10));

  const requests: VlsmRequest[] = [];
  let nextVlan = vlanStart;
  let totalSharedVoipHosts = 0;

  for (const { dept, effectiveUsers } of activeDepartments) {
    const needed = Math.max(1, Math.ceil(effectiveUsers * (1 + safeGrowthBuffer / 100)));
    const dataVlan = nextVlan;
    nextVlan += vlanStep;

    const voiceVlan: number | null = dept.voipRequired
      ? config.voiceVlanMode === 'per_department'
        ? dataVlan + (config.voiceVlanOffset || 100)
        : config.sharedVoiceVlanId || 100
      : null;

    requests.push({
      departmentId: dept.id,
      label: dept.name,
      kind: 'DATA',
      neededHosts: needed,
      dataVlanId: dataVlan,
      voiceVlanId: voiceVlan,
    });

    if (dept.voipRequired) {
      if (config.voiceVlanMode === 'per_department') {
        requests.push({
          departmentId: dept.id,
          label: `${dept.name} (Voice)`,
          kind: 'VOICE',
          neededHosts: needed,
          dataVlanId: voiceVlan,
          voiceVlanId: voiceVlan,
        });
      } else {
        totalSharedVoipHosts += needed;
      }
    }
  }

  if (config.voiceVlanMode === 'shared_single' && totalSharedVoipHosts > 0) {
    const sharedVoiceVlan = config.sharedVoiceVlanId || 100;
    requests.push({
      departmentId: null,
      label: 'Campus Voice (Shared)',
      kind: 'VOICE',
      neededHosts: totalSharedVoipHosts,
      dataVlanId: sharedVoiceVlan,
      voiceVlanId: sharedVoiceVlan,
    });
  }

  if (config.includeMgmtSubnet) {
    requests.push({
      departmentId: null,
      label: 'Network Management',
      kind: 'MANAGEMENT',
      neededHosts: Math.max(2, Math.floor(config.mgmtHostsNeeded || 14)),
      dataVlanId: config.managementVlanId || 999,
      voiceVlanId: null,
    });
  }

  const wanCount = Math.max(0, Math.min(8, Math.floor(config.wanP2pLinksCount || 0)));
  for (let i = 1; i <= wanCount; i += 1) {
    requests.push({
      departmentId: null,
      label: `WAN Link #${i} (P2P)`,
      kind: 'WAN_P2P',
      neededHosts: 2,
      dataVlanId: null,
      voiceVlanId: null,
    });
  }

  // Strict descending sort by neededHosts with deterministic tie-breaker by label
  const sorted = [...requests].sort((a, b) => {
    if (b.neededHosts !== a.neededHosts) {
      return b.neededHosts - a.neededHosts;
    }
    return a.label.localeCompare(b.label);
  });

  // Pre-compute total required block addresses across ALL sorted requests
  const sizedRequests = sorted.map((req) => {
    const hostBits = minHostBitsForNeededHosts(req.neededHosts);
    const blockSize = 2 ** hostBits;
    return { req, hostBits, blockSize };
  });

  const totalRequiredAddresses = sizedRequests.reduce((sum, item) => sum + item.blockSize, 0);

  if (totalRequiredAddresses > baseSize) {
    const recommendedPrefix = minPrefixForTotalAddresses(totalRequiredAddresses);
    const recMask = prefixToMaskUnsigned(recommendedPrefix);
    const recNetwork = (baseStart & recMask) >>> 0;
    return {
      status: 'overflow',
      baseCidr: normalizedCidr,
      wasNormalized,
      availableAddresses: baseSize,
      requiredAddresses: totalRequiredAddresses,
      recommendedPrefix,
      recommendedBaseCidr: `${unsignedToIpv4(recNetwork)}/${recommendedPrefix}`,
      requestCount: sizedRequests.length,
    };
  }

  let cursor = baseStart;
  const allocations: ComputedSubnetAllocation[] = [];

  for (let index = 0; index < sizedRequests.length; index += 1) {
    const { req, hostBits, blockSize } = sizedRequests[index];
    const prefix = 32 - hostBits;

    // Power-of-two boundary alignment guarantee
    if (cursor % blockSize !== 0) {
      cursor = (Math.floor(cursor / blockSize) + 1) * blockSize;
    }

    const netAddr = cursor >>> 0;
    const bcastAddr = (cursor + blockSize - 1) >>> 0;

    if (cursor + blockSize - 1 > baseEnd) {
      const recommendedPrefix = minPrefixForTotalAddresses(totalRequiredAddresses);
      const recMask = prefixToMaskUnsigned(recommendedPrefix);
      const recNetwork = (baseStart & recMask) >>> 0;
      return {
        status: 'overflow',
        baseCidr: normalizedCidr,
        wasNormalized,
        availableAddresses: baseSize,
        requiredAddresses: totalRequiredAddresses,
        recommendedPrefix,
        recommendedBaseCidr: `${unsignedToIpv4(recNetwork)}/${recommendedPrefix}`,
        requestCount: sizedRequests.length,
      };
    }

    const maskUnsigned = prefixToMaskUnsigned(prefix);
    const wildcardUnsigned = (~maskUnsigned) >>> 0;
    const allocatedHosts = blockSize - 2;
    const firstUsable = (netAddr + 1) >>> 0;
    const lastUsable = (bcastAddr - 1) >>> 0;
    const utilizationPct =
      Math.round(((req.neededHosts / allocatedHosts) * 100 + Number.EPSILON) * 10) / 10;

    allocations.push({
      order: index + 1,
      departmentId: req.departmentId,
      label: req.label,
      kind: req.kind,
      neededHosts: req.neededHosts,
      allocatedHosts,
      blockSize,
      cidrPrefix: prefix,
      subnetMask: unsignedToIpv4(maskUnsigned),
      wildcardMask: unsignedToIpv4(wildcardUnsigned),
      binarySubnetMask: unsignedToBinaryIpv4(maskUnsigned),
      networkAddress: unsignedToIpv4(netAddr),
      networkUnsigned: netAddr,
      gatewayIp: unsignedToIpv4(firstUsable),
      firstUsableIp: unsignedToIpv4(firstUsable),
      lastUsableIp: unsignedToIpv4(lastUsable),
      broadcastAddress: unsignedToIpv4(bcastAddr),
      broadcastUnsigned: bcastAddr,
      dataVlanId: req.dataVlanId,
      voiceVlanId: req.voiceVlanId,
      utilizationPct,
    });

    cursor += blockSize;
  }

  const usedAddresses = cursor - baseStart;

  return {
    status: 'success',
    baseCidr: normalizedCidr,
    wasNormalized,
    allocations,
    usedAddresses,
    totalAddresses: baseSize,
    remainingAddresses: baseSize - usedAddresses,
  };
}
