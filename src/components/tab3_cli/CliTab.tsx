import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Lock,
  Monitor,
  Network,
  Share2,
  Shield,
  SlidersHorizontal,
  Terminal,
} from 'lucide-react';
import { compileCiscoIos } from '../../domain/ciscoIosCompiler';
import { lintCiscoIos } from '../../domain/ciscoIosLinter';
import type {
  CliOptionsEntity,
  DepartmentEntity,
  ProjectEntity,
  VlsmAllocationEntity,
  VlsmConfigEntity,
} from '../../domain/models';
import {
  exportOrShareTextFile,
  isNativeAndroidRuntime,
  triggerHaptic,
} from '../../services/androidHardware';
import { copyTextToClipboard } from '../../utils/clipboard';
import { IosCodeViewer } from './IosCodeViewer';

export type CliDeviceFilter = 'all' | 'router' | 'switch';

interface CliTabProps {
  project: ProjectEntity | null;
  departments: DepartmentEntity[];
  vlsmAllocations: VlsmAllocationEntity[];
  vlsmConfig: VlsmConfigEntity | null;
  cliOptions: CliOptionsEntity | null;
  wakeLockEnabled: boolean;
  onToggleWakeLock: () => void;
  onOpenFieldTools: () => void;
  onUpdateCliOptions: (patch: Partial<Omit<CliOptionsEntity, 'projectId'>>) => void;
  onGoToVlsm: () => void;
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

export function CliTab({
  project,
  departments,
  vlsmAllocations,
  vlsmConfig,
  cliOptions,
  wakeLockEnabled,
  onToggleWakeLock,
  onOpenFieldTools,
  onUpdateCliOptions,
  onGoToVlsm,
  onOpenProjectSwitcher,
}: CliTabProps) {
  const [deviceFilter, setDeviceFilter] = useState<CliDeviceFilter>('all');
  const [linterExpanded, setLinterExpanded] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [copiedRecently, setCopiedRecently] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const lastLintPassSigRef = useRef<string | null>(null);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    if (!copiedRecently) return;
    const timer = window.setTimeout(() => setCopiedRecently(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copiedRecently]);

  const compiled = useMemo(() => {
    if (!project || !vlsmConfig || !cliOptions || vlsmAllocations.length === 0) {
      return null;
    }
    return compileCiscoIos({
      project,
      departments,
      vlsmAllocations,
      vlsmConfig,
      cliOptions,
    });
  }, [project, departments, vlsmAllocations, vlsmConfig, cliOptions]);

  const lintReport = useMemo(() => {
    if (!compiled || !cliOptions) return null;
    return lintCiscoIos(compiled.routerConfig, compiled.switchConfig, {
      routerLanInterface: cliOptions.routerLanInterface,
    });
  }, [compiled, cliOptions]);

  // Trigger subtle success haptic feedback whenever the 7-rule Cisco IOS linter passes for a newly compiled config
  useEffect(() => {
    if (!lintReport || !lintReport.passed || !compiled || !project) return;
    const signature = `${project.id}:${compiled.routerConfig.length}:${compiled.switchConfig.length}:${lintReport.passedCount}`;
    if (lastLintPassSigRef.current !== signature) {
      lastLintPassSigRef.current = signature;
      void triggerHaptic('success');
    }
  }, [lintReport, compiled, project]);

  if (!project || !vlsmConfig || !cliOptions) {
    return (
      <section className="mx-auto max-w-2xl py-12 text-center">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C31] p-8">
          <Terminal className="mx-auto h-10 w-10 text-sky-600 dark:text-sky-400" aria-hidden="true" />
          <h1 className="mt-4 text-xl font-semibold text-slate-900 dark:text-slate-50">
            Cisco Packet Tracer IOS CLI Generator
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            No active project is selected in the local SQLite database. Create a project or load the
            Harar Brewery sample to compile Router and Switch IOS scripts.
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

  if (!compiled || !lintReport) {
    return (
      <section className="mx-auto max-w-2xl py-12 text-center">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C31] p-8">
          <Network className="mx-auto h-10 w-10 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <h1 className="mt-4 text-xl font-semibold text-slate-900 dark:text-slate-50">
            VLSM Allocations Required
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            No persisted VLSM subnets are currently available for{' '}
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {project.organizationName}
            </span>
            . Add departments in Site Survey or resolve any subnet overflow in Tab 2 to compile
            Packet Tracer IOS configurations.
          </p>
          <button
            type="button"
            onClick={onGoToVlsm}
            className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-sky-600 dark:bg-sky-500 px-5 py-2.5 text-sm font-semibold text-white dark:text-slate-950 hover:bg-sky-500 dark:hover:bg-sky-400 transition-colors"
          >
            <span>Go to Tab 2 — VLSM Engine</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </section>
    );
  }

  const activeScript =
    deviceFilter === 'router'
      ? compiled.routerConfig
      : deviceFilter === 'switch'
        ? compiled.switchConfig
        : compiled.combinedConfig;

  const activeScriptTitle =
    deviceFilter === 'router'
      ? `${cliOptions.routerHostname} · Core Router (Router-on-a-Stick)`
      : deviceFilter === 'switch'
        ? `${cliOptions.switchHostname} · Layer 2 Switch (VLANs & Access Ports)`
        : `${cliOptions.routerHostname} + ${cliOptions.switchHostname} · Combined Packet Tracer IOS 15.x`;

  const activeExportSuffix =
    deviceFilter === 'router'
      ? 'router-r1'
      : deviceFilter === 'switch'
        ? 'switch-sw1'
        : 'all-devices';

  const handleCopyConfig = async () => {
    const ok = await copyTextToClipboard(activeScript);
    if (ok) {
      void triggerHaptic('light');
      setCopiedRecently(true);
      const label =
        deviceFilter === 'router'
          ? `Router (${cliOptions.routerHostname})`
          : deviceFilter === 'switch'
            ? `Switch (${cliOptions.switchHostname})`
            : 'All Devices';
      setToastMessage(`Copied ${label} IOS configuration to clipboard.`);
    } else {
      setToastMessage('Unable to access clipboard in this browser context.');
    }
  };

  const handleDownloadTxt = async () => {
    const filename = `${slugifyFilename(project.organizationName)}-${activeExportSuffix}-ios.txt`;
    const res = await exportOrShareTextFile({
      filename,
      content: activeScript,
      mimeType: 'text/plain;charset=utf-8',
      title: `${project.organizationName} — Cisco IOS CLI`,
      dialogTitle: 'Share Cisco IOS Configuration',
    });
    setToastMessage(
      res.method === 'native-share'
        ? `Shared ${filename} via Android Share Sheet.`
        : `Downloaded ${filename}`,
    );
  };

  const nativeAndroid = isNativeAndroidRuntime();

  return (
    <div className="space-y-6">
      {/* Page Header & Primary Export Actions */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-semibold text-sky-600 dark:text-sky-400">
            Phase 4 · Cisco Packet Tracer IOS 15.x
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Cisco IOS CLI Generator
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 tabular-nums">
            <span className="font-medium text-slate-800 dark:text-slate-200">
              {project.organizationName}
            </span>
            {' · '}
            <span className="font-mono text-xs">{vlsmConfig.baseCidr}</span>
            {' · '}
            {compiled.stats.vlanCount} VLANs · {compiled.stats.subinterfaceCount} Sub-Interfaces ·{' '}
            {compiled.stats.dhcpPoolCount} DHCP Pools
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleCopyConfig}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-sky-600 dark:bg-sky-500 px-4 py-2.5 text-sm font-semibold text-white dark:text-slate-950 hover:bg-sky-500 dark:hover:bg-sky-400 transition-colors whitespace-nowrap"
          >
            {copiedRecently ? (
              <Check className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Copy className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Copy IOS Config</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadTxt}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111C31] px-4 py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:border-sky-500/60 hover:text-sky-700 dark:hover:text-sky-300 transition-colors whitespace-nowrap"
          >
            {nativeAndroid ? (
              <Share2 className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Download className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{nativeAndroid ? 'Share .txt' : 'Download .txt'}</span>
          </button>

          <button
            type="button"
            data-testid="cli-wake-lock-toggle"
            onClick={onToggleWakeLock}
            aria-pressed={wakeLockEnabled}
            title="Keep screen awake while typing Cisco IOS commands into Packet Tracer"
            className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
              wakeLockEnabled
                ? 'border-sky-500/60 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111C31] text-slate-700 dark:text-slate-200 hover:border-sky-500/60'
            }`}
          >
            <Monitor className="h-4 w-4" aria-hidden="true" />
            <span>{wakeLockEnabled ? 'Screen Awake: ON' : 'Keep Awake'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenFieldTools}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111C31] px-3 py-2.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-sky-500/60 hover:text-sky-700 dark:hover:text-sky-300 transition-colors whitespace-nowrap"
          >
            Closet Light
          </button>
        </div>
      </header>

      {/* 7-Rule Cisco IOS Engineering Linter Status Card */}
      <section
        aria-label="7-rule Cisco IOS engineering linter"
        data-testid="ios-linter-card"
        className={`overflow-hidden rounded-2xl border transition-colors ${
          lintReport.passed
            ? 'border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-950/20'
            : 'border-rose-500/40 bg-rose-50/80 dark:bg-rose-950/25'
        }`}
      >
        <button
          type="button"
          onClick={() => setLinterExpanded((prev) => !prev)}
          aria-expanded={linterExpanded}
          data-testid="ios-linter-toggle"
          className="flex w-full min-h-[56px] items-center justify-between gap-4 px-4 py-3.5 sm:px-5 text-left"
        >
          <div className="flex min-w-0 items-center gap-3">
            {lintReport.passed ? (
              <CheckCircle2
                className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
            ) : (
              <AlertCircle
                className="h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400"
                aria-hidden="true"
              />
            )}
            <div className="min-w-0">
              <p
                className={`text-sm font-semibold tabular-nums ${
                  lintReport.passed
                    ? 'text-emerald-900 dark:text-emerald-200'
                    : 'text-rose-900 dark:text-rose-200'
                }`}
              >
                {lintReport.passed
                  ? `${lintReport.passedCount} / ${lintReport.totalRules} Rules Passed — Packet Tracer Verified`
                  : `${lintReport.errorCount} Engineering Rule Violation${lintReport.errorCount === 1 ? '' : 's'} Detected (${lintReport.passedCount} / ${lintReport.totalRules} Passed)`}
              </p>
              <p
                className={`mt-0.5 text-xs ${
                  lintReport.passed
                    ? 'text-emerald-800/80 dark:text-emerald-300/80'
                    : 'text-rose-800/80 dark:text-rose-300/80'
                }`}
              >
                Live static audit of ROAS parent/sub-interfaces, Native VLAN {vlsmConfig.nativeVlanId},
                DHCP bounds, VoIP ports, and Cisco VLAN IDs.
              </p>
            </div>
          </div>

          <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
            <span>{linterExpanded ? 'Hide Rules' : 'Inspect 7 Rules'}</span>
            {linterExpanded ? (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
          </span>
        </button>

        {linterExpanded ? (
          <div
            data-testid="ios-linter-rules"
            className="border-t border-slate-200/80 dark:border-slate-800/80 bg-white/90 dark:bg-[#0D1628]/95 divide-y divide-slate-200/80 dark:divide-slate-800/80"
          >
            {lintReport.rules.map((rule) => (
              <div
                key={rule.ruleId}
                className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-5"
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  {rule.status === 'pass' ? (
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                  ) : (
                    <AlertCircle
                      className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400"
                      aria-hidden="true"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      <span className="font-mono text-sky-700 dark:text-sky-400 mr-2">
                        {rule.ruleId}
                      </span>
                      {rule.title}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                      {rule.detail}
                    </p>
                  </div>
                </div>

                <span
                  className={`shrink-0 font-mono text-[11px] font-semibold uppercase tracking-wide ${
                    rule.status === 'pass'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {rule.status === 'pass' ? 'PASS' : 'FAIL'}
                </span>
              </div>
            ))}
          </div>
        ) : null}
      </section>

      {/* Security & Hardening Quick Toggles + Collapsible Device Parameters */}
      <section
        aria-label="IOS security and device configuration options"
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C31] p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Security &amp; Hardening Modules
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Toggles recompile both device scripts immediately and save per project in SQLite.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setAdvancedOpen((prev) => !prev)}
            aria-expanded={advancedOpen}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-sky-500/60 hover:text-sky-700 dark:hover:text-sky-300 transition-colors"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Device Parameters</span>
            {advancedOpen ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Toggle 1: Port Security */}
          <label className="flex min-h-[68px] cursor-pointer items-start gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D1628] p-3.5 hover:border-sky-500/50 transition-colors">
            <input
              type="checkbox"
              checked={cliOptions.enablePortSecurity}
              onChange={(e) => onUpdateCliOptions({ enablePortSecurity: e.target.checked })}
              className="mt-1 h-4 w-4 rounded border-slate-400 text-sky-600 focus:ring-sky-500"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <Shield className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                <span>Port Security (Sticky, Max 2)</span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Enforces sticky MAC learning, maximum 2 hosts, and restrict violation on SW1 access ports.
              </p>
            </div>
          </label>

          {/* Toggle 2: Inter-VLAN Isolation ACL */}
          <label className="flex min-h-[68px] cursor-pointer items-start gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D1628] p-3.5 hover:border-sky-500/50 transition-colors">
            <input
              type="checkbox"
              checked={cliOptions.enableInterVlanAcl}
              onChange={(e) => onUpdateCliOptions({ enableInterVlanAcl: e.target.checked })}
              className="mt-1 h-4 w-4 rounded border-slate-400 text-sky-600 focus:ring-sky-500"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <Network className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                <span>Inter-VLAN Isolation ACL</span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Protects Admin, Server &amp; Management VLANs from Wi-Fi/general subnets while allowing DHCP &amp; DNS.
              </p>
            </div>
          </label>

          {/* Toggle 3: SSH & VTY Line Hardening */}
          <label className="flex min-h-[68px] cursor-pointer items-start gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D1628] p-3.5 hover:border-sky-500/50 transition-colors">
            <input
              type="checkbox"
              checked={cliOptions.enableSshHardening}
              onChange={(e) => onUpdateCliOptions({ enableSshHardening: e.target.checked })}
              className="mt-1 h-4 w-4 rounded border-slate-400 text-sky-600 focus:ring-sky-500"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <Lock className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                <span>SSH &amp; VTY Line Hardening</span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Configures 2048-bit RSA keys, SSHv2, local admin credentials, and <span className="font-mono">transport input ssh</span>.
              </p>
            </div>
          </label>
        </div>

        {/* Collapsible Device Hostnames, Interfaces & Routing Drawer */}
        {advancedOpen ? (
          <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <label
                  htmlFor="cli-router-hostname"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Router Hostname
                </label>
                <input
                  id="cli-router-hostname"
                  type="text"
                  value={cliOptions.routerHostname}
                  onChange={(e) => onUpdateCliOptions({ routerHostname: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="cli-switch-hostname"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Switch Hostname
                </label>
                <input
                  id="cli-switch-hostname"
                  type="text"
                  value={cliOptions.switchHostname}
                  onChange={(e) => onUpdateCliOptions({ switchHostname: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="cli-router-lan-if"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Router LAN Trunk Interface
                </label>
                <input
                  id="cli-router-lan-if"
                  type="text"
                  value={cliOptions.routerLanInterface}
                  onChange={(e) => onUpdateCliOptions({ routerLanInterface: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="cli-switch-uplink-if"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Switch Trunk Uplink Port
                </label>
                <input
                  id="cli-switch-uplink-if"
                  type="text"
                  value={cliOptions.switchUplinkInterface}
                  onChange={(e) => onUpdateCliOptions({ switchUplinkInterface: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="cli-dns-ip"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  DHCP DNS Server IP
                </label>
                <input
                  id="cli-dns-ip"
                  type="text"
                  value={cliOptions.dnsServerIp}
                  onChange={(e) => onUpdateCliOptions({ dnsServerIp: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="cli-dhcp-reserve"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  DHCP Reserved Static IPs
                </label>
                <input
                  id="cli-dhcp-reserve"
                  type="number"
                  min={1}
                  max={25}
                  value={cliOptions.dhcpReservedCount}
                  onChange={(e) =>
                    onUpdateCliOptions({
                      dhcpReservedCount: Math.max(1, Math.min(25, Number(e.target.value) || 1)),
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="cli-domain-name"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  SSH Domain Name
                </label>
                <input
                  id="cli-domain-name"
                  type="text"
                  value={cliOptions.domainName}
                  onChange={(e) => onUpdateCliOptions({ domainName: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="cli-tftp-ip"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  VoIP Option 150 TFTP IP (Optional)
                </label>
                <input
                  id="cli-tftp-ip"
                  type="text"
                  placeholder="Defaults to Voice Gateway"
                  value={cliOptions.tftpOption150Ip}
                  onChange={(e) => onUpdateCliOptions({ tftpOption150Ip: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-5 pt-1">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={cliOptions.enableNatOverload}
                  onChange={(e) => onUpdateCliOptions({ enableNatOverload: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-400 text-sky-600 focus:ring-sky-500"
                />
                <span>Include NAT/PAT Overload on WAN Uplink</span>
              </label>

              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={cliOptions.enableOspf}
                  onChange={(e) => onUpdateCliOptions({ enableOspf: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-400 text-sky-600 focus:ring-sky-500"
                />
                <span>Include OSPFv2 Area 0 Process ({cliOptions.ospfProcessId})</span>
              </label>
            </div>
          </div>
        ) : null}
      </section>

      {/* Device Filter Segmented Tabs & Dark Terminal Output */}
      <section aria-label="Generated Cisco IOS scripts" className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div
            role="group"
            aria-label="Target device configuration"
            className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#0D1628] p-1"
          >
            {(
              [
                { id: 'all', label: 'All Configs' },
                { id: 'router', label: 'Router (R1)' },
                { id: 'switch', label: 'Switch (SW1)' },
              ] as const
            ).map((item) => {
              const active = deviceFilter === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setDeviceFilter(item.id)}
                  aria-pressed={active}
                  className={`flex-1 sm:flex-initial min-h-[38px] rounded-lg px-3.5 py-1.5 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'border border-sky-500/40 bg-white dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 shadow-xs'
                      : 'border border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Paste directly into Packet Tracer CLI in Privileged EXEC mode ·{' '}
            {compiled.stats.accessTemplateCount} Access Port Templates
            {compiled.stats.aclProtectedCount > 0
              ? ` · ${compiled.stats.aclProtectedCount} ACL-Protected Subnets`
              : ''}
          </p>
        </div>

        <IosCodeViewer
          title={activeScriptTitle}
          code={activeScript}
          copiedRecently={copiedRecently}
          onCopy={handleCopyConfig}
        />
      </section>

      {/* Floating Confirmation Toast */}
      {toastMessage ? (
        <div
          role="status"
          aria-live="polite"
          data-testid="cli-toast"
          className="fixed bottom-20 left-4 right-4 sm:left-auto sm:right-6 z-40 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-slate-900 px-4 py-3 text-sm font-medium text-emerald-300 shadow-lg"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
          <span>{toastMessage}</span>
        </div>
      ) : null}
    </div>
  );
}
