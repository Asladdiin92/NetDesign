import type {
  BomCategory,
  BomItemDraft,
  BomItemEntity,
  DepartmentEntity,
  ProjectEntity,
  VlsmAllocationEntity,
} from './models';
import { BOM_CATEGORIES } from './models';
import { analyzeSiteFiberLinks } from './gpsFiberEngine';

export interface BomSizingMetrics {
  totalProjectedUsers: number;
  wifiProjectedUsers: number;
  voipProjectedUsers: number;
  recommendedApCount: number;
  recommendedVoipPhoneCount: number;
  rawPortDemand: number;
  requiredPortsWithHeadroom: number;
  switches48PortCount: number;
  switches24PortCount: number;
  totalProvisionedPorts: number;
  cat6Boxes305m: number;
  patchPanels24Port: number;
  rackCabinets42U: number;
  routerCount: number;
  upsCount: number;
  routedSubnetCount: number;
  fiberLinkCount: number;
  copperLinkCount: number;
  recommendedFiberMeters: number;
  recommendedSfpPairs: number;
}

export interface BomSizingResult {
  metrics: BomSizingMetrics;
  items: BomItemDraft[];
}

export interface BomCategorySubtotal {
  category: BomCategory;
  itemCount: number;
  totalUnits: number;
  subtotalUsd: number;
  subtotalEtb: number;
}

export interface BomCostSummary {
  exchangeRateEtbPerUsd: number;
  categorySubtotals: BomCategorySubtotal[];
  grandTotalUsd: number;
  grandTotalEtb: number;
  totalLineItems: number;
  totalUnits: number;
  manualOverrideCount: number;
}

export const DEFAULT_EXCHANGE_RATE_ETB = 130;

const SPARE_PORT_HEADROOM_FACTOR = 1.2;
const USERS_PER_CEILING_AP = 25;
const AVG_METERS_PER_DROP = 35;
const METERS_PER_CAT6_BOX = 305;

function effectiveDepartmentUsers(dept: DepartmentEntity): number {
  const projected = Math.max(0, Math.floor(dept.projectedUsers || 0));
  const current = Math.max(0, Math.floor(dept.currentPcs || 0));
  return projected > 0 ? projected : current;
}

/**
 * Deterministic Hardware BOM Sizing Engine.
 * Calculates recommended enterprise Cisco & structured cabling hardware
 * with 20% spare port headroom from live Survey departments and VLSM subnets.
 */
