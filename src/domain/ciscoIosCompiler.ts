import type {
  CliOptionsEntity,
  DepartmentEntity,
  ProjectEntity,
  VlsmAllocationEntity,
  VlsmConfigEntity,
} from './models';
import { sanitizeCiscoIdentifier } from './surveyEngine';
import { parseCidr, prefixToMaskUnsigned, unsignedToIpv4 } from './vlsmEngine';

export interface CompileCiscoIosInput {
  project: ProjectEntity;
  departments: DepartmentEntity[];
  vlsmAllocations: VlsmAllocationEntity[];
  vlsmConfig: VlsmConfigEntity;
  cliOptions: CliOptionsEntity;
}

export interface CompiledIosBundle {
  routerConfig: string;
  switchConfig: string;
  combinedConfig: string;
  stats: {
    vlanCount: number;
    subinterfaceCount: number;
    dhcpPoolCount: number;
    accessTemplateCount: number;
    aclProtectedCount: number;
  };
}

export function ipv4ToUnsigned(ip: string): number | null {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    const octet = Number(part);
    if (octet < 0 || octet > 255) return null;
    value = ((value << 8) | octet) >>> 0;
  }
  return value >>> 0;
}

function sanitizeVlanName(label: string, fallbackPrefix = 'VLAN'): string {
  const cleaned = label
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase();
  const token = cleaned || fallbackPrefix;
  return token.slice(0, 32).replace(/_+$/g, '') || fallbackPrefix;
}

function sanitizeHostname(raw: string, fallback: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9-]/g, '-')
    .replace(/^-+|-+$/g, '');
  return (cleaned || fallback).slice(0, 28);
}

function isProtectedAdminOrServerSubnet(alloc: VlsmAllocationEntity): boolean {
  if (alloc.kind === 'MANAGEMENT') return true;
  if (alloc.kind !== 'DATA') return false;
  return /\b(admin|finance|server|it|core|management|mgmt|hr|payroll|security|lab)\b/i.test(
    alloc.label,
  );
}

