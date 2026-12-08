import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateRecommendedBom,
  computeBomCostSummary,
  formatEtb,
  formatUsd,
} from './bomSizingEngine';
import { buildFullDesignReportMarkdown } from './projectReportExporter';
import {
  BACKUP_FORMAT_ID,
  BACKUP_SCHEMA_VERSION,
  serializeProjectBackup,
  validateAndParseProjectBackup,
} from './projectBackup';
import { buildHararBrewerySample } from '../data/sampleSeeder';
import { calculateVlsm } from './vlsmEngine';
import type { BomItemEntity, VlsmAllocationEntity } from './models';

function buildSampleAllocations(sample: ReturnType<typeof buildHararBrewerySample>): VlsmAllocationEntity[] {
  const res = calculateVlsm(sample.vlsmConfig.baseCidr, sample.departments, sample.vlsmConfig);
  assert.equal(res.status, 'success');
  return res.allocations.map((a, idx) => ({
    id: `vlsm_${idx}`,
    projectId: sample.project.id,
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
}

test('calculateRecommendedBom computes Harar Brewery hardware with 20% spare port headroom, APs, VoIP, and cabling', () => {
  const sample = buildHararBrewerySample(1700000000000);
  const allocs = buildSampleAllocations(sample);

  const singleRes = calculateRecommendedBom({
    project: sample.project,
    departments: sample.departments,
    vlsmAllocations: allocs,
    enableRedundancyHa: false,
  });

  // Harar Brewery: 140 + 60 + 35 + 28 + 18 = 281 projected users
  // Wi-Fi users: 140 + 60 + 28 + 18 = 246 -> ceil(246 / 25) = 10 APs
  // VoIP users: 140 + 60 + 35 + 18 = 253 IP phones
  // Raw ports: 281 + 10 = 291 -> +20% headroom = ceil(291 * 1.2) = 350 ports
  // Switches: floor(350/48)=7 (336), remainder 14 <= 24 -> 7x 48-port + 1x 24-port = 360 ports >= 350
  assert.equal(singleRes.metrics.totalProjectedUsers, 281);
  assert.equal(singleRes.metrics.wifiProjectedUsers, 246);
  assert.equal(singleRes.metrics.voipProjectedUsers, 253);
  assert.equal(singleRes.metrics.recommendedApCount, 10);
  assert.equal(singleRes.metrics.recommendedVoipPhoneCount, 253);
  assert.equal(singleRes.metrics.requiredPortsWithHeadroom, 350);
  assert.equal(singleRes.metrics.switches48PortCount, 7);
  assert.equal(singleRes.metrics.switches24PortCount, 1);
  assert.ok(singleRes.metrics.totalProvisionedPorts >= singleRes.metrics.requiredPortsWithHeadroom);
  assert.equal(singleRes.metrics.routerCount, 1);
  assert.equal(singleRes.metrics.upsCount, 1);
  assert.ok(singleRes.metrics.cat6Boxes305m >= 30);
  assert.equal(singleRes.metrics.patchPanels24Port, Math.ceil(350 / 24));

  // HA Redundancy doubles Router and UPS counts
  const haRes = calculateRecommendedBom({
    project: sample.project,
    departments: sample.departments,
    vlsmAllocations: allocs,
    enableRedundancyHa: true,
  });
  assert.equal(haRes.metrics.routerCount, 2);
  assert.equal(haRes.metrics.upsCount, 2);
});

test('computeBomCostSummary calculates accurate USD/ETB category subtotals and grand total', () => {
  const items: BomItemEntity[] = [
    {
      id: 'b1',
      projectId: 'p1',
      category: 'Router',
      modelName: 'Cisco ISR 4331',
      quantity: 2,
      unitPriceUsd: 2200,
      isManualOverride: false,
      notes: '',
    },
    {
      id: 'b2',
      projectId: 'p1',
      category: 'Switch',
      modelName: 'Catalyst 2960X-24PS',
      quantity: 3,
      unitPriceUsd: 920,
      isManualOverride: true,
      notes: '',
    },
  ];

  const summary = computeBomCostSummary(items, 130);
  assert.equal(summary.grandTotalUsd, 7160);
  assert.equal(summary.grandTotalEtb, 930800);
  assert.equal(summary.totalUnits, 5);
  assert.equal(summary.manualOverrideCount, 1);
  assert.equal(summary.categorySubtotals.length, 2);
  assert.equal(formatUsd(summary.grandTotalUsd), '$7,160.00');
  assert.equal(formatEtb(summary.grandTotalEtb), 'Br 930,800.00');
});

test('validateAndParseProjectBackup round-trips valid backup JSON and rejects corrupted inputs', () => {
  const sample = buildHararBrewerySample(1700000000000);
  const allocs = buildSampleAllocations(sample);
  const sized = calculateRecommendedBom({
    project: sample.project,
    departments: sample.departments,
    vlsmAllocations: allocs,
  });
  const bomItems: BomItemEntity[] = sized.items.map((item, i) => ({
    id: `bom_${i}`,
    projectId: sample.project.id,
    ...item,
    isManualOverride: false,
  }));

  const raw = serializeProjectBackup({
    project: sample.project,
    departments: sample.departments,
    vlsmConfig: sample.vlsmConfig,
    vlsmAllocations: allocs,
    cliOptions: sample.cliOptions,
    bomItems,
  });

  const parsed = validateAndParseProjectBackup(raw);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.data.format, BACKUP_FORMAT_ID);
    assert.equal(parsed.data.schemaVersion, BACKUP_SCHEMA_VERSION);
    assert.equal(parsed.data.project.organizationName, 'Harar Brewery S.C.');
    assert.equal(parsed.data.departments.length, 5);
    assert.equal(parsed.data.bomItems.length, bomItems.length);
  }

  // Malformed JSON
  const badJson = validateAndParseProjectBackup('{ not valid json');
  assert.equal(badJson.ok, false);

  // Wrong format / invalid CIDR / negative BOM price
  const badPayload = validateAndParseProjectBackup(
    JSON.stringify({
      format: 'unknown-app',
      schemaVersion: 99,
      project: { organizationName: '', exchangeRateEtbPerUsd: -5 },
      departments: [],
      vlsmConfig: { baseCidr: '999.999.0.0/33' },
      bomItems: [{ category: 'Router', modelName: 'R1', quantity: -1, unitPriceUsd: -10 }],
    }),
  );
  assert.equal(badPayload.ok, false);
  if (!badPayload.ok) {
    assert.ok(badPayload.errors.length >= 4);
  }
});

test('buildFullDesignReportMarkdown includes all 4 engineering phases (Survey, VLSM, IOS CLI, BOM)', () => {
  const sample = buildHararBrewerySample(1700000000000);
  const allocs = buildSampleAllocations(sample);
  const sized = calculateRecommendedBom({
    project: sample.project,
    departments: sample.departments,
    vlsmAllocations: allocs,
  });
  const bomItems: BomItemEntity[] = sized.items.map((item, i) => ({
    id: `bom_${i}`,
    projectId: sample.project.id,
    ...item,
    isManualOverride: false,
  }));

  const md = buildFullDesignReportMarkdown({
    project: sample.project,
    departments: sample.departments,
    sitePhotos: [
      {
        id: 'photo_1',
        projectId: sample.project.id,
        departmentId: sample.departments[0].id,
        departmentName: sample.departments[0].name,
        localFilePath: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
        caption: 'Plant Floor Wall Rack',
        category: 'MDF/IDF Rack',
        createdAtEpochMs: 1700000000000,
      },
    ],
    vlsmConfig: sample.vlsmConfig,
    vlsmAllocations: allocs,
    cliOptions: sample.cliOptions,
    bomItems,
  });

  assert.ok(sized.metrics.recommendedFiberMeters > 0);
  assert.equal(sized.metrics.recommendedSfpPairs, 1);
  assert.match(md, /# Network Design Engineering Report — Harar Brewery S\.C\./);
  assert.match(md, /## Phase 1 & 2 — Site Survey & Requirements Analysis/);
  assert.match(md, /### Inter-Building GPS Distance & Backbone Media Advisor/);
  assert.match(md, /### Site Survey Photo Evidence Log \(1 Photos\)/);
  assert.match(md, /Plant Floor Wall Rack/);
  assert.match(md, /## Phase 3\.1 — VLSM Subnetting & VLAN Allocation Plan/);
  assert.match(md, /## Phase 4 — Cisco Packet Tracer IOS Configuration/);
  assert.match(md, /hostname R1-CORE/);
  assert.match(md, /hostname SW1-DIST/);
  assert.match(md, /## Phase 5 — Hardware Bill of Materials & Budget Estimate/);
  assert.match(md, /Armored Inter-Building Fiber Optic Cable/);
  assert.match(md, /Grand Total/);
});
