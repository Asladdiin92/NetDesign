import { ipv4ToUnsigned } from './ciscoIosCompiler';

export type IosLintStatus = 'pass' | 'error' | 'warning';

export interface IosLintRuleResult {
  ruleId: string;
  title: string;
  status: IosLintStatus;
  detail: string;
}

export interface IosLintReport {
  passed: boolean;
  errorCount: number;
  warningCount: number;
  passedCount: number;
  totalRules: number;
  rules: IosLintRuleResult[];
}

interface ParsedBlock {
  header: string;
  lines: string[];
}

function extractBlocks(config: string, headerRegex: RegExp): ParsedBlock[] {
  const blocks: ParsedBlock[] = [];
  const rawLines = config.split(/\r?\n/);
  let current: ParsedBlock | null = null;

  for (const raw of rawLines) {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('!')) {
      continue;
    }

    if (headerRegex.test(trimmed)) {
      if (current) blocks.push(current);
      current = { header: trimmed, lines: [] };
      continue;
    }

    if (current) {
      if (trimmed === 'exit' || trimmed === 'end') {
        blocks.push(current);
        current = null;
      } else if (/^(interface |ip dhcp pool |vlan \d+|router |line |ip access-list )/.test(trimmed)) {
        blocks.push(current);
        current = null;
      } else {
        current.lines.push(trimmed);
      }
    }
  }

  if (current) blocks.push(current);
  return blocks;
}

function isReservedCiscoVlan(vlanId: number): boolean {
  return vlanId === 1 || (vlanId >= 1002 && vlanId <= 1005);
}

/**
 * Deterministic 7-Rule Cisco Packet Tracer IOS Engineering Linter.
 * Parses generated (or custom) Router and Switch IOS scripts directly.
 */
