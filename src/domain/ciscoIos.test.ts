import test from 'node:test';
import assert from 'node:assert/strict';
import { buildHararBrewerySample, createDefaultCliOptions } from '../data/sampleSeeder';
import { compileCiscoIos } from './ciscoIosCompiler';
import { lintCiscoIos } from './ciscoIosLinter';
import type { VlsmAllocationEntity } from './models';
import { calculateVlsm } from './vlsmEngine';

function buildHararAllocations(): {
  bundle: ReturnType<typeof buildHararBrewerySample>;
  allocations: VlsmAllocationEntity[];
} {
  const bundle = buildHararBrewerySample(1700000000000);
  const vlsm = calculateVlsm(bundle.vlsmConfig.baseCidr, bundle.departments, bundle.vlsmConfig);
  assert.equal(vlsm.status, 'success');
  if (vlsm.status !== 'success') throw new Error('Expected VLSM success');

  const allocations: VlsmAllocationEntity[] = vlsm.allocations.map((a) => ({
    id: `alloc_${a.order}`,
    projectId: bundle.project.id,
    departmentId: a.departmentId,
    label: a.label,
    kind: a.kind,
    neededHosts: a.neededHosts,
    allocatedHosts: a.allocatedHosts,
    cidrPrefix: a.cidrPrefix,
    subnetMask: a.subnetMask,
    wildcardMask: a.wildcardMask,
    networkAddress: a.networkAddress,
    gatewayIp: a.gatewayIp,
    firstUsableIp: a.firstUsableIp,
    lastUsableIp: a.lastUsableIp,
    broadcastAddress: a.broadcastAddress,
    dataVlanId: a.dataVlanId,
    voiceVlanId: a.voiceVlanId,
    utilizationPct: a.utilizationPct,
    sortOrder: a.order,
  }));

  return { bundle, allocations };
}

test('compileCiscoIos produces Packet Tracer-compatible Router & Switch scripts passing all 7 linter rules', () => {
  const { bundle, allocations } = buildHararAllocations();
  const compiled = compileCiscoIos({
    project: bundle.project,
    departments: bundle.departments,
    vlsmAllocations: allocations,
    vlsmConfig: bundle.vlsmConfig,
    cliOptions: bundle.cliOptions,
  });

  // Router essentials
  assert.ok(compiled.routerConfig.includes('hostname R1-CORE'));
  assert.ok(compiled.routerConfig.includes('interface GigabitEthernet0/0'));
  assert.ok(compiled.routerConfig.includes('encapsulation dot1Q 99 native'));
  assert.ok(compiled.routerConfig.includes('encapsulation dot1Q 10'));
  assert.ok(compiled.routerConfig.includes('ip access-list extended INTER_VLAN_ISOLATION'));
  assert.ok(compiled.routerConfig.includes('transport input ssh'));
  assert.ok(compiled.routerConfig.includes('option 150 ip'));

  // Switch essentials
  assert.ok(compiled.switchConfig.includes('hostname SW1-DIST'));
  assert.ok(compiled.switchConfig.includes('switchport trunk native vlan 99'));
  assert.ok(compiled.switchConfig.includes('switchport voice vlan 100'));
  assert.ok(compiled.switchConfig.includes('switchport port-security maximum 2'));
  assert.ok(compiled.switchConfig.includes('switchport port-security mac-address sticky'));
  assert.ok(compiled.switchConfig.includes('spanning-tree portfast'));

  const report = lintCiscoIos(compiled.routerConfig, compiled.switchConfig, {
    routerLanInterface: bundle.cliOptions.routerLanInterface,
  });
  assert.equal(report.passed, true);
  assert.equal(report.errorCount, 0);
  assert.equal(report.passedCount, 7);
});

test('compileCiscoIos honors Port Security, Inter-VLAN ACL, and SSH hardening toggles', () => {
  const { bundle, allocations } = buildHararAllocations();
  const minimalOptions = {
    ...createDefaultCliOptions(bundle.project.id),
    enablePortSecurity: false,
    enableInterVlanAcl: false,
    enableSshHardening: false,
  };

  const compiled = compileCiscoIos({
    project: bundle.project,
    departments: bundle.departments,
    vlsmAllocations: allocations,
    vlsmConfig: bundle.vlsmConfig,
    cliOptions: minimalOptions,
  });

  assert.equal(compiled.routerConfig.includes('INTER_VLAN_ISOLATION'), false);
  assert.equal(compiled.routerConfig.includes('transport input ssh'), false);
  assert.equal(compiled.switchConfig.includes('switchport port-security'), false);

  const report = lintCiscoIos(compiled.routerConfig, compiled.switchConfig);
  assert.equal(report.passed, true);
  assert.equal(report.passedCount, 7);
});

