import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Database,
  FileText,
  MapPin,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Trash2,
  Wifi,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  formatNetworkDiagnostic,
  type NetworkBadgeFormatting,
  type NetworkDiagnosticSnapshot,
} from '../../domain/fieldToolsEngine';
import {
  LOCATION_OPTIONS,
  PROJECT_TYPES,
  type AudioMemoEntity,
  type CompassBearingEntity,
  type DepartmentDraft,
  type DepartmentEntity,
  type PhotoCategory,
  type ProjectEntity,
  type SitePhotoEntity,
} from '../../domain/models';
import {
  calculateDepartmentGrowthPct,
  computeSurveyTotals,
  estimateInstitutionalBandwidth,
  formatMbps,
  formatSignedPct,
  resolveEffectiveLocation,
  sanitizeCiscoIdentifier,
} from '../../domain/surveyEngine';
import { isValidCoordinatePair } from '../../domain/gpsFiberEngine';
import { AudioMemosSection } from './AudioMemosSection';
import { DepartmentEditorModal } from './DepartmentEditorModal';
import { GpsFiberAdvisorCard } from './GpsFiberAdvisorCard';
import { SitePhotosSection } from './SitePhotosSection';
import { SurveySummaryModal } from './SurveySummaryModal';

interface SurveyTabProps {
  project: ProjectEntity | null;
  departments: DepartmentEntity[];
  sitePhotos: SitePhotoEntity[];
  audioMemos: AudioMemoEntity[];
  compassBearings: CompassBearingEntity[];
  networkDisplay: NetworkBadgeFormatting;
  onRefreshNetwork: () => Promise<NetworkDiagnosticSnapshot>;
  onUpdateProject: (
    patch: Partial<Omit<ProjectEntity, 'id' | 'createdAtEpochMs' | 'updatedAtEpochMs'>>,
  ) => void;
  onAddDepartment: (draft: DepartmentDraft) => void;
  onUpdateDepartment: (departmentId: string, draft: DepartmentDraft) => void;
  onUpdateDepartmentGps: (
    departmentId: string,
    gps: {
      gpsLatitude: number | null;
      gpsLongitude: number | null;
      gpsAltitudeMeters: number | null;
      gpsAccuracyMeters: number | null;
      gpsCapturedAtEpochMs: number | null;
    },
  ) => void;
  onDeleteDepartment: (departmentId: string) => void;
  onMoveDepartment: (departmentId: string, direction: 'up' | 'down') => void;
  onAddSitePhoto: (payload: {
    localFilePath: string;
    caption: string;
    category: PhotoCategory;
    departmentId?: string | null;
    departmentName?: string;
  }) => void;
  onDeleteSitePhoto: (photoId: string) => void;
  onAddAudioMemo: (payload: {
    title: string;
    audioDataUrl: string;
    mimeType: string;
    durationSeconds: number;
    departmentId?: string | null;
    departmentName?: string;
  }) => void;
  onDeleteAudioMemo: (memoId: string) => void;
  onCreateBlankProject: () => void;
  onLoadSample: () => void;
}

