import {
  CheckCircle2,
  Compass,
  Flashlight,
  Lock,
  Monitor,
  Radio,
  RefreshCw,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  extractHeadingFromDeviceOrientation,
  formatAzimuthDisplay,
  formatBearingNote,
  headingToCardinal,
  normalizeHeadingDegrees,
  type NetworkBadgeFormatting,
  type NetworkDiagnosticSnapshot,
} from '../domain/fieldToolsEngine';
import type { CompassBearingEntity, ProjectEntity } from '../domain/models';
import type { ClosetLightTint } from '../hooks/useFieldHardware';
import {
  requestCompassSensorPermission,
  triggerHaptic,
} from '../services/androidHardware';

interface FieldToolsDrawerProps {
  isOpen: boolean;
  activeProject: ProjectEntity | null;
  compassBearings: CompassBearingEntity[];
  networkDiagnostic: NetworkDiagnosticSnapshot;
  networkDisplay: NetworkBadgeFormatting;
  wakeLockEnabled: boolean;
  wakeLockActive: boolean;
  wakeLockNote: string | null;
  closetLightOn: boolean;
  closetLightTint: ClosetLightTint;
  onClose: () => void;
  onAddBearing: (payload: {
    label: string;
    headingDegrees: number;
    cardinal: string;
    notes?: string;
  }) => void;
  onDeleteBearing: (bearingId: string) => void;
  onToggleWakeLock: () => void;
  onToggleClosetLight: (next?: boolean) => void;
  onChangeClosetLightTint: (tint: ClosetLightTint) => void;
  onRefreshNetwork: () => Promise<NetworkDiagnosticSnapshot>;
  onApplyObservedConnection: (observed: string) => void;
}

