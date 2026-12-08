import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileJson,
  FileText,
  Package,
  Plus,
  RefreshCw,
  Share2,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  calculateRecommendedBom,
  computeBomCostSummary,
  DEFAULT_EXCHANGE_RATE_ETB,
  formatEtb,
  formatUsd,
} from '../../domain/bomSizingEngine';
import type {
  AudioMemoEntity,
  BomCurrencyDisplay,
  BomItemDraft,
  BomItemEntity,
  CliOptionsEntity,
  CompassBearingEntity,
  DepartmentEntity,
  ProjectEntity,
  SitePhotoEntity,
  VlsmAllocationEntity,
  VlsmConfigEntity,
} from '../../domain/models';
import {
  serializeProjectBackup,
  validateAndParseProjectBackup,
  type NetDesignBackupPayload,
} from '../../domain/projectBackup';
import { buildFullDesignReportMarkdown } from '../../domain/projectReportExporter';
import {
  exportOrShareTextFile,
  isNativeAndroidRuntime,
  triggerHaptic,
} from '../../services/androidHardware';
import { copyTextToClipboard } from '../../utils/clipboard';
import { AddBomItemModal } from './AddBomItemModal';

interface BomTabProps {
  project: ProjectEntity | null;
  departments: DepartmentEntity[];
  sitePhotos: SitePhotoEntity[];
  audioMemos: AudioMemoEntity[];
  compassBearings: CompassBearingEntity[];
  vlsmConfig: VlsmConfigEntity | null;
  vlsmAllocations: VlsmAllocationEntity[];
  cliOptions: CliOptionsEntity | null;
  bomItems: BomItemEntity[];
  onUpdateProject: (
    patch: Partial<Omit<ProjectEntity, 'id' | 'createdAtEpochMs' | 'updatedAtEpochMs'>>,
  ) => void;
  onRecalculateBom: () => void;
  onAddBomItem: (draft: BomItemDraft) => void;
  onUpdateBomItem: (
    itemId: string,
    patch: Partial<Pick<BomItemEntity, 'category' | 'modelName' | 'quantity' | 'unitPriceUsd' | 'notes'>>,
  ) => void;
  onDeleteBomItem: (itemId: string) => void;
  onImportBackup: (backup: NetDesignBackupPayload) => ProjectEntity | null;
  onOpenProjectSwitcher: () => void;
}

function slugifyFilename(input: string): string {
  return (
    input
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'netdesign-project'
  );
}