export function calculateRecommendedBom(input: {
  project?: Partial<ProjectEntity> | null;
  departments: DepartmentEntity[];
  vlsmAllocations: VlsmAllocationEntity[];
  enableRedundancyHa?: boolean;
}): BomSizingResult {
  const { departments, vlsmAllocations } = input;
  const haEnabled = input.enableRedundancyHa ?? input.project?.bomRedundancyHa ?? false;

  const fiberAnalysis = analyzeSiteFiberLinks(
    input.project
      ? {
          id: input.project.id ?? 'project',
          organizationName: input.project.organizationName ?? 'Main Site MDF',
          gpsLatitude: input.project.gpsLatitude ?? null,
          gpsLongitude: input.project.gpsLongitude ?? null,
          gpsAltitudeMeters: input.project.gpsAltitudeMeters ?? null,
          gpsAccuracyMeters: input.project.gpsAccuracyMeters ?? null,
          gpsCapturedAtEpochMs: input.project.gpsCapturedAtEpochMs ?? null,
        }
      : null,
    departments,
  );

  let totalProjectedUsers = 0;
  let wifiProjectedUsers = 0;
  let voipProjectedUsers = 0;

  for (const dept of departments) {
    const users = effectiveDepartmentUsers(dept);
    totalProjectedUsers += users;
    if (dept.wifiRequired) wifiProjectedUsers += users;
    if (dept.voipRequired) voipProjectedUsers += users;
  }

  const recommendedApCount =
    wifiProjectedUsers > 0 ? Math.max(1, Math.ceil(wifiProjectedUsers / USERS_PER_CEILING_AP)) : 0;
  const recommendedVoipPhoneCount = voipProjectedUsers;

  const rawPortDemand = totalProjectedUsers + recommendedApCount;
  const requiredPortsWithHeadroom =
    rawPortDemand > 0 ? Math.ceil(rawPortDemand * SPARE_PORT_HEADROOM_FACTOR) : 0;

  // Optimize 48-port vs 24-port PoE+ access switches so provisioned ports >= requiredPortsWithHeadroom
  let switches48PortCount = 0;
  let switches24PortCount = 0;
  if (requiredPortsWithHeadroom > 0) {
    switches48PortCount = Math.floor(requiredPortsWithHeadroom / 48);
    const remainder = requiredPortsWithHeadroom % 48;
    if (remainder > 24) {
      switches48PortCount += 1;
    } else if (remainder > 0) {
      switches24PortCount = 1;
    }
  }
  const totalProvisionedPorts = switches48PortCount * 48 + switches24PortCount * 24;

  const cat6Boxes305m =
    rawPortDemand > 0
      ? Math.max(1, Math.ceil((rawPortDemand * AVG_METERS_PER_DROP) / METERS_PER_CAT6_BOX))
      : 0;
  const patchPanels24Port =
    requiredPortsWithHeadroom > 0 ? Math.max(1, Math.ceil(requiredPortsWithHeadroom / 24)) : 0;

  const routerCount = haEnabled ? 2 : 1;
  const upsCount = haEnabled ? 2 : 1;

  const estimatedRackUnits =
    routerCount * 2 + (switches48PortCount + switches24PortCount) * 1 + patchPanels24Port * 1 + upsCount * 2 + 4;
  const rackCabinets42U = rawPortDemand > 0 ? Math.max(1, Math.ceil(estimatedRackUnits / 36)) : 1;

  const routedSubnetCount = vlsmAllocations.filter((a) => a.dataVlanId != null).length;

  const items: BomItemDraft[] = [];

  // 1. Enterprise Modular Router
  items.push({
    category: 'Router',
    modelName: 'Cisco ISR 4331 Enterprise Modular Router',
    quantity: routerCount,
    unitPriceUsd: 2200,
    notes: haEnabled
      ? `Active/Standby HA pair for ${routedSubnetCount || 'core'} VLANs + WAN uplink`
      : `Core Router-on-a-Stick handling ${routedSubnetCount || 'all'} VLANs, DHCP & NAT`,
  });

  // 2. Layer 2 Gigabit PoE+ Access Switches
  const poeSuffix = recommendedApCount > 0 || recommendedVoipPhoneCount > 0 ? 'PoE+' : 'Gigabit';
  if (switches48PortCount > 0) {
    items.push({
      category: 'Switch',
      modelName: `Cisco Catalyst 2960X-48LPS-L 48-Port ${poeSuffix} Switch`,
      quantity: switches48PortCount,
      unitPriceUsd: 1450,
      notes: `High-density access layer (${requiredPortsWithHeadroom} ports incl. 20% spare headroom)`,
    });
  }
  if (switches24PortCount > 0) {
    items.push({
      category: 'Switch',
      modelName: `Cisco Catalyst 2960X-24PS-L 24-Port ${poeSuffix} Switch`,
      quantity: switches24PortCount,
      unitPriceUsd: 920,
      notes:
        switches48PortCount > 0
          ? `Edge/IDF access switch completing ${totalProvisionedPorts} provisioned ports`
          : `Access layer switch covering ${requiredPortsWithHeadroom} ports (incl. 20% spare headroom)`,
    });
  }

  // 3. Enterprise Dual-Band Ceiling Wireless APs
  if (recommendedApCount > 0) {
    items.push({
      category: 'AP',
      modelName: 'Cisco Catalyst 9115AXI Dual-Band Wi-Fi 6 Ceiling AP',
      quantity: recommendedApCount,
      unitPriceUsd: 480,
      notes: `1 AP per ~${USERS_PER_CEILING_AP} users across ${wifiProjectedUsers} Wi-Fi projected users`,
    });
  }

  // 4. Cisco VoIP IP Phones
  if (recommendedVoipPhoneCount > 0) {
    items.push({
      category: 'VoIP',
      modelName: 'Cisco IP Phone 7841 Gigabit PoE Handset',
      quantity: recommendedVoipPhoneCount,
      unitPriceUsd: 135,
      notes: `1 handset per projected user across VoIP-enabled departments (${voipProjectedUsers} users)`,
    });
  }

  // 5. Structured Cabling (Cat6 Boxes + 24-Port Patch Panels)
  if (cat6Boxes305m > 0) {
    items.push({
      category: 'Cabling',
      modelName: 'Cat6 UTP Solid Copper Cable Box (305m / 1000ft)',
      quantity: cat6Boxes305m,
      unitPriceUsd: 145,
      notes: `${rawPortDemand} user + AP drops @ ~${AVG_METERS_PER_DROP}m average horizontal run`,
    });
  }
  if (patchPanels24Port > 0) {
    items.push({
      category: 'Cabling',
      modelName: '24-Port Cat6 Rackmount Patch Panel (1U)',
      quantity: patchPanels24Port,
      unitPriceUsd: 65,
      notes: `Terminates ${requiredPortsWithHeadroom} structured ports with 20% spare capacity`,
    });
  }

  // 5b. GPS-Derived Inter-Building Fiber Optic Backbone (routed distance > 90m)
  if (fiberAnalysis.totalRecommendedFiberMeters > 0) {
    const fiberGrade = fiberAnalysis.requiresSingleMode
      ? 'OS2 Single-Mode'
      : 'OM3/OM4 Multi-Mode';
    const fiberLinkNames = fiberAnalysis.links
      .filter((link) => link.requiresFiber)
      .map((link) => `${link.to.label} (${link.recommendedFiberMeters}m)`)
      .join(', ');
    items.push({
      category: 'Cabling',
      modelName: `Armored Inter-Building Fiber Optic Cable (${fiberGrade}, per meter)`,
      quantity: fiberAnalysis.totalRecommendedFiberMeters,
      unitPriceUsd: fiberAnalysis.requiresSingleMode ? 3.0 : 2.5,
      notes: `Auto-sized from GPS Haversine + 25% routing slack: ${fiberLinkNames}`,
    });
    items.push({
      category: 'Cabling',
      modelName: `1G/10G ${fiberAnalysis.requiresSingleMode ? 'LX/LR' : 'SX/SR'} Fiber SFP Transceiver Pair & LC Patch Cords`,
      quantity: fiberAnalysis.recommendedSfpPairs,
      unitPriceUsd: 110,
      notes: `1 matched SFP transceiver pair per inter-building fiber uplink (${fiberAnalysis.fiberLinkCount} link${fiberAnalysis.fiberLinkCount === 1 ? '' : 's'})`,
    });
  }

  // 6. 42U Network Rack Cabinet
  items.push({
    category: 'Rack',
    modelName: '42U 19" Floor-Standing Network Rack Cabinet (PDU + Fans)',
    quantity: rackCabinets42U,
    unitPriceUsd: 850,
    notes: `Houses core router, switches, patch panels, and UPS (~${estimatedRackUnits}U estimated)`,
  });

  // 7. Online Rackmount UPS
  items.push({
    category: 'UPS',
    modelName: 'APC Smart-UPS 3000VA Rackmount 2U (230V)',
    quantity: upsCount,
    unitPriceUsd: 980,
    notes: haEnabled
      ? 'Dual redundant power protection for HA core & PoE+ switches'
      : 'Core MDF surge & outage backup for router and PoE+ switches',
  });

  return {
    metrics: {
      totalProjectedUsers,
      wifiProjectedUsers,
      voipProjectedUsers,
      recommendedApCount,
      recommendedVoipPhoneCount,
      rawPortDemand,
      requiredPortsWithHeadroom,
      switches48PortCount,
      switches24PortCount,
      totalProvisionedPorts,
      cat6Boxes305m,
      patchPanels24Port,
      rackCabinets42U,
      routerCount,
      upsCount,
      routedSubnetCount,
      fiberLinkCount: fiberAnalysis.fiberLinkCount,
      copperLinkCount: fiberAnalysis.copperLinkCount,
      recommendedFiberMeters: fiberAnalysis.totalRecommendedFiberMeters,
      recommendedSfpPairs: fiberAnalysis.recommendedSfpPairs,
    },
    items,
  };
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function computeBomCostSummary(
  items: Pick<BomItemEntity, 'category' | 'quantity' | 'unitPriceUsd' | 'isManualOverride'>[],
  exchangeRateEtbPerUsd: number,
): BomCostSummary {
  const safeRate =
    Number.isFinite(exchangeRateEtbPerUsd) && exchangeRateEtbPerUsd > 0
      ? exchangeRateEtbPerUsd
      : DEFAULT_EXCHANGE_RATE_ETB;

  const bucketMap = new Map<BomCategory, BomCategorySubtotal>();
  for (const category of BOM_CATEGORIES) {
    bucketMap.set(category, {
      category,
      itemCount: 0,
      totalUnits: 0,
      subtotalUsd: 0,
      subtotalEtb: 0,
    });
  }

  let grandTotalUsd = 0;
  let totalUnits = 0;
  let manualOverrideCount = 0;

  for (const item of items) {
    const qty = Math.max(0, Math.floor(item.quantity || 0));
    const unitUsd = Math.max(0, Number.isFinite(item.unitPriceUsd) ? item.unitPriceUsd : 0);
    const lineUsd = roundMoney(qty * unitUsd);
    const lineEtb = roundMoney(lineUsd * safeRate);

    const cat: BomCategory = bucketMap.has(item.category) ? item.category : 'Other';
    const bucket = bucketMap.get(cat)!;
    bucket.itemCount += 1;
    bucket.totalUnits += qty;
    bucket.subtotalUsd = roundMoney(bucket.subtotalUsd + lineUsd);
    bucket.subtotalEtb = roundMoney(bucket.subtotalEtb + lineEtb);

    grandTotalUsd = roundMoney(grandTotalUsd + lineUsd);
    totalUnits += qty;
    if (item.isManualOverride) manualOverrideCount += 1;
  }

  const categorySubtotals = BOM_CATEGORIES.map((cat) => bucketMap.get(cat)!).filter(
    (sub) => sub.itemCount > 0,
  );

  return {
    exchangeRateEtbPerUsd: safeRate,
    categorySubtotals,
    grandTotalUsd,
    grandTotalEtb: roundMoney(grandTotalUsd * safeRate),
    totalLineItems: items.length,
    totalUnits,
    manualOverrideCount,
  };
}

export function formatUsd(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function formatEtb(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
  return `Br ${formatted}`;
}
