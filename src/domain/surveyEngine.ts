import type {
  AudioMemoEntity,
  CompassBearingEntity,
  DepartmentDraft,
  DepartmentEntity,
  ProjectEntity,
  SitePhotoEntity,
} from './models';
import { formatAudioDuration, formatAzimuthDisplay } from './fieldToolsEngine';
import { analyzeSiteFiberLinks, formatGpsCoords } from './gpsFiberEngine';

export type BandwidthStatus = 'adequate' | 'tight' | 'upgrade_required';

export interface BandwidthAdvisory {
  currentMbps: number;
  recommendedMbps: number;
  dataComponentMbps: number;
  voipComponentMbps: number;
  status: BandwidthStatus;
  statusLabel: string;
  summaryText: string;
}

export interface SurveyTotals {
  departmentCount: number;
  totalCurrentPcs: number;
  totalProjectedUsers: number;
  overallGrowthPct: number;
  voipDepartmentCount: number;
  wifiDepartmentCount: number;
  poeDepartmentCount: number;
  totalVoipUsers: number;
  totalWifiUsers: number;
  estimatedWirelessAps: number;
}

export interface DepartmentValidationResult {
  isValid: boolean;
  errors: {
    name?: string;
    currentPcs?: string;
    projectedUsers?: string;
  };
  warnings: string[];
}

/**
 * Converts any department name into a Cisco Packet Tracer-safe uppercase token:
 * non-alphanumeric runs -> '_', trim edge '_', uppercase, max 24 chars.
 */
export function sanitizeCiscoIdentifier(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase();
  if (!cleaned) return 'DEPT';
  return cleaned.slice(0, 24).replace(/_+$/g, '') || 'DEPT';
}

export function resolveEffectiveLocation(project: ProjectEntity): string {
  if (project.location === 'Custom') {
    const custom = project.customLocation.trim();
    return custom.length > 0 ? custom : 'Custom Location (Unspecified)';
  }
  return project.location;
}

/**
 * Exact Phase 2 department growth formula:
 * G_i = 100% if currentPcs == 0 else ((projectedUsers - currentPcs) / currentPcs) * 100%
 */
export function calculateDepartmentGrowthPct(currentPcs: number, projectedUsers: number): number {
  if (currentPcs <= 0) {
    return projectedUsers > 0 ? 100 : 0;
  }
  return ((projectedUsers - currentPcs) / currentPcs) * 100;
}

export function formatSignedPct(pct: number): string {
  const rounded = Math.round(pct * 10) / 10;
  const formatted = Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(1);
  return rounded > 0 ? `+${formatted}%` : `${formatted}%`;
}

export function computeSurveyTotals(departments: DepartmentEntity[]): SurveyTotals {
  let totalCurrentPcs = 0;
  let totalProjectedUsers = 0;
  let voipDepartmentCount = 0;
  let wifiDepartmentCount = 0;
  let poeDepartmentCount = 0;
  let totalVoipUsers = 0;
  let totalWifiUsers = 0;
  let estimatedWirelessAps = 0;

  for (const dept of departments) {
    totalCurrentPcs += dept.currentPcs;
    totalProjectedUsers += dept.projectedUsers;
    if (dept.voipRequired) {
      voipDepartmentCount += 1;
      totalVoipUsers += dept.projectedUsers;
    }
    if (dept.wifiRequired) {
      wifiDepartmentCount += 1;
      totalWifiUsers += dept.projectedUsers;
      estimatedWirelessAps += Math.max(1, Math.ceil(dept.projectedUsers / 25));
    }
    if (dept.voipRequired || dept.wifiRequired) {
      poeDepartmentCount += 1;
    }
  }

  return {
    departmentCount: departments.length,
    totalCurrentPcs,
    totalProjectedUsers,
    overallGrowthPct: calculateDepartmentGrowthPct(totalCurrentPcs, totalProjectedUsers),
    voipDepartmentCount,
    wifiDepartmentCount,
    poeDepartmentCount,
    totalVoipUsers,
    totalWifiUsers,
    estimatedWirelessAps,
  };
}

export function formatMbps(value: number): string {
  const rounded = Math.round((value + Number.EPSILON) * 10) / 10;
  return rounded.toFixed(1);
}

/**
 * Offline Institutional Bandwidth Recommendation Formula:
 * B_rec = (sum(U_i) * 1.5 Mbps * 0.35) + (sum(U_voip) * 0.1 Mbps * 0.25)
 */
