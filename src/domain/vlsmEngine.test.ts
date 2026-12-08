import test from 'node:test';
import assert from 'node:assert/strict';
import { buildHararBrewerySample, createDefaultVlsmConfig } from '../data/sampleSeeder';
import type { DepartmentEntity } from './models';
import { calculateVlsm, parseCidr } from './vlsmEngine';
import { formatVlsmCsv, formatVlsmMarkdownTable } from './vlsmExporter';

test('parseCidr normalizes host bits and rejects invalid CIDR strings', () => {
  const normalized = parseCidr('192.168.10.55/24');
  assert.equal(normalized.ok, true);
  if (normalized.ok) {
    assert.equal(normalized.value.wasNormalized, true);
    assert.equal(normalized.value.normalizedCidr, '192.168.10.0/24');
    assert.equal(normalized.value.totalAddresses, 256);
  }

  const exact = parseCidr('10.10.0.0/22');
  assert.equal(exact.ok, true);
  if (exact.ok) {
    assert.equal(exact.value.wasNormalized, false);
    assert.equal(exact.value.totalAddresses, 1024);
  }

  assert.equal(parseCidr('192.168.10.0').ok, false);
  assert.equal(parseCidr('192.168.10.0/31').ok, false);
  assert.equal(parseCidr('192.168.10.0/7').ok, false);
  assert.equal(parseCidr('192.168.300.0/24').ok, false);
});

test('calculateVlsm satisfies exact boundary math (1->/30, 62->/26, 63->/25) and sorts strictly descending', () => {
  const cfg = {
    ...createDefaultVlsmConfig('proj_test', '192.168.10.0/24'),
    includeMgmtSubnet: false,
    wanP2pLinksCount: 0,
  };

  const departments: DepartmentEntity[] = [
    {
      id: 'd1',
      projectId: 'proj_test',
      name: 'Tiny Kiosk',
      buildingOrFloor: 'Gate',
      currentPcs: 1,
      projectedUsers: 1,
      voipRequired: false,
      wifiRequired: false,
      gpsLatitude: null,
      gpsLongitude: null,
      gpsAltitudeMeters: null,
      gpsAccuracyMeters: null,
      gpsCapturedAtEpochMs: null,
      sortOrder: 0,
    },
    {
      id: 'd2',
      projectId: 'proj_test',
      name: 'Exact 62 Lab',
      buildingOrFloor: 'Lab',
      currentPcs: 40,
      projectedUsers: 62,
      voipRequired: false,
      wifiRequired: true,
      gpsLatitude: null,
      gpsLongitude: null,
      gpsAltitudeMeters: null,
      gpsAccuracyMeters: null,
      gpsCapturedAtEpochMs: null,
      sortOrder: 1,
    },
    {
      id: 'd3',
      projectId: 'proj_test',
      name: 'Hall 63 Users',
      buildingOrFloor: 'Hall',
      currentPcs: 50,
      projectedUsers: 63,
      voipRequired: false,
      wifiRequired: true,
      gpsLatitude: null,
      gpsLongitude: null,
      gpsAltitudeMeters: null,
      gpsAccuracyMeters: null,
      gpsCapturedAtEpochMs: null,
      sortOrder: 2,
    },
    {
      id: 'd4',
      projectId: 'proj_test',
      name: 'Zero Users Storage',
      buildingOrFloor: 'Basement',
      currentPcs: 0,
      projectedUsers: 0,
      voipRequired: false,
      wifiRequired: false,
      gpsLatitude: null,
      gpsLongitude: null,
      gpsAltitudeMeters: null,
      gpsAccuracyMeters: null,
      gpsCapturedAtEpochMs: null,
      sortOrder: 3,
    },
  ];

  const result = calculateVlsm('192.168.10.0/24', departments, cfg);
  assert.equal(result.status, 'success');
  if (result.status !== 'success') return;

  // 0-user row must be filtered out -> 3 subnets left
  assert.equal(result.allocations.length, 3);

  // Strict descending order: 63 (/25), 62 (/26), 1 (/30)
  assert.equal(result.allocations[0].label, 'Hall 63 Users');
  assert.equal(result.allocations[0].cidrPrefix, 25);
  assert.equal(result.allocations[0].allocatedHosts, 126);
  assert.equal(result.allocations[0].networkAddress, '192.168.10.0');
  assert.equal(result.allocations[0].broadcastAddress, '192.168.10.127');

  assert.equal(result.allocations[1].label, 'Exact 62 Lab');
  assert.equal(result.allocations[1].cidrPrefix, 26);
  assert.equal(result.allocations[1].allocatedHosts, 62);
  assert.equal(result.allocations[1].networkAddress, '192.168.10.128');
  assert.equal(result.allocations[1].broadcastAddress, '192.168.10.191');

  assert.equal(result.allocations[2].label, 'Tiny Kiosk');
  assert.equal(result.allocations[2].cidrPrefix, 30);
  assert.equal(result.allocations[2].allocatedHosts, 2);
  assert.equal(result.allocations[2].networkAddress, '192.168.10.192');
  assert.equal(result.allocations[2].firstUsableIp, '192.168.10.193');
  assert.equal(result.allocations[2].lastUsableIp, '192.168.10.194');
  assert.equal(result.allocations[2].broadcastAddress, '192.168.10.195');
});

