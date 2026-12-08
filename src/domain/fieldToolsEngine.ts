export type CardinalDirection = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';

export interface OrientationReadingInput {
  webkitCompassHeading?: number | null;
  alpha?: number | null;
  absolute?: boolean;
}

export type NetworkConnectionKind = 'wifi' | 'cellular' | 'ethernet' | 'none' | 'unknown';

export interface NetworkDiagnosticSnapshot {
  online: boolean;
  connectionType: NetworkConnectionKind;
  effectiveType: string | null;
  downlinkMbps: number | null;
  rttMs: number | null;
  source: 'capacitor' | 'web';
}

export interface NetworkBadgeFormatting {
  shortLabel: string;
  compactLabel: string;
  detailLabel: string;
  observedConnectionType: string;
}

/**
 * Normalizes any raw azimuth angle (negative, >360, fractional) into [0, 360).
 */
export function normalizeHeadingDegrees(raw: number): number {
  if (!Number.isFinite(raw)) return 0;
  const wrapped = ((raw % 360) + 360) % 360;
  const rounded = Math.round(wrapped * 10) / 10;
  return rounded >= 360 ? 0 : rounded;
}

/**
 * Maps compass azimuth degrees [0, 360) to 8-point cardinal sector.
 */
export function headingToCardinal(degrees: number): CardinalDirection {
  const normalized = normalizeHeadingDegrees(degrees);
  const sectors: readonly CardinalDirection[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const index = Math.floor(((normalized + 22.5) % 360) / 45);
  return sectors[index] ?? 'N';
}

/**
 * Extracts magnetic/compass heading in degrees [0, 360) from a DeviceOrientationEvent-like object.
 * Prefers `webkitCompassHeading` (iOS Safari) when available; otherwise derives azimuth from `360 - alpha`.
 */
export function extractHeadingFromDeviceOrientation(
  input: OrientationReadingInput,
): number | null {
  if (
    typeof input.webkitCompassHeading === 'number' &&
    Number.isFinite(input.webkitCompassHeading)
  ) {
    return normalizeHeadingDegrees(input.webkitCompassHeading);
  }
  if (typeof input.alpha === 'number' && Number.isFinite(input.alpha)) {
    return normalizeHeadingDegrees(360 - input.alpha);
  }
  return null;
}

/**
 * Formats an azimuth heading into zero-padded degrees + cardinal (e.g., "045° NE").
 */
export function formatAzimuthDisplay(degrees: number): string {
  const normalized = Math.round(normalizeHeadingDegrees(degrees)) % 360;
  const padded = String(normalized).padStart(3, '0');
  return `${padded}° ${headingToCardinal(normalized)}`;
}

/**
 * Formats a locked Point-to-Point wireless bridge / AP alignment bearing note.
 */
export function formatBearingNote(
  headingDegrees: number,
  label: string,
  capturedAtEpochMs?: number,
): string {
  const cleanLabel = label.trim() || 'Point-to-Point Wireless Bridge / AP';
  const azimuth = formatAzimuthDisplay(headingDegrees);
  const dateSuffix =
    typeof capturedAtEpochMs === 'number' && Number.isFinite(capturedAtEpochMs)
      ? ` (${new Date(capturedAtEpochMs).toISOString().slice(0, 16).replace('T', ' ')} UTC)`
      : '';
  return `Bearing ${azimuth} — ${cleanLabel}${dateSuffix}`;
}

/**
 * Formats audio recording duration in seconds as MM:SS.
 */
export function formatAudioDuration(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Formats live Capacitor Network / navigator.connection metadata into user-facing labels
 * for both the Top Bar connectivity pill and Tab 1's observed connection type field.
 */
export function formatNetworkDiagnostic(diag: NetworkDiagnosticSnapshot): NetworkBadgeFormatting {
  if (!diag.online || diag.connectionType === 'none') {
    return {
      shortLabel: 'Offline Ready',
      compactLabel: 'Offline',
      detailLabel: 'Offline Mode — All SQLite, VLSM, CLI & BOM tools run locally on-device.',
      observedConnectionType: 'Offline (No Active WAN)',
    };
  }

  let medium = 'Network';
  if (diag.connectionType === 'wifi') {
    medium = 'Wi-Fi';
  } else if (diag.connectionType === 'cellular') {
    medium = diag.effectiveType ? `Cellular ${diag.effectiveType.toUpperCase()}` : 'Cellular';
  } else if (diag.connectionType === 'ethernet') {
    medium = 'Ethernet';
  } else if (diag.effectiveType) {
    medium = diag.effectiveType.toUpperCase();
  }

  const extras: string[] = [];
  if (typeof diag.downlinkMbps === 'number' && Number.isFinite(diag.downlinkMbps) && diag.downlinkMbps > 0) {
    extras.push(`~${Math.round(diag.downlinkMbps * 10) / 10} Mbps`);
  }
  if (typeof diag.rttMs === 'number' && Number.isFinite(diag.rttMs) && diag.rttMs > 0) {
    extras.push(`${Math.round(diag.rttMs)}ms RTT`);
  }

  const shortLabel = medium === 'Network' ? 'Online' : `Online (${medium})`;
  const compactLabel = medium === 'Network' ? 'Online' : medium;
  const observedConnectionType =
    extras.length > 0 ? `${medium} (${extras.join(', ')})` : medium;
  const detailLabel =
    extras.length > 0
      ? `${shortLabel} · ${extras.join(' · ')}`
      : `${shortLabel} · Offline SQLite workspace synced locally.`;

  return {
    shortLabel,
    compactLabel,
    detailLabel,
    observedConnectionType,
  };
}