export function estimateInstitutionalBandwidth(
  currentBandwidthMbps: number,
  departments: DepartmentEntity[],
): BandwidthAdvisory {
  const safeCurrent = Number.isFinite(currentBandwidthMbps)
    ? Math.max(0, currentBandwidthMbps)
    : 0;
  const totals = computeSurveyTotals(departments);

  const dataComponentMbps = totals.totalProjectedUsers * 1.5 * 0.35;
  const voipComponentMbps = totals.totalVoipUsers * 0.1 * 0.25;
  const recommendedMbps = Math.round((dataComponentMbps + voipComponentMbps) * 100) / 100;

  if (departments.length === 0 || recommendedMbps === 0) {
    return {
      currentMbps: safeCurrent,
      recommendedMbps: 0,
      dataComponentMbps: 0,
      voipComponentMbps: 0,
      status: 'adequate',
      statusLabel: 'Pending Departments',
      summaryText: 'Add departments to calculate recommended WAN capacity.',
    };
  }

  let status: BandwidthStatus;
  let statusLabel: string;
  let summaryText: string;

  if (safeCurrent >= recommendedMbps) {
    status = 'adequate';
    statusLabel = 'Adequate';
    summaryText = `Current ${safeCurrent} Mbps meets projected demand (${formatMbps(recommendedMbps)} Mbps).`;
  } else if (safeCurrent >= 0.5 * recommendedMbps) {
    status = 'tight';
    statusLabel = 'Tight';
    summaryText = `Current ${safeCurrent} Mbps covers ${Math.round((safeCurrent / recommendedMbps) * 100)}% of recommended ${formatMbps(recommendedMbps)} Mbps.`;
  } else {
    status = 'upgrade_required';
    statusLabel = 'Upgrade Required';
    summaryText = `Current ${safeCurrent} Mbps is below 50% of recommended ${formatMbps(recommendedMbps)} Mbps.`;
  }

  return {
    currentMbps: safeCurrent,
    recommendedMbps,
    dataComponentMbps: Math.round(dataComponentMbps * 100) / 100,
    voipComponentMbps: Math.round(voipComponentMbps * 100) / 100,
    status,
    statusLabel,
    summaryText,
  };
}

export function validateDepartmentDraft(
  draft: DepartmentDraft,
  existingDepartments: DepartmentEntity[],
  editingDepartmentId?: string | null,
): DepartmentValidationResult {
  const errors: DepartmentValidationResult['errors'] = {};
  const warnings: string[] = [];

  const trimmedName = draft.name.trim();
  if (!trimmedName) {
    errors.name = 'Department name is required.';
  } else {
    const duplicate = existingDepartments.find(
      (dept) =>
        dept.id !== editingDepartmentId &&
        dept.name.trim().toLowerCase() === trimmedName.toLowerCase(),
    );
    if (duplicate) {
      errors.name = `A department named "${duplicate.name}" already exists in this project.`;
    }
  }

  if (!Number.isFinite(draft.currentPcs) || draft.currentPcs < 0 || !Number.isInteger(draft.currentPcs)) {
    errors.currentPcs = 'Current PCs must be a whole number of 0 or greater.';
  }

  if (
    !Number.isFinite(draft.projectedUsers) ||
    draft.projectedUsers < 1 ||
    !Number.isInteger(draft.projectedUsers)
  ) {
    errors.projectedUsers = '3–5 year projected users must be at least 1.';
  }

  if (
    !errors.currentPcs &&
    !errors.projectedUsers &&
    draft.projectedUsers < draft.currentPcs
  ) {
    warnings.push(
      `Projected users (${draft.projectedUsers}) is lower than current PCs (${draft.currentPcs}). Verify downsizing or adjust projection.`,
    );
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    warnings,
  };
}

export function buildDesignDrivers(
  project: ProjectEntity,
  departments: DepartmentEntity[],
  totals: SurveyTotals,
  bandwidth: BandwidthAdvisory,
): string[] {
  const drivers: string[] = [];

  if (departments.length === 0) {
    drivers.push('No departments captured yet; add operational units before Phase 3 VLSM sizing.');
    return drivers;
  }

  if (totals.poeDepartmentCount > 0) {
    drivers.push(
      `PoE+ Access Layer Required: ${totals.poeDepartmentCount} of ${totals.departmentCount} departments require VoIP or Wi-Fi endpoints.`,
    );
  } else {
    drivers.push('Standard Non-PoE Access Layer: No VoIP or Wi-Fi endpoints requested.');
  }

  if (totals.wifiDepartmentCount > 0) {
    drivers.push(
      `Wireless Coverage Zones: ${totals.wifiDepartmentCount} Wi-Fi departments (${totals.totalWifiUsers} projected users) require an estimated ${totals.estimatedWirelessAps} dual-band Access Points (1 AP / 25 users).`,
    );
  }

  if (totals.voipDepartmentCount > 0) {
    drivers.push(
      `VoIP Segmentation & QoS: ${totals.voipDepartmentCount} departments (${totals.totalVoipUsers} projected phones) require dedicated Voice VLAN, Option 150 TFTP, and Port Security maximum >= 2.`,
    );
  }

  if (bandwidth.status === 'upgrade_required') {
    drivers.push(
      `WAN Circuit Upgrade Required: Upgrade ${project.ispName || 'ISP'} uplink from ${bandwidth.currentMbps} Mbps to at least ${Math.ceil(bandwidth.recommendedMbps)} Mbps to support 3–5 year projected users.`,
    );
  } else if (bandwidth.status === 'tight') {
    drivers.push(
      `WAN Capacity Advisory (Tight): Current ${bandwidth.currentMbps} Mbps circuit should be monitored and scheduled for expansion toward ${Math.ceil(bandwidth.recommendedMbps)} Mbps.`,
    );
  } else {
    drivers.push(
      `WAN Capacity Adequate: Existing ${bandwidth.currentMbps} Mbps uplink covers the recommended ${formatMbps(bandwidth.recommendedMbps)} Mbps baseline.`,
    );
  }

  return drivers;
}

