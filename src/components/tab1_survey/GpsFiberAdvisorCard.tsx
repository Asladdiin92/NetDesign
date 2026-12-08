import {
  Cable,
  CheckCircle2,
  Crosshair,
  Loader2,
  MapPin,
  Navigation,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  analyzeSiteFiberLinks,
  COPPER_MAX_ROUTED_METERS,
  formatGpsCoords,
  isValidCoordinatePair,
} from '../../domain/gpsFiberEngine';
import type { DepartmentEntity, ProjectEntity } from '../../domain/models';
import { captureGpsPosition, triggerHaptic } from '../../services/androidHardware';

interface GpsFiberAdvisorCardProps {
  project: ProjectEntity;
  departments: DepartmentEntity[];
  onUpdateProject: (
    patch: Partial<Omit<ProjectEntity, 'id' | 'createdAtEpochMs' | 'updatedAtEpochMs'>>,
  ) => void;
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
}

function formatCapturedTime(epochMs: number | null): string {
  if (!epochMs) return '';
  try {
    return new Date(epochMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function GpsFiberAdvisorCard({
  project,
  departments,
  onUpdateProject,
  onUpdateDepartmentGps,
}: GpsFiberAdvisorCardProps) {
  const [capturingTarget, setCapturingTarget] = useState<'mdf' | string | null>(null);
  const [selectedDeptId, setSelectedDeptId] = useState<string>(departments[0]?.id ?? '');
  const [showManualEntry, setShowManualEntry] = useState(false);
  const [manualTarget, setManualTarget] = useState<'mdf' | string>('mdf');
  const [manualLat, setManualLat] = useState('');
  const [manualLng, setManualLng] = useState('');
  const [statusMessage, setStatusMessage] = useState<{
    tone: 'ok' | 'error';
    text: string;
  } | null>(null);

  const effectiveSelectedDeptId =
    departments.some((d) => d.id === selectedDeptId)
      ? selectedDeptId
      : (departments[0]?.id ?? '');

  const analysis = useMemo(
    () => analyzeSiteFiberLinks(project, departments),
    [project, departments],
  );

  const hasMdfCoords = isValidCoordinatePair(project.gpsLatitude, project.gpsLongitude);

  const handleCaptureMdf = async () => {
    setCapturingTarget('mdf');
    setStatusMessage(null);
    try {
      const reading = await captureGpsPosition();
      onUpdateProject({
        gpsLatitude: reading.latitude,
        gpsLongitude: reading.longitude,
        gpsAltitudeMeters: reading.altitudeMeters,
        gpsAccuracyMeters: reading.accuracyMeters,
        gpsCapturedAtEpochMs: reading.capturedAtEpochMs,
      });
      void triggerHaptic('medium');
      setStatusMessage({
        tone: 'ok',
        text: `Main Site MDF pinned (${formatGpsCoords(reading.latitude, reading.longitude)}${
          reading.accuracyMeters != null ? `, ±${Math.round(reading.accuracyMeters)}m` : ''
        }).`,
      });
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to capture GPS location.',
      });
      setShowManualEntry(true);
      setManualTarget('mdf');
    } finally {
      setCapturingTarget(null);
    }
  };

  const handleCaptureDepartmentIdf = async (deptId: string) => {
    const dept = departments.find((d) => d.id === deptId);
    if (!dept) return;
    setCapturingTarget(deptId);
    setStatusMessage(null);
    try {
      const reading = await captureGpsPosition();
      onUpdateDepartmentGps(dept.id, {
        gpsLatitude: reading.latitude,
        gpsLongitude: reading.longitude,
        gpsAltitudeMeters: reading.altitudeMeters,
        gpsAccuracyMeters: reading.accuracyMeters,
        gpsCapturedAtEpochMs: reading.capturedAtEpochMs,
      });
      void triggerHaptic('medium');
      setStatusMessage({
        tone: 'ok',
        text: `${dept.name} IDF pinned (${formatGpsCoords(reading.latitude, reading.longitude)}).`,
      });
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to capture department IDF GPS.',
      });
      setShowManualEntry(true);
      setManualTarget(dept.id);
    } finally {
      setCapturingTarget(null);
    }
  };

  const handleClearMdf = () => {
    onUpdateProject({
      gpsLatitude: null,
      gpsLongitude: null,
      gpsAltitudeMeters: null,
      gpsAccuracyMeters: null,
      gpsCapturedAtEpochMs: null,
    });
    setStatusMessage(null);
  };

  const handleApplyManualCoords = () => {
    const lat = Number(manualLat.trim());
    const lng = Number(manualLng.trim());
    if (!isValidCoordinatePair(lat, lng)) {
      setStatusMessage({
        tone: 'error',
        text: 'Enter valid WGS84 coordinates (Latitude -90..90, Longitude -180..180).',
      });
      return;
    }

    const now = Date.now();
    if (manualTarget === 'mdf') {
      onUpdateProject({
        gpsLatitude: lat,
        gpsLongitude: lng,
        gpsAltitudeMeters: project.gpsAltitudeMeters,
        gpsAccuracyMeters: 0,
        gpsCapturedAtEpochMs: now,
      });
      setStatusMessage({
        tone: 'ok',
        text: `Main Site MDF coordinates saved (${formatGpsCoords(lat, lng)}).`,
      });
    } else {
      const targetDept = departments.find((d) => d.id === manualTarget);
      if (!targetDept) return;
      onUpdateDepartmentGps(targetDept.id, {
        gpsLatitude: lat,
        gpsLongitude: lng,
        gpsAltitudeMeters: targetDept.gpsAltitudeMeters,
        gpsAccuracyMeters: 0,
        gpsCapturedAtEpochMs: now,
      });
      setStatusMessage({
        tone: 'ok',
        text: `${targetDept.name} IDF coordinates saved (${formatGpsCoords(lat, lng)}).`,
      });
    }
    setManualLat('');
    setManualLng('');
    setShowManualEntry(false);
  };

  return (
    <section
      data-testid="gps-fiber-advisor-card"
      aria-labelledby="gps-advisor-heading"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C31] p-5 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2
            id="gps-advisor-heading"
            className="text-base font-semibold text-slate-900 dark:text-slate-50"
          >
            Inter-Building Link Distance &amp; Media Advisor
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Capture Main Site MDF and Building IDF GPS pins to size Cat6A copper (≤{COPPER_MAX_ROUTED_METERS}m) vs. Fiber Optic backbone cable (+25% routing slack).
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowManualEntry((prev) => !prev)}
          aria-expanded={showManualEntry}
          className="inline-flex min-h-[38px] self-start items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-sky-500/60 transition-colors shrink-0 whitespace-nowrap"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
          {showManualEntry ? 'Hide Manual' : 'Manual Coords'}
        </button>
      </div>

      {/* Main Site MDF + Department IDF Capture Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Main Site MDF Box */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-3.5 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                <MapPin className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                Main Site MDF Anchor
              </span>
              {hasMdfCoords && (
                <button
                  type="button"
                  onClick={handleClearMdf}
                  aria-label="Clear Main Site MDF GPS pin"
                  title="Clear MDF pin"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-red-500/10 hover:text-red-500 transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            {hasMdfCoords ? (
              <div className="mt-1.5 space-y-0.5">
                <p
                  data-testid="mdf-gps-coords"
                  className="font-mono text-xs font-semibold tabular-nums text-sky-700 dark:text-sky-400"
                >
                  {formatGpsCoords(project.gpsLatitude!, project.gpsLongitude!)}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {project.gpsAltitudeMeters != null ? `Alt ${Math.round(project.gpsAltitudeMeters)}m` : 'Alt —'}
                  {' · '}
                  {project.gpsAccuracyMeters != null ? `±${Math.round(project.gpsAccuracyMeters)}m` : 'Manual'}
                  {project.gpsCapturedAtEpochMs ? ` · ${formatCapturedTime(project.gpsCapturedAtEpochMs)}` : ''}
                </p>
              </div>
            ) : (
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                No Main Site MDF coordinates captured yet.
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={handleCaptureMdf}
            disabled={capturingTarget !== null}
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg bg-sky-600 dark:bg-sky-500 px-3.5 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-sky-500 dark:hover:bg-sky-400 disabled:opacity-60 transition-colors"
          >
            {capturingTarget === 'mdf' ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Acquiring GPS Fix...
              </>
            ) : (
              <>
                <Crosshair className="h-4 w-4" aria-hidden="true" />
                Capture GPS Location
              </>
            )}
          </button>
        </div>

        {/* Building / Department IDF Quick Capture Box */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-3.5 flex flex-col justify-between gap-3">
          <div>
            <label
              htmlFor="idf-dept-select"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100"
            >
              <Navigation className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              Building / Department IDF Pin
            </label>
            {departments.length === 0 ? (
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                Add departments above to record remote building IDF pins.
              </p>
            ) : (
              <select
                id="idf-dept-select"
                value={effectiveSelectedDeptId}
                onChange={(e) => setSelectedDeptId(e.target.value)}
                className="mt-1.5 min-h-[40px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
              >
                {departments.map((dept) => {
                  const pinned = isValidCoordinatePair(dept.gpsLatitude, dept.gpsLongitude);
                  return (
                    <option key={dept.id} value={dept.id}>
                      {dept.name} ({dept.buildingOrFloor || 'Building'}){pinned ? ' [Pinned]' : ''}
                    </option>
                  );
                })}
              </select>
            )}
          </div>

          <button
            type="button"
            onClick={() => handleCaptureDepartmentIdf(effectiveSelectedDeptId)}
            disabled={departments.length === 0 || capturingTarget !== null}
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-sky-500/60 hover:text-sky-700 dark:hover:text-sky-300 disabled:opacity-50 transition-colors"
          >
            {capturingTarget && capturingTarget !== 'mdf' ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Acquiring IDF Fix...
              </>
            ) : (
              <>
                <Crosshair className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                Capture IDF GPS
              </>
            )}
          </button>
        </div>
      </div>

      {/* Collapsible Manual Coordinate Entry */}
      {showManualEntry && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/70 p-3.5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label
                htmlFor="manual-gps-target"
                className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400"
              >
                Target Node
              </label>
              <select
                id="manual-gps-target"
                value={manualTarget}
                onChange={(e) => setManualTarget(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
              >
                <option value="mdf">Main Site MDF</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    IDF: {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="manual-gps-lat"
                className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400"
              >
                Latitude (WGS84)
              </label>
              <input
                id="manual-gps-lat"
                type="number"
                step="any"
                value={manualLat}
                onChange={(e) => setManualLat(e.target.value)}
                placeholder="e.g., 9.31520"
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="manual-gps-lng"
                className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400"
              >
                Longitude (WGS84)
              </label>
              <input
                id="manual-gps-lng"
                type="number"
                step="any"
                value={manualLng}
                onChange={(e) => setManualLng(e.target.value)}
                placeholder="e.g., 42.11950"
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleApplyManualCoords}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-sky-600 dark:bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-white dark:text-slate-950 hover:bg-sky-500 dark:hover:bg-sky-400 transition-colors"
            >
              Save Coordinates
            </button>
          </div>
        </div>
      )}

      {/* Status feedback */}
      {statusMessage && (
        <p
          role={statusMessage.tone === 'error' ? 'alert' : 'status'}
          className={`flex items-center gap-1.5 text-xs font-medium ${
            statusMessage.tone === 'error'
              ? 'text-amber-700 dark:text-amber-400'
              : 'text-emerald-700 dark:text-emerald-400'
          }`}
        >
          {statusMessage.tone === 'ok' && (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{statusMessage.text}</span>
        </p>
      )}

      {/* Live Inter-Building Link Distance & Media Advisor Table */}
      {analysis.links.length === 0 ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-800 px-4 py-4 text-xs text-slate-500 dark:text-slate-400">
          <Cable className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          <span>
            Pin at least 2 locations (Main Site MDF + a Building IDF) to calculate exact Haversine
            cable runs, copper vs. fiber recommendations, and automatic Tab 4 fiber BOM quantities.
          </span>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Summary Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="text-slate-600 dark:text-slate-300">
                <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-50">
                  {analysis.links.length}
                </strong>{' '}
                inter-building {analysis.links.length === 1 ? 'link' : 'links'}
              </span>
              <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                {analysis.fiberLinkCount} Fiber · {analysis.copperLinkCount} Cat6A Copper
              </span>
            </div>
            {analysis.totalRecommendedFiberMeters > 0 ? (
              <span
                data-testid="bom-fiber-feed-summary"
                className="font-mono font-semibold tabular-nums text-sky-700 dark:text-sky-400"
              >
                BOM Feed: {analysis.totalRecommendedFiberMeters}m Fiber + {analysis.recommendedSfpPairs} SFP{' '}
                {analysis.recommendedSfpPairs === 1 ? 'pair' : 'pairs'}
              </span>
            ) : (
              <span className="font-mono font-medium text-emerald-700 dark:text-emerald-400">
                All runs within 90m Cat6A Copper limit
              </span>
            )}
          </div>

          {/* Link Table */}
          <div className="relative overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full min-w-[520px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 text-slate-500 dark:text-slate-400">
                  <th className="px-3.5 py-2.5 font-semibold">Backbone Link</th>
                  <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Straight</th>
                  <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Routed +25%</th>
                  <th className="px-3.5 py-2.5 font-semibold">Media Recommendation</th>
                  <th aria-label="Clear IDF pin" className="w-10 px-2 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80">
                {analysis.links.map((link) => (
                  <tr key={link.id} className="text-slate-800 dark:text-slate-200">
                    <td className="px-3.5 py-2.5">
                      <p className="font-medium text-slate-900 dark:text-slate-100">
                        {link.from.label} → {link.to.label}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {link.to.buildingOrFloor} ·{' '}
                        <span className="font-mono tabular-nums">
                          {formatGpsCoords(link.to.latitude, link.to.longitude)}
                        </span>
                      </p>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap text-slate-600 dark:text-slate-300">
                      {link.straightLineMeters.toFixed(1)} m
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap text-slate-900 dark:text-slate-50">
                      {link.routedMeters} m
                    </td>
                    <td className="px-3.5 py-2.5">
                      <p
                        className={`font-semibold ${
                          link.requiresFiber
                            ? 'text-sky-700 dark:text-sky-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {link.mediaLabel}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {link.requiresFiber
                          ? `Exceeds ${COPPER_MAX_ROUTED_METERS}m copper limit`
                          : `Within ${COPPER_MAX_ROUTED_METERS}m Cat6A limit`}
                      </p>
                    </td>
                    <td className="px-2 py-2.5 text-right">
                      {link.to.role === 'IDF' && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateDepartmentGps(link.to.id, {
                              gpsLatitude: null,
                              gpsLongitude: null,
                              gpsAltitudeMeters: null,
                              gpsAccuracyMeters: null,
                              gpsCapturedAtEpochMs: null,
                            })
                          }
                          aria-label={`Clear GPS pin for ${link.to.label}`}
                          title={`Clear ${link.to.label} GPS pin`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-red-500/10 hover:text-red-500 transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
