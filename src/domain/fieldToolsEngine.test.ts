import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractHeadingFromDeviceOrientation,
  formatAudioDuration,
  formatAzimuthDisplay,
  formatBearingNote,
  formatNetworkDiagnostic,
  headingToCardinal,
  normalizeHeadingDegrees,
} from './fieldToolsEngine';

test('normalizeHeadingDegrees wraps negative, over-360, and edge angles cleanly', () => {
  assert.equal(normalizeHeadingDegrees(0), 0);
  assert.equal(normalizeHeadingDegrees(360), 0);
  assert.equal(normalizeHeadingDegrees(359.96), 0);
  assert.equal(normalizeHeadingDegrees(-90), 270);
  assert.equal(normalizeHeadingDegrees(405.4), 45.4);
  assert.equal(normalizeHeadingDegrees(Number.NaN), 0);
});

test('headingToCardinal maps all 8 compass sectors accurately', () => {
  assert.equal(headingToCardinal(0), 'N');
  assert.equal(headingToCardinal(355), 'N');
  assert.equal(headingToCardinal(22.5), 'NE');
  assert.equal(headingToCardinal(45), 'NE');
  assert.equal(headingToCardinal(90), 'E');
  assert.equal(headingToCardinal(135), 'SE');
  assert.equal(headingToCardinal(180), 'S');
  assert.equal(headingToCardinal(225), 'SW');
  assert.equal(headingToCardinal(270), 'W');
  assert.equal(headingToCardinal(315), 'NW');
});

test('extractHeadingFromDeviceOrientation prefers webkitCompassHeading and falls back to 360 - alpha', () => {
  assert.equal(
    extractHeadingFromDeviceOrientation({ webkitCompassHeading: 128.4, alpha: 10 }),
    128.4,
  );
  assert.equal(extractHeadingFromDeviceOrientation({ alpha: 315 }), 45);
  assert.equal(extractHeadingFromDeviceOrientation({ alpha: 0 }), 0);
  assert.equal(extractHeadingFromDeviceOrientation({ alpha: null }), null);
});

test('formatAzimuthDisplay and formatBearingNote produce readable engineering strings', () => {
  assert.equal(formatAzimuthDisplay(5), '005° N');
  assert.equal(formatAzimuthDisplay(247), '247° SW');
  assert.equal(formatAzimuthDisplay(248), '248° W');
  const note = formatBearingNote(45, 'Admin MDF → Bottling Plant Bridge', 1735689600000);
  assert.match(note, /^Bearing 045° NE — Admin MDF → Bottling Plant Bridge/);
  assert.match(note, /2025-01-01 00:00 UTC/);
});

test('formatAudioDuration formats seconds into MM:SS', () => {
  assert.equal(formatAudioDuration(0), '00:00');
  assert.equal(formatAudioDuration(-5), '00:00');
  assert.equal(formatAudioDuration(9), '00:09');
  assert.equal(formatAudioDuration(65), '01:05');
  assert.equal(formatAudioDuration(602.9), '10:02');
});

test('formatNetworkDiagnostic handles Offline Ready, Wi-Fi, and Cellular metadata', () => {
  const offline = formatNetworkDiagnostic({
    online: false,
    connectionType: 'none',
    effectiveType: null,
    downlinkMbps: null,
    rttMs: null,
    source: 'capacitor',
  });
  assert.equal(offline.shortLabel, 'Offline Ready');
  assert.equal(offline.observedConnectionType, 'Offline (No Active WAN)');

  const wifi = formatNetworkDiagnostic({
    online: true,
    connectionType: 'wifi',
    effectiveType: '4g',
    downlinkMbps: 18.5,
    rttMs: 42,
    source: 'capacitor',
  });
  assert.equal(wifi.shortLabel, 'Online (Wi-Fi)');
  assert.equal(wifi.observedConnectionType, 'Wi-Fi (~18.5 Mbps, 42ms RTT)');

  const cellular = formatNetworkDiagnostic({
    online: true,
    connectionType: 'cellular',
    effectiveType: '4g',
    downlinkMbps: 6.2,
    rttMs: 110,
    source: 'web',
  });
  assert.equal(cellular.shortLabel, 'Online (Cellular 4G)');
  assert.equal(cellular.observedConnectionType, 'Cellular 4G (~6.2 Mbps, 110ms RTT)');
});
