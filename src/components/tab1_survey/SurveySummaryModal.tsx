import { Check, Copy, Download, FileText, Share2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { analyzeSiteFiberLinks } from '../../domain/gpsFiberEngine';
import type {
  AudioMemoEntity,
  CompassBearingEntity,
  DepartmentEntity,
  ProjectEntity,
  SitePhotoEntity,
} from '../../domain/models';
import {
  buildDesignDrivers,
  calculateDepartmentGrowthPct,
  computeSurveyTotals,
  estimateInstitutionalBandwidth,
  formatMbps,
  formatSignedPct,
  formatSurveySummaryMarkdown,
  resolveEffectiveLocation,
  sanitizeCiscoIdentifier,
} from '../../domain/surveyEngine';
import {
  exportOrShareTextFile,
  isNativeAndroidRuntime,
  triggerHaptic,
} from '../../services/androidHardware';

interface SurveySummaryModalProps {
  isOpen: boolean;
  project: ProjectEntity;
  departments: DepartmentEntity[];
  sitePhotos: SitePhotoEntity[];
  audioMemos?: AudioMemoEntity[];
  compassBearings?: CompassBearingEntity[];
  onClose: () => void;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below for restricted iframe clipboard permissions
    }
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function SurveySummaryModal({
  isOpen,
  project,
  departments,
  sitePhotos,
  audioMemos = [],
  compassBearings = [],
  onClose,
}: SurveySummaryModalProps) {
  const [viewMode, setViewMode] = useState<'formatted' | 'markdown'>('formatted');
  const [copied, setCopied] = useState(false);
  const [exportedLabel, setExportedLabel] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setCopied(false);
      setExportedLabel(null);
      setViewMode('formatted');
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const markdown = useMemo(
    () =>
      formatSurveySummaryMarkdown(
        project,
        departments,
        undefined,
        sitePhotos,
        audioMemos,
        compassBearings,
      ),
    [project, departments, sitePhotos, audioMemos, compassBearings],
  );
  const totals = useMemo(() => computeSurveyTotals(departments), [departments]);
  const bandwidth = useMemo(
    () => estimateInstitutionalBandwidth(project.currentBandwidthMbps, departments),
    [project.currentBandwidthMbps, departments],
  );
  const drivers = useMemo(
    () => buildDesignDrivers(project, departments, totals, bandwidth),
    [project, departments, totals, bandwidth],
  );
  const fiberAnalysis = useMemo(
    () => analyzeSiteFiberLinks(project, departments),
    [project, departments],
  );

  if (!isOpen) return null;

  const bottlenecks = [project.bottleneck1, project.bottleneck2, project.bottleneck3]
    .map((item) => item.trim())
    .filter((item) => item.length > 0);

  const handleCopy = async () => {
    const success = await copyTextToClipboard(markdown);
    if (success) {
      void triggerHaptic('light');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2600);
    }
  };

  const handleDownload = async () => {
    const slug = sanitizeCiscoIdentifier(project.organizationName || 'site_survey').toLowerCase();
    const result = await exportOrShareTextFile({
      filename: `${slug}-survey-summary.md`,
      content: markdown,
      mimeType: 'text/markdown;charset=utf-8',
      title: `${project.organizationName || 'Site Survey'} — Summary`,
      dialogTitle: 'Share Site Survey Summary',
    });
    setExportedLabel(result.method === 'native-share' ? 'Shared .md' : 'Downloaded .md');
    window.setTimeout(() => setExportedLabel(null), 2600);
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
        aria-labelledby="survey-summary-title"
        className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-2xl"
      >
        <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />

        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <FileText className="h-5 w-5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            <div>
              <h2
                id="survey-summary-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-50"
              >
                Site Survey Summary Report
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Phases 1 &amp; 2 Needs Assessment · {project.organizationName || 'Untitled Project'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label="Report display format"
              className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 p-0.5"
            >
              <button
                type="button"
                onClick={() => setViewMode('formatted')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  viewMode === 'formatted'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Formatted
              </button>
              <button
                type="button"
                onClick={() => setViewMode('markdown')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  viewMode === 'markdown'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Markdown
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close survey summary"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-5">
          {viewMode === 'markdown' ? (
            <pre className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090F1D] p-4 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
              {markdown}
            </pre>
          ) : (
            <div className="space-y-6 text-sm text-slate-700 dark:text-slate-300">
              {/* Organization Profile */}
              <div>
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  1. Organization Profile
                </h3>
                <dl className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4">
                  <div>
                    <dt className="text-xs text-slate-500 dark:text-slate-400">Organization</dt>
                    <dd className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                      {project.organizationName || 'Untitled Organization'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500 dark:text-slate-400">Location</dt>
                    <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                      {resolveEffectiveLocation(project)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500 dark:text-slate-400">Project Type</dt>
                    <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                      {project.projectType}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500 dark:text-slate-400">ISP Provider</dt>
                    <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                      {project.ispName || 'Unspecified'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500 dark:text-slate-400">
                      Current WAN Bandwidth
                    </dt>
                    <dd className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {bandwidth.currentMbps} Mbps
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500 dark:text-slate-400">
                      Recommended Baseline
                    </dt>
                    <dd className="mt-0.5 font-mono font-semibold tabular-nums text-sky-700 dark:text-sky-400">
                      {formatMbps(bandwidth.recommendedMbps)} Mbps ({bandwidth.statusLabel})
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Totals Summary */}
              <div>
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  2. Aggregate Survey Totals
                </h3>
                <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4">
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Current PCs</p>
                    <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-50">
                      {totals.totalCurrentPcs}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">3–5 Yr Users</p>
                    <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-50">
                      {totals.totalProjectedUsers}
                    </p>
                    <p className="text-xs font-mono text-sky-700 dark:text-sky-400 tabular-nums">
                      {formatSignedPct(totals.overallGrowthPct)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">VoIP Departments</p>
                    <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-50">
                      {totals.voipDepartmentCount}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {totals.totalVoipUsers} users
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Wi-Fi Departments</p>
                    <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-50">
                      {totals.wifiDepartmentCount}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      ~{totals.estimatedWirelessAps} APs
                    </p>
                  </div>
                </div>
              </div>

              {/* Bottlenecks */}
              <div>
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  3. Top Network Bottlenecks
                </h3>
                {bottlenecks.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    No bottlenecks documented yet.
                  </p>
                ) : (
                  <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-slate-800 dark:text-slate-200">
                    {bottlenecks.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ol>
                )}
                {project.surveyorNotes.trim() && (
                  <p className="mt-3 rounded-lg bg-slate-100/80 dark:bg-slate-900/70 px-3.5 py-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      Surveyor Notes:{' '}
                    </span>
                    {project.surveyorNotes.trim()}
                  </p>
                )}
              </div>

              {/* Per-Department Breakdown Table */}
              <div>
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  4. Per-Department Breakdown
                </h3>
                <div className="mt-2.5 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full min-w-[560px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 text-slate-500 dark:text-slate-400">
                        <th className="px-3.5 py-2.5 font-semibold">Department</th>
                        <th className="px-3 py-2.5 font-semibold">Building</th>
                        <th className="px-3 py-2.5 font-semibold text-right">Current PCs</th>
                        <th className="px-3 py-2.5 font-semibold text-right">3–5 Yr Users</th>
                        <th className="px-3 py-2.5 font-semibold text-right">Growth</th>
                        <th className="px-3 py-2.5 font-semibold text-center">VoIP</th>
                        <th className="px-3 py-2.5 font-semibold text-center">Wi-Fi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80">
                      {departments.length === 0 ? (
                        <tr>
                          <td
                            colSpan={7}
                            className="px-3.5 py-6 text-center text-slate-500 dark:text-slate-400"
                          >
                            No departments added to this survey yet.
                          </td>
                        </tr>
                      ) : (
                        departments.map((dept) => {
                          const growth = calculateDepartmentGrowthPct(
                            dept.currentPcs,
                            dept.projectedUsers,
                          );
                          return (
                            <tr key={dept.id} className="text-slate-800 dark:text-slate-200">
                              <td className="px-3.5 py-2.5 font-medium">{dept.name}</td>
                              <td className="px-3 py-2.5 text-slate-500 dark:text-slate-400">
                                {dept.buildingOrFloor || 'Main Building'}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                {dept.currentPcs}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                {dept.projectedUsers}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums text-sky-700 dark:text-sky-400">
                                {formatSignedPct(growth)}
                              </td>
                              <td className="px-3 py-2.5 text-center">
                                {dept.voipRequired ? 'Yes' : 'No'}
                              </td>
                              <td className="px-3 py-2.5 text-center">
                                {dept.wifiRequired ? 'Yes' : 'No'}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    {departments.length > 0 && (
                      <tfoot>
                        <tr className="border-t border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/80 font-semibold text-slate-900 dark:text-slate-50">
                          <td className="px-3.5 py-2.5">
                            Totals ({totals.departmentCount} Depts)
                          </td>
                          <td className="px-3 py-2.5 text-slate-500 dark:text-slate-400">
                            All Zones
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            {totals.totalCurrentPcs}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            {totals.totalProjectedUsers}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-sky-700 dark:text-sky-400">
                            {formatSignedPct(totals.overallGrowthPct)}
                          </td>
                          <td className="px-3 py-2.5 text-center font-mono tabular-nums">
                            {totals.voipDepartmentCount}
                          </td>
                          <td className="px-3 py-2.5 text-center font-mono tabular-nums">
                            {totals.wifiDepartmentCount}
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>

              {/* GPS Inter-Building Link Distance Analysis */}
              {fiberAnalysis.links.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    5. Inter-Building GPS Links &amp; Fiber Media
                  </h3>
                  <div className="mt-2.5 relative overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full min-w-[460px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 text-slate-500 dark:text-slate-400">
                          <th className="px-3.5 py-2 font-semibold">Link</th>
                          <th className="px-3 py-2 text-right font-semibold">Straight</th>
                          <th className="px-3 py-2 text-right font-semibold">Routed +25%</th>
                          <th className="px-3.5 py-2 font-semibold">Recommended Media</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80">
                        {fiberAnalysis.links.map((link) => (
                          <tr key={link.id} className="text-slate-800 dark:text-slate-200">
                            <td className="px-3.5 py-2 font-medium">
                              {link.from.label} → {link.to.label}
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">
                              {link.straightLineMeters.toFixed(1)} m
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">
                              {link.routedMeters} m
                            </td>
                            <td className="px-3.5 py-2 font-medium text-sky-700 dark:text-sky-400">
                              {link.mediaLabel}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Engineering Design Drivers */}
              <div>
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {fiberAnalysis.links.length > 0 ? '6' : '5'}. Engineering Design Drivers
                </h3>
                <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  {drivers.map((driver, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-500 dark:bg-sky-400" />
                      <span>{driver}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Site Survey Photo Evidence Log */}
              {sitePhotos.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {fiberAnalysis.links.length > 0 ? '7' : '6'}. Site Survey Photo Evidence Log (
                    {sitePhotos.length})
                  </h3>
                  <ul className="mt-2 divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs">
                    {sitePhotos.map((photo, idx) => (
                      <li key={photo.id} className="flex items-center justify-between gap-3 px-3.5 py-2">
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {idx + 1}. {photo.caption || 'Untitled Photo'}
                          </span>
                          <span className="text-slate-500 dark:text-slate-400">
                            {' '}
                            · {photo.category} · {photo.departmentName || 'Site-Wide / Main MDF'}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 px-5 py-3.5">
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-600 transition-colors"
          >
            {exportedLabel ? (
              <>
                <Check className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                {exportedLabel}
              </>
            ) : isNativeAndroidRuntime() ? (
              <>
                <Share2 className="h-4 w-4" aria-hidden="true" />
                Share .md
              </>
            ) : (
              <>
                <Download className="h-4 w-4" aria-hidden="true" />
                Download .md
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-sky-600 dark:bg-sky-500 px-5 py-2 text-sm font-semibold text-white dark:text-slate-950 hover:bg-sky-500 dark:hover:bg-sky-400 transition-colors"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4" aria-hidden="true" />
                Copied Summary
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" aria-hidden="true" />
                Copy Summary
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