test('compileCiscoIos safely clamps DHCP excluded-address on tight /29 subnet', () => {
  const { bundle } = buildHararAllocations();
  const tightAllocations: VlsmAllocationEntity[] = [
    {
      id: 'tight_1',
      projectId: bundle.project.id,
      departmentId: 'd1',
      label: 'Tight Office',
      kind: 'DATA',
      neededHosts: 5,
      allocatedHosts: 6, // /29: .1..6 usable, spare = 1
      cidrPrefix: 29,
      subnetMask: '255.255.255.248',
      wildcardMask: '0.0.0.7',
      networkAddress: '192.168.10.0',
      gatewayIp: '192.168.10.1',
      firstUsableIp: '192.168.10.1',
      lastUsableIp: '192.168.10.6',
      broadcastAddress: '192.168.10.7',
      dataVlanId: 10,
      voiceVlanId: null,
      utilizationPct: 83.3,
      sortOrder: 1,
    },
  ];

  const compiled = compileCiscoIos({
    project: bundle.project,
    departments: [],
    vlsmAllocations: tightAllocations,
    vlsmConfig: bundle.vlsmConfig,
    cliOptions: { ...bundle.cliOptions, dhcpReservedCount: 5 },
  });

  // Must exclude only 192.168.10.1 (single IP) so 5 usable leases remain
  assert.ok(compiled.routerConfig.includes('ip dhcp excluded-address 192.168.10.1\n'));
  const report = lintCiscoIos(compiled.routerConfig, compiled.switchConfig);
  assert.equal(report.passed, true);
});

test('lintCiscoIos catches violations of all 7 individual Packet Tracer engineering rules', () => {
  const { bundle, allocations } = buildHararAllocations();
  const compiled = compileCiscoIos({
    project: bundle.project,
    departments: bundle.departments,
    vlsmAllocations: allocations,
    vlsmConfig: bundle.vlsmConfig,
    cliOptions: bundle.cliOptions,
  });

  // Rule 1: Parent interface given a direct IP address
  const brokenR1 = compiled.routerConfig.replace(
    ' no ip address\n no shutdown',
    ' ip address 10.10.0.1 255.255.255.0\n no shutdown',
  );
  const res1 = lintCiscoIos(brokenR1, compiled.switchConfig);
  assert.equal(res1.rules.find((r) => r.ruleId === 'IOS-001')?.status, 'error');

  // Rule 2: Sub-interface ip address placed before encapsulation dot1Q
  const brokenR2 = compiled.routerConfig.replace(
    ' encapsulation dot1Q 10\n ip address 10.10.1.1 255.255.255.0',
    ' ip address 10.10.1.1 255.255.255.0\n encapsulation dot1Q 10',
  );
  const res2 = lintCiscoIos(brokenR2, compiled.switchConfig);
  assert.equal(res2.rules.find((r) => r.ruleId === 'IOS-002')?.status, 'error');

  // Rule 3: Native VLAN mismatch between Router (99) and Switch (88)
  const brokenS3 = compiled.switchConfig.replace(
    'switchport trunk native vlan 99',
    'switchport trunk native vlan 88',
  );
  const res3 = lintCiscoIos(compiled.routerConfig, brokenS3);
  assert.equal(res3.rules.find((r) => r.ruleId === 'IOS-003')?.status, 'error');

  // Rule 4: DHCP excluded range overflows broadcast (.255)
  const brokenR4 = compiled.routerConfig.replace(
    'ip dhcp excluded-address 10.10.1.1 10.10.1.5',
    'ip dhcp excluded-address 10.10.1.1 10.10.1.255',
  );
  const res4 = lintCiscoIos(brokenR4, compiled.switchConfig);
  assert.equal(res4.rules.find((r) => r.ruleId === 'IOS-004')?.status, 'error');

  // Rule 5: DHCP default-router does not match any sub-interface gateway IP
  const brokenR5 = compiled.routerConfig.replace(
    ' default-router 10.10.1.1',
    ' default-router 10.10.1.250',
  );
  const res5 = lintCiscoIos(brokenR5, compiled.switchConfig);
  assert.equal(res5.rules.find((r) => r.ruleId === 'IOS-005')?.status, 'error');

  // Rule 6: Voice port missing spanning-tree portfast
  const brokenS6 = compiled.switchConfig.replace(' spanning-tree portfast\n', '');
  const res6 = lintCiscoIos(compiled.routerConfig, brokenS6);
  assert.equal(res6.rules.find((r) => r.ruleId === 'IOS-006')?.status, 'error');

  // Rule 7: Reserved Cisco VLAN conflict (VLAN 1002)
  const brokenS7 = `${compiled.switchConfig}\nvlan 1002\n name RESERVED_CONFLICT\nexit`;
  const res7 = lintCiscoIos(compiled.routerConfig, brokenS7);
  assert.equal(res7.rules.find((r) => r.ruleId === 'IOS-007')?.status, 'error');
});