export function BomTab({
  project,
  departments,
  sitePhotos,
  audioMemos,
  compassBearings,
  vlsmConfig,
  vlsmAllocations,
  cliOptions,
  bomItems,
  onUpdateProject,
  onRecalculateBom,
  onAddBomItem,
  onUpdateBomItem,
  onDeleteBomItem,
  onImportBackup,
  onOpenProjectSwitcher,
}: BomTabProps) {
  const [currencyDisplay, setCurrencyDisplay] = useState<BomCurrencyDisplay>('BOTH');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [rateDraft, setRateDraft] = useState<string>(() =>
    String(project?.exchangeRateEtbPerUsd ?? DEFAULT_EXCHANGE_RATE_ETB),
  );
  const [copiedReport, setCopiedReport] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [importErrors, setImportErrors] = useState<string[] | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (project) {
      setRateDraft(String(project.exchangeRateEtbPerUsd));
    }
  }, [project?.id, project?.exchangeRateEtbPerUsd]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    if (!copiedReport) return;
    const timer = window.setTimeout(() => setCopiedReport(false), 2200);
    return () => window.clearTimeout(timer);
  }, [copiedReport]);

  const sizing = useMemo(
    () =>
      calculateRecommendedBom({
        project,
        departments,
        vlsmAllocations,
      }),
    [project, departments, vlsmAllocations],
  );

  const effectiveRate = project?.exchangeRateEtbPerUsd ?? DEFAULT_EXCHANGE_RATE_ETB;
  const costSummary = useMemo(
    () => computeBomCostSummary(bomItems, effectiveRate),
    [bomItems, effectiveRate],
  );

  if (!project || !vlsmConfig || !cliOptions) {
    return (
      <section className="mx-auto max-w-2xl py-12 text-center">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C31] p-8">
          <Package className="mx-auto h-10 w-10 text-sky-600 dark:text-sky-400" aria-hidden="true" />
          <h1 className="mt-4 text-xl font-semibold text-slate-900 dark:text-slate-50">
            Hardware BOM &amp; Export Hub
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            No active project is selected in the local SQLite database. Open the Project Workspace
            to create a project or load the Harar Brewery sample.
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

  const showUsd = currencyDisplay === 'USD' || currencyDisplay === 'BOTH';
  const showEtb = currencyDisplay === 'ETB' || currencyDisplay === 'BOTH';

  const handleExchangeRateChange = (raw: string) => {
    setRateDraft(raw);
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      onUpdateProject({ exchangeRateEtbPerUsd: parsed });
    }
  };

  const handleRecalculate = () => {
    onRecalculateBom();
    setToastMessage('Hardware BOM recalculated from live Survey & VLSM metrics.');
  };

  const handleCopyFullReport = async () => {
    const md = buildFullDesignReportMarkdown({
      project,
      departments,
      sitePhotos,
      audioMemos,
      compassBearings,
      vlsmConfig,
      vlsmAllocations,
      cliOptions,
      bomItems,
    });
    const ok = await copyTextToClipboard(md);
    if (ok) {
      void triggerHaptic('light');
      setCopiedReport(true);
      setToastMessage('Copied Full Design Report (Phases 1–5 Markdown) to clipboard.');
    } else {
      setToastMessage('Unable to access clipboard in this browser context.');
    }
  };

  const handleDownloadFullReport = async () => {
    const md = buildFullDesignReportMarkdown({
      project,
      departments,
      sitePhotos,
      audioMemos,
      compassBearings,
      vlsmConfig,
      vlsmAllocations,
      cliOptions,
      bomItems,
    });
    const filename = `${slugifyFilename(project.organizationName)}-network-design-report.md`;
    const res = await exportOrShareTextFile({
      filename,
      content: md,
      mimeType: 'text/markdown;charset=utf-8',
      title: `${project.organizationName} — Network Design Report`,
      dialogTitle: 'Share Full Design Report (.md)',
    });
    setToastMessage(
      res.method === 'native-share'
        ? `Shared ${filename} via Android Share Sheet.`
        : `Downloaded ${filename}`,
    );
  };

  const handleExportJsonBackup = async () => {
    const json = serializeProjectBackup({
      project,
      departments,
      sitePhotos,
      audioMemos,
      compassBearings,
      vlsmConfig,
      vlsmAllocations,
      cliOptions,
      bomItems,
    });
    const filename = `${slugifyFilename(project.organizationName)}-backup.json`;
    const res = await exportOrShareTextFile({
      filename,
      content: json,
      mimeType: 'application/json;charset=utf-8',
      title: `${project.organizationName} — Project Backup`,
      dialogTitle: 'Share Offline Project Backup (.json)',
    });
    setToastMessage(
      res.method === 'native-share'
        ? `Shared ${filename} via Android Share Sheet.`
        : `Exported offline backup ${filename}`,
    );
  };

  const handleImportFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setImportErrors(null);
    try {
      const text = await file.text();
      const parsed = validateAndParseProjectBackup(text);
      if (!parsed.ok) {
        setImportErrors(parsed.errors);
        return;
      }
      const imported = onImportBackup(parsed.data);
      if (imported) {
        setToastMessage(`Imported "${imported.organizationName}" into SQLite and switched workspace.`);
      }
    } catch {
      setImportErrors(['Unable to read the selected file. Please choose a valid .json backup file.']);
    }
  };

  const nativeAndroid = isNativeAndroidRuntime();

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-semibold text-sky-600 dark:text-sky-400">
            Phase 5 · Bill of Materials &amp; Project Deliverables
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Hardware BOM &amp; Export Hub
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 tabular-nums">
            <span className="font-medium text-slate-800 dark:text-slate-200">
              {project.organizationName}
            </span>
            {' · '}
            {sizing.metrics.totalProjectedUsers} Projected Users ·{' '}
            {sizing.metrics.requiredPortsWithHeadroom} Ports (+20% Headroom) ·{' '}
            {sizing.metrics.recommendedApCount} APs · {sizing.metrics.recommendedVoipPhoneCount} VoIP Phones
            {sizing.metrics.recommendedFiberMeters > 0
              ? ` · ${sizing.metrics.recommendedFiberMeters}m GPS Fiber`
              : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleRecalculate}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111C31] px-4 py-2 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:border-sky-500/60 hover:text-sky-700 dark:hover:text-sky-300 transition-colors whitespace-nowrap"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Recalculate from Survey</span>
          </button>

          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-sky-600 dark:bg-sky-500 px-4 py-2 text-sm font-semibold text-white dark:text-slate-950 hover:bg-sky-500 dark:hover:bg-sky-400 transition-colors whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add Custom Item</span>
          </button>
        </div>
      </header>

      {/* Currency, Exchange Rate, HA Toggle & Budget Summary Card */}
      <section
        aria-label="Dual-currency cost controls and budget summary"
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C31] p-4 sm:p-5 space-y-5"
      >
        {/* Controls Row */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          {/* Editable Exchange Rate */}
          <div className="lg:col-span-4">
            <label
              htmlFor="bom-exchange-rate"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              USD to ETB Exchange Rate (ETB / 1 USD)
            </label>
            <div className="mt-1 flex items-center gap-2">
              <input
                id="bom-exchange-rate"
                type="number"
                min={1}
                step="0.5"
                value={rateDraft}
                onChange={(e) => handleExchangeRateChange(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] px-3 py-2 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none tabular-nums"
              />
              <span className="shrink-0 font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">
                ETB
              </span>
            </div>
          </div>

          {/* Currency Display Toggle */}
          <div className="lg:col-span-4">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Currency Display
            </p>
            <div
              role="group"
              aria-label="Currency display mode"
              className="grid grid-cols-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#0D1628] p-1"
            >
              {(
                [
                  { id: 'USD', label: 'USD ($)' },
                  { id: 'ETB', label: 'ETB (Br)' },
                  { id: 'BOTH', label: 'Both' },
                ] as const
              ).map((option) => {
                const active = currencyDisplay === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setCurrencyDisplay(option.id)}
                    aria-pressed={active}
                    className={`min-h-[38px] rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'border border-sky-500/40 bg-white dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 shadow-xs'
                        : 'border border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* High-Availability Redundancy Toggle */}
          <div className="lg:col-span-4">
            <label className="flex min-h-[46px] cursor-pointer items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D1628] px-3.5 py-2.5 hover:border-sky-500/50 transition-colors">
              <input
                type="checkbox"
                checked={project.bomRedundancyHa}
                onChange={(e) => onUpdateProject({ bomRedundancyHa: e.target.checked })}
                className="h-4 w-4 rounded border-slate-400 text-sky-600 focus:ring-sky-500"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                  <span>HA Redundancy (2× Core Router &amp; UPS)</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Active/Standby gateway failover sizing
                </p>
              </div>
            </label>
          </div>
        </div>

        {/* Clean Divided KPI Summary Strip */}
        <div
          data-testid="bom-grand-total-strip"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 border-t border-slate-200 dark:border-slate-800 pt-5"
        >
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Grand Total Budget
            </p>
            {showUsd ? (
              <p
                data-testid="bom-grand-total-usd"
                className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-slate-50 tabular-nums"
              >
                {formatUsd(costSummary.grandTotalUsd)}
              </p>
            ) : null}
            {showEtb ? (
              <p
                data-testid="bom-grand-total-etb"
                className={`font-mono font-semibold tabular-nums ${
                  showUsd
                    ? 'mt-0.5 text-sm text-sky-700 dark:text-sky-400'
                    : 'mt-1 text-2xl font-bold text-sky-700 dark:text-sky-400'
                }`}
              >
                {formatEtb(costSummary.grandTotalEtb)}
              </p>
            ) : null}
          </div>

          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Switch Port Capacity
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
              {sizing.metrics.totalProvisionedPorts}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {sizing.metrics.requiredPortsWithHeadroom} needed (+20% margin)
            </p>
          </div>

          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Wireless &amp; VoIP Endpoints
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
              {sizing.metrics.recommendedApCount} AP · {sizing.metrics.recommendedVoipPhoneCount} IP
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {sizing.metrics.wifiProjectedUsers} Wi-Fi · {sizing.metrics.voipProjectedUsers} VoIP users
            </p>
          </div>

          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Line Items &amp; Units
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
              {costSummary.totalUnits}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {costSummary.totalLineItems} models
              {costSummary.manualOverrideCount > 0
                ? ` · ${costSummary.manualOverrideCount} customized`
                : ' · auto-sized'}
            </p>
          </div>
        </div>
      </section>

      {/* Interactive Hardware BOM Table */}
      <section
        aria-label="Hardware bill of materials table"
        className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C31]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-4 py-3.5 sm:px-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Equipment Schedule &amp; Unit Pricing
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Edit quantities or USD unit prices inline; all changes persist per project in SQLite.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            1 USD = {costSummary.exchangeRateEtbPerUsd.toFixed(2)} ETB
          </span>
        </div>

        <div className="relative overflow-x-auto touch-scroll-x">
          <table data-testid="bom-table" className="w-full min-w-[740px] border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-[#0D1628] text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3 pl-4 sm:pl-5 pr-3">Category &amp; Equipment</th>
                <th className="py-3 px-3 w-28 text-right">Qty</th>
                <th className="py-3 px-3 w-36 text-right">Unit Price (USD)</th>
                {showUsd ? <th className="py-3 px-3 w-36 text-right">Subtotal (USD)</th> : null}
                {showEtb ? <th className="py-3 px-3 w-44 text-right">Subtotal (ETB)</th> : null}
                <th
                  aria-label="Row actions"
                  className="py-3 pl-2 pr-4 sm:pr-5 w-14 text-right"
                />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80 text-sm">
              {bomItems.length === 0 ? (
                <tr>
                  <td
                    colSpan={4 + (showUsd ? 1 : 0) + (showEtb ? 1 : 0)}
                    className="px-5 py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    No BOM items listed. Click{' '}
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      Recalculate from Survey
                    </span>{' '}
                    or add a custom hardware line item.
                  </td>
                </tr>
              ) : (
                bomItems.map((item) => {
                  const lineUsd = item.quantity * item.unitPriceUsd;
                  const lineEtb = lineUsd * costSummary.exchangeRateEtbPerUsd;
                  return (
                    <tr
                      key={item.id}
                      data-testid="bom-row"
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/25 transition-colors"
                    >
                      <td className="py-3.5 pl-4 sm:pl-5 pr-3 align-top">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <span className="font-mono text-[11px] font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-400">
                            {item.category}
                          </span>
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            {item.modelName}
                          </span>
                          {item.isManualOverride ? (
                            <span className="font-mono text-[11px] font-medium text-amber-600 dark:text-amber-400">
                              · Edited
                            </span>
                          ) : null}
                        </div>
                        {item.notes ? (
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {item.notes}
                          </p>
                        ) : null}
                      </td>

                      <td className="py-3 px-3 align-top text-right">
                        <input
                          type="number"
                          min={0}
                          step={1}
                          aria-label={`Quantity for ${item.modelName}`}
                          value={item.quantity}
                          onChange={(e) => {
                            const next = Math.max(0, Math.floor(Number(e.target.value) || 0));
                            onUpdateBomItem(item.id, { quantity: next });
                          }}
                          className="w-20 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-2.5 py-1.5 text-right font-mono text-sm text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none tabular-nums"
                        />
                      </td>

                      <td className="py-3 px-3 align-top text-right">
                        <input
                          type="number"
                          min={0}
                          step="1"
                          aria-label={`Unit price USD for ${item.modelName}`}
                          value={item.unitPriceUsd}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            if (Number.isFinite(val) && val >= 0) {
                              onUpdateBomItem(item.id, { unitPriceUsd: val });
                            }
                          }}
                          className="w-28 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-2.5 py-1.5 text-right font-mono text-sm text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none tabular-nums"
                        />
                      </td>

                      {showUsd ? (
                        <td className="py-3.5 px-3 align-top text-right font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                          {formatUsd(lineUsd)}
                        </td>
                      ) : null}

                      {showEtb ? (
                        <td className="py-3.5 px-3 align-top text-right font-mono text-sm font-medium text-sky-700 dark:text-sky-300 tabular-nums whitespace-nowrap">
                          {formatEtb(lineEtb)}
                        </td>
                      ) : null}

                      <td className="py-3 pl-2 pr-4 sm:pr-5 align-top text-right">
                        <button
                          type="button"
                          onClick={() => onDeleteBomItem(item.id)}
                          aria-label={`Delete ${item.modelName}`}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>

            {/* Grand Total Table Footer */}
            {bomItems.length > 0 ? (
              <tfoot>
                <tr className="border-t-2 border-slate-300 dark:border-slate-700 bg-slate-50/90 dark:bg-[#0D1628] font-semibold">
                  <td className="py-3.5 pl-4 sm:pl-5 pr-3 text-sm text-slate-900 dark:text-slate-50">
                    Grand Total Equipment Budget
                  </td>
                  <td className="py-3.5 px-3 text-right font-mono text-sm text-slate-700 dark:text-slate-200 tabular-nums">
                    {costSummary.totalUnits}
                  </td>
                  <td className="py-3.5 px-3 text-right text-xs font-normal text-slate-500 dark:text-slate-400">
                    {costSummary.categorySubtotals.length} categories
                  </td>
                  {showUsd ? (
                    <td className="py-3.5 px-3 text-right font-mono text-base font-bold text-slate-900 dark:text-slate-50 tabular-nums whitespace-nowrap">
                      {formatUsd(costSummary.grandTotalUsd)}
                    </td>
                  ) : null}
                  {showEtb ? (
                    <td className="py-3.5 px-3 text-right font-mono text-base font-bold text-sky-700 dark:text-sky-400 tabular-nums whitespace-nowrap">
                      {formatEtb(costSummary.grandTotalEtb)}
                    </td>
                  ) : null}
                  <td className="py-3.5 pl-2 pr-4 sm:pr-5" />
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>

        {/* Category Subtotals Strip */}
        {costSummary.categorySubtotals.length > 0 ? (
          <div className="border-t border-slate-200 dark:border-slate-800 px-4 py-4 sm:px-5 bg-slate-50/50 dark:bg-[#0C1426]/60">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2.5">
              Category Subtotals
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {costSummary.categorySubtotals.map((sub) => (
                <div
                  key={sub.category}
                  className="flex flex-col justify-between rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#111C31] px-3 py-2.5"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {sub.category}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {sub.totalUnits} unit{sub.totalUnits === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="mt-1.5 space-y-0.5 font-mono tabular-nums">
                    {showUsd ? (
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                        {formatUsd(sub.subtotalUsd)}
                      </p>
                    ) : null}
                    {showEtb ? (
                      <p
                        className={
                          showUsd
                            ? 'text-[11px] text-sky-700 dark:text-sky-400'
                            : 'text-sm font-semibold text-sky-700 dark:text-sky-400'
                        }
                      >
                        {formatEtb(sub.subtotalEtb)}
                      </p>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      {/* Full Project Report Export & Offline JSON Team Backup */}
      <section
        aria-label="Full report export and offline team backup"
        className="grid grid-cols-1 lg:grid-cols-2 gap-5"
      >
        {/* Full Design Report (Markdown) */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C31] p-5 flex flex-col justify-between gap-5">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sky-600 dark:text-sky-400">
              <FileText className="h-5 w-5 shrink-0" aria-hidden="true" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                Full Project Design Report (Phases 1–5)
              </h2>
            </div>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Compiles your Site Survey &amp; Bottlenecks, VLSM Subnetting Table, verified Cisco
              Packet Tracer IOS scripts (Router + Switch), and dual-currency Hardware BOM into one
              formatted Markdown document.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              Includes: {departments.length} Departments · {vlsmAllocations.length} VLSM Subnets ·
              R1 &amp; SW1 IOS CLI · {bomItems.length} BOM Items
              {sitePhotos.length > 0 ? ` · ${sitePhotos.length} Evidence Photos` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopyFullReport}
              className="inline-flex min-h-[44px] flex-1 sm:flex-initial items-center justify-center gap-2 rounded-lg bg-sky-600 dark:bg-sky-500 px-4 py-2.5 text-sm font-semibold text-white dark:text-slate-950 hover:bg-sky-500 dark:hover:bg-sky-400 transition-colors whitespace-nowrap"
            >
              {copiedReport ? (
                <Check className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )}
              <span>Copy Full Design Report (Markdown)</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadFullReport}
              className="inline-flex min-h-[44px] flex-1 sm:flex-initial items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D1628] px-4 py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:border-sky-500/60 hover:text-sky-700 dark:hover:text-sky-300 transition-colors whitespace-nowrap"
            >
              {nativeAndroid ? (
                <Share2 className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Download className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{nativeAndroid ? 'Share Full Report (.md)' : 'Download Full Report (.md)'}</span>
            </button>
          </div>
        </div>

        {/* Offline JSON Team Backup */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C31] p-5 flex flex-col justify-between gap-5">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sky-600 dark:text-sky-400">
              <FileJson className="h-5 w-5 shrink-0" aria-hidden="true" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                Offline Team Project Backup (.json)
              </h2>
            </div>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Export the active project (including GPS coordinates and photo evidence log) as a
              self-contained JSON bundle to share offline with teammates via Telegram, WhatsApp, or
              Bluetooth. Importing validates the file without overwriting existing work.
            </p>

            {importErrors && importErrors.length > 0 ? (
              <div
                role="alert"
                data-testid="backup-import-error"
                className="mt-2 rounded-xl border border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 p-3 text-xs text-rose-800 dark:text-rose-200 space-y-1"
              >
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                  <span>Backup Validation Failed</span>
                </div>
                <ul className="list-disc pl-5 space-y-0.5">
                  {importErrors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportJsonBackup}
              className="inline-flex min-h-[44px] flex-1 sm:flex-initial items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D1628] px-4 py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:border-sky-500/60 hover:text-sky-700 dark:hover:text-sky-300 transition-colors whitespace-nowrap"
            >
              {nativeAndroid ? (
                <Share2 className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Download className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{nativeAndroid ? 'Share Backup (.json)' : 'Export Backup (.json)'}</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[44px] flex-1 sm:flex-initial items-center justify-center gap-2 rounded-lg border border-sky-500/40 bg-sky-500/10 px-4 py-2.5 text-sm font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-500/20 transition-colors whitespace-nowrap"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Import Backup (.json)</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              aria-label="Import project backup JSON file"
              data-testid="backup-file-input"
              onChange={handleImportFileChange}
              className="hidden"
            />
          </div>
        </div>
      </section>

      <AddBomItemModal
        isOpen={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        onSave={onAddBomItem}
      />

      {/* Floating Confirmation Toast */}
      {toastMessage ? (
        <div
          role="status"
          aria-live="polite"
          data-testid="bom-toast"
          className="fixed bottom-20 left-4 right-4 sm:left-auto sm:right-6 z-40 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-slate-900 px-4 py-3 text-sm font-medium text-emerald-300 shadow-lg"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
          <span>{toastMessage}</span>
        </div>
      ) : null}
    </div>
  );
}
