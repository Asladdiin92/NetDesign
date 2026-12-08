import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeSiteFiberLinks,
  CABLE_ROUTING_SLACK_FACTOR,
  calculateHaversineMeters,
  COPPER_MAX_ROUTED_METERS,
  evaluateInterBuildingLink,
  formatGpsCoords,
  type GpsPinNode,
} from './gpsFiberEngine';

function makePin(id: string, label: string, lat: number, lng: number, role: 'MDF' | 'IDF' = 'IDF'): GpsPinNode {
  return {
    id,
    label,
    buildingOrFloor: label,
    role,
    latitude: lat,
    longitude: lng,
    altitudeMeters: 1885,
    accuracyMeters: 5,
    capturedAtEpochMs: 1700000000000,
  };
}

test('calculateHaversineMeters returns 0 for identical coordinates and accurate meter distance for known Harar separation', () => {
  const origin = { latitude: 9.3138, longitude: 42.1182 };
  assert.equal(calculateHaversineMeters(origin, origin), 0);

  // ~0.001 degree latitude is ~111.2m
  const north = { latitude: 9.3148, longitude: 42.1182 };
  const dist = calculateHaversineMeters(origin, north);
  assert.ok(dist >= 110 && dist <= 112.5, `Expected ~111.2m, got ${dist}m`);
});

test('evaluateInterBuildingLink applies 25% cable-routing slack and enforces exact 90m copper-vs-fiber threshold', () => {
  const mdf = makePin('mdf', 'Admin MDF', 9.3138, 42.1182, 'MDF');

  // ~70m straight -> ceil(70 * 1.25) = 88m <= 90m -> Cat6A Copper
  const nearIdf = makePin('idf1', 'Lab IDF', 9.31443, 42.1182, 'IDF');
  const nearLink = evaluateInterBuildingLink(mdf, nearIdf);
  assert.equal(nearLink.routedMeters, Math.ceil(nearLink.straightLineMeters * CABLE_ROUTING_SLACK_FACTOR));
  assert.ok(nearLink.routedMeters <= COPPER_MAX_ROUTED_METERS);
  assert.equal(nearLink.mediaType, 'CAT6A_COPPER');
  assert.equal(nearLink.requiresFiber, false);
  assert.equal(nearLink.recommendedFiberMeters, 0);

  // ~74m straight -> ceil(74 * 1.25) = 93m > 90m -> Multi-Mode Fiber Optic
  const midIdf = makePin('idf2', 'Bottling Plant IDF', 9.31447, 42.1182, 'IDF');
  const midLink = evaluateInterBuildingLink(mdf, midIdf);
  assert.ok(midLink.routedMeters > COPPER_MAX_ROUTED_METERS);
  assert.equal(midLink.mediaType, 'MULTIMODE_OM3_FIBER');
  assert.equal(midLink.requiresFiber, true);
  assert.equal(midLink.recommendedFiberMeters, midLink.routedMeters);

  // ~600m straight -> > 550m routed -> Single-Mode OS2 Fiber Optic
  const farIdf = makePin('idf3', 'Remote Gatehouse', 9.3192, 42.1182, 'IDF');
  const farLink = evaluateInterBuildingLink(mdf, farIdf);
  assert.equal(farLink.mediaType, 'SINGLEMODE_OS2_FIBER');
  assert.equal(farLink.requiresFiber, true);
  assert.ok(farLink.recommendedFiberMeters > 700);
});

test('analyzeSiteFiberLinks aggregates MDF-to-IDF links, copper/fiber counts, and total fiber meters', () => {
  const summary = analyzeSiteFiberLinks(
    {
      id: 'p1',
      organizationName: 'Harar Brewery S.C.',
      gpsLatitude: 9.3138,
      gpsLongitude: 42.1182,
      gpsAltitudeMeters: 1885,
      gpsAccuracyMeters: 6,
      gpsCapturedAtEpochMs: 1700000000000,
    },
    [
      {
        id: 'd1',
        name: 'Production & Bottling',
        buildingOrFloor: 'Plant Floor',
        gpsLatitude: 9.31485,
        gpsLongitude: 42.11905,
        gpsAltitudeMeters: 1882,
        gpsAccuracyMeters: 5,
        gpsCapturedAtEpochMs: 1700000001000,
      },
      {
        id: 'd2',
        name: 'Quality Control & Lab',
        buildingOrFloor: 'Lab Wing',
        gpsLatitude: 9.31425,
        gpsLongitude: 42.11838,
        gpsAltitudeMeters: 1884,
        gpsAccuracyMeters: 5,
        gpsCapturedAtEpochMs: 1700000002000,
      },
      {
        id: 'd3',
        name: 'Finance & Admin',
        buildingOrFloor: 'Admin Block',
        gpsLatitude: null,
        gpsLongitude: null,
        gpsAltitudeMeters: null,
        gpsAccuracyMeters: null,
        gpsCapturedAtEpochMs: null,
      },
    ],
  );

  assert.equal(summary.hasMdfAnchor, true);
  assert.equal(summary.pins.length, 3);
  assert.equal(summary.links.length, 2);
  assert.equal(summary.fiberLinkCount, 1);
  assert.equal(summary.copperLinkCount, 1);
  assert.equal(summary.recommendedSfpPairs, 1);
  assert.ok(summary.totalRecommendedFiberMeters > 150);
  assert.equal(formatGpsCoords(9.3138, 42.1182), '9.31380° N, 42.11820° E');
});
