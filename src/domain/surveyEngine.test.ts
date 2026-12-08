import test from 'node:test';
import assert from 'node:assert/strict';
import { buildHararBrewerySample } from '../data/sampleSeeder';
import {
  calculateDepartmentGrowthPct,
  computeSurveyTotals,
  estimateInstitutionalBandwidth,
  formatSurveySummaryMarkdown,
  resolveEffectiveLocation,
  sanitizeCiscoIdentifier,
  validateDepartmentDraft,
} from './surveyEngine';

test('sanitizeCiscoIdentifier converts department names into Packet Tracer-safe uppercase tokens', () => {
  assert.equal(sanitizeCiscoIdentifier('Quality Control & Lab'), 'QUALITY_CONTROL_LAB');
  assert.equal(sanitizeCiscoIdentifier('  Production & Bottling  '), 'PRODUCTION_BOTTLING');
  assert.equal(
    sanitizeCiscoIdentifier('Very Long Institutional Research Department Name'),
    'VERY_LONG_INSTITUTIONAL',
  );
  assert.equal(sanitizeCiscoIdentifier('   ---   '), 'DEPT');
});

test('calculateDepartmentGrowthPct handles zero and positive PC baselines', () => {
  assert.equal(calculateDepartmentGrowthPct(0, 25), 100);
  assert.equal(calculateDepartmentGrowthPct(50, 100), 100);
  assert.equal(calculateDepartmentGrowthPct(40, 30), -25);
});

test('Harar Brewery S.C. sample totals and bandwidth recommendation match specification formula', () => {
  const { project, departments } = buildHararBrewerySample(1700000000000);
  const totals = computeSurveyTotals(departments);

  assert.equal(totals.departmentCount, 5);
  assert.equal(totals.totalCurrentPcs, 134);
  assert.equal(totals.totalProjectedUsers, 281);
  assert.equal(totals.voipDepartmentCount, 4);
  assert.equal(totals.wifiDepartmentCount, 4);
  assert.equal(totals.totalVoipUsers, 253);

  // B_rec = (281 * 1.5 * 0.35) + (253 * 0.1 * 0.25) = 147.525 + 6.325 = 153.85 Mbps
  const advisory = estimateInstitutionalBandwidth(project.currentBandwidthMbps, departments);
  assert.equal(advisory.recommendedMbps, 153.85);
  assert.equal(advisory.status, 'upgrade_required');

  // Tight threshold (50%..100%)
  const tightAdvisory = estimateInstitutionalBandwidth(100, departments);
  assert.equal(tightAdvisory.status, 'tight');

  // Adequate threshold (>= 100%)
  const adequateAdvisory = estimateInstitutionalBandwidth(160, departments);
  assert.equal(adequateAdvisory.status, 'adequate');
});

test('validateDepartmentDraft enforces required unique names, valid counts, and non-blocking downsizing warning', () => {
  const { departments } = buildHararBrewerySample(1700000000000);

  const blankResult = validateDepartmentDraft(
    {
      name: '   ',
      buildingOrFloor: 'Main',
      currentPcs: -1,
      projectedUsers: 0,
      voipRequired: false,
      wifiRequired: true,
    },
    departments,
  );
  assert.equal(blankResult.isValid, false);
  assert.ok(blankResult.errors.name);
  assert.ok(blankResult.errors.currentPcs);
  assert.ok(blankResult.errors.projectedUsers);

  const dupResult = validateDepartmentDraft(
    {
      name: 'finance & admin',
      buildingOrFloor: 'Admin Block',
      currentPcs: 10,
      projectedUsers: 20,
      voipRequired: true,
      wifiRequired: true,
    },
    departments,
  );
  assert.equal(dupResult.isValid, false);
  assert.ok(dupResult.errors.name?.includes('already exists'));

  const downsizeResult = validateDepartmentDraft(
    {
      name: 'Security Gate',
      buildingOrFloor: 'Entrance',
      currentPcs: 12,
      projectedUsers: 8,
      voipRequired: true,
      wifiRequired: false,
    },
    departments,
  );
  assert.equal(downsizeResult.isValid, true);
  assert.equal(downsizeResult.warnings.length, 1);
});

test('formatSurveySummaryMarkdown renders organization profile, bottlenecks, totals, and all departments', () => {
  const { project, departments } = buildHararBrewerySample(1700000000000);
  project.location = 'Custom';
  project.customLocation = 'Babile Industrial Zone';

  assert.equal(resolveEffectiveLocation(project), 'Babile Industrial Zone');

  const md = formatSurveySummaryMarkdown(project, departments, new Date('2026-12-07T00:00:00Z'));
  assert.ok(md.includes('Harar Brewery S.C.'));
  assert.ok(md.includes('Babile Industrial Zone'));
  assert.ok(md.includes('Flat broadcast domain causing ARP storms'));
  assert.ok(md.includes('| Production & Bottling | Plant Floor | 65 | 140 |'));
  assert.ok(md.includes('**Totals (5 Depts)**'));
  assert.ok(md.includes('153.9 Mbps'));
  assert.ok(md.includes('WAN Circuit Upgrade Required'));
});
