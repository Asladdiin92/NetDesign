import { computeBomCostSummary, formatEtb, formatUsd } from './bomSizingEngine';
import { compileCiscoIos } from './ciscoIosCompiler';
import { lintCiscoIos } from './ciscoIosLinter';
import { formatAudioDuration, formatAzimuthDisplay } from './fieldToolsEngine';
import { analyzeSiteFiberLinks, formatGpsCoords } from './gpsFiberEngine';
import type {
  AudioMemoEntity,
  BomItemEntity,
  CliOptionsEntity,
  CompassBearingEntity,
  DepartmentEntity,
  ProjectEntity,
  SitePhotoEntity,
  VlsmAllocationEntity,
  VlsmConfigEntity,
} from './models';
import {
  calculateDepartmentGrowthPct,
  computeSurveyTotals,
  estimateInstitutionalBandwidth,
  formatMbps,
  resolveEffectiveLocation,
} from './surveyEngine';

export interface FullDesignReportInput {
  project: ProjectEntity;
  departments: DepartmentEntity[];
  sitePhotos?: SitePhotoEntity[];
  audioMemos?: AudioMemoEntity[];
  compassBearings?: CompassBearingEntity[];
  vlsmConfig: VlsmConfigEntity;
  vlsmAllocations: VlsmAllocationEntity[];
  cliOptions: CliOptionsEntity;
  bomItems: BomItemEntity[];
}

