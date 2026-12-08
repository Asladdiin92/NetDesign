import type { ProjectEntity } from './models';
import type { ComputedSubnetAllocation, VlsmCalculationResult } from './vlsmEngine';

function formatVlanCell(vlanId: number | null): string {
  return vlanId != null ? `VLAN ${vlanId}` : '—';
}

function escapeCsvField(value: string | number | null): string {
  const str = value == null ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatVlsmMarkdownTable(
  project: ProjectEntity,
  result: Extract<VlsmCalculationResult, { status: 'success' }>,
): string {
  const usedPct = ((result.usedAddresses / result.totalAddresses) * 100).toFixed(1);
  const lines: string[] = [
    `# VLSM Subnetting & VLAN Allocation Plan`,
    ``,
    `- **Organization:** ${project.organizationName || 'Untitled Organization'}`,
    `- **Base Network:** \`${result.baseCidr}\` (${result.totalAddresses} total addresses)`,
    `- **Address Space Used:** ${result.usedAddresses} / ${result.totalAddresses} (${usedPct}% used, ${result.remainingAddresses} free)`,
    ``,
    `| # | Department / Subnet | Needed | Allocated | Utilization | CIDR & Mask | Network | Usable Host Range | Broadcast | Data VLAN | Voice VLAN |`,
    `|---:|---|---:|---:|---:|---|---|---|---|---|---|`,
  ];

  for (const row of result.allocations) {
    lines.push(
      `| ${row.order} | ${row.label} | ${row.neededHosts} | ${row.allocatedHosts} | ${row.utilizationPct.toFixed(1)}% | \`/${row.cidrPrefix}\` (\`${row.subnetMask}\`) | \`${row.networkAddress}\` | \`${row.firstUsableIp}\` – \`${row.lastUsableIp}\` | \`${row.broadcastAddress}\` | ${formatVlanCell(row.dataVlanId)} | ${formatVlanCell(row.voiceVlanId)} |`,
    );
  }

  return lines.join('\n');
}

export function formatVlsmCsv(
  allocations: ComputedSubnetAllocation[],
): string {
  const headers = [
    'Order',
    'Department / Subnet',
    'Category',
    'Needed Hosts',
    'Allocated Hosts',
    'Utilization (%)',
    'CIDR',
    'Subnet Mask',
    'Wildcard Mask',
    'Network Address',
    'Gateway IP',
    'First Usable IP',
    'Last Usable IP',
    'Broadcast Address',
    'Data VLAN',
    'Voice VLAN',
  ];

  const rows = [headers.map(escapeCsvField).join(',')];

  for (const row of allocations) {
    rows.push(
      [
        row.order,
        row.label,
        row.kind,
        row.neededHosts,
        row.allocatedHosts,
        row.utilizationPct.toFixed(1),
        `/${row.cidrPrefix}`,
        row.subnetMask,
        row.wildcardMask,
        row.networkAddress,
        row.gatewayIp,
        row.firstUsableIp,
        row.lastUsableIp,
        row.broadcastAddress,
        row.dataVlanId ?? '',
        row.voiceVlanId ?? '',
      ]
        .map(escapeCsvField)
        .join(','),
    );
  }

  return rows.join('\n');
}
