import { Check, Copy, Network, Phone, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ComputedSubnetAllocation } from '../../domain/vlsmEngine';
import { copyTextToClipboard } from '../../utils/clipboard';

interface SubnetDetailModalProps {
  allocation: ComputedSubnetAllocation | null;
  onClose: () => void;
}

export function SubnetDetailModal({ allocation, onClose }: SubnetDetailModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
  }, [allocation]);

  useEffect(() => {
    if (!allocation) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [allocation, onClose]);

  if (!allocation) return null;

  const handleCopyDetail = async () => {
    const text = [
      `Subnet: ${allocation.label}`,
      `Network: ${allocation.networkAddress}/${allocation.cidrPrefix}`,
      `Subnet Mask: ${allocation.subnetMask} (${allocation.binarySubnetMask})`,
      `Wildcard Mask: ${allocation.wildcardMask}`,
      `Default Gateway: ${allocation.gatewayIp}`,
      `Usable Range: ${allocation.firstUsableIp} - ${allocation.lastUsableIp}`,
      `Broadcast: ${allocation.broadcastAddress}`,
      `Hosts: ${allocation.neededHosts} needed / ${allocation.allocatedHosts} usable (${allocation.utilizationPct.toFixed(1)}%)`,
      allocation.dataVlanId != null ? `Data VLAN: ${allocation.dataVlanId}` : null,
      allocation.voiceVlanId != null ? `Voice VLAN: ${allocation.voiceVlanId}` : null,
    ]
      .filter(Boolean)
      .join('\n');

    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-xs p-0 sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="subnet-detail-title"
        className="w-full max-w-xl rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-2xl"
      >
        <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />

        <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <Network className="h-5 w-5 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            <div className="min-w-0">
              <h2
                id="subnet-detail-title"
                className="truncate text-base font-semibold text-slate-900 dark:text-slate-50"
              >
                {allocation.label}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {allocation.networkAddress}/{allocation.cidrPrefix} · Block #{allocation.order}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close subnet details"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Addressing Grid */}
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4 text-xs">
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Network Address</dt>
              <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                {allocation.networkAddress}/{allocation.cidrPrefix}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Default Gateway (First IP)</dt>
              <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-sky-700 dark:text-sky-400">
                {allocation.gatewayIp}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Usable Host Range</dt>
              <dd className="mt-0.5 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100">
                {allocation.firstUsableIp} – {allocation.lastUsableIp}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Broadcast Address</dt>
              <dd className="mt-0.5 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100">
                {allocation.broadcastAddress}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Dotted Subnet Mask</dt>
              <dd className="mt-0.5 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100">
                {allocation.subnetMask}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Cisco Wildcard Mask</dt>
              <dd className="mt-0.5 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100">
                {allocation.wildcardMask}
              </dd>
            </div>
          </dl>

          {/* Binary Mask */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 px-4 py-3">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Binary Subnet Mask ({allocation.cidrPrefix} network bits · {32 - allocation.cidrPrefix}{' '}
              host bits)
            </p>
            <p className="mt-1 font-mono text-xs sm:text-sm tracking-wide text-sky-700 dark:text-sky-300 break-all">
              {allocation.binarySubnetMask}
            </p>
          </div>

          {/* Capacity & VLAN Metadata */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
              <p className="text-slate-500 dark:text-slate-400">Usable Capacity</p>
              <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {allocation.neededHosts} / {allocation.allocatedHosts}
              </p>
              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {allocation.utilizationPct.toFixed(1)}% utilized
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
              <p className="text-slate-500 dark:text-slate-400">Total Block Size</p>
              <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {allocation.blockSize} IPs
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Includes net &amp; bcast
              </p>
            </div>

            <div className="col-span-2 sm:col-span-1 rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
              <p className="text-slate-500 dark:text-slate-400">VLAN Assignment</p>
              <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {allocation.dataVlanId != null ? `VLAN ${allocation.dataVlanId}` : 'Routed P2P'}
              </p>
              {allocation.voiceVlanId != null && (
                <p className="mt-0.5 inline-flex items-center gap-1 font-mono text-[11px] text-emerald-700 dark:text-emerald-400 tabular-nums">
                  <Phone className="h-3 w-3" aria-hidden="true" />
                  Voice VLAN {allocation.voiceVlanId}
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] rounded-lg px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleCopyDetail}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-sky-600 dark:bg-sky-500 px-4 py-2 text-sm font-semibold text-white dark:text-slate-950 hover:bg-sky-500 dark:hover:bg-sky-400 transition-colors"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4" aria-hidden="true" />
                Copied Specs
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" aria-hidden="true" />
                Copy Subnet Specs
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
