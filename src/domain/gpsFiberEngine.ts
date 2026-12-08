import type { DepartmentEntity, ProjectEntity } from './models';

export const EARTH_RADIUS_METERS = 6_371_000;
export const CABLE_ROUTING_SLACK_FACTOR = 1.25;
export const COPPER_MAX_ROUTED_METERS = 90;
export const MULTIMODE_MAX_ROUTED_METERS = 550;

export type BackboneMediaType =
  | 'CAT6A_COPPER'
  | 'MULTIMODE_OM3_FIBER'
  | 'SINGLEMODE_OS2_FIBER';

export interface GpsPoint {
  latitude: number;
  longitude: number;
}

export interface GpsPinNode extends GpsPoint {
  id: string;
  label: string;
  buildingOrFloor: string;
  role: 'MDF' | 'IDF';
  altitudeMeters: number | null;
  accuracyMeters: number | null;
  capturedAtEpochMs: number | null;
}

export interface InterBuildingLinkAnalysis {
  id: string;
  from: GpsPinNode;
  to: GpsPinNode;
  straightLineMeters: number;
  routedMeters: number;
  mediaType: BackboneMediaType;
  mediaLabel: string;
  rationale: string;
  requiresFiber: boolean;
  recommendedFiberMeters: number;
}

export interface SiteFiberAnalysisSummary {
  pins: GpsPinNode[];
  hasMdfAnchor: boolean;
  links: InterBuildingLinkAnalysis[];
  copperLinkCount: number;
  fiberLinkCount: number;
  totalRecommendedFiberMeters: number;
  recommendedSfpPairs: number;
  requiresSingleMode: boolean;
  requiresMultiMode: boolean;
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function isValidCoordinatePair(
  latitude: number | null | undefined,
  longitude: number | null | undefined,
): boolean {
  if (typeof latitude !== 'number' || typeof longitude !== 'number') return false;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return false;
  return latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180;
}

/**
 * Exact spherical Haversine distance in meters between two WGS84 GPS coordinates.
 */
export function calculateHaversineMeters(a: GpsPoint, b: GpsPoint): number {
  const dLat = toRadians(b.latitude - a.latitude);
  const dLon = toRadians(b.longitude - a.longitude);
  const lat1 = toRadians(a.latitude);
  const lat2 = toRadians(b.latitude);

  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon;
  const clampedH = Math.min(1, Math.max(0, h));
  const c = 2 * Math.atan2(Math.sqrt(clampedH), Math.sqrt(1 - clampedH));

  return Math.round(EARTH_RADIUS_METERS * c * 10) / 10;
}

/**
 * Evaluates an inter-building backbone link using Haversine straight-line distance
 * plus a 25% cable-routing slack factor (risers, conduit bends, termination loops).
 * Recommends Cat6A UTP Copper (<= 90m routed) or Fiber Optic (> 90m routed).
 */
export function evaluateInterBuildingLink(
  from: GpsPinNode,
  to: GpsPinNode,
): InterBuildingLinkAnalysis {
  const straightLineMeters = calculateHaversineMeters(from, to);
  const routedMeters = Math.ceil(straightLineMeters * CABLE_ROUTING_SLACK_FACTOR);

  let mediaType: BackboneMediaType;
  let mediaLabel: string;
  let rationale: string;
  let requiresFiber: boolean;

  if (routedMeters <= COPPER_MAX_ROUTED_METERS) {
    mediaType = 'CAT6A_COPPER';
    mediaLabel = 'Cat6A UTP Copper';
    rationale = `Routed run (${routedMeters}m) is within the ${COPPER_MAX_ROUTED_METERS}m TIA-568 copper permanent link limit.`;
    requiresFiber = false;
  } else if (routedMeters <= MULTIMODE_MAX_ROUTED_METERS) {
    mediaType = 'MULTIMODE_OM3_FIBER';
    mediaLabel = 'Multi-Mode Fiber Optic (OM3/OM4)';
    rationale = `Routed run (${routedMeters}m) exceeds ${COPPER_MAX_ROUTED_METERS}m copper limit; OM3/OM4 multi-mode fiber supports 10G up to 550m.`;
    requiresFiber = true;
  } else {
    mediaType = 'SINGLEMODE_OS2_FIBER';
    mediaLabel = 'Single-Mode Fiber Optic (OS2)';
    rationale = `Long campus run (${routedMeters}m > ${MULTIMODE_MAX_ROUTED_METERS}m) requires OS2 single-mode fiber with 1G/10G LX/LR SFP transceivers.`;
    requiresFiber = true;
  }

  return {
    id: `${from.id}__${to.id}`,
    from,
    to,
    straightLineMeters,
    routedMeters,
    mediaType,
    mediaLabel,
    rationale,
    requiresFiber,
    recommendedFiberMeters: requiresFiber ? routedMeters : 0,
  };
}

/**
 * Computes all inter-building star backbone links from the project's Main Site MDF
 * to each department/building IDF that has captured GPS coordinates.
 */
export function analyzeSiteFiberLinks(
  project: Pick<
    ProjectEntity,
    | 'id'
    | 'organizationName'
    | 'gpsLatitude'
    | 'gpsLongitude'
    | 'gpsAltitudeMeters'
    | 'gpsAccuracyMeters'
    | 'gpsCapturedAtEpochMs'
  > | null,
  departments: Pick<
    DepartmentEntity,
    | 'id'
    | 'name'
    | 'buildingOrFloor'
    | 'gpsLatitude'
    | 'gpsLongitude'
    | 'gpsAltitudeMeters'
    | 'gpsAccuracyMeters'
    | 'gpsCapturedAtEpochMs'
  >[],
): SiteFiberAnalysisSummary {
  const pins: GpsPinNode[] = [];
  let mdfPin: GpsPinNode | null = null;

  if (project && isValidCoordinatePair(project.gpsLatitude, project.gpsLongitude)) {
    mdfPin = {
      id: `mdf_${project.id}`,
      label: 'Main Site MDF',
      buildingOrFloor: project.organizationName.trim() || 'Main MDF',
      role: 'MDF',
      latitude: project.gpsLatitude as number,
      longitude: project.gpsLongitude as number,
      altitudeMeters: project.gpsAltitudeMeters,
      accuracyMeters: project.gpsAccuracyMeters,
      capturedAtEpochMs: project.gpsCapturedAtEpochMs,
    };
    pins.push(mdfPin);
  }

  const idfPins: GpsPinNode[] = [];
  for (const dept of departments) {
    if (isValidCoordinatePair(dept.gpsLatitude, dept.gpsLongitude)) {
      const node: GpsPinNode = {
        id: dept.id,
        label: dept.name,
        buildingOrFloor: dept.buildingOrFloor || 'Building IDF',
        role: 'IDF',
        latitude: dept.gpsLatitude as number,
        longitude: dept.gpsLongitude as number,
        altitudeMeters: dept.gpsAltitudeMeters,
        accuracyMeters: dept.gpsAccuracyMeters,
        capturedAtEpochMs: dept.gpsCapturedAtEpochMs,
      };
      idfPins.push(node);
      pins.push(node);
    }
  }

  const links: InterBuildingLinkAnalysis[] = [];
  if (mdfPin && idfPins.length > 0) {
    for (const idf of idfPins) {
      links.push(evaluateInterBuildingLink(mdfPin, idf));
    }
  } else if (!mdfPin && idfPins.length >= 2) {
    const [anchor, ...others] = idfPins;
    for (const target of others) {
      links.push(evaluateInterBuildingLink(anchor, target));
    }
  }

  let copperLinkCount = 0;
  let fiberLinkCount = 0;
  let totalRecommendedFiberMeters = 0;
  let requiresSingleMode = false;
  let requiresMultiMode = false;

  for (const link of links) {
    if (link.requiresFiber) {
      fiberLinkCount += 1;
      totalRecommendedFiberMeters += link.recommendedFiberMeters;
      if (link.mediaType === 'SINGLEMODE_OS2_FIBER') requiresSingleMode = true;
      if (link.mediaType === 'MULTIMODE_OM3_FIBER') requiresMultiMode = true;
    } else {
      copperLinkCount += 1;
    }
  }

  return {
    pins,
    hasMdfAnchor: Boolean(mdfPin),
    links,
    copperLinkCount,
    fiberLinkCount,
    totalRecommendedFiberMeters,
    recommendedSfpPairs: fiberLinkCount,
    requiresSingleMode,
    requiresMultiMode,
  };
}

export function formatGpsCoords(latitude: number, longitude: number): string {
  const latDir = latitude >= 0 ? 'N' : 'S';
  const lngDir = longitude >= 0 ? 'E' : 'W';
  return `${Math.abs(latitude).toFixed(5)}° ${latDir}, ${Math.abs(longitude).toFixed(5)}° ${lngDir}`;
}
