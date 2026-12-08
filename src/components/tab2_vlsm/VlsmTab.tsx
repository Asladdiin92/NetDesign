import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileSpreadsheet,
  Info,
  Network,
  SlidersHorizontal,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  DepartmentEntity,
  ProjectEntity,
  VlsmConfigEntity,
  VoiceVlanMode,
} from '../../domain/models';
import {
  calculateVlsm,
  parseCidr,
  type ComputedSubnetAllocation,
} from '../../domain/vlsmEngine';
import { formatVlsmCsv, formatVlsmMarkdownTable } from '../../domain/vlsmExporter';
import { triggerHaptic } from '../../services/androidHardware';
import { copyTextToClipboard } from '../../utils/clipboard';
import { SubnetDetailModal } from './SubnetDetailModal';
import { VlsmDataTable } from './VlsmDataTable';

interface VlsmTabProps {
  project: ProjectEntity | null;
  departments: DepartmentEntity[];
  vlsmConfig: VlsmConfigEntity | null;
  onUpdateVlsmConfig: (patch: Partial<Omit<VlsmConfigEntity, 'projectId'>>) => void;
  onGoToSurvey: () => void;
  onOpenProjectSwitcher: () => void;
}

const CIDR_PRESETS = [
  '192.168.10.0/24',
  '10.10.0.0/22',
  '172.16.0.0/20',
  '10.0.0.0/16',
] as const;