export function SurveyTab({
  project,
  departments,
  sitePhotos,
  audioMemos,
  compassBearings,
  networkDisplay,
  onRefreshNetwork,
  onUpdateProject,
  onAddDepartment,
  onUpdateDepartment,
  onUpdateDepartmentGps,
  onDeleteDepartment,
  onMoveDepartment,
  onAddSitePhoto,
  onDeleteSitePhoto,
  onAddAudioMemo,
  onDeleteAudioMemo,
  onCreateBlankProject,
  onLoadSample,
}: SurveyTabProps) {
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingDept, setEditingDept] = useState<DepartmentEntity | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [confirmDeleteDeptId, setConfirmDeleteDeptId] = useState<string | null>(null);
  const [bandwidthInput, setBandwidthInput] = useState('');
  const [bandwidthError, setBandwidthError] = useState<string | null>(null);

  useEffect(() => {
    if (project) {
      setBandwidthInput(String(project.currentBandwidthMbps));
      setBandwidthError(null);
      setConfirmDeleteDeptId(null);
    }
  }, [project?.id]);

  const totals = useMemo(() => computeSurveyTotals(departments), [departments]);
  const bandwidth = useMemo(
    () =>
      estimateInstitutionalBandwidth(project?.currentBandwidthMbps ?? 0, departments),
    [project?.currentBandwidthMbps, departments],
  );

  if (!project) {
    return (
      <section className="mx-auto max-w-2xl py-12 text-center">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C31] p-8">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Start a Network Design Survey
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Your offline SQLite workspace is currently empty. Create a blank project or load the
            Harar Brewery S.C. preset to explore Tab 1.
          </p>
          <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={onLoadSample}
              className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-sky-600 dark:bg-sky-500 px-5 py-2.5 text-sm font-semibold text-white dark:text-slate-950 hover:bg-sky-500 dark:hover:bg-sky-400 transition-colors"
            >
              <Database className="h-4 w-4" aria-hidden="true" />
              Load Harar Brewery Sample
            </button>
            <button
              type="button"
              onClick={onCreateBlankProject}
              className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-5 py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:border-sky-500/60 transition-colors"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create Blank Project
            </button>
          </div>
        </div>
      </section>
    );
  }

  const handleBandwidthChange = (raw: string) => {
    setBandwidthInput(raw);
    if (raw.trim() === '') {
      setBandwidthError('Enter current ISP bandwidth in Mbps (0 or greater).');
      return;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setBandwidthError('Bandwidth cannot be negative.');
      return;
    }
    setBandwidthError(null);
    onUpdateProject({ currentBandwidthMbps: parsed });
  };

  const handleSaveDepartment = (draft: DepartmentDraft, editingId: string | null) => {
    if (editingId) {
      onUpdateDepartment(editingId, draft);
    } else {
      onAddDepartment(draft);
    }
  };

  const effectiveLocation = resolveEffectiveLocation(project);
  const orgNameMissing = project.organizationName.trim().length === 0;

  return (
    <div className="space-y-6">
      {/* Page Title & Primary CTA */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-sky-600 dark:text-sky-400">
            Tab 1 · Phases 1 &amp; 2 Site Survey
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 truncate text-balance">
            {project.organizationName.trim() || 'Untitled Network Project'}
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            <span>{effectiveLocation}</span>
            <span aria-hidden="true" className="mx-1.5">
              ·
            </span>
            <span>{project.projectType}</span>
            <span aria-hidden="true" className="mx-1.5">
              ·
            </span>
            <span>{project.ispName.trim() || 'ISP Unspecified'}</span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => setSummaryOpen(true)}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-sky-600 dark:bg-sky-500 px-5 py-2.5 text-sm font-semibold text-white dark:text-slate-950 hover:bg-sky-500 dark:hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0"
        >
          <FileText className="h-4 w-4" aria-hidden="true" />
          Generate Survey Summary
        </button>
      </div>

      {/* Full-Width 4-Column Totals Strip */}
      <div
        data-testid="survey-totals-strip"
        className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4"
      >
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C31] px-4 py-3.5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Departments</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {totals.departmentCount}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {totals.poeDepartmentCount} require PoE+
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C31] px-4 py-3.5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Current PCs</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {totals.totalCurrentPcs}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Baseline endpoints
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C31] px-4 py-3.5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            3–5 Yr Projected Users
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {totals.totalProjectedUsers}
          </p>
          <p className="mt-0.5 font-mono text-xs font-medium tabular-nums text-sky-700 dark:text-sky-400">
            {formatSignedPct(totals.overallGrowthPct)} growth
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C31] px-4 py-3.5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Service Coverage
          </p>
          <p className="mt-1 flex items-baseline gap-1.5 whitespace-nowrap font-mono text-xl sm:text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
            <span>
              {totals.voipDepartmentCount}{' '}
              <span className="text-xs sm:text-sm font-sans font-medium text-slate-500 dark:text-slate-400">
                VoIP
              </span>
            </span>
            <span className="text-slate-300 dark:text-slate-700">/</span>
            <span>
              {totals.wifiDepartmentCount}{' '}
              <span className="text-xs sm:text-sm font-sans font-medium text-slate-500 dark:text-slate-400">
                Wi-Fi
              </span>
            </span>
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            ~{totals.estimatedWirelessAps} APs estimated
          </p>
        </div>
      </div>

      {/* Main 2-Column Engineering Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Institution Profile & Bottlenecks */}
        <div className="lg:col-span-5 space-y-6">
          {/* Institution Profile Card */}
          <section
            aria-labelledby="institution-profile-heading"
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C31] p-5 space-y-4"
          >
            <div>
              <h2
                id="institution-profile-heading"
                className="text-base font-semibold text-slate-900 dark:text-slate-50"
              >
                Institution Profile
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Changes save automatically to the local SQLite database.
              </p>
            </div>

            {/* Organization Name */}
            <div>
              <label
                htmlFor="org-name-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Organization Name <span className="text-red-500">*</span>
              </label>
              <input
                id="org-name-input"
                type="text"
                value={project.organizationName}
                onChange={(e) => onUpdateProject({ organizationName: e.target.value })}
                placeholder="e.g., Harar Brewery S.C."
                aria-invalid={orgNameMissing}
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
              {orgNameMissing && (
                <p className="mt-1 text-xs font-medium text-amber-600 dark:text-amber-400" role="alert">
                  Organization name is required before submitting your Phase 1 survey report.
                </p>
              )}
            </div>

            {/* Location Selector */}
            <div>
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Location
              </span>
              <div
                role="group"
                aria-label="Organization location"
                className="mt-1.5 grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-900 p-1"
              >
                {LOCATION_OPTIONS.map((loc) => {
                  const active = project.location === loc;
                  return (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => onUpdateProject({ location: loc })}
                      aria-pressed={active}
                      className={`min-h-[40px] rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-white dark:bg-slate-800 text-sky-700 dark:text-sky-400 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      {loc}
                    </button>
                  );
                })}
              </div>

              {project.location === 'Custom' && (
                <div className="mt-2.5">
                  <label
                    htmlFor="custom-location-input"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    Custom Location Name
                  </label>
                  <input
                    id="custom-location-input"
                    type="text"
                    value={project.customLocation}
                    onChange={(e) => onUpdateProject({ customLocation: e.target.value })}
                    placeholder="Enter city, campus, or industrial zone"
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                  />
                </div>
              )}
            </div>

            {/* Project Type Segmented Control */}
            <div>
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Project Type
              </span>
              <div
                role="group"
                aria-label="Project type"
                className="mt-1.5 grid grid-cols-3 gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-900 p-1"
              >
                {PROJECT_TYPES.map((type) => {
                  const active = project.projectType === type;
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => onUpdateProject({ projectType: type })}
                      aria-pressed={active}
                      className={`min-h-[40px] rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-white dark:bg-slate-800 text-sky-700 dark:text-sky-400 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      {type}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* ISP & Current Bandwidth */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="isp-name-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  ISP Provider
                </label>
                <input
                  id="isp-name-input"
                  type="text"
                  value={project.ispName}
                  onChange={(e) => onUpdateProject({ ispName: e.target.value })}
                  placeholder="Ethio Telecom"
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="bandwidth-mbps-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Current Bandwidth (Mbps)
                </label>
                <input
                  id="bandwidth-mbps-input"
                  type="number"
                  min={0}
                  step="any"
                  value={bandwidthInput}
                  onChange={(e) => handleBandwidthChange(e.target.value)}
                  aria-invalid={Boolean(bandwidthError)}
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950 px-3.5 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                />
                {bandwidthError && (
                  <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400" role="alert">
                    {bandwidthError}
                  </p>
                )}
              </div>
            </div>

            {/* Observed On-Site Connection Type (Auto-Filled from Live Connectivity Diagnostics) */}
            <div>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="observed-connection-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Observed Connection Type
                </label>
                <button
                  type="button"
                  onClick={async () => {
                    const latest = await onRefreshNetwork();
                    const formatted = formatNetworkDiagnostic(latest);
                    onUpdateProject({
                      observedConnectionType: formatted.observedConnectionType,
                    });
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                >
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  Auto-Detect ({networkDisplay.compactLabel})
                </button>
              </div>
              <input
                id="observed-connection-input"
                type="text"
                value={project.observedConnectionType ?? ''}
                onChange={(e) => onUpdateProject({ observedConnectionType: e.target.value })}
                placeholder="Auto-detected from device (Wi-Fi / Cellular / Offline)"
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>

            {/* Offline Recommended Institutional Bandwidth Advisory */}
            <div
              data-testid="bandwidth-advisory"
              className={`rounded-xl border px-4 py-3 text-xs ${
                bandwidth.status === 'adequate'
                  ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-900 dark:text-emerald-200'
                  : bandwidth.status === 'tight'
                    ? 'border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-200'
                    : 'border-red-500/35 bg-red-500/10 text-red-900 dark:text-red-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  {bandwidth.status === 'adequate' ? (
                    <CheckCircle2
                      className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                  ) : bandwidth.status === 'tight' ? (
                    <AlertTriangle
                      className="h-4 w-4 text-amber-600 dark:text-amber-400"
                      aria-hidden="true"
                    />
                  ) : (
                    <AlertCircle
                      className="h-4 w-4 text-red-600 dark:text-red-400"
                      aria-hidden="true"
                    />
                  )}
                  WAN Advisory: {bandwidth.statusLabel}
                </span>
                <span className="font-mono font-semibold tabular-nums">
                  {bandwidth.recommendedMbps > 0
                    ? `Rec. ${formatMbps(bandwidth.recommendedMbps)} Mbps`
                    : '—'}
                </span>
              </div>
              <p className="mt-1 leading-relaxed opacity-90">{bandwidth.summaryText}</p>
            </div>
          </section>

          {/* Top 3 Bottlenecks & Notes */}
          <section
            aria-labelledby="bottlenecks-heading"
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C31] p-5 space-y-4"
          >
            <div>
              <h2
                id="bottlenecks-heading"
                className="text-base font-semibold text-slate-900 dark:text-slate-50"
              >
                Top 3 Network Bottlenecks
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Document critical pain points discovered during stakeholder interviews.
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="bottleneck-1-input"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  01. Primary Bottleneck
                </label>
                <input
                  id="bottleneck-1-input"
                  type="text"
                  value={project.bottleneck1}
                  onChange={(e) => onUpdateProject({ bottleneck1: e.target.value })}
                  placeholder="e.g., Flat broadcast domain causing ARP storms"
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="bottleneck-2-input"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  02. Secondary Bottleneck
                </label>
                <input
                  id="bottleneck-2-input"
                  type="text"
                  value={project.bottleneck2}
                  onChange={(e) => onUpdateProject({ bottleneck2: e.target.value })}
                  placeholder="e.g., No VLAN isolation between Finance and Production"
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="bottleneck-3-input"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  03. Tertiary Bottleneck
                </label>
                <input
                  id="bottleneck-3-input"
                  type="text"
                  value={project.bottleneck3}
                  onChange={(e) => onUpdateProject({ bottleneck3: e.target.value })}
                  placeholder="e.g., Weak Wi-Fi coverage in Warehouse and Admin offices"
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
              <label
                htmlFor="surveyor-notes-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                General Surveyor Notes
              </label>
              <textarea
                id="surveyor-notes-input"
                rows={3}
                value={project.surveyorNotes}
                onChange={(e) => onUpdateProject({ surveyorNotes: e.target.value })}
                placeholder="Cabling conditions, MDF/IDF rack space, UPS runtime, or fiber path notes..."
                className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950 px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>
          </section>
        </div>

        {/* Right Column: Dynamic Department List & Site Photos */}
        <div className="lg:col-span-7 space-y-6">
          <section
            aria-labelledby="departments-heading"
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C31] p-5"
          >
            <div className="flex items-start sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div className="min-w-0 flex-1">
                <h2
                  id="departments-heading"
                  className="text-base font-semibold text-slate-900 dark:text-slate-50"
                >
                  Department Inventory
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Feeds VLSM sizing (Tab 2), IOS CLI (Tab 3), and BOM (Tab 4).
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingDept(null);
                  setEditorOpen(true);
                }}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3.5 py-2 text-xs font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-500/20 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add Department
              </button>
            </div>

            {departments.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  No departments recorded yet
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Add each department with its current PC count, 3–5 year projected users, and VoIP/Wi-Fi flags.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setEditingDept(null);
                    setEditorOpen(true);
                  }}
                  className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-sky-600 dark:bg-sky-500 px-4 py-2 text-sm font-semibold text-white dark:text-slate-950 hover:bg-sky-500 dark:hover:bg-sky-400 transition-colors"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add First Department
                </button>
              </div>
            ) : (
              <div
                data-testid="department-list"
                className="divide-y divide-slate-200 dark:divide-slate-800/80"
              >
                {departments.map((dept, index) => {
                  const growthPct = calculateDepartmentGrowthPct(
                    dept.currentPcs,
                    dept.projectedUsers,
                  );
                  const hasDownsizeWarning = dept.projectedUsers < dept.currentPcs;
                  const isConfirmingDelete = confirmDeleteDeptId === dept.id;

                  return (
                    <div key={dept.id} className="py-4 first:pt-4 last:pb-1">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        {/* Name & Metadata */}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                              {dept.name}
                            </h3>
                            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              {sanitizeCiscoIdentifier(dept.name)}
                            </span>
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                            <span>{dept.buildingOrFloor || 'Main Building'}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                              {dept.currentPcs} PCs → {dept.projectedUsers} users
                            </span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={`font-mono font-medium tabular-nums ${
                                growthPct < 0
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-sky-700 dark:text-sky-400'
                              }`}
                            >
                              {formatSignedPct(growthPct)}
                            </span>
                          </div>

                          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                            <span
                              className={`inline-flex items-center gap-1 ${
                                dept.voipRequired
                                  ? 'font-medium text-emerald-700 dark:text-emerald-400'
                                  : 'text-slate-400 dark:text-slate-500'
                              }`}
                            >
                              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                              {dept.voipRequired ? 'VoIP Required' : 'No VoIP'}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 ${
                                dept.wifiRequired
                                  ? 'font-medium text-sky-700 dark:text-sky-400'
                                  : 'text-slate-400 dark:text-slate-500'
                              }`}
                            >
                              <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
                              {dept.wifiRequired ? 'Wi-Fi Required' : 'No Wi-Fi'}
                            </span>
                            {isValidCoordinatePair(dept.gpsLatitude, dept.gpsLongitude) && (
                              <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                                IDF GPS Pinned
                              </span>
                            )}
                          </div>

                          {hasDownsizeWarning && (
                            <p
                              role="status"
                              className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400"
                            >
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              Projected users ({dept.projectedUsers}) is lower than current PCs ({dept.currentPcs}).
                            </p>
                          )}
                        </div>

                        {/* Row Controls */}
                        <div className="flex items-center gap-1 self-end sm:self-center shrink-0">
                          <button
                            type="button"
                            disabled={index === 0}
                            onClick={() => onMoveDepartment(dept.id, 'up')}
                            aria-label={`Move ${dept.name} up`}
                            title="Move up"
                            className="inline-flex h-10 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none transition-colors"
                          >
                            <ArrowUp className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={index === departments.length - 1}
                            onClick={() => onMoveDepartment(dept.id, 'down')}
                            aria-label={`Move ${dept.name} down`}
                            title="Move down"
                            className="inline-flex h-10 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none transition-colors"
                          >
                            <ArrowDown className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingDept(dept);
                              setEditorOpen(true);
                            }}
                            aria-label={`Edit ${dept.name}`}
                            title="Edit department"
                            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 hover:text-sky-600 dark:hover:text-sky-400 transition-colors"
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDeleteDeptId(isConfirmingDelete ? null : dept.id)
                            }
                            aria-label={`Delete ${dept.name}`}
                            title="Delete department"
                            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-red-500/10 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      {isConfirmingDelete && (
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-500/25 bg-red-500/5 px-3 py-2 text-xs">
                          <span className="font-medium text-red-700 dark:text-red-400">
                            Remove &ldquo;{dept.name}&rdquo; from this survey?
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteDeptId(null)}
                              className="rounded-md px-2.5 py-1 font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteDepartment(dept.id);
                                setConfirmDeleteDeptId(null);
                              }}
                              aria-label={`Confirm delete ${dept.name}`}
                              className="rounded-md bg-red-600 px-3 py-1 font-semibold text-white hover:bg-red-500"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* GPS Site Coordinates & Inter-Building Fiber Link Advisor */}
          <GpsFiberAdvisorCard
            project={project}
            departments={departments}
            onUpdateProject={onUpdateProject}
            onUpdateDepartmentGps={onUpdateDepartmentGps}
          />

          {/* Site Survey Photo Evidence Gallery */}
          <SitePhotosSection
            photos={sitePhotos}
            departments={departments}
            onAddPhoto={onAddSitePhoto}
            onDeletePhoto={onDeleteSitePhoto}
          />

          {/* Offline Voice Interview Recorder */}
          <AudioMemosSection
            memos={audioMemos}
            departments={departments}
            onAddMemo={onAddAudioMemo}
            onDeleteMemo={onDeleteAudioMemo}
          />
        </div>
      </div>

      {/* Add / Edit Department Modal */}
      <DepartmentEditorModal
        isOpen={editorOpen}
        editingDepartment={editingDept}
        existingDepartments={departments}
        onClose={() => {
          setEditorOpen(false);
          setEditingDept(null);
        }}
        onSave={handleSaveDepartment}
      />

      {/* Survey Summary Report Modal */}
      <SurveySummaryModal
        isOpen={summaryOpen}
        project={project}
        departments={departments}
        sitePhotos={sitePhotos}
        audioMemos={audioMemos}
        compassBearings={compassBearings}
        onClose={() => setSummaryOpen(false)}
      />
    </div>
  );
}