function escapeMd(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

/**
 * Compiles Phases 1-5 (Site Survey, VLSM Subnetting, Cisco Packet Tracer IOS CLI,
 * and Dual-Currency Hardware BOM) into a single university-ready Markdown report.
 */
export function buildFullDesignReportMarkdown(input: FullDesignReportInput): string {
  const { project, departments, vlsmConfig, vlsmAllocations, cliOptions, bomItems } = input;
  const sitePhotos = input.sitePhotos ?? [];
  const audioMemos = input.audioMemos ?? [];
  const compassBearings = input.compassBearings ?? [];
  const totals = computeSurveyTotals(departments);
  const bandwidthAdvisory = estimateInstitutionalBandwidth(
    project.currentBandwidthMbps,
    departments,
  );
  const fiberAnalysis = analyzeSiteFiberLinks(project, departments);
  const location = resolveEffectiveLocation(project);
  const costSummary = computeBomCostSummary(bomItems, project.exchangeRateEtbPerUsd);

  const lines: string[] = [];
  lines.push(`# Network Design Engineering Report — ${project.organizationName}`);
  lines.push(``);
  lines.push(`- **Location:** ${location}`);
  lines.push(`- **Project Type:** ${project.projectType}`);
  lines.push(`- **ISP & Current Bandwidth:** ${project.ispName || 'Not specified'} (${formatMbps(project.currentBandwidthMbps)} Mbps)`);
  if (project.observedConnectionType?.trim()) {
    lines.push(`- **Observed On-Site Connection:** ${project.observedConnectionType.trim()}`);
  }
  lines.push(`- **Recommended 5-Year WAN Bandwidth:** ${formatMbps(bandwidthAdvisory.recommendedMbps)} Mbps`);
  lines.push(`- **Base IPv4 Network:** \`${vlsmConfig.baseCidr}\``);
  lines.push(`- **Exchange Rate:** 1 USD = ${project.exchangeRateEtbPerUsd.toFixed(2)} ETB`);
  if (project.gpsLatitude != null && project.gpsLongitude != null) {
    lines.push(
      `- **Main Site MDF Coordinates:** ${formatGpsCoords(project.gpsLatitude, project.gpsLongitude)}`,
    );
  }
  lines.push(``);

  // Phase 1-2: Site Survey
  lines.push(`## Phase 1 & 2 — Site Survey & Requirements Analysis`);
  lines.push(``);
  lines.push(`### Key Network Bottlenecks`);
  const bottlenecks = [project.bottleneck1, project.bottleneck2, project.bottleneck3]
    .map((b) => b.trim())
    .filter(Boolean);
  if (bottlenecks.length === 0) {
    lines.push(`1. _No bottlenecks recorded yet._`);
  } else {
    bottlenecks.forEach((b, idx) => lines.push(`${idx + 1}. ${b}`));
  }
  lines.push(``);

  if (project.surveyorNotes.trim()) {
    lines.push(`### Surveyor Field Notes`);
    lines.push(project.surveyorNotes.trim());
    lines.push(``);
  }

  lines.push(`### Department Inventory & 3–5 Year Growth`);
  lines.push(
    `Total Departments: **${totals.departmentCount}** | Current PCs: **${totals.totalCurrentPcs}** | Projected Users: **${totals.totalProjectedUsers}** | VoIP Depts: **${totals.voipDepartmentCount}** | Wi-Fi Depts: **${totals.wifiDepartmentCount}**`,
  );
  lines.push(``);
  lines.push(`| # | Department | Building / Floor | Current PCs | Projected Users | Growth | VoIP | Wi-Fi |`);
  lines.push(`|---:|---|---|---:|---:|---:|:---:|:---:|`);
  departments.forEach((dept, idx) => {
    const growth = calculateDepartmentGrowthPct(dept.currentPcs, dept.projectedUsers);
    const growthStr = growth == null ? 'New' : `${growth >= 0 ? '+' : ''}${growth.toFixed(1)}%`;
    lines.push(
      `| ${idx + 1} | ${escapeMd(dept.name)} | ${escapeMd(dept.buildingOrFloor)} | ${dept.currentPcs} | ${dept.projectedUsers} | ${growthStr} | ${dept.voipRequired ? 'Yes' : 'No'} | ${dept.wifiRequired ? 'Yes' : 'No'} |`,
    );
  });
  lines.push(``);

  if (fiberAnalysis.links.length > 0) {
    lines.push(`### Inter-Building GPS Distance & Backbone Media Advisor`);
    lines.push(
      `| From | To | Straight-Line (m) | Routed +25% (m) | Recommended Media |`,
    );
    lines.push(`|---|---|---:|---:|---|`);
    for (const link of fiberAnalysis.links) {
      lines.push(
        `| ${escapeMd(link.from.label)} | ${escapeMd(link.to.label)} (${escapeMd(link.to.buildingOrFloor)}) | ${link.straightLineMeters.toFixed(1)} | ${link.routedMeters} | ${link.mediaLabel} |`,
      );
    }
    if (fiberAnalysis.totalRecommendedFiberMeters > 0) {
      lines.push(
        ``,
        `Total GPS-derived inter-building fiber cable fed to BOM: **${fiberAnalysis.totalRecommendedFiberMeters} m** (${fiberAnalysis.recommendedSfpPairs} SFP transceiver pair${fiberAnalysis.recommendedSfpPairs === 1 ? '' : 's'}).`,
      );
    }
    lines.push(``);
  }

  if (sitePhotos.length > 0) {
    lines.push(`### Site Survey Photo Evidence Log (${sitePhotos.length} Photos)`);
    lines.push(`| # | Category | Department / Zone | Caption | Captured (UTC) |`);
    lines.push(`|---:|---|---|---|---|`);
    sitePhotos.forEach((photo, idx) => {
      const deptLabel = photo.departmentName.trim() || 'Site-Wide / Main MDF';
      const ts = new Date(photo.createdAtEpochMs).toISOString().slice(0, 16).replace('T', ' ');
      lines.push(
        `| ${idx + 1} | ${escapeMd(photo.category)} | ${escapeMd(deptLabel)} | ${escapeMd(photo.caption || 'Untitled')} | ${ts} |`,
      );
    });
    lines.push(``);
  }

  if (audioMemos.length > 0) {
    lines.push(`### Stakeholder Audio Interview Memos (${audioMemos.length} Recordings)`);
    lines.push(`| # | Title | Department / Zone | Duration | Recorded (UTC) |`);
    lines.push(`|---:|---|---|---:|---|`);
    audioMemos.forEach((memo, idx) => {
      const deptLabel = memo.departmentName.trim() || 'Site-Wide / Main MDF';
      const ts = new Date(memo.createdAtEpochMs).toISOString().slice(0, 16).replace('T', ' ');
      lines.push(
        `| ${idx + 1} | ${escapeMd(memo.title)} | ${escapeMd(deptLabel)} | ${formatAudioDuration(memo.durationSeconds)} | ${ts} |`,
      );
    });
    lines.push(``);
  }

  if (compassBearings.length > 0) {
    lines.push(`### Wireless Bridge / AP Compass Bearings (${compassBearings.length})`);
    lines.push(`| # | Target Link / AP | Azimuth | Recorded (UTC) |`);
    lines.push(`|---:|---|---|---|`);
    compassBearings.forEach((b, idx) => {
      const ts = new Date(b.createdAtEpochMs).toISOString().slice(0, 16).replace('T', ' ');
      lines.push(
        `| ${idx + 1} | ${escapeMd(b.label)} | ${formatAzimuthDisplay(b.headingDegrees)} | ${ts} |`,
      );
    });
    lines.push(``);
  }

  // Phase 3.1: VLSM Subnetting Plan
  lines.push(`## Phase 3.1 — VLSM Subnetting & VLAN Allocation Plan`);
  lines.push(``);
  if (vlsmAllocations.length === 0) {
    lines.push(`_No VLSM allocations persisted yet. Configure base CIDR in Tab 2._`);
  } else {
    lines.push(
      `| Subnet / Department | VLAN | Needed | Allocated | Utilization | CIDR / Mask | Network Address | Gateway | Usable Host Range | Broadcast |`,
    );
    lines.push(`|---|---|---:|---:|---:|---|---|---|---|---|`);
    for (const a of vlsmAllocations) {
      const vlanCol =
        a.dataVlanId != null
          ? a.voiceVlanId != null
            ? `VLAN ${a.dataVlanId} / V${a.voiceVlanId}`
            : `VLAN ${a.dataVlanId}`
          : 'WAN P2P';
      lines.push(
        `| ${escapeMd(a.label)} | ${vlanCol} | ${a.neededHosts} | ${a.allocatedHosts} | ${a.utilizationPct.toFixed(1)}% | /${a.cidrPrefix} (${a.subnetMask}) | ${a.networkAddress} | ${a.gatewayIp} | ${a.firstUsableIp} – ${a.lastUsableIp} | ${a.broadcastAddress} |`,
      );
    }
  }
  lines.push(``);

  // Phase 4: Cisco Packet Tracer IOS CLI
  lines.push(`## Phase 4 — Cisco Packet Tracer IOS Configuration`);
  lines.push(``);
  if (vlsmAllocations.length === 0) {
    lines.push(`_IOS configurations require active VLSM allocations._`);
  } else {
    const compiled = compileCiscoIos({
      project,
      departments,
      vlsmAllocations,
      vlsmConfig,
      cliOptions,
    });
    const lint = lintCiscoIos(compiled.routerConfig, compiled.switchConfig, {
      routerLanInterface: cliOptions.routerLanInterface,
    });
    lines.push(
      `**7-Rule IOS Engineering Audit:** ${lint.passedCount}/${lint.totalRules} rules passed (${lint.passed ? 'Packet Tracer Verified' : `${lint.errorCount} issue(s)`}).`,
    );
    lines.push(``);
    lines.push(`### Core Router (${cliOptions.routerHostname})`);
    lines.push('```ios');
    lines.push(compiled.routerConfig);
    lines.push('```');
    lines.push(``);
    lines.push(`### Layer 2 Distribution Switch (${cliOptions.switchHostname})`);
    lines.push('```ios');
    lines.push(compiled.switchConfig);
    lines.push('```');
  }
  lines.push(``);

  // Phase 5: Hardware BOM & Budget Estimate
  lines.push(`## Phase 5 — Hardware Bill of Materials & Budget Estimate`);
  lines.push(``);
  if (bomItems.length === 0) {
    lines.push(`_No BOM line items configured yet._`);
  } else {
    lines.push(`| Category | Equipment / Model | Qty | Unit Price (USD) | Subtotal (USD) | Subtotal (ETB) | Notes |`);
    lines.push(`|---|---|---:|---:|---:|---:|---|`);
    for (const item of bomItems) {
      const subUsd = item.quantity * item.unitPriceUsd;
      const subEtb = subUsd * costSummary.exchangeRateEtbPerUsd;
      lines.push(
        `| ${item.category} | ${escapeMd(item.modelName)} | ${item.quantity} | ${formatUsd(item.unitPriceUsd)} | ${formatUsd(subUsd)} | ${formatEtb(subEtb)} | ${escapeMd(item.notes)} |`,
      );
    }
    lines.push(``);
    lines.push(`### Budget Summary (1 USD = ${costSummary.exchangeRateEtbPerUsd.toFixed(2)} ETB)`);
    lines.push(`| Category | Units | Subtotal (USD) | Subtotal (ETB) |`);
    lines.push(`|---|---:|---:|---:|`);
    for (const cat of costSummary.categorySubtotals) {
      lines.push(
        `| ${cat.category} | ${cat.totalUnits} | ${formatUsd(cat.subtotalUsd)} | ${formatEtb(cat.subtotalEtb)} |`,
      );
    }
    lines.push(
      `| **Grand Total** | **${costSummary.totalUnits}** | **${formatUsd(costSummary.grandTotalUsd)}** | **${formatEtb(costSummary.grandTotalEtb)}** |`,
    );
  }
  lines.push(``);

  return lines.join('\n');
}