export function VlsmTab({
  project,
  departments,
  vlsmConfig,
  onUpdateVlsmConfig,
  onGoToSurvey,
  onOpenProjectSwitcher,
}: VlsmTabProps) {
  const effectiveConfig: VlsmConfigEntity = vlsmConfig ?? {
    projectId: project?.id ?? '',
    baseCidr: '192.168.10.0/24',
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

  const [cidrInput, setCidrInput] = useState(effectiveConfig.baseCidr);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selectedAllocation, setSelectedAllocation] =
    useState<ComputedSubnetAllocation | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    setCidrInput(effectiveConfig.baseCidr);
  }, [project?.id, effectiveConfig.baseCidr]);

  const result = useMemo(
    () => calculateVlsm(cidrInput, departments, effectiveConfig),
    [cidrInput, departments, effectiveConfig],
  );

  const showToast = (message: string) => {
    setToastMessage(message);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === message ? null : prev));
    }, 2600);
  };

  if (!project) {
    return (
      <section className="mx-auto max-w-2xl py-12 text-center">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C31] p-8">
          <Network className="mx-auto h-10 w-10 text-sky-600 dark:text-sky-400" aria-hidden="true" />
          <h1 className="mt-4 text-xl font-semibold text-slate-900 dark:text-slate-50">
            Automatic VLSM Subnetting Engine
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Select or create a project in the local SQLite database to compute VLSM subnets.
          </p>
          <button
            type="button"
            onClick={onOpenProjectSwitcher}
            className="mt-6 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-sky-600 dark:bg-sky-500 px-5 py-2.5 text-sm font-semibold text-white dark:text-slate-950 hover:bg-sky-500 dark:hover:bg-sky-400 transition-colors"
          >
            Open Project Workspace
          </button>
        </div>
      </section>
    );
  }

  const handleCidrChange = (value: string) => {
    setCidrInput(value);
    const parsed = parseCidr(value);
    if (parsed.ok) {
      onUpdateVlsmConfig({ baseCidr: value.trim() });
    }
  };

  const handleApplyCidr = (nextCidr: string) => {
    setCidrInput(nextCidr);
    onUpdateVlsmConfig({ baseCidr: nextCidr });
  };

  const handleCopyMarkdown = async () => {
    if (result.status !== 'success') return;
    const md = formatVlsmMarkdownTable(project, result);
    const ok = await copyTextToClipboard(md);
    if (ok) {
      void triggerHaptic('light');
      showToast('Copied Markdown subnet table to clipboard');
    }
  };

  const handleCopyCsv = async () => {
    if (result.status !== 'success') return;
    const csv = formatVlsmCsv(result.allocations);
    const ok = await copyTextToClipboard(csv);
    if (ok) {
      void triggerHaptic('light');
      showToast('Copied CSV subnet plan to clipboard');
    }
  };

  const availableAddresses =
    result.status === 'success'
      ? result.totalAddresses
      : result.status === 'overflow' || result.status === 'empty'
        ? result.availableAddresses
        : 0;

  const requiredAddresses =
    result.status === 'success'
      ? result.usedAddresses
      : result.status === 'overflow'
        ? result.requiredAddresses
        : 0;

  const capacityRatio =
    availableAddresses > 0
      ? Math.min(100, Math.round((requiredAddresses / availableAddresses) * 1000) / 10)
      : 0;

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-sky-600 dark:text-sky-400">
            Tab 2 · Phase 3.1 Automatic VLSM Engine
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 truncate">
            {project.organizationName || 'Untitled Network Project'}
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            <span>{departments.length} departments synced from SQLite</span>
            <span aria-hidden="true" className="mx-1.5">
              ·
            </span>
            <span>Native VLAN {effectiveConfig.nativeVlanId}</span>
            <span aria-hidden="true" className="mx-1.5">
              ·
            </span>
            <span>
              {effectiveConfig.voiceVlanMode === 'shared_single'
                ? `Shared Voice VLAN ${effectiveConfig.sharedVoiceVlanId}`
                : `Per-Dept Voice (+${effectiveConfig.voiceVlanOffset})`}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={result.status !== 'success'}
            onClick={handleCopyCsv}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 hover:border-sky-500/60 hover:text-sky-700 dark:hover:text-sky-300 disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            Copy CSV
          </button>

          <button
            type="button"
            disabled={result.status !== 'success'}
            onClick={handleCopyMarkdown}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-sky-600 dark:bg-sky-500 px-4 py-2 text-xs sm:text-sm font-semibold text-white dark:text-slate-950 hover:bg-sky-500 dark:hover:bg-sky-400 disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap"
          >
            <Copy className="h-4 w-4" aria-hidden="true" />
            Copy Markdown Table
          </button>
        </div>
      </div>

      {/* Base Network Configuration & Capacity Card */}
      <section
        aria-label="Base network configuration"
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C31] p-5 space-y-5"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* CIDR Input + Quick Presets */}
          <div className="lg:col-span-6 space-y-2.5">
            <label
              htmlFor="base-cidr-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Base Network IP / CIDR
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="base-cidr-input"
                type="text"
                value={cidrInput}
                onChange={(e) => handleCidrChange(e.target.value)}
                placeholder="192.168.10.0/24"
                spellCheck={false}
                aria-invalid={result.status === 'invalid_input'}
                className="min-h-[44px] flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950 px-3.5 py-2 font-mono text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>

            {/* Quick Presets */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mr-1">
                Presets:
              </span>
              {CIDR_PRESETS.map((preset) => {
                const isSelected = cidrInput.trim() === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleApplyCidr(preset)}
                    className={`min-h-[32px] rounded-md border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors whitespace-nowrap ${
                      isSelected
                        ? 'border-sky-500/70 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>

            {result.status === 'invalid_input' && (
              <p
                role="alert"
                className="flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400"
              >
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                {result.message}
              </p>
            )}

            {(result.status === 'success' ||
              result.status === 'overflow' ||
              result.status === 'empty') &&
              result.wasNormalized && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-900 dark:text-sky-200">
                  <span className="inline-flex items-center gap-1.5">
                    <Info className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                    Host bits normalized to{' '}
                    <span className="font-mono font-semibold">{result.baseCidr}</span>.
                  </span>
                  <button
                    type="button"
                    onClick={() => handleApplyCidr(result.baseCidr)}
                    className="font-semibold text-sky-700 dark:text-sky-300 underline underline-offset-2 hover:text-sky-600"
                  >
                    Use normalized CIDR
                  </button>
                </div>
              )}
          </div>

          {/* Real-Time Capacity Readout */}
          <div className="lg:col-span-6 space-y-3" data-testid="vlsm-capacity-panel">
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 px-3.5 py-2.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Available IPs
                </p>
                <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-50">
                  {availableAddresses.toLocaleString()}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 px-3.5 py-2.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Required IPs
                </p>
                <p
                  className={`mt-0.5 font-mono text-lg font-bold tabular-nums ${
                    result.status === 'overflow'
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-sky-700 dark:text-sky-400'
                  }`}
                >
                  {requiredAddresses.toLocaleString()}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 px-3.5 py-2.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Remaining Free
                </p>
                <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-50">
                  {result.status === 'success'
                    ? result.remainingAddresses.toLocaleString()
                    : result.status === 'overflow'
                      ? `-${(result.requiredAddresses - result.availableAddresses).toLocaleString()}`
                      : availableAddresses.toLocaleString()}
                </p>
              </div>
            </div>

            {/* Linear Utilization Meter */}
            <div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                <span>Address Space Utilization</span>
                <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                  {result.status === 'overflow'
                    ? `${Math.round((result.requiredAddresses / result.availableAddresses) * 100)}% (Overflow)`
                    : `${capacityRatio.toFixed(1)}%`}
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all duration-200 ${
                    result.status === 'overflow'
                      ? 'bg-red-500'
                      : capacityRatio >= 85
                        ? 'bg-amber-500'
                        : 'bg-sky-500'
                  }`}
                  style={{ width: `${result.status === 'overflow' ? 100 : capacityRatio}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Overflow Warning Banner with One-Tap Expansion */}
        {result.status === 'overflow' && (
          <div
            role="alert"
            data-testid="vlsm-overflow-banner"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-xs text-red-900 dark:text-red-200"
          >
            <div className="flex items-start gap-3">
              <AlertCircle
                className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-semibold text-red-700 dark:text-red-300">
                  Subnet Overflow — Base Network Too Small
                </p>
                <p className="mt-1 leading-relaxed">
                  Allocating {result.requestCount} subnets requires{' '}
                  <span className="font-mono font-semibold">
                    {result.requiredAddresses.toLocaleString()}
                  </span>{' '}
                  addresses, but <span className="font-mono font-semibold">{result.baseCidr}</span>{' '}
                  only provides{' '}
                  <span className="font-mono font-semibold">
                    {result.availableAddresses.toLocaleString()}
                  </span>{' '}
                  addresses. Expand to at least{' '}
                  <span className="font-mono font-semibold">/{result.recommendedPrefix}</span>.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleApplyCidr(result.recommendedBaseCidr)}
              className="inline-flex min-h-[42px] items-center justify-center rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500 transition-colors whitespace-nowrap shrink-0"
            >
              Switch to {result.recommendedBaseCidr}
            </button>
          </div>
        )}

        {/* Collapsible VLAN & Allocation Settings */}
        <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
          <button
            type="button"
            aria-expanded={settingsOpen}
            onClick={() => setSettingsOpen((prev) => !prev)}
            className="inline-flex min-h-[38px] items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-sky-600 dark:hover:text-sky-400 transition-colors"
          >
            <SlidersHorizontal className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            VLAN &amp; Infrastructure Subnet Settings
            {settingsOpen ? (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          {settingsOpen && (
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Growth Buffer */}
              <div>
                <label
                  htmlFor="vlsm-growth-buffer"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Growth Buffer (%)
                </label>
                <input
                  id="vlsm-growth-buffer"
                  type="number"
                  min={0}
                  max={100}
                  step={5}
                  value={effectiveConfig.growthBufferPercent}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val) && val >= 0 && val <= 100) {
                      onUpdateVlsmConfig({ growthBufferPercent: val });
                    }
                  }}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950 px-3 py-1.5 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </div>

              {/* VLAN Start & Step */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="vlsm-vlan-start"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    VLAN Start
                  </label>
                  <input
                    id="vlsm-vlan-start"
                    type="number"
                    min={2}
                    max={4000}
                    value={effectiveConfig.vlanStartId}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isInteger(val) && val >= 2 && val <= 4000) {
                        onUpdateVlsmConfig({ vlanStartId: val });
                      }
                    }}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950 px-3 py-1.5 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="vlsm-vlan-step"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    VLAN Step
                  </label>
                  <input
                    id="vlsm-vlan-step"
                    type="number"
                    min={1}
                    max={100}
                    value={effectiveConfig.vlanStep}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isInteger(val) && val >= 1 && val <= 100) {
                        onUpdateVlsmConfig({ vlanStep: val });
                      }
                    }}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950 px-3 py-1.5 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Voice VLAN Mode */}
              <div>
                <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Voice VLAN Mode
                </span>
                <div
                  role="group"
                  aria-label="Voice VLAN allocation mode"
                  className="mt-1 grid grid-cols-2 gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 p-0.5"
                >
                  {(
                    [
                      { id: 'shared_single', label: 'Shared 100' },
                      { id: 'per_department', label: 'Per-Dept' },
                    ] as const
                  ).map((opt) => {
                    const active = effectiveConfig.voiceVlanMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onUpdateVlsmConfig({ voiceVlanMode: opt.id as VoiceVlanMode })
                        }
                        aria-pressed={active}
                        className={`min-h-[36px] rounded-md px-2 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-white dark:bg-slate-800 text-sky-700 dark:text-sky-400 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* WAN Links & Mgmt VLAN */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="vlsm-wan-links"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    WAN /30 Links
                  </label>
                  <input
                    id="vlsm-wan-links"
                    type="number"
                    min={0}
                    max={4}
                    value={effectiveConfig.wanP2pLinksCount}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isInteger(val) && val >= 0 && val <= 4) {
                        onUpdateVlsmConfig({ wanP2pLinksCount: val });
                      }
                    }}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950 px-3 py-1.5 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <label
                  htmlFor="vlsm-include-mgmt"
                  className="mt-5 flex min-h-[40px] cursor-pointer items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  <span className="truncate">Mgmt 999</span>
                  <input
                    id="vlsm-include-mgmt"
                    type="checkbox"
                    checked={effectiveConfig.includeMgmtSubnet}
                    onChange={(e) =>
                      onUpdateVlsmConfig({ includeMgmtSubnet: e.target.checked })
                    }
                    className="h-4 w-4 accent-sky-500"
                  />
                </label>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* VLSM Table or Empty State */}
      {result.status === 'success' && (
        <VlsmDataTable
          allocations={result.allocations}
          onSelectAllocation={setSelectedAllocation}
        />
      )}

      {result.status === 'empty' && (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 bg-white dark:bg-[#111C31] px-6 py-12 text-center">
          <p className="text-base font-semibold text-slate-900 dark:text-slate-50">
            No Active Department Host Requirements
          </p>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            {result.message}
          </p>
          <button
            type="button"
            onClick={onGoToSurvey}
            className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-sky-600 dark:bg-sky-500 px-5 py-2.5 text-sm font-semibold text-white dark:text-slate-950 hover:bg-sky-500 dark:hover:bg-sky-400 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Go to Tab 1 — Add Departments
          </button>
        </div>
      )}

      {/* Subnet Detail Modal */}
      <SubnetDetailModal
        allocation={selectedAllocation}
        onClose={() => setSelectedAllocation(null)}
      />

      {/* Accessible Confirmation Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-slate-900 px-4 py-2.5 text-xs font-semibold text-emerald-300 shadow-xl"
        >
          <Check className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