export function FieldToolsDrawer({
  isOpen,
  activeProject,
  compassBearings,
  networkDiagnostic,
  networkDisplay,
  wakeLockEnabled,
  wakeLockActive,
  wakeLockNote,
  closetLightOn,
  closetLightTint,
  onClose,
  onAddBearing,
  onDeleteBearing,
  onToggleWakeLock,
  onToggleClosetLight,
  onChangeClosetLightTint,
  onRefreshNetwork,
  onApplyObservedConnection,
}: FieldToolsDrawerProps) {
  const [headingDeg, setHeadingDeg] = useState<number>(0);
  const [sensorStatus, setSensorStatus] = useState<'listening' | 'manual' | 'denied'>('manual');
  const [hasLiveSensorEvent, setHasLiveSensorEvent] = useState(false);
  const [bearingLabel, setBearingLabel] = useState('');
  const [bearingFeedback, setBearingFeedback] = useState<string | null>(null);
  const [networkAppliedNote, setNetworkAppliedNote] = useState<string | null>(null);

  // Close drawer with Escape (unless full-screen closet light handles Escape first)
  useEffect(() => {
    if (!isOpen && !closetLightOn) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (closetLightOn) {
          onToggleClosetLight(false);
        } else if (isOpen) {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, closetLightOn, onClose, onToggleClosetLight]);

  // Listen for live DeviceOrientationEvent while drawer is open
  useEffect(() => {
    if (!isOpen) return;

    const handleOrientation = (event: Event) => {
      const oe = event as DeviceOrientationEvent & { webkitCompassHeading?: number };
      const extracted = extractHeadingFromDeviceOrientation({
        webkitCompassHeading: oe.webkitCompassHeading ?? null,
        alpha: oe.alpha ?? null,
        absolute: oe.absolute,
      });
      if (extracted !== null) {
        setHeadingDeg(extracted);
        setHasLiveSensorEvent(true);
        setSensorStatus('listening');
      }
    };

    window.addEventListener('deviceorientationabsolute', handleOrientation, true);
    window.addEventListener('deviceorientation', handleOrientation, true);

    return () => {
      window.removeEventListener('deviceorientationabsolute', handleOrientation, true);
      window.removeEventListener('deviceorientation', handleOrientation, true);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!bearingFeedback) return;
    const t = window.setTimeout(() => setBearingFeedback(null), 2800);
    return () => window.clearTimeout(t);
  }, [bearingFeedback]);

  useEffect(() => {
    if (!networkAppliedNote) return;
    const t = window.setTimeout(() => setNetworkAppliedNote(null), 2600);
    return () => window.clearTimeout(t);
  }, [networkAppliedNote]);

  const handleEnableCompassSensor = async () => {
    const perm = await requestCompassSensorPermission();
    if (perm === 'granted') {
      setSensorStatus('listening');
      void triggerHaptic('light');
    } else if (perm === 'denied') {
      setSensorStatus('denied');
      void triggerHaptic('warning');
    } else {
      setSensorStatus('manual');
    }
  };

  const handleLockBearing = () => {
    if (!activeProject) return;
    const normalized = normalizeHeadingDegrees(headingDeg);
    const cardinal = headingToCardinal(normalized);
    const label = bearingLabel.trim() || 'Point-to-Point Bridge / AP Alignment';
    const notes = formatBearingNote(normalized, label, Date.now());

    onAddBearing({
      label,
      headingDegrees: normalized,
      cardinal,
      notes,
    });
    setBearingLabel('');
    setBearingFeedback(`Locked ${formatAzimuthDisplay(normalized)} for "${label}" in SQLite.`);
    void triggerHaptic('success');
  };

  const handleSyncObservedToSurvey = async () => {
    await onRefreshNetwork();
    onApplyObservedConnection(networkDisplay.observedConnectionType);
    setNetworkAppliedNote(`Applied "${networkDisplay.observedConnectionType}" to Tab 1 Survey.`);
    void triggerHaptic('light');
  };

  const cardinal = headingToCardinal(headingDeg);
  const roundedHeading = Math.round(normalizeHeadingDegrees(headingDeg)) % 360;

  return (
    <>
      {/* Full-Screen Closet Inspection Light Overlay */}
      {closetLightOn && (
        <div
          data-testid="closet-light-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Closet Inspection Light Active"
          className={`fixed inset-0 z-[100] flex flex-col items-center justify-between p-6 select-none ${
            closetLightTint === 'daylight' ? 'bg-white text-slate-900' : 'bg-[#FFF8E7] text-slate-900'
          }`}
        >
          <div className="rounded-xl border border-slate-900/15 bg-slate-900/5 px-4 py-2 text-center">
            <p className="text-xs font-semibold tracking-tight text-slate-800">
              Closet Inspection Light Active · Max Screen Illumination
            </p>
          </div>

          <div className="flex flex-col items-center gap-3 w-full max-w-sm pb-[env(safe-area-inset-bottom)]">
            <div
              role="group"
              aria-label="Closet light color temperature"
              className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-900/15 bg-slate-900/10 p-1 w-full"
            >
              <button
                type="button"
                onClick={() => onChangeClosetLightTint('daylight')}
                aria-pressed={closetLightTint === 'daylight'}
                className={`min-h-[42px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  closetLightTint === 'daylight'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-800 hover:bg-slate-900/10'
                }`}
              >
                6500K Daylight
              </button>
              <button
                type="button"
                onClick={() => onChangeClosetLightTint('warm')}
                aria-pressed={closetLightTint === 'warm'}
                className={`min-h-[42px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  closetLightTint === 'warm'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-800 hover:bg-slate-900/10'
                }`}
              >
                Warm Rack Inspect
              </button>
            </div>

            <button
              type="button"
              onClick={() => onToggleClosetLight(false)}
              className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800 transition-colors shadow-lg"
            >
              <X className="h-5 w-5" aria-hidden="true" />
              Turn Off Closet Light
            </button>
          </div>
        </div>
      )}

      {/* Collapsible Field Engineer Hardware Tools Drawer */}
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end bg-slate-950/70 backdrop-blur-xs"
          onClick={(event) => {
            if (event.target === event.currentTarget) onClose();
          }}
        >
          <aside
            data-testid="field-tools-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="field-tools-drawer-title"
            className="flex max-h-[90vh] sm:max-h-screen w-full sm:max-w-md flex-col rounded-t-3xl sm:rounded-none sm:rounded-l-2xl border-t sm:border-t-0 sm:border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-2xl"
          >
            <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />

            {/* Header */}
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <Compass className="h-5 w-5 text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <h2
                    id="field-tools-drawer-title"
                    className="text-base font-semibold text-slate-900 dark:text-slate-50 truncate"
                  >
                    Field Engineer Hardware Tools
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    Compass alignment, screen wake lock, closet light &amp; link diagnostics
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Field Engineer Hardware Tools"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
              {/* Tool 1: Wireless Alignment Compass */}
              <section
                aria-labelledby="compass-tool-heading"
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#111C31] p-4 space-y-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3
                      id="compass-tool-heading"
                      className="text-sm font-semibold text-slate-900 dark:text-slate-50"
                    >
                      Wireless Alignment Compass
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {hasLiveSensorEvent
                        ? 'Live magnetometer / DeviceOrientation active'
                        : sensorStatus === 'denied'
                          ? 'Sensor permission denied — use manual azimuth dial'
                          : 'Tap Enable Sensor on mobile or adjust dial manually'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleEnableCompassSensor}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-sky-500/60 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Radio className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                    Enable Sensor
                  </button>
                </div>

                {/* Compass Dial + Numeric Azimuth */}
                <div className="flex items-center gap-4">
                  <div className="relative flex h-28 w-28 shrink-0 items-center justify-center">
                    <svg
                      viewBox="0 0 120 120"
                      className="h-28 w-28"
                      role="img"
                      aria-label={`Compass dial pointing to ${roundedHeading} degrees ${cardinal}`}
                    >
                      <circle
                        cx="60"
                        cy="60"
                        r="54"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        className="text-slate-300 dark:text-slate-700"
                      />
                      <circle
                        cx="60"
                        cy="60"
                        r="42"
                        fill="none"
                        stroke="currentColor"
                        strokeDasharray="2 4"
                        strokeWidth="1"
                        className="text-slate-300 dark:text-slate-700"
                      />
                      <text x="60" y="18" textAnchor="middle" className="fill-sky-600 dark:fill-sky-400 text-[10px] font-bold">
                        N
                      </text>
                      <text x="104" y="64" textAnchor="middle" className="fill-slate-500 dark:fill-slate-400 text-[10px] font-semibold">
                        E
                      </text>
                      <text x="60" y="110" textAnchor="middle" className="fill-slate-500 dark:fill-slate-400 text-[10px] font-semibold">
                        S
                      </text>
                      <text x="16" y="64" textAnchor="middle" className="fill-slate-500 dark:fill-slate-400 text-[10px] font-semibold">
                        W
                      </text>

                      {/* Rotating Azimuth Needle */}
                      <g transform={`rotate(${roundedHeading} 60 60)`}>
                        <polygon points="60,22 65,60 55,60" className="fill-sky-500" />
                        <polygon points="60,96 64,60 56,60" className="fill-slate-400 dark:fill-slate-600" />
                        <circle cx="60" cy="60" r="4" className="fill-slate-900 dark:fill-white" />
                      </g>
                    </svg>
                  </div>

                  <div className="min-w-0 flex-1 space-y-2">
                    <div>
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Current Azimuth
                      </p>
                      <p
                        data-testid="compass-heading-readout"
                        className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50"
                      >
                        {String(roundedHeading).padStart(3, '0')}°{' '}
                        <span className="text-sky-600 dark:text-sky-400">{cardinal}</span>
                      </p>
                    </div>

                    <div>
                      <label
                        htmlFor="manual-azimuth-slider"
                        className="block text-[11px] text-slate-500 dark:text-slate-400"
                      >
                        Calibrate / Manual Azimuth ({roundedHeading}°)
                      </label>
                      <input
                        id="manual-azimuth-slider"
                        type="range"
                        min={0}
                        max={359}
                        value={roundedHeading}
                        onChange={(e) => {
                          setHeadingDeg(Number(e.target.value));
                          setHasLiveSensorEvent(false);
                        }}
                        className="mt-1 w-full accent-sky-500"
                      />
                    </div>
                  </div>
                </div>

                {/* Lock Bearing Controls */}
                <div className="space-y-2">
                  <label htmlFor="bearing-label-input" className="sr-only">
                    Point-to-Point Bridge or AP Target Label
                  </label>
                  <input
                    id="bearing-label-input"
                    type="text"
                    value={bearingLabel}
                    onChange={(e) => setBearingLabel(e.target.value)}
                    placeholder="Target (e.g., Admin MDF → Bottling Plant PtP Bridge)"
                    className="min-h-[42px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={!activeProject}
                    onClick={handleLockBearing}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-sky-600 dark:bg-sky-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-sky-500 dark:hover:bg-sky-400 disabled:opacity-50 transition-colors"
                  >
                    <Lock className="h-4 w-4" aria-hidden="true" />
                    Lock Bearing for Point-to-Point Bridge / AP
                  </button>
                </div>

                {bearingFeedback && (
                  <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400" role="status">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{bearingFeedback}</span>
                  </p>
                )}

                {compassBearings.length > 0 && (
                  <ul
                    data-testid="locked-bearings-list"
                    className="divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-950/60 text-xs"
                  >
                    {compassBearings.map((b) => (
                      <li key={b.id} className="flex items-center justify-between gap-2 px-3 py-2">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                            {b.label}
                          </p>
                          <p className="font-mono text-[11px] font-medium tabular-nums text-sky-700 dark:text-sky-400">
                            {formatAzimuthDisplay(b.headingDegrees)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onDeleteBearing(b.id)}
                          aria-label={`Delete bearing ${b.label}`}
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-red-500/10 hover:text-red-500 transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Tool 2: Keep Screen Awake (navigator.wakeLock) */}
              <section
                aria-labelledby="wake-lock-heading"
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#111C31] p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Monitor className="mt-0.5 h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
                    <div>
                      <h3
                        id="wake-lock-heading"
                        className="text-sm font-semibold text-slate-900 dark:text-slate-50"
                      >
                        Keep Screen Awake
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Prevents display timeout while entering Cisco IOS commands or tracing rack patch panels.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={wakeLockEnabled}
                    aria-label="Keep Screen Awake"
                    onClick={onToggleWakeLock}
                    className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                      wakeLockEnabled
                        ? 'bg-sky-600 dark:bg-sky-500'
                        : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                        wakeLockEnabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Status:{' '}
                  <span
                    data-testid="wake-lock-status"
                    className={
                      wakeLockActive
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : wakeLockEnabled
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-slate-500 dark:text-slate-400'
                    }
                  >
                    {wakeLockActive
                      ? 'Active (Wake Lock Acquired)'
                      : wakeLockEnabled
                        ? 'Requested (Fallback Mode)'
                        : 'Off'}
                  </span>
                </p>
                {wakeLockNote && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    {wakeLockNote}
                  </p>
                )}
              </section>

              {/* Tool 3: Closet Inspection Light */}
              <section
                aria-labelledby="closet-light-heading"
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#111C31] p-4 space-y-3"
              >
                <div className="flex items-start gap-2.5">
                  <Flashlight className="mt-0.5 h-4 w-4 text-amber-500 shrink-0" aria-hidden="true" />
                  <div>
                    <h3
                      id="closet-light-heading"
                      className="text-sm font-semibold text-slate-900 dark:text-slate-50"
                    >
                      Closet Inspection Light
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Switches the full display to high-brightness white assist for reading port labels inside dark wiring closets.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onToggleClosetLight(true)}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-500/20 transition-colors"
                >
                  <Flashlight className="h-4 w-4" aria-hidden="true" />
                  Activate Closet Inspection Light
                </button>
              </section>

              {/* Tool 4: Live Connectivity & Bandwidth Diagnostics */}
              <section
                aria-labelledby="connectivity-diag-heading"
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#111C31] p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {networkDiagnostic.online ? (
                      <Wifi className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    ) : (
                      <WifiOff className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                    )}
                    <h3
                      id="connectivity-diag-heading"
                      className="text-sm font-semibold text-slate-900 dark:text-slate-50"
                    >
                      Live Connectivity Diagnostics
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onRefreshNetwork()}
                    aria-label="Refresh connectivity diagnostics"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-sky-600 dark:text-slate-400 dark:hover:text-sky-400 transition-colors"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                <dl className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-lg bg-white dark:bg-slate-950/70 px-3 py-2 border border-slate-200/80 dark:border-slate-800">
                    <dt className="text-[11px] text-slate-500 dark:text-slate-400">Link State</dt>
                    <dd className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                      {networkDisplay.shortLabel}
                    </dd>
                  </div>
                  <div className="rounded-lg bg-white dark:bg-slate-950/70 px-3 py-2 border border-slate-200/80 dark:border-slate-800">
                    <dt className="text-[11px] text-slate-500 dark:text-slate-400">Observed Downlink</dt>
                    <dd className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {networkDiagnostic.downlinkMbps != null
                        ? `${networkDiagnostic.downlinkMbps} Mbps`
                        : '—'}
                    </dd>
                  </div>
                </dl>

                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  {networkDisplay.detailLabel}
                </p>

                {activeProject && (
                  <button
                    type="button"
                    onClick={() => void handleSyncObservedToSurvey()}
                    className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-sky-500/60 transition-colors"
                  >
                    Sync Observed Connection to Tab 1 Survey
                  </button>
                )}

                {networkAppliedNote && (
                  <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400" role="status">
                    {networkAppliedNote}
                  </p>
                )}
              </section>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
