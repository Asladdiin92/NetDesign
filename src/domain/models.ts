export type LocationOption = 'Haramaya' | 'Harar' | 'Dire Dawa' | 'Custom';
export type ProjectType = 'New' | 'Upgrade' | 'Modification';
export type PhotoCategory =
  | 'MDF/IDF Rack'
  | 'Cabling Path'
  | 'ISP Demarcation'
  | 'Floorplan';
export type VoiceVlanMode = 'shared_single' | 'per_department';
export type TabId = 'survey' | 'vlsm' | 'cli' | 'bom';
export type ThemeMode = 'dark' | 'light';

export const LOCATION_OPTIONS: readonly LocationOption[] = [
  'Haramaya',
  'Harar',
  'Dire Dawa',
  'Custom',
] as const;

export const PROJECT_TYPES: readonly ProjectType[] = [
  'New',
  'Upgrade',
  'Modification',
] as const;

export const PHOTO_CATEGORIES: readonly PhotoCategory[] = [
  'MDF/IDF Rack',
  'Cabling Path',
  'ISP Demarcation',
  'Floorplan',
] as const;

export function normalizePhotoCategory(raw: string): PhotoCategory {
  switch (raw) {
    case 'MDF/IDF Rack':
    case 'Rack':
      return 'MDF/IDF Rack';
    case 'Cabling Path':
    case 'Cabling':
      return 'Cabling Path';
    case 'ISP Demarcation':
    case 'Equipment':
      return 'ISP Demarcation';
    case 'Floorplan':
      return 'Floorplan';
    default:
      return 'MDF/IDF Rack';
  }
}

export type BomCategory =
  | 'Router'
  | 'Switch'
  | 'AP'
  | 'VoIP'
  | 'Cabling'
  | 'Rack'
  | 'UPS'
  | 'Other';

export type BomCurrencyDisplay = 'USD' | 'ETB' | 'BOTH';

export const BOM_CATEGORIES: readonly BomCategory[] = [
  'Router',
  'Switch',
  'AP',
  'VoIP',
  'Cabling',
  'Rack',
  'UPS',
  'Other',
] as const;

export interface ProjectEntity {
  id: string;
  organizationName: string;
  location: LocationOption;
  customLocation: string;
  projectType: ProjectType;
  ispName: string;
  currentBandwidthMbps: number;
  bottleneck1: string;
  bottleneck2: string;
  bottleneck3: string;
  surveyorNotes: string;
  exchangeRateEtbPerUsd: number;
  bomRedundancyHa: boolean;
  gpsLatitude: number | null;
  gpsLongitude: number | null;
  gpsAltitudeMeters: number | null;
  gpsAccuracyMeters: number | null;
  gpsCapturedAtEpochMs: number | null;
  observedConnectionType?: string;
  createdAtEpochMs: number;
  updatedAtEpochMs: number;
}

export interface DepartmentEntity {
  id: string;
  projectId: string;
  name: string;
  buildingOrFloor: string;
  currentPcs: number;
  projectedUsers: number;
  voipRequired: boolean;
  wifiRequired: boolean;
  gpsLatitude: number | null;
  gpsLongitude: number | null;
  gpsAltitudeMeters: number | null;
  gpsAccuracyMeters: number | null;
  gpsCapturedAtEpochMs: number | null;
  sortOrder: number;
}

export interface SitePhotoEntity {
  id: string;
  projectId: string;
  departmentId: string | null;
  departmentName: string;
  localFilePath: string; // Compressed JPEG Data URL stored locally in SQLite
  caption: string;
  category: PhotoCategory;
  createdAtEpochMs: number;
}

export interface AudioMemoEntity {
  id: string;
  projectId: string;
  departmentId: string | null;
  departmentName: string;
  title: string;
  audioDataUrl: string; // Offline recorded audio stored locally in SQLite/IndexedDB
  mimeType: string;
  durationSeconds: number;
  createdAtEpochMs: number;
}

export interface CompassBearingEntity {
  id: string;
  projectId: string;
  label: string;
  headingDegrees: number;
  cardinal: string;
  notes: string;
  createdAtEpochMs: number;
}

export interface VlsmConfigEntity {
  projectId: string;
  baseCidr: string;
  growthBufferPercent: number;
  vlanStartId: number;
  vlanStep: number;
  voiceVlanMode: VoiceVlanMode;
  sharedVoiceVlanId: number;
  voiceVlanOffset: number;
  nativeVlanId: number;
  managementVlanId: number;
  includeMgmtSubnet: boolean;
  mgmtHostsNeeded: number;
  wanP2pLinksCount: number;
}

export interface VlsmAllocationEntity {
  id: string;
  projectId: string;
  departmentId: string | null;
  label: string;
  kind: 'DATA' | 'VOICE' | 'MANAGEMENT' | 'WAN_P2P';
  neededHosts: number;
  allocatedHosts: number;
  cidrPrefix: number;
  subnetMask: string;
  wildcardMask: string;
  networkAddress: string;
  gatewayIp: string;
  firstUsableIp: string;
  lastUsableIp: string;
  broadcastAddress: string;
  dataVlanId: number | null;
  voiceVlanId: number | null;
  utilizationPct: number;
  sortOrder: number;
}

export interface CliOptionsEntity {
  projectId: string;
  routerHostname: string;
  switchHostname: string;
  routerLanInterface: string;
  routerWanInterface: string;
  switchUplinkInterface: string;
  dnsServerIp: string;
  tftpOption150Ip: string;
  dhcpReservedCount: number;
  enableSshHardening: boolean;
  enablePortSecurity: boolean;
  enableInterVlanAcl: boolean;
  enableNatOverload: boolean;
  enableOspf: boolean;
  ospfProcessId: number;
  domainName: string;
}

export interface BomItemEntity {
  id: string;
  projectId: string;
  category: BomCategory;
  modelName: string;
  quantity: number;
  unitPriceUsd: number;
  isManualOverride: boolean;
  notes: string;
}

export type BomItemDraft = Omit<BomItemEntity, 'id' | 'projectId' | 'isManualOverride'>;

export interface ProjectOverview {
  project: ProjectEntity;
  departmentCount: number;
  totalCurrentPcs: number;
  totalProjectedUsers: number;
}

export interface ActiveWorkspaceSnapshot {
  projects: ProjectOverview[];
  activeProjectId: string | null;
  activeProject: ProjectEntity | null;
  departments: DepartmentEntity[];
  sitePhotos: SitePhotoEntity[];
  audioMemos: AudioMemoEntity[];
  compassBearings: CompassBearingEntity[];
  vlsmConfig: VlsmConfigEntity | null;
  vlsmAllocations: VlsmAllocationEntity[];
  cliOptions: CliOptionsEntity | null;
  bomItems: BomItemEntity[];
  themeMode: ThemeMode;
}

export type DepartmentDraft = Omit<
  DepartmentEntity,
  | 'id'
  | 'projectId'
  | 'sortOrder'
  | 'gpsLatitude'
  | 'gpsLongitude'
  | 'gpsAltitudeMeters'
  | 'gpsAccuracyMeters'
  | 'gpsCapturedAtEpochMs'
> & {
  gpsLatitude?: number | null;
  gpsLongitude?: number | null;
  gpsAltitudeMeters?: number | null;
  gpsAccuracyMeters?: number | null;
  gpsCapturedAtEpochMs?: number | null;
};
