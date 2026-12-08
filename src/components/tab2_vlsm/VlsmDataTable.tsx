import { ChevronRight, Phone } from 'lucide-react';
import type { ComputedSubnetAllocation } from '../../domain/vlsmEngine';

interface VlsmDataTableProps {
  allocations: ComputedSubnetAllocation[];
  onSelectAllocation: (allocation: ComputedSubnetAllocation) => void;
}

function getUtilizationClasses(pct: number): string {
  if (pct > 95) {
    return 'text-red-600 dark:text-red-400 font-semibold';
  }
  if (pct >= 80) {
    return 'text-amber-600 dark:text-amber-400 font-semibold';
  }
  return 'text-emerald-600 dark:text-emerald-400 font-medium';
}

function getKindLabel(kind: ComputedSubnetAllocation['kind']): string {
  switch (kind) {
    case 'DATA':
      return 'Data';
    case 'VOICE':
      return 'Voice';
    case 'MANAGEMENT':
      return 'Mgmt';
    case 'WAN_P2P':
      return 'WAN P2P';
  }
}

export function VlsmDataTable({ allocations, onSelectAllocation }: VlsmDataTableProps) {
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C31]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
            VLSM Subnet Allocation Table
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Sorted descending by needed hosts. Select any subnet row to inspect its binary mask and wildcard.
          </p>
        </div>
        <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          {allocations.length} {allocations.length === 1 ? 'subnet' : 'subnets'}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table
          data-testid="vlsm-data-table"
          className="w-full min-w-[880px] border-collapse text-left text-xs"
        >
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 text-slate-500 dark:text-slate-400">
              <th
                scope="col"
                className="sticky left-0 z-20 min-w-[220px] border-r border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-4 py-3 font-semibold"
              >
                Department &amp; VLAN
              </th>
              <th scope="col" className="px-3.5 py-3 font-semibold text-right whitespace-nowrap">
                Needed / Alloc
              </th>
              <th scope="col" className="px-3.5 py-3 font-semibold whitespace-nowrap">
                CIDR &amp; Subnet Mask
              </th>
              <th scope="col" className="px-3.5 py-3 font-semibold whitespace-nowrap">
                Network Address
              </th>
              <th scope="col" className="px-3.5 py-3 font-semibold whitespace-nowrap">
                Usable Host Range
              </th>
              <th scope="col" className="px-3.5 py-3 font-semibold whitespace-nowrap">
                Broadcast
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80">
            {allocations.map((row) => (
              <tr
                key={`${row.order}-${row.label}`}
                onClick={() => onSelectAllocation(row)}
                className="group cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/45 transition-colors"
              >
                {/* Sticky Department & VLAN Column */}
                <td className="sticky left-0 z-10 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C31] group-hover:bg-slate-50 dark:group-hover:bg-[#17233B] px-4 py-3 transition-colors">
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      onSelectAllocation(row);
                    }}
                    aria-label={`Inspect subnet details for ${row.label}`}
                    className="flex w-full items-center justify-between gap-2 text-left"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                          {row.order}.
                        </span>
                        <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-50">
                          {row.label}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-mono font-medium text-sky-700 dark:text-sky-400 tabular-nums">
                          {row.dataVlanId != null ? `VLAN ${row.dataVlanId}` : getKindLabel(row.kind)}
                        </span>
                        {row.voiceVlanId != null && row.kind === 'DATA' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 font-mono font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
                              <Phone className="h-3 w-3" aria-hidden="true" />
                              Voice {row.voiceVlanId}
                            </span>
                          </>
                        )}
                        {row.kind !== 'DATA' && row.dataVlanId != null && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{getKindLabel(row.kind)}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <ChevronRight
                      className="h-4 w-4 shrink-0 text-slate-400 opacity-60 group-hover:opacity-100 group-hover:text-sky-500 transition-opacity"
                      aria-hidden="true"
                    />
                  </button>
                </td>

                {/* Needed / Alloc + Utilization */}
                <td className="px-3.5 py-3 text-right whitespace-nowrap">
                  <div className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {row.neededHosts}{' '}
                    <span className="text-slate-400 dark:text-slate-500 font-normal">/</span>{' '}
                    {row.allocatedHosts}
                  </div>
                  <div className={`mt-0.5 font-mono text-[11px] tabular-nums ${getUtilizationClasses(row.utilizationPct)}`}>
                    {row.utilizationPct.toFixed(1)}% used
                  </div>
                </td>

                {/* CIDR & Subnet Mask */}
                <td className="px-3.5 py-3 whitespace-nowrap">
                  <div className="font-mono text-sm font-semibold tabular-nums text-sky-700 dark:text-sky-400">
                    /{row.cidrPrefix}
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                    {row.subnetMask}
                  </div>
                </td>

                {/* Network Address */}
                <td className="px-3.5 py-3 font-mono text-sm font-medium tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                  {row.networkAddress}
                </td>

                {/* Usable Host Range */}
                <td className="px-3.5 py-3 whitespace-nowrap">
                  <div className="font-mono text-xs sm:text-sm tabular-nums text-slate-800 dark:text-slate-200">
                    {row.firstUsableIp}{' '}
                    <span className="text-slate-400 dark:text-slate-500">–</span>{' '}
                    {row.lastUsableIp}
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                    GW {row.gatewayIp}
                  </div>
                </td>

                {/* Broadcast */}
                <td className="px-3.5 py-3 font-mono text-sm tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                  {row.broadcastAddress}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
