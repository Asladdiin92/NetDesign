import type {
  CliOptionsEntity,
  DepartmentEntity,
  ProjectEntity,
  VlsmConfigEntity,
} from '../domain/models';

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  const randomPart = Math.random().toString(36).slice(2, 10);
  const timePart = Date.now().toString(36);
  return `${prefix}_${timePart}_${randomPart}`;
}

export function createDefaultVlsmConfig(
  projectId: string,
  baseCidr = '192.168.10.0/24',
): VlsmConfigEntity {
  return {
    projectId,
    baseCidr,
    growthBufferPercent: 0,
    vlanStartId: 10,
    vlanStep: 10,
    voiceVlanMode: 'shared_single',
    sharedVoiceVlanId: 100,
    voiceVlanOffset: 100,
    nativeVlanId: 99,
    managementVlanId: 999,
    includeMgmtSubnet: true,
    mgmtHostsNeeded: 14,
    wanP2pLinksCount: 1,
  };
}

export function createDefaultCliOptions(projectId: string): CliOptionsEntity {
  return {
    projectId,
    routerHostname: 'R1-CORE',
    switchHostname: 'SW1-DIST',
    routerLanInterface: 'GigabitEthernet0/0',
    routerWanInterface: 'GigabitEthernet0/1',
    switchUplinkInterface: 'GigabitEthernet0/1',
    dnsServerIp: '8.8.8.8',
    tftpOption150Ip: '',
    dhcpReservedCount: 5,
    enableSshHardening: true,
    enablePortSecurity: true,
    enableInterVlanAcl: true,
    enableNatOverload: true,
    enableOspf: false,
    ospfProcessId: 1,
    domainName: 'netdesign.local',
  };
}

export interface SampleSeedBundle {
  project: ProjectEntity;
  departments: DepartmentEntity[];
  vlsmConfig: VlsmConfigEntity;
  cliOptions: CliOptionsEntity;
}

export function buildHararBrewerySample(nowMs = Date.now()): SampleSeedBundle {
  const projectId = createId('proj');

  const project: ProjectEntity = {
    id: projectId,
    organizationName: 'Harar Brewery S.C.',
    location: 'Harar',
    customLocation: '',
    projectType: 'Upgrade',
    ispName: 'Ethio Telecom',
    currentBandwidthMbps: 50,
    bottleneck1: 'Flat broadcast domain causing ARP storms',
    bottleneck2: 'No VLAN isolation between Finance and Production',
    bottleneck3: 'Weak Wi-Fi coverage in Warehouse and Admin offices',
    surveyorNotes:
      'Existing access layer relies on unmanaged 10/100 switches cascaded from the Admin Block wiring closet. Fiber uplink to the Plant Floor MDF is recommended during Phase 3 migration.',
    exchangeRateEtbPerUsd: 130,
    bomRedundancyHa: false,
    gpsLatitude: 9.3138,
    gpsLongitude: 42.1182,
    gpsAltitudeMeters: 1885,
    gpsAccuracyMeters: 5,
    gpsCapturedAtEpochMs: nowMs,
    observedConnectionType: 'Ethio Telecom Fiber / Local LAN',
    createdAtEpochMs: nowMs,
    updatedAtEpochMs: nowMs,
  };

  const departments: DepartmentEntity[] = [
    {
      id: createId('dept'),
      projectId,
      name: 'Production & Bottling',
      buildingOrFloor: 'Plant Floor',
      currentPcs: 65,
      projectedUsers: 140,
      voipRequired: true,
      wifiRequired: true,
      gpsLatitude: 9.31485,
      gpsLongitude: 42.11905,
      gpsAltitudeMeters: 1883,
      gpsAccuracyMeters: 6,
      gpsCapturedAtEpochMs: nowMs,
      sortOrder: 0,
    },
    {
      id: createId('dept'),
      projectId,
      name: 'Finance & Admin',
      buildingOrFloor: 'Admin Block',
      currentPcs: 32,
      projectedUsers: 60,
      voipRequired: true,
      wifiRequired: true,
      gpsLatitude: null,
      gpsLongitude: null,
      gpsAltitudeMeters: null,
      gpsAccuracyMeters: null,
      gpsCapturedAtEpochMs: null,
      sortOrder: 1,
    },
    {
      id: createId('dept'),
      projectId,
      name: 'Quality Control & Lab',
      buildingOrFloor: 'Lab Wing',
      currentPcs: 15,
      projectedUsers: 35,
      voipRequired: true,
      wifiRequired: false,
      gpsLatitude: 9.31425,
      gpsLongitude: 42.11838,
      gpsAltitudeMeters: 1886,
      gpsAccuracyMeters: 5,
      gpsCapturedAtEpochMs: nowMs,
      sortOrder: 2,
    },
    {
      id: createId('dept'),
      projectId,
      name: 'Logistics & Warehouse',
      buildingOrFloor: 'Depot',
      currentPcs: 12,
      projectedUsers: 28,
      voipRequired: false,
      wifiRequired: true,
      gpsLatitude: null,
      gpsLongitude: null,
      gpsAltitudeMeters: null,
      gpsAccuracyMeters: null,
      gpsCapturedAtEpochMs: null,
      sortOrder: 3,
    },
    {
      id: createId('dept'),
      projectId,
      name: 'IT & Server Room',
      buildingOrFloor: 'Admin Block',
      currentPcs: 10,
      projectedUsers: 18,
      voipRequired: true,
      wifiRequired: true,
      gpsLatitude: null,
      gpsLongitude: null,
      gpsAltitudeMeters: null,
      gpsAccuracyMeters: null,
      gpsCapturedAtEpochMs: null,
      sortOrder: 4,
    },
  ];

  const vlsmConfig = createDefaultVlsmConfig(projectId, '10.10.0.0/22');
  const cliOptions = createDefaultCliOptions(projectId);

  return {
    project,
    departments,
    vlsmConfig,
    cliOptions,
  };
}