export function compileCiscoIos(input: CompileCiscoIosInput): CompiledIosBundle {
  const { project, departments, vlsmAllocations, vlsmConfig, cliOptions } = input;

  const routerHostname = sanitizeHostname(cliOptions.routerHostname, 'R1-CORE');
  const switchHostname = sanitizeHostname(cliOptions.switchHostname, 'SW1-DIST');
  const lanIf = cliOptions.routerLanInterface.trim() || 'GigabitEthernet0/0';
  const wanIf = cliOptions.routerWanInterface.trim() || 'GigabitEthernet0/1';
  const swUplinkIf = cliOptions.switchUplinkInterface.trim() || 'GigabitEthernet0/1';
  const dnsIp = ipv4ToUnsigned(cliOptions.dnsServerIp) != null ? cliOptions.dnsServerIp.trim() : '8.8.8.8';
  const domainName = cliOptions.domainName.trim() || 'netdesign.local';
  const nativeVlanId = vlsmConfig.nativeVlanId || 99;
  const orgSafe = (project.organizationName.trim() || 'NetDesign Project').replace(/#/g, '');

  const deptById = new Map<string, DepartmentEntity>();
  for (const dept of departments) {
    deptById.set(dept.id, dept);
  }

  // Sort VLAN-bearing allocations deterministically by VLAN ID for clean, readable IOS configs
  const vlanAllocations = [...vlsmAllocations]
    .filter((a): a is VlsmAllocationEntity & { dataVlanId: number } => a.dataVlanId != null)
    .sort((a, b) => a.dataVlanId - b.dataVlanId);

  const dataAllocations = vlanAllocations.filter((a) => a.kind === 'DATA');
  const voiceAllocations = vlanAllocations.filter((a) => a.kind === 'VOICE');
  const mgmtAllocation = vlanAllocations.find((a) => a.kind === 'MANAGEMENT') ?? null;
  const wanAllocation = vlsmAllocations.find((a) => a.kind === 'WAN_P2P') ?? null;

  // Determine protected subnets vs Wi-Fi/general isolated subnets for optional Inter-VLAN Isolation ACL
  const protectedSubnets = vlanAllocations.filter((a) => isProtectedAdminOrServerSubnet(a));
  const aclTargetSubnets = dataAllocations.filter((alloc) => {
    if (isProtectedAdminOrServerSubnet(alloc)) return false;
    const dept = alloc.departmentId ? deptById.get(alloc.departmentId) : undefined;
    return dept ? dept.wifiRequired : true;
  });
  // Fallback if all Wi-Fi depts were marked protected: isolate non-management non-IT data subnets with Wi-Fi
  const effectiveAclTargets =
    aclTargetSubnets.length > 0
      ? aclTargetSubnets
      : dataAllocations.filter(
          (alloc) =>
            !/\b(it|server)\b/i.test(alloc.label) &&
            (alloc.departmentId ? Boolean(deptById.get(alloc.departmentId)?.wifiRequired) : false),
        );
  const shouldEmitInterVlanAcl =
    cliOptions.enableInterVlanAcl &&
    protectedSubnets.length > 0 &&
    effectiveAclTargets.length > 0;
  const aclTargetVlanSet = new Set(effectiveAclTargets.map((a) => a.dataVlanId));

  // =========================================================================
  // DEVICE 1: CORE ROUTER (Router-on-a-Stick + DHCP + ACL + NAT + OSPF)
  // =========================================================================
  const r: string[] = [];
  r.push(`! =====================================================================`);
  r.push(`! Cisco Packet Tracer IOS 15.x — Core Router (${routerHostname})`);
  r.push(`! Organization: ${orgSafe}`);
  r.push(`! Base Network: ${vlsmConfig.baseCidr}`);
  r.push(`! =====================================================================`);
  r.push(`enable`);
  r.push(`configure terminal`);
  r.push(`!`);
  r.push(`! --- Base System & Device Hardening ---`);
  r.push(`hostname ${routerHostname}`);
  r.push(`no ip domain-lookup`);
  r.push(`service password-encryption`);
  r.push(`enable secret ClassNetDesign2026!`);
  r.push(`banner motd # Authorized Access Only - ${orgSafe} Core Router #`);

  if (cliOptions.enableSshHardening) {
    r.push(`!`);
    r.push(`! --- SSHv2 & VTY Line Hardening ---`);
    r.push(`ip domain-name ${domainName}`);
    r.push(`username netadmin privilege 15 secret NetAdmin2026!`);
    r.push(`crypto key generate rsa general-keys modulus 2048`);
    r.push(`ip ssh version 2`);
    r.push(`line console 0`);
    r.push(` login local`);
    r.push(` logging synchronous`);
    r.push(` exec-timeout 10 0`);
    r.push(`exit`);
    r.push(`line vty 0 4`);
    r.push(` login local`);
    r.push(` transport input ssh`);
    r.push(` exec-timeout 10 0`);
    r.push(`exit`);
  }

  r.push(`!`);
  r.push(`! --- Router-on-a-Stick Physical Parent Interface ---`);
  r.push(`interface ${lanIf}`);
  r.push(` description Trunk_Uplink_to_${switchHostname}`);
  r.push(` no ip address`);
  r.push(` no shutdown`);
  r.push(`exit`);

  r.push(`!`);
  r.push(`! --- 802.1Q Native VLAN Sub-Interface ---`);
  r.push(`interface ${lanIf}.${nativeVlanId}`);
  r.push(` description NATIVE_VLAN_${nativeVlanId}`);
  r.push(` encapsulation dot1Q ${nativeVlanId} native`);
  r.push(` no ip address`);
  r.push(` no shutdown`);
  r.push(`exit`);

  r.push(`!`);
  r.push(`! --- 802.1Q VLAN Sub-Interfaces (Default Gateways) ---`);
  for (const alloc of vlanAllocations) {
    const descToken = sanitizeCiscoIdentifier(alloc.label);
    r.push(`interface ${lanIf}.${alloc.dataVlanId}`);
    r.push(` description VLAN${alloc.dataVlanId}_${descToken}`);
    r.push(` encapsulation dot1Q ${alloc.dataVlanId}`);
    r.push(` ip address ${alloc.gatewayIp} ${alloc.subnetMask}`);
    if (cliOptions.enableNatOverload && alloc.kind === 'DATA') {
      r.push(` ip nat inside`);
    }
    if (shouldEmitInterVlanAcl && aclTargetVlanSet.has(alloc.dataVlanId)) {
      r.push(` ip access-group INTER_VLAN_ISOLATION in`);
    }
    r.push(` no shutdown`);
    r.push(`exit`);
  }

  // Optional Inter-VLAN Isolation Extended ACL
  if (shouldEmitInterVlanAcl) {
    r.push(`!`);
    r.push(`! --- Inter-VLAN Isolation ACL (Protects Admin, Server & Management VLANs) ---`);
    r.push(`ip access-list extended INTER_VLAN_ISOLATION`);
    r.push(` remark Permit DHCP discovery and DNS queries`);
    r.push(` permit udp any eq bootpc any eq bootps`);
    r.push(` permit udp any host ${dnsIp} eq domain`);
    r.push(` permit tcp any host ${dnsIp} eq domain`);
    for (const prot of protectedSubnets) {
      r.push(` remark Block access to ${prot.label} (VLAN ${prot.dataVlanId})`);
      r.push(` deny ip any ${prot.networkAddress} ${prot.wildcardMask}`);
    }
    r.push(` remark Permit remaining inter-VLAN and Internet traffic`);
    r.push(` permit ip any any`);
    r.push(`exit`);
  }

  // DHCP Server (Data + Voice pools)
  const dhcpAllocations = [...dataAllocations, ...voiceAllocations];
  if (dhcpAllocations.length > 0) {
    r.push(`!`);
    r.push(`! --- DHCP Server Excluded Ranges & Pools ---`);
    const desiredReserve = Math.max(1, Math.floor(cliOptions.dhcpReservedCount || 5));

    for (const alloc of dhcpAllocations) {
      const firstUsableNum = ipv4ToUnsigned(alloc.firstUsableIp);
      const lastUsableNum = ipv4ToUnsigned(alloc.lastUsableIp);
      if (firstUsableNum == null || lastUsableNum == null) continue;

      // Clamp excluded count strictly within usable host bounds and leave >= neededHosts leases when possible
      const spareHosts = Math.max(1, alloc.allocatedHosts - alloc.neededHosts);
      const maxUsableCount = Math.max(1, lastUsableNum - firstUsableNum + 1);
      const safeReserve = Math.min(desiredReserve, spareHosts, maxUsableCount);
      const endExcludedNum = (firstUsableNum + safeReserve - 1) >>> 0;
      const clampedEndNum = Math.min(endExcludedNum, lastUsableNum) >>> 0;

      if (clampedEndNum <= firstUsableNum) {
        r.push(`ip dhcp excluded-address ${alloc.firstUsableIp}`);
      } else {
        r.push(
          `ip dhcp excluded-address ${alloc.firstUsableIp} ${unsignedToIpv4(clampedEndNum)}`,
        );
      }
    }

    r.push(`!`);
    for (const alloc of dhcpAllocations) {
      const shortToken = sanitizeCiscoIdentifier(alloc.label).slice(0, 18);
      const poolName = `POOL_VLAN${alloc.dataVlanId}_${shortToken}`;
      r.push(`ip dhcp pool ${poolName}`);
      r.push(` network ${alloc.networkAddress} ${alloc.subnetMask}`);
      r.push(` default-router ${alloc.gatewayIp}`);
      r.push(` dns-server ${dnsIp}`);
      if (alloc.kind === 'VOICE') {
        const tftpIp =
          cliOptions.tftpOption150Ip.trim() && ipv4ToUnsigned(cliOptions.tftpOption150Ip) != null
            ? cliOptions.tftpOption150Ip.trim()
            : alloc.gatewayIp;
        r.push(` option 150 ip ${tftpIp}`);
      }
      r.push(`exit`);
    }
  }

  // WAN Uplink + Default Route + NAT/PAT Overload
  if (wanAllocation) {
    r.push(`!`);
    r.push(`! --- WAN Uplink, Default Route & NAT/PAT Overload ---`);
    r.push(`interface ${wanIf}`);
    r.push(` description WAN_UPLINK_${sanitizeCiscoIdentifier(project.ispName || 'ISP')}`);
    r.push(` ip address ${wanAllocation.firstUsableIp} ${wanAllocation.subnetMask}`);
    if (cliOptions.enableNatOverload) {
      r.push(` ip nat outside`);
    }
    r.push(` no shutdown`);
    r.push(`exit`);
    r.push(`ip route 0.0.0.0 0.0.0.0 ${wanAllocation.lastUsableIp}`);

    if (cliOptions.enableNatOverload) {
      const parsedBase = parseCidr(vlsmConfig.baseCidr);
      if (parsedBase.ok) {
        const baseMask = prefixToMaskUnsigned(parsedBase.value.prefix);
        const baseWildcard = (~baseMask) >>> 0;
        r.push(
          `access-list 10 permit ${parsedBase.value.networkAddress} ${unsignedToIpv4(baseWildcard)}`,
        );
        r.push(`ip nat inside source list 10 interface ${wanIf} overload`);
      }
    }
  }

  // Optional OSPFv2
  if (cliOptions.enableOspf && vlsmAllocations.length > 0) {
    r.push(`!`);
    r.push(`! --- OSPFv2 Dynamic Routing ---`);
    r.push(`router ospf ${Math.max(1, Math.floor(cliOptions.ospfProcessId || 1))}`);
    r.push(` passive-interface default`);
    if (wanAllocation) {
      r.push(` no passive-interface ${wanIf}`);
    }
    for (const alloc of vlsmAllocations) {
      r.push(` network ${alloc.networkAddress} ${alloc.wildcardMask} area 0`);
    }
    r.push(`exit`);
  }

  r.push(`!`);
  r.push(`end`);
  r.push(`write memory`);

  // =========================================================================
  // DEVICE 2: LAYER 2 SWITCH (VLAN DB, Mgmt SVI, Trunk, Access Port Templates)
  // =========================================================================
  const s: string[] = [];
  s.push(`! =====================================================================`);
  s.push(`! Cisco Packet Tracer IOS 15.x — Layer 2 Switch (${switchHostname})`);
  s.push(`! Organization: ${orgSafe}`);
  s.push(`! =====================================================================`);
  s.push(`enable`);
  s.push(`configure terminal`);
  s.push(`!`);
  s.push(`! --- Base System & Switch Hardening ---`);
  s.push(`hostname ${switchHostname}`);
  s.push(`no ip domain-lookup`);
  s.push(`service password-encryption`);
  s.push(`enable secret ClassNetDesign2026!`);
  s.push(`banner motd # Authorized Access Only - ${orgSafe} Distribution Switch #`);

  if (cliOptions.enableSshHardening) {
    s.push(`!`);
    s.push(`! --- SSHv2 & VTY Line Hardening ---`);
    s.push(`ip domain-name ${domainName}`);
    s.push(`username netadmin privilege 15 secret NetAdmin2026!`);
    s.push(`crypto key generate rsa general-keys modulus 2048`);
    s.push(`ip ssh version 2`);
    s.push(`line console 0`);
    s.push(` login local`);
    s.push(` logging synchronous`);
    s.push(`exit`);
    s.push(`line vty 0 15`);
    s.push(` login local`);
    s.push(` transport input ssh`);
    s.push(` exec-timeout 10 0`);
    s.push(`exit`);
  }

  // Deduplicated VLAN Database (sorted ascending by VLAN ID)
  const vlanMap = new Map<number, string>();
  for (const alloc of vlanAllocations) {
    if (!vlanMap.has(alloc.dataVlanId)) {
      vlanMap.set(alloc.dataVlanId, sanitizeVlanName(alloc.label, `VLAN_${alloc.dataVlanId}`));
    }
  }
  if (!vlanMap.has(nativeVlanId)) {
    vlanMap.set(nativeVlanId, `NATIVE_VLAN_${nativeVlanId}`);
  }
  const sortedVlanIds = [...vlanMap.keys()].sort((a, b) => a - b);

  s.push(`!`);
  s.push(`! --- VLAN Database ---`);
  for (const vlanId of sortedVlanIds) {
    s.push(`vlan ${vlanId}`);
    s.push(` name ${vlanMap.get(vlanId)}`);
    s.push(`exit`);
  }

  // Management SVI (uses second usable IP so it never conflicts with Router Gateway first usable IP)
  if (mgmtAllocation) {
    const firstNum = ipv4ToUnsigned(mgmtAllocation.firstUsableIp);
    const lastNum = ipv4ToUnsigned(mgmtAllocation.lastUsableIp);
    if (firstNum != null && lastNum != null && firstNum + 1 <= lastNum) {
      const switchMgmtIp = unsignedToIpv4((firstNum + 1) >>> 0);
      s.push(`!`);
      s.push(`! --- Management SVI (2nd Usable IP; Router Gateway is ${mgmtAllocation.gatewayIp}) ---`);
      s.push(`interface vlan ${mgmtAllocation.dataVlanId}`);
      s.push(` description MGMT_SVI_${switchHostname}`);
      s.push(` ip address ${switchMgmtIp} ${mgmtAllocation.subnetMask}`);
      s.push(` no shutdown`);
      s.push(`exit`);
      s.push(`ip default-gateway ${mgmtAllocation.gatewayIp}`);
    }
  }

  // 802.1Q Uplink Trunk
  s.push(`!`);
  s.push(`! --- 802.1Q Uplink Trunk to Core Router (${routerHostname}) ---`);
  s.push(`interface ${swUplinkIf}`);
  s.push(` description Trunk_Uplink_to_${routerHostname}`);
  s.push(` switchport mode trunk`);
  s.push(` switchport trunk native vlan ${nativeVlanId}`);
  s.push(` switchport trunk allowed vlan ${sortedVlanIds.join(',')}`);
  s.push(` switchport nonegotiate`);
  s.push(` no shutdown`);
  s.push(`exit`);

  // Per-Department Access Port Templates
  if (dataAllocations.length > 0) {
    s.push(`!`);
    s.push(`! --- Per-Department Access Port Templates ---`);
    const portsPerDept = Math.max(2, Math.floor(20 / Math.max(1, dataAllocations.length)));
    let nextPort = 1;

    for (const alloc of dataAllocations) {
      const startPort = nextPort <= 20 ? nextPort : 1;
      const endPort = Math.min(24, startPort + portsPerDept - 1);
      nextPort = endPort + 1;

      const voiceNote =
        alloc.voiceVlanId != null ? ` + Voice VLAN ${alloc.voiceVlanId}` : '';
      s.push(`! Department: ${alloc.label} (Data VLAN ${alloc.dataVlanId}${voiceNote})`);
      s.push(`interface range FastEthernet0/${startPort} - ${endPort}`);
      s.push(` description ACCESS_${sanitizeCiscoIdentifier(alloc.label)}`);
      s.push(` switchport mode access`);
      s.push(` switchport access vlan ${alloc.dataVlanId}`);
      if (alloc.voiceVlanId != null) {
        s.push(` switchport voice vlan ${alloc.voiceVlanId}`);
      }
      s.push(` spanning-tree portfast`);
      s.push(` spanning-tree bpduguard enable`);
      if (cliOptions.enablePortSecurity) {
        s.push(` switchport port-security`);
        s.push(` switchport port-security maximum 2`);
        s.push(` switchport port-security violation restrict`);
        s.push(` switchport port-security mac-address sticky`);
      }
      s.push(` no shutdown`);
      s.push(`exit`);
    }

    if (nextPort <= 24) {
      s.push(`!`);
      s.push(`! --- Unused Access Ports Lockdown ---`);
      s.push(
        nextPort === 24
          ? `interface FastEthernet0/24`
          : `interface range FastEthernet0/${nextPort} - 24`,
      );
      s.push(` description UNUSED_PORTS_LOCKDOWN`);
      s.push(` switchport mode access`);
      s.push(` switchport access vlan ${nativeVlanId}`);
      s.push(` shutdown`);
      s.push(`exit`);
    }
  }

  s.push(`!`);
  s.push(`end`);
  s.push(`write memory`);

  const routerConfig = r.join('\n');
  const switchConfig = s.join('\n');
  const combinedConfig = [
    routerConfig,
    ``,
    `! #####################################################################`,
    ``,
    switchConfig,
  ].join('\n');

  return {
    routerConfig,
    switchConfig,
    combinedConfig,
    stats: {
      vlanCount: sortedVlanIds.length,
      subinterfaceCount: vlanAllocations.length + 1, // +1 for native VLAN sub-interface
      dhcpPoolCount: dhcpAllocations.length,
      accessTemplateCount: dataAllocations.length,
      aclProtectedCount: shouldEmitInterVlanAcl ? protectedSubnets.length : 0,
    },
  };
}