export function formatSurveySummaryMarkdown(
  project: ProjectEntity,
  departments: DepartmentEntity[],
  generatedAt: Date = new Date(),
  sitePhotos: SitePhotoEntity[] = [],
  audioMemos: AudioMemoEntity[] = [],
  compassBearings: CompassBearingEntity[] = [],
): string {
  const location = resolveEffectiveLocation(project);
  const totals = computeSurveyTotals(departments);
  const bandwidth = estimateInstitutionalBandwidth(project.currentBandwidthMbps, departments);
  const drivers = buildDesignDrivers(project, departments, totals, bandwidth);
  const fiberAnalysis = analyzeSiteFiberLinks(project, departments);
  const dateStr = generatedAt.toISOString().slice(0, 10);

  const bottlenecks = [project.bottleneck1, project.bottleneck2, project.bottleneck3]
    .map((b) => b.trim())
    .filter((b) => b.length > 0);

  const lines: string[] = [
    `# Site Survey & Needs Assessment Summary`,
    ``,
    `## 1. Organization Profile`,
    `- **Organization:** ${project.organizationName.trim() || 'Untitled Organization'}`,
    `- **Location:** ${location}`,
    `- **Project Type:** ${project.projectType}`,
    `- **Survey Date:** ${dateStr}`,
    `- **ISP Provider:** ${project.ispName.trim() || 'Unspecified'}`,
    `- **Current WAN Bandwidth:** ${bandwidth.currentMbps} Mbps`,
    `- **Recommended WAN Bandwidth:** ${formatMbps(bandwidth.recommendedMbps)} Mbps (${bandwidth.statusLabel})`,
  ];

  if (project.observedConnectionType && project.observedConnectionType.trim().length > 0) {
    lines.push(`- **Observed On-Site Connection:** ${project.observedConnectionType.trim()}`);
  }

  if (project.gpsLatitude != null && project.gpsLongitude != null) {
    const altStr = project.gpsAltitudeMeters != null ? ` | Alt: ${Math.round(project.gpsAltitudeMeters)}m` : '';
    const accStr = project.gpsAccuracyMeters != null ? ` | ±${Math.round(project.gpsAccuracyMeters)}m` : '';
    lines.push(
      `- **Main Site MDF GPS:** ${formatGpsCoords(project.gpsLatitude, project.gpsLongitude)}${altStr}${accStr}`,
    );
  }

  lines.push(``, `## 2. Top Network Bottlenecks`);

  if (bottlenecks.length === 0) {
    lines.push(`1. No bottlenecks documented yet.`);
  } else {
    bottlenecks.forEach((item, index) => {
      lines.push(`${index + 1}. ${item}`);
    });
  }

  if (project.surveyorNotes.trim().length > 0) {
    lines.push(``, `### Field Surveyor Notes`, project.surveyorNotes.trim());
  }

  lines.push(
    ``,
    `## 3. Aggregate Survey Totals`,
    `- **Total Departments:** ${totals.departmentCount}`,
    `- **Total Current PCs:** ${totals.totalCurrentPcs}`,
    `- **Total 3–5 Year Projected Users:** ${totals.totalProjectedUsers} (${formatSignedPct(totals.overallGrowthPct)})`,
    `- **VoIP-Enabled Departments:** ${totals.voipDepartmentCount} (${totals.totalVoipUsers} users)`,
    `- **Wi-Fi-Enabled Departments:** ${totals.wifiDepartmentCount} (${totals.totalWifiUsers} users)`,
    ``,
    `## 4. Per-Department Breakdown`,
    `| Department | Building / Floor | Current PCs | 3–5 Yr Users | Growth | VoIP | Wi-Fi |`,
    `|---|---|---:|---:|---:|:---:|:---:|`,
  );

  if (departments.length === 0) {
    lines.push(`| _No departments added_ | — | 0 | 0 | 0% | No | No |`);
  } else {
    for (const dept of departments) {
      const growth = calculateDepartmentGrowthPct(dept.currentPcs, dept.projectedUsers);
      lines.push(
        `| ${dept.name} | ${dept.buildingOrFloor || 'Main Building'} | ${dept.currentPcs} | ${dept.projectedUsers} | ${formatSignedPct(growth)} | ${dept.voipRequired ? 'Yes' : 'No'} | ${dept.wifiRequired ? 'Yes' : 'No'} |`,
      );
    }
    lines.push(
      `| **Totals (${totals.departmentCount} Depts)** | **All Zones** | **${totals.totalCurrentPcs}** | **${totals.totalProjectedUsers}** | **${formatSignedPct(totals.overallGrowthPct)}** | **${totals.voipDepartmentCount} Depts** | **${totals.wifiDepartmentCount} Depts** |`,
    );
  }

  if (fiberAnalysis.links.length > 0) {
    lines.push(
      ``,
      `## 5. Inter-Building GPS Link Distance & Media Analysis`,
      `| From | To | Straight-Line (m) | Routed +25% (m) | Recommended Media |`,
      `|---|---|---:|---:|---|`,
    );
    for (const link of fiberAnalysis.links) {
      lines.push(
        `| ${link.from.label} | ${link.to.label} (${link.to.buildingOrFloor}) | ${link.straightLineMeters.toFixed(1)} | ${link.routedMeters} | ${link.mediaLabel} |`,
      );
    }
    if (fiberAnalysis.totalRecommendedFiberMeters > 0) {
      lines.push(
        ``,
        `- **Total Recommended Fiber Optic Cable:** ${fiberAnalysis.totalRecommendedFiberMeters}m (${fiberAnalysis.recommendedSfpPairs} SFP transceiver pair${fiberAnalysis.recommendedSfpPairs === 1 ? '' : 's'})`,
      );
    }
  }

  const nextSectionNum = fiberAnalysis.links.length > 0 ? 6 : 5;

  lines.push(``, `## ${nextSectionNum}. Engineering Design Drivers`);
  for (const driver of drivers) {
    lines.push(`- ${driver}`);
  }

  if (sitePhotos.length > 0) {
    lines.push(
      ``,
      `## ${nextSectionNum + 1}. Site Survey Photo Evidence Log (${sitePhotos.length})`,
      `| # | Category | Department / Zone | Caption | Captured |`,
      `|---:|---|---|---|---|`,
    );
    sitePhotos.forEach((photo, idx) => {
      const deptLabel = photo.departmentName.trim() || 'Site-Wide / Main MDF';
      const capLabel = photo.caption.trim() || 'Untitled photo';
      const ts = new Date(photo.createdAtEpochMs).toISOString().slice(0, 16).replace('T', ' ');
      lines.push(`| ${idx + 1} | ${photo.category} | ${deptLabel} | ${capLabel} | ${ts} UTC |`);
    });
  }

  let trailingNum = nextSectionNum + (sitePhotos.length > 0 ? 2 : 1);

  if (audioMemos.length > 0) {
    lines.push(
      ``,
      `## ${trailingNum}. Stakeholder Audio Interview Memos (${audioMemos.length})`,
      `| # | Title | Department / Zone | Duration | Recorded |`,
      `|---:|---|---|---:|---|`,
    );
    audioMemos.forEach((memo, idx) => {
      const deptLabel = memo.departmentName.trim() || 'Site-Wide / Main MDF';
      const ts = new Date(memo.createdAtEpochMs).toISOString().slice(0, 16).replace('T', ' ');
      lines.push(
        `| ${idx + 1} | ${memo.title} | ${deptLabel} | ${formatAudioDuration(memo.durationSeconds)} | ${ts} UTC |`,
      );
    });
    trailingNum += 1;
  }

  if (compassBearings.length > 0) {
    lines.push(
      ``,
      `## ${trailingNum}. Locked Wireless Bridge / AP Compass Bearings (${compassBearings.length})`,
      `| # | Target Link / AP | Azimuth | Recorded |`,
      `|---:|---|---|---|`,
    );
    compassBearings.forEach((b, idx) => {
      const ts = new Date(b.createdAtEpochMs).toISOString().slice(0, 16).replace('T', ' ');
      lines.push(
        `| ${idx + 1} | ${b.label} | ${formatAzimuthDisplay(b.headingDegrees)} | ${ts} UTC |`,
      );
    });
  }

  return lines.join('\n');
}