test('calculateVlsm uses currentPcs fallback when projectedUsers is 0 and tie-breaks deterministically', () => {
  const cfg = {
    ...createDefaultVlsmConfig('proj_tie', '192.168.10.0/24'),
    includeMgmtSubnet: false,
    wanP2pLinksCount: 0,
  };

  const departments: DepartmentEntity[] = [
    {
      id: 'b',
      projectId: 'proj_tie',
      name: 'Warehouse B',
      buildingOrFloor: 'Depot',
      currentPcs: 20,
      projectedUsers: 0, // falls back to 20 currentPcs
      voipRequired: false,
      wifiRequired: false,
      gpsLatitude: null,
      gpsLongitude: null,
      gpsAltitudeMeters: null,
      gpsAccuracyMeters: null,
      gpsCapturedAtEpochMs: null,
      sortOrder: 0,
    },
    {
      id: 'a',
      projectId: 'proj_tie',
      name: 'Admin A',
      buildingOrFloor: 'Main',
      currentPcs: 10,
      projectedUsers: 20,
      voipRequired: false,
      wifiRequired: false,
      gpsLatitude: null,
      gpsLongitude: null,
      gpsAltitudeMeters: null,
      gpsAccuracyMeters: null,
      gpsCapturedAtEpochMs: null,
      sortOrder: 1,
    },
  ];

  const result = calculateVlsm('192.168.10.0/24', departments, cfg);
  assert.equal(result.status, 'success');
  if (result.status !== 'success') return;

  assert.equal(result.allocations.length, 2);
  // Tie-break alphabetically by label: Admin A before Warehouse B
  assert.equal(result.allocations[0].label, 'Admin A');
  assert.equal(result.allocations[1].label, 'Warehouse B');
  assert.equal(result.allocations[1].neededHosts, 20);
});

test('Harar Brewery S.C. preset allocates 8 non-overlapping subnets using 724/1024 addresses', () => {
  const { project, departments, vlsmConfig } = buildHararBrewerySample(1700000000000);
  const result = calculateVlsm(vlsmConfig.baseCidr, departments, vlsmConfig);

  assert.equal(result.status, 'success');
  if (result.status !== 'success') return;

  assert.equal(result.allocations.length, 8);
  assert.equal(result.usedAddresses, 724);
  assert.equal(result.totalAddresses, 1024);
  assert.equal(result.remainingAddresses, 300);

  // Verify zero overlaps and power-of-2 alignment across all subnets
  const { allocations } = result;
  for (let i = 0; i < allocations.length; i += 1) {
    const curr: (typeof allocations)[number] = allocations[i];
    assert.equal(curr.networkUnsigned % curr.blockSize, 0);
    if (i > 0) {
      const prev: (typeof allocations)[number] = allocations[i - 1];
      assert.ok(
        curr.networkUnsigned > prev.broadcastUnsigned,
        `Overlap detected between ${prev.label} and ${curr.label}`,
      );
    }
  }

  // Verify VLAN assignments
  const prod = result.allocations.find((a) => a.label === 'Production & Bottling');
  const voice = result.allocations.find((a) => a.label === 'Campus Voice (Shared)');
  const logistics = result.allocations.find((a) => a.label === 'Logistics & Warehouse');
  const mgmt = result.allocations.find((a) => a.label === 'Network Management');
  const wan = result.allocations.find((a) => a.label === 'WAN Link #1 (P2P)');

  assert.equal(prod?.dataVlanId, 10);
  assert.equal(prod?.voiceVlanId, 100);
  assert.equal(voice?.dataVlanId, 100);
  assert.equal(voice?.neededHosts, 253);
  assert.equal(logistics?.dataVlanId, 40);
  assert.equal(logistics?.voiceVlanId, null);
  assert.equal(mgmt?.dataVlanId, 999);
  assert.equal(mgmt?.cidrPrefix, 28);
  assert.equal(wan?.cidrPrefix, 30);

  // Verify Markdown and CSV exporters
  const md = formatVlsmMarkdownTable(project, result);
  assert.ok(md.includes('10.10.0.0/22'));
  assert.ok(md.includes('Production & Bottling'));
  assert.ok(md.includes('VLAN 10'));
  assert.ok(md.includes('VLAN 100'));

  const csv = formatVlsmCsv(result.allocations);
  const csvLines = csv.split('\n');
  assert.equal(csvLines.length, 9); // header + 8 subnets
  assert.ok(csvLines[0].includes('Network Address,Gateway IP,First Usable IP'));
});

test('calculateVlsm detects overflow and recommends the exact minimum fitting prefix', () => {
  const { departments, vlsmConfig } = buildHararBrewerySample(1700000000000);
  const result = calculateVlsm('192.168.10.0/24', departments, vlsmConfig);

  assert.equal(result.status, 'overflow');
  if (result.status !== 'overflow') return;

  assert.equal(result.availableAddresses, 256);
  assert.equal(result.requiredAddresses, 724);
  assert.equal(result.recommendedPrefix, 22);
  assert.equal(result.recommendedBaseCidr, '192.168.8.0/22');

  // Applying the recommended base CIDR must immediately succeed
  const recovered = calculateVlsm(result.recommendedBaseCidr, departments, vlsmConfig);
  assert.equal(recovered.status, 'success');
});
