import { DEFAULT_EXCHANGE_RATE_ETB } from './bomSizingEngine';
import {
  BOM_CATEGORIES,
  LOCATION_OPTIONS,
  normalizePhotoCategory,
  PROJECT_TYPES,
  type AudioMemoEntity,
  type BomCategory,
  type BomItemEntity,
  type CliOptionsEntity,
  type CompassBearingEntity,
  type DepartmentEntity,
  type LocationOption,
  type ProjectEntity,
  type ProjectType,
  type SitePhotoEntity,
  type VlsmAllocationEntity,
  type VlsmConfigEntity,
  type VoiceVlanMode,
} from './models';
import { parseCidr } from './vlsmEngine';

export const BACKUP_FORMAT_ID = 'netdesign-companion-backup' as const;
export const BACKUP_SCHEMA_VERSION = 1 as const;

export interface NetDesignBackupPayload {
  format: typeof BACKUP_FORMAT_ID;
  schemaVersion: typeof BACKUP_SCHEMA_VERSION;
  exportedAtIso: string;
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

export type BackupParseResult =
  | { ok: true; data: NetDesignBackupPayload }
  | { ok: false; errors: string[] };

export function serializeProjectBackup(input: {
  project: ProjectEntity;
  departments: DepartmentEntity[];
  sitePhotos?: SitePhotoEntity[];
  audioMemos?: AudioMemoEntity[];
  compassBearings?: CompassBearingEntity[];
  vlsmConfig: VlsmConfigEntity;
  vlsmAllocations: VlsmAllocationEntity[];
  cliOptions: CliOptionsEntity;
  bomItems: BomItemEntity[];
  exportedAtIso?: string;
}): string {
  const payload: NetDesignBackupPayload = {
    format: BACKUP_FORMAT_ID,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAtIso: input.exportedAtIso ?? new Date().toISOString(),
    project: input.project,
    departments: input.departments,
    sitePhotos: input.sitePhotos ?? [],
    audioMemos: input.audioMemos ?? [],
    compassBearings: input.compassBearings ?? [],
    vlsmConfig: input.vlsmConfig,
    vlsmAllocations: input.vlsmAllocations,
    cliOptions: input.cliOptions,
    bomItems: input.bomItems,
  };
  return JSON.stringify(payload, null, 2);
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function asNonEmptyString(val: unknown, fallback = ''): string {
  return typeof val === 'string' ? val.trim() : fallback;
}

function asFiniteNumber(val: unknown, fallback: number): number {
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

function asNullableFiniteNumber(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

function asBoolean(val: unknown, fallback: boolean): boolean {
  return typeof val === 'boolean' ? val : fallback;
}

/**
 * Validates and normalizes an offline NetDesign Companion JSON backup file.
 * Rejects malformed JSON, missing project fields, invalid CIDR strings, or invalid BOM rows.
 */
export function validateAndParseProjectBackup(rawJson: string): BackupParseResult {
  const errors: string[] = [];
  let parsed: unknown;

  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, errors: ['File is not valid JSON. Select a valid NetDesign backup (.json).'] };
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, errors: ['Backup root must be a JSON object.'] };
  }

  if (parsed.format !== BACKUP_FORMAT_ID) {
    errors.push(`Unrecognized backup format (expected "${BACKUP_FORMAT_ID}").`);
  }

  if (parsed.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    errors.push(`Unsupported backup schemaVersion (expected ${BACKUP_SCHEMA_VERSION}).`);
  }

  if (!isPlainObject(parsed.project)) {
    errors.push('Missing required "project" metadata object.');
    return { ok: false, errors };
  }

  const rawProj = parsed.project;
  const orgName = asNonEmptyString(rawProj.organizationName);
  if (!orgName) {
    errors.push('Project organizationName is required.');
  }

  const rawLocation = asNonEmptyString(rawProj.location, 'Haramaya');
  const location: LocationOption = (LOCATION_OPTIONS as readonly string[]).includes(rawLocation)
    ? (rawLocation as LocationOption)
    : 'Custom';

  const rawType = asNonEmptyString(rawProj.projectType, 'Upgrade');
  const projectType: ProjectType = (PROJECT_TYPES as readonly string[]).includes(rawType)
    ? (rawType as ProjectType)
    : 'Upgrade';

  const exchangeRate = asFiniteNumber(rawProj.exchangeRateEtbPerUsd, DEFAULT_EXCHANGE_RATE_ETB);
  if (exchangeRate <= 0) {
    errors.push('Project exchangeRateEtbPerUsd must be greater than 0.');
  }

  const bandwidth = asFiniteNumber(rawProj.currentBandwidthMbps, 20);
  if (bandwidth < 0) {
    errors.push('Project currentBandwidthMbps cannot be negative.');
  }

  // Validate departments
  if (!Array.isArray(parsed.departments)) {
    errors.push('Backup must include a "departments" array.');
  }
  const departments: DepartmentEntity[] = [];
  if (Array.isArray(parsed.departments)) {
    parsed.departments.forEach((rawDept, idx) => {
      if (!isPlainObject(rawDept)) {
        errors.push(`Department at index ${idx} must be an object.`);
        return;
      }
      const name = asNonEmptyString(rawDept.name);
      if (!name) {
        errors.push(`Department at index ${idx} is missing a name.`);
        return;
      }
      const currentPcs = Math.max(0, Math.floor(asFiniteNumber(rawDept.currentPcs, 0)));
      const projectedUsers = Math.max(0, Math.floor(asFiniteNumber(rawDept.projectedUsers, 1)));
      departments.push({
        id: asNonEmptyString(rawDept.id, `imported_dept_${idx}`),
        projectId: asNonEmptyString(rawProj.id, 'imported_project'),
        name,
        buildingOrFloor: asNonEmptyString(rawDept.buildingOrFloor, 'Main Building'),
        currentPcs,
        projectedUsers,
        voipRequired: asBoolean(rawDept.voipRequired, false),
        wifiRequired: asBoolean(rawDept.wifiRequired, true),
        gpsLatitude: asNullableFiniteNumber(rawDept.gpsLatitude),
        gpsLongitude: asNullableFiniteNumber(rawDept.gpsLongitude),
        gpsAltitudeMeters: asNullableFiniteNumber(rawDept.gpsAltitudeMeters),
        gpsAccuracyMeters: asNullableFiniteNumber(rawDept.gpsAccuracyMeters),
        gpsCapturedAtEpochMs: asNullableFiniteNumber(rawDept.gpsCapturedAtEpochMs),
        sortOrder: Math.max(0, Math.floor(asFiniteNumber(rawDept.sortOrder, idx))),
      });
    });
  }

  // Validate optional Site Photos (Stage 5 evidence log)
  const sitePhotos: SitePhotoEntity[] = [];
  if (parsed.sitePhotos !== undefined) {
    if (!Array.isArray(parsed.sitePhotos)) {
      errors.push('"sitePhotos" must be an array when present.');
    } else {
      parsed.sitePhotos.forEach((rawPhoto, idx) => {
        if (!isPlainObject(rawPhoto)) return;
        const localFilePath = asNonEmptyString(rawPhoto.localFilePath);
        if (!localFilePath) return;
        const deptIdRaw = asNonEmptyString(rawPhoto.departmentId);
        sitePhotos.push({
          id: asNonEmptyString(rawPhoto.id, `imported_photo_${idx}`),
          projectId: asNonEmptyString(rawProj.id, 'imported_project'),
          departmentId: deptIdRaw || null,
          departmentName: asNonEmptyString(rawPhoto.departmentName, ''),
          localFilePath,
          caption: asNonEmptyString(rawPhoto.caption, ''),
          category: normalizePhotoCategory(asNonEmptyString(rawPhoto.category, 'MDF/IDF Rack')),
          createdAtEpochMs: asFiniteNumber(rawPhoto.createdAtEpochMs, Date.now()),
        });
      });
    }
  }

  // Validate optional Audio Interview Memos (Stage 6)
  const audioMemos: AudioMemoEntity[] = [];
  if (parsed.audioMemos !== undefined) {
    if (!Array.isArray(parsed.audioMemos)) {
      errors.push('"audioMemos" must be an array when present.');
    } else {
      parsed.audioMemos.forEach((rawMemo, idx) => {
        if (!isPlainObject(rawMemo)) return;
        const audioDataUrl = asNonEmptyString(rawMemo.audioDataUrl);
        if (!audioDataUrl) return;
        const deptIdRaw = asNonEmptyString(rawMemo.departmentId);
        audioMemos.push({
          id: asNonEmptyString(rawMemo.id, `imported_memo_${idx}`),
          projectId: asNonEmptyString(rawProj.id, 'imported_project'),
          departmentId: deptIdRaw || null,
          departmentName: asNonEmptyString(rawMemo.departmentName, 'Site-Wide / Main MDF'),
          title: asNonEmptyString(rawMemo.title, `Interview Memo ${idx + 1}`),
          audioDataUrl,
          mimeType: asNonEmptyString(rawMemo.mimeType, 'audio/webm'),
          durationSeconds: Math.max(0, asFiniteNumber(rawMemo.durationSeconds, 0)),
          createdAtEpochMs: asFiniteNumber(rawMemo.createdAtEpochMs, Date.now()),
        });
      });
    }
  }

  // Validate optional Compass Bearings (Stage 6)
  const compassBearings: CompassBearingEntity[] = [];
  if (parsed.compassBearings !== undefined) {
    if (!Array.isArray(parsed.compassBearings)) {
      errors.push('"compassBearings" must be an array when present.');
    } else {
      parsed.compassBearings.forEach((rawBrg, idx) => {
        if (!isPlainObject(rawBrg)) return;
        compassBearings.push({
          id: asNonEmptyString(rawBrg.id, `imported_brg_${idx}`),
          projectId: asNonEmptyString(rawProj.id, 'imported_project'),
          label: asNonEmptyString(rawBrg.label, `Wireless Bearing ${idx + 1}`),
          headingDegrees: asFiniteNumber(rawBrg.headingDegrees, 0),
          cardinal: asNonEmptyString(rawBrg.cardinal, 'N'),
          notes: asNonEmptyString(rawBrg.notes, ''),
          createdAtEpochMs: asFiniteNumber(rawBrg.createdAtEpochMs, Date.now()),
        });
      });
    }
  }

  // Validate VLSM Config
  if (!isPlainObject(parsed.vlsmConfig)) {
    errors.push('Missing required "vlsmConfig" object.');
  }
  const rawVlsm = isPlainObject(parsed.vlsmConfig) ? parsed.vlsmConfig : {};
  const baseCidr = asNonEmptyString(rawVlsm.baseCidr, '192.168.10.0/24');
  const cidrCheck = parseCidr(baseCidr);
  if (!cidrCheck.ok) {
    errors.push(`Invalid vlsmConfig.baseCidr ("${baseCidr}"): ${cidrCheck.error}`);
  }

  const rawVoiceMode = asNonEmptyString(rawVlsm.voiceVlanMode, 'shared_single');
  const voiceVlanMode: VoiceVlanMode =
    rawVoiceMode === 'per_department' ? 'per_department' : 'shared_single';

  const vlsmConfig: VlsmConfigEntity = {
    projectId: asNonEmptyString(rawProj.id, 'imported_project'),
    baseCidr: cidrCheck.ok ? cidrCheck.value.normalizedCidr : baseCidr,
    growthBufferPercent: Math.max(0, asFiniteNumber(rawVlsm.growthBufferPercent, 0)),
    vlanStartId: Math.max(2, Math.floor(asFiniteNumber(rawVlsm.vlanStartId, 10))),
    vlanStep: Math.max(1, Math.floor(asFiniteNumber(rawVlsm.vlanStep, 10))),
    voiceVlanMode,
    sharedVoiceVlanId: Math.max(2, Math.floor(asFiniteNumber(rawVlsm.sharedVoiceVlanId, 100))),
    voiceVlanOffset: Math.max(1, Math.floor(asFiniteNumber(rawVlsm.voiceVlanOffset, 100))),
    nativeVlanId: Math.max(2, Math.floor(asFiniteNumber(rawVlsm.nativeVlanId, 99))),
    managementVlanId: Math.max(2, Math.floor(asFiniteNumber(rawVlsm.managementVlanId, 999))),
    includeMgmtSubnet: asBoolean(rawVlsm.includeMgmtSubnet, true),
    mgmtHostsNeeded: Math.max(2, Math.floor(asFiniteNumber(rawVlsm.mgmtHostsNeeded, 14))),
    wanP2pLinksCount: Math.max(0, Math.floor(asFiniteNumber(rawVlsm.wanP2pLinksCount, 1))),
  };

  // Validate CLI Options
  const rawCli = isPlainObject(parsed.cliOptions) ? parsed.cliOptions : {};
  const cliOptions: CliOptionsEntity = {
    projectId: asNonEmptyString(rawProj.id, 'imported_project'),
    routerHostname: asNonEmptyString(rawCli.routerHostname, 'R1-CORE'),
    switchHostname: asNonEmptyString(rawCli.switchHostname, 'SW1-DIST'),
    routerLanInterface: asNonEmptyString(rawCli.routerLanInterface, 'GigabitEthernet0/0'),
    routerWanInterface: asNonEmptyString(rawCli.routerWanInterface, 'GigabitEthernet0/1'),
    switchUplinkInterface: asNonEmptyString(rawCli.switchUplinkInterface, 'GigabitEthernet0/1'),
    dnsServerIp: asNonEmptyString(rawCli.dnsServerIp, '8.8.8.8'),
    tftpOption150Ip: asNonEmptyString(rawCli.tftpOption150Ip, ''),
    dhcpReservedCount: Math.max(1, Math.floor(asFiniteNumber(rawCli.dhcpReservedCount, 5))),
    enableSshHardening: asBoolean(rawCli.enableSshHardening, true),
    enablePortSecurity: asBoolean(rawCli.enablePortSecurity, true),
    enableInterVlanAcl: asBoolean(rawCli.enableInterVlanAcl, true),
    enableNatOverload: asBoolean(rawCli.enableNatOverload, true),
    enableOspf: asBoolean(rawCli.enableOspf, false),
    ospfProcessId: Math.max(1, Math.floor(asFiniteNumber(rawCli.ospfProcessId, 1))),
    domainName: asNonEmptyString(rawCli.domainName, 'netdesign.local'),
  };

  // Validate BOM Items (optional in older/minimal backups, validated strictly when present)
  const bomItems: BomItemEntity[] = [];
  if (parsed.bomItems !== undefined) {
    if (!Array.isArray(parsed.bomItems)) {
      errors.push('"bomItems" must be an array when present.');
    } else {
      parsed.bomItems.forEach((rawBom, idx) => {
        if (!isPlainObject(rawBom)) {
          errors.push(`BOM item at index ${idx} must be an object.`);
          return;
        }
        const modelName = asNonEmptyString(rawBom.modelName);
        if (!modelName) {
          errors.push(`BOM item at index ${idx} is missing modelName.`);
          return;
        }
        const rawCategory = asNonEmptyString(rawBom.category, 'Other');
        const category: BomCategory = (BOM_CATEGORIES as readonly string[]).includes(rawCategory)
          ? (rawCategory as BomCategory)
          : 'Other';
        const quantity = asFiniteNumber(rawBom.quantity, 1);
        const unitPriceUsd = asFiniteNumber(rawBom.unitPriceUsd, 0);
        if (quantity < 0 || unitPriceUsd < 0) {
          errors.push(`BOM item "${modelName}" cannot have negative quantity or unitPriceUsd.`);
          return;
        }
        bomItems.push({
          id: asNonEmptyString(rawBom.id, `imported_bom_${idx}`),
          projectId: asNonEmptyString(rawProj.id, 'imported_project'),
          category,
          modelName,
          quantity: Math.floor(quantity),
          unitPriceUsd,
          isManualOverride: asBoolean(rawBom.isManualOverride, false),
          notes: asNonEmptyString(rawBom.notes, ''),
        });
      });
    }
  }

  // Optional vlsmAllocations pass-through (re-synced by DB engine on import as well)
  const vlsmAllocations: VlsmAllocationEntity[] = Array.isArray(parsed.vlsmAllocations)
    ? (parsed.vlsmAllocations.filter(isPlainObject) as unknown as VlsmAllocationEntity[])
    : [];

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const now = Date.now();
  const project: ProjectEntity = {
    id: asNonEmptyString(rawProj.id, 'imported_project'),
    organizationName: orgName,
    location,
    customLocation: asNonEmptyString(rawProj.customLocation, location === 'Custom' ? rawLocation : ''),
    projectType,
    ispName: asNonEmptyString(rawProj.ispName, 'Ethio Telecom'),
    currentBandwidthMbps: bandwidth,
    bottleneck1: asNonEmptyString(rawProj.bottleneck1, ''),
    bottleneck2: asNonEmptyString(rawProj.bottleneck2, ''),
    bottleneck3: asNonEmptyString(rawProj.bottleneck3, ''),
    surveyorNotes: asNonEmptyString(rawProj.surveyorNotes, ''),
    exchangeRateEtbPerUsd: exchangeRate,
    bomRedundancyHa: asBoolean(rawProj.bomRedundancyHa, false),
    gpsLatitude: asNullableFiniteNumber(rawProj.gpsLatitude),
    gpsLongitude: asNullableFiniteNumber(rawProj.gpsLongitude),
    gpsAltitudeMeters: asNullableFiniteNumber(rawProj.gpsAltitudeMeters),
    gpsAccuracyMeters: asNullableFiniteNumber(rawProj.gpsAccuracyMeters),
    gpsCapturedAtEpochMs: asNullableFiniteNumber(rawProj.gpsCapturedAtEpochMs),
    observedConnectionType: asNonEmptyString(rawProj.observedConnectionType, ''),
    createdAtEpochMs: asFiniteNumber(rawProj.createdAtEpochMs, now),
    updatedAtEpochMs: asFiniteNumber(rawProj.updatedAtEpochMs, now),
  };

  return {
    ok: true,
    data: {
      format: BACKUP_FORMAT_ID,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAtIso: asNonEmptyString(parsed.exportedAtIso, new Date().toISOString()),
      project,
      departments,
      sitePhotos,
      audioMemos,
      compassBearings,
      vlsmConfig,
      vlsmAllocations,
      cliOptions,
      bomItems,
    },
  };
}