export function lintCiscoIos(
  routerConfig: string,
  switchConfig: string,
  options?: { routerLanInterface?: string },
): IosLintReport {
  const parentLanName = (options?.routerLanInterface?.trim() || 'GigabitEthernet0/0').toLowerCase();

  const routerInterfaceBlocks = extractBlocks(routerConfig, /^interface\s+\S+/i);
  const routerDhcpPoolBlocks = extractBlocks(routerConfig, /^ip dhcp pool\s+\S+/i);
  const switchInterfaceBlocks = extractBlocks(switchConfig, /^interface\s+.+/i);
  const switchVlanBlocks = extractBlocks(switchConfig, /^vlan\s+\d+$/i);

  const rules: IosLintRuleResult[] = [];

  // -------------------------------------------------------------------------
  // Rule 1: Parent router interface has `no shutdown` and no direct IP address
  // -------------------------------------------------------------------------
  const parentBlock = routerInterfaceBlocks.find((b) => {
    const ifName = b.header.replace(/^interface\s+/i, '').trim().toLowerCase();
    return ifName === parentLanName;
  });

  if (!parentBlock) {
    rules.push({
      ruleId: 'IOS-001',
      title: 'Parent ROAS Interface Up & Unnumbered',
      status: 'error',
      detail: `Parent router interface ${options?.routerLanInterface || 'GigabitEthernet0/0'} was not found.`,
    });
  } else {
    const hasNoShutdown = parentBlock.lines.some((l) => /^no shutdown$/i.test(l));
    const hasDirectIp = parentBlock.lines.some((l) => /^ip address\s+\d+\.\d+\.\d+\.\d+/i.test(l));
    if (hasNoShutdown && !hasDirectIp) {
      rules.push({
        ruleId: 'IOS-001',
        title: 'Parent ROAS Interface Up & Unnumbered',
        status: 'pass',
        detail: `${parentBlock.header.replace(/^interface\s+/i, '')} has no direct IP address and is enabled with no shutdown.`,
      });
    } else {
      const reasons: string[] = [];
      if (!hasNoShutdown) reasons.push('missing "no shutdown"');
      if (hasDirectIp) reasons.push('must not assign a direct IP address');
      rules.push({
        ruleId: 'IOS-001',
        title: 'Parent ROAS Interface Up & Unnumbered',
        status: 'error',
        detail: `Parent interface violation: ${reasons.join(' and ')}.`,
      });
    }
  }

  // -------------------------------------------------------------------------
  // Rule 2: Every sub-interface configures encapsulation dot1Q before ip address & no shutdown
  // -------------------------------------------------------------------------
  const subInterfaceBlocks = routerInterfaceBlocks.filter((b) => {
    const ifName = b.header.replace(/^interface\s+/i, '').trim().toLowerCase();
    return ifName.startsWith(`${parentLanName}.`);
  });

  const subIfErrors: string[] = [];
  const routerSubIfGateways = new Map<number, { ip: string; mask: string; vlanId: number }>();
  const routerNativeVlans: number[] = [];
  const routerDot1qVlans: number[] = [];

  for (const block of subInterfaceBlocks) {
    const ifName = block.header.replace(/^interface\s+/i, '').trim();
    const encapIdx = block.lines.findIndex((l) => /^encapsulation dot1q\s+\d+/i.test(l));
    const ipIdx = block.lines.findIndex((l) => /^ip address\s+\d+\.\d+\.\d+\.\d+/i.test(l));
    const noShutIdx = block.lines.findIndex((l) => /^no shutdown$/i.test(l));

    if (encapIdx === -1) {
      subIfErrors.push(`${ifName} is missing encapsulation dot1Q.`);
      continue;
    }

    const encapMatch = block.lines[encapIdx].match(/^encapsulation dot1q\s+(\d+)(\s+native)?/i);
    if (encapMatch) {
      const vlanId = Number(encapMatch[1]);
      const isNative = Boolean(encapMatch[2]);
      routerDot1qVlans.push(vlanId);
      if (isNative) {
        routerNativeVlans.push(vlanId);
      } else {
        if (ipIdx === -1) {
          subIfErrors.push(`${ifName} is missing an ip address.`);
        } else if (encapIdx > ipIdx) {
          subIfErrors.push(`${ifName} configures ip address before encapsulation dot1Q.`);
        } else {
          const ipMatch = block.lines[ipIdx].match(
            /^ip address\s+(\d+\.\d+\.\d+\.\d+)\s+(\d+\.\d+\.\d+\.\d+)/i,
          );
          if (ipMatch) {
            routerSubIfGateways.set(vlanId, {
              ip: ipMatch[1],
              mask: ipMatch[2],
              vlanId,
            });
          }
        }
      }
    }

    if (noShutIdx === -1) {
      subIfErrors.push(`${ifName} is missing no shutdown.`);
    } else if (encapIdx > noShutIdx) {
      subIfErrors.push(`${ifName} runs no shutdown before encapsulation dot1Q.`);
    }
  }

  if (subInterfaceBlocks.length === 0) {
    rules.push({
      ruleId: 'IOS-002',
      title: 'Sub-Interface 802.1Q Ordering',
      status: 'error',
      detail: 'No Router-on-a-Stick sub-interfaces were generated.',
    });
  } else if (subIfErrors.length > 0) {
    rules.push({
      ruleId: 'IOS-002',
      title: 'Sub-Interface 802.1Q Ordering',
      status: 'error',
      detail: subIfErrors[0],
    });
  } else {
    rules.push({
      ruleId: 'IOS-002',
      title: 'Sub-Interface 802.1Q Ordering',
      status: 'pass',
      detail: `All ${subInterfaceBlocks.length} sub-interfaces declare encapsulation dot1Q before ip address and no shutdown.`,
    });
  }

  // -------------------------------------------------------------------------
  // Rule 3: Native VLAN matches between Router sub-interface and Switch trunk
  // -------------------------------------------------------------------------
  const switchNativeMatches: number[] = [];
  for (const block of switchInterfaceBlocks) {
    for (const line of block.lines) {
      const m = line.match(/^switchport trunk native vlan\s+(\d+)$/i);
      if (m) switchNativeMatches.push(Number(m[1]));
    }
  }

  if (routerNativeVlans.length === 0 || switchNativeMatches.length === 0) {
    rules.push({
      ruleId: 'IOS-003',
      title: 'Native VLAN Consistency (Router ↔ Switch)',
      status: 'error',
      detail: 'Native VLAN is missing on either the Router dot1Q sub-interface or Switch trunk.',
    });
  } else if (
    routerNativeVlans.length === 1 &&
    switchNativeMatches.every((id) => id === routerNativeVlans[0])
  ) {
    rules.push({
      ruleId: 'IOS-003',
      title: 'Native VLAN Consistency (Router ↔ Switch)',
      status: 'pass',
      detail: `Native VLAN ${routerNativeVlans[0]} matches on Router sub-interface and Switch 802.1Q trunk.`,
    });
  } else {
    rules.push({
      ruleId: 'IOS-003',
      title: 'Native VLAN Consistency (Router ↔ Switch)',
      status: 'error',
      detail: `Native VLAN mismatch: Router uses ${routerNativeVlans.join(', ')}, Switch trunk uses ${switchNativeMatches.join(', ')}.`,
    });
  }

  // -------------------------------------------------------------------------
  // Parse DHCP Pools (used by Rules 4 & 5)
  // -------------------------------------------------------------------------
  interface ParsedDhcpPool {
    name: string;
    networkNum: number;
    maskNum: number;
    broadcastNum: number;
    firstUsableNum: number;
    lastUsableNum: number;
    defaultRouter: string | null;
  }

  const parsedPools: ParsedDhcpPool[] = [];
  for (const block of routerDhcpPoolBlocks) {
    const name = block.header.replace(/^ip dhcp pool\s+/i, '').trim();
    const netLine = block.lines.find((l) => /^network\s+\d+\.\d+\.\d+\.\d+/i.test(l));
    const gwLine = block.lines.find((l) => /^default-router\s+\d+\.\d+\.\d+\.\d+/i.test(l));
    if (!netLine) continue;

    const netMatch = netLine.match(/^network\s+(\d+\.\d+\.\d+\.\d+)\s+(\d+\.\d+\.\d+\.\d+)/i);
    if (!netMatch) continue;
    const netNum = ipv4ToUnsigned(netMatch[1]);
    const maskNum = ipv4ToUnsigned(netMatch[2]);
    if (netNum == null || maskNum == null) continue;

    const alignedNet = (netNum & maskNum) >>> 0;
    const wildcard = (~maskNum) >>> 0;
    const broadcastNum = (alignedNet | wildcard) >>> 0;

    parsedPools.push({
      name,
      networkNum: alignedNet,
      maskNum,
      broadcastNum,
      firstUsableNum: (alignedNet + 1) >>> 0,
      lastUsableNum: (broadcastNum - 1) >>> 0,
      defaultRouter: gwLine ? gwLine.replace(/^default-router\s+/i, '').trim() : null,
    });
  }

  // -------------------------------------------------------------------------
  // Rule 4: Every ip dhcp excluded-address range stays within its subnet's usable host range
  // -------------------------------------------------------------------------
  const excludedLines = routerConfig
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^ip dhcp excluded-address\s+/i.test(l));

  const excludedErrors: string[] = [];
  for (const line of excludedLines) {
    const parts = line.split(/\s+/);
    const startIp = parts[3];
    const endIp = parts[4] ?? parts[3];
    const startNum = startIp ? ipv4ToUnsigned(startIp) : null;
    const endNum = endIp ? ipv4ToUnsigned(endIp) : null;

    if (startNum == null || endNum == null || endNum < startNum) {
      excludedErrors.push(`Invalid DHCP excluded-address syntax: "${line}".`);
      continue;
    }

    const matchingPool = parsedPools.find(
      (pool) => startNum >= pool.networkNum && startNum <= pool.broadcastNum,
    );
    if (!matchingPool) {
      excludedErrors.push(`Excluded range ${startIp}–${endIp} does not belong to any DHCP pool subnet.`);
      continue;
    }

    if (startNum < matchingPool.firstUsableNum || endNum > matchingPool.lastUsableNum) {
      excludedErrors.push(
        `Excluded range ${startIp}–${endIp} overflows usable hosts of pool ${matchingPool.name}.`,
      );
    }
  }

  if (excludedErrors.length > 0) {
    rules.push({
      ruleId: 'IOS-004',
      title: 'DHCP Excluded Ranges Within Usable Bounds',
      status: 'error',
      detail: excludedErrors[0],
    });
  } else {
    rules.push({
      ruleId: 'IOS-004',
      title: 'DHCP Excluded Ranges Within Usable Bounds',
      status: 'pass',
      detail:
        excludedLines.length > 0
          ? `All ${excludedLines.length} DHCP excluded-address ranges stay strictly inside their subnet usable host bounds.`
          : 'No DHCP excluded-address conflicts detected.',
    });
  }

  // -------------------------------------------------------------------------
  // Rule 5: Every DHCP pool default-router matches its sub-interface gateway IP
  // -------------------------------------------------------------------------
  const gatewayIps = new Set([...routerSubIfGateways.values()].map((g) => g.ip));
  const poolGwErrors: string[] = [];

  for (const pool of parsedPools) {
    if (!pool.defaultRouter) {
      poolGwErrors.push(`DHCP pool ${pool.name} is missing a default-router.`);
      continue;
    }
    const gwNum = ipv4ToUnsigned(pool.defaultRouter);
    if (gwNum == null || gwNum < pool.firstUsableNum || gwNum > pool.lastUsableNum) {
      poolGwErrors.push(
        `DHCP pool ${pool.name} default-router ${pool.defaultRouter} is outside its pool subnet.`,
      );
      continue;
    }
    if (!gatewayIps.has(pool.defaultRouter)) {
      poolGwErrors.push(
        `DHCP pool ${pool.name} default-router ${pool.defaultRouter} does not match any Router sub-interface IP.`,
      );
    }
  }

  if (poolGwErrors.length > 0) {
    rules.push({
      ruleId: 'IOS-005',
      title: 'DHCP Default-Router Matches Gateway',
      status: 'error',
      detail: poolGwErrors[0],
    });
  } else {
    rules.push({
      ruleId: 'IOS-005',
      title: 'DHCP Default-Router Matches Gateway',
      status: 'pass',
      detail: `All ${parsedPools.length} DHCP pools reference verified Router sub-interface gateways.`,
    });
  }

  // -------------------------------------------------------------------------
  // Rule 6: Every switch port with switchport voice vlan also has mode access + portfast
  // -------------------------------------------------------------------------
  const voicePortBlocks = switchInterfaceBlocks.filter((b) =>
    b.lines.some((l) => /^switchport voice vlan\s+\d+$/i.test(l)),
  );
  const voicePortErrors: string[] = [];

  for (const block of voicePortBlocks) {
    const hasAccessMode = block.lines.some((l) => /^switchport mode access$/i.test(l));
    const hasPortFast = block.lines.some((l) => /^spanning-tree portfast$/i.test(l));
    if (!hasAccessMode || !hasPortFast) {
      const missing: string[] = [];
      if (!hasAccessMode) missing.push('switchport mode access');
      if (!hasPortFast) missing.push('spanning-tree portfast');
      voicePortErrors.push(`${block.header} is missing ${missing.join(' and ')}.`);
    }
  }

  if (voicePortErrors.length > 0) {
    rules.push({
      ruleId: 'IOS-006',
      title: 'Voice Port Access Mode & PortFast',
      status: 'error',
      detail: voicePortErrors[0],
    });
  } else {
    rules.push({
      ruleId: 'IOS-006',
      title: 'Voice Port Access Mode & PortFast',
      status: 'pass',
      detail:
        voicePortBlocks.length > 0
          ? `All ${voicePortBlocks.length} VoIP access port templates enable switchport mode access and spanning-tree portfast.`
          : 'No VoIP access ports configured; voice port check clear.',
    });
  }

  // -------------------------------------------------------------------------
  // Rule 7: No duplicate VLAN IDs or reserved Cisco VLAN conflicts (1, 1002-1005)
  // -------------------------------------------------------------------------
  const switchVlanIds: number[] = [];
  for (const block of switchVlanBlocks) {
    const m = block.header.match(/^vlan\s+(\d+)$/i);
    if (m) switchVlanIds.push(Number(m[1]));
  }

  const dupSwitchVlans = switchVlanIds.filter((id, idx) => switchVlanIds.indexOf(id) !== idx);
  const dupRouterVlans = routerDot1qVlans.filter(
    (id, idx) => routerDot1qVlans.indexOf(id) !== idx,
  );
  const allVlans = [...new Set([...switchVlanIds, ...routerDot1qVlans])];
  const reservedConflicts = allVlans.filter(isReservedCiscoVlan);

  const vlanErrors: string[] = [];
  if (dupSwitchVlans.length > 0) {
    vlanErrors.push(`Duplicate VLAN definitions in Switch DB: ${[...new Set(dupSwitchVlans)].join(', ')}.`);
  }
  if (dupRouterVlans.length > 0) {
    vlanErrors.push(`Duplicate Router dot1Q VLAN bindings: ${[...new Set(dupRouterVlans)].join(', ')}.`);
  }
  if (reservedConflicts.length > 0) {
    vlanErrors.push(
      `Reserved Cisco VLAN conflict detected (${reservedConflicts.join(', ')}; VLAN 1 and 1002–1005 are reserved).`,
    );
  }

  if (vlanErrors.length > 0) {
    rules.push({
      ruleId: 'IOS-007',
      title: 'No Duplicate or Reserved Cisco VLANs',
      status: 'error',
      detail: vlanErrors[0],
    });
  } else {
    rules.push({
      ruleId: 'IOS-007',
      title: 'No Duplicate or Reserved Cisco VLANs',
      status: 'pass',
      detail: `All ${allVlans.length} VLAN IDs are unique and avoid reserved Cisco VLANs (1, 1002–1005).`,
    });
  }

  const errorCount = rules.filter((r) => r.status === 'error').length;
  const warningCount = rules.filter((r) => r.status === 'warning').length;
  const passedCount = rules.filter((r) => r.status === 'pass').length;

  return {
    passed: errorCount === 0,
    errorCount,
    warningCount,
    passedCount,
    totalRules: rules.length,
    rules,
  };
}
