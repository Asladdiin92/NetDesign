import { AlertTriangle, Crosshair, Loader2, MapPin, Phone, Trash2, Wifi, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { formatGpsCoords, isValidCoordinatePair } from '../../domain/gpsFiberEngine';
import type { DepartmentDraft, DepartmentEntity } from '../../domain/models';
import {
  sanitizeCiscoIdentifier,
  validateDepartmentDraft,
} from '../../domain/surveyEngine';
import { captureGpsPosition, triggerHaptic } from '../../services/androidHardware';

interface DepartmentEditorModalProps {
  isOpen: boolean;
  editingDepartment: DepartmentEntity | null;
  existingDepartments: DepartmentEntity[];
  onClose: () => void;
  onSave: (draft: DepartmentDraft, editingId: string | null) => void;
}

export function DepartmentEditorModal({
  isOpen,
  editingDepartment,
  existingDepartments,
  onClose,
  onSave,
}: DepartmentEditorModalProps) {
  const [name, setName] = useState('');
  const [buildingOrFloor, setBuildingOrFloor] = useState('Main Building');
  const [currentPcsInput, setCurrentPcsInput] = useState('0');
  const [projectedUsersInput, setProjectedUsersInput] = useState('10');
  const [voipRequired, setVoipRequired] = useState(false);
  const [wifiRequired, setWifiRequired] = useState(true);
  const [gpsLatInput, setGpsLatInput] = useState('');
  const [gpsLngInput, setGpsLngInput] = useState('');
  const [gpsAlt, setGpsAlt] = useState<number | null>(null);
  const [gpsAcc, setGpsAcc] = useState<number | null>(null);
  const [gpsCapturedAt, setGpsCapturedAt] = useState<number | null>(null);
  const [capturingGps, setCapturingGps] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [attemptedSubmit, setAttemptedSubmit] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editingDepartment) {
      setName(editingDepartment.name);
      setBuildingOrFloor(editingDepartment.buildingOrFloor || 'Main Building');
      setCurrentPcsInput(String(editingDepartment.currentPcs));
      setProjectedUsersInput(String(editingDepartment.projectedUsers));
      setVoipRequired(editingDepartment.voipRequired);
      setWifiRequired(editingDepartment.wifiRequired);
      setGpsLatInput(
        editingDepartment.gpsLatitude != null ? String(editingDepartment.gpsLatitude) : '',
      );
      setGpsLngInput(
        editingDepartment.gpsLongitude != null ? String(editingDepartment.gpsLongitude) : '',
      );
      setGpsAlt(editingDepartment.gpsAltitudeMeters);
      setGpsAcc(editingDepartment.gpsAccuracyMeters);
      setGpsCapturedAt(editingDepartment.gpsCapturedAtEpochMs);
    } else {
      setName('');
      setBuildingOrFloor('Main Building');
      setCurrentPcsInput('0');
      setProjectedUsersInput('15');
      setVoipRequired(false);
      setWifiRequired(true);
      setGpsLatInput('');
      setGpsLngInput('');
      setGpsAlt(null);
      setGpsAcc(null);
      setGpsCapturedAt(null);
    }
    setGpsError(null);
    setAttemptedSubmit(false);
  }, [isOpen, editingDepartment]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const parsedCurrentPcs =
    currentPcsInput.trim() === '' ? Number.NaN : Number(currentPcsInput);
  const parsedProjectedUsers =
    projectedUsersInput.trim() === '' ? Number.NaN : Number(projectedUsersInput);

  const draft: DepartmentDraft = {
    name,
    buildingOrFloor: buildingOrFloor.trim() || 'Main Building',
    currentPcs: parsedCurrentPcs,
    projectedUsers: parsedProjectedUsers,
    voipRequired,
    wifiRequired,
  };

  const validation = validateDepartmentDraft(
    draft,
    existingDepartments,
    editingDepartment?.id ?? null,
  );
  const ciscoToken = sanitizeCiscoIdentifier(name);

  const hasManualGpsInputs = gpsLatInput.trim() !== '' || gpsLngInput.trim() !== '';
  const parsedLat = gpsLatInput.trim() === '' ? null : Number(gpsLatInput.trim());
  const parsedLng = gpsLngInput.trim() === '' ? null : Number(gpsLngInput.trim());
  const hasValidGps = isValidCoordinatePair(parsedLat, parsedLng);

  const handleCaptureGps = async () => {
    setCapturingGps(true);
    setGpsError(null);
    try {
      const reading = await captureGpsPosition();
      setGpsLatInput(String(reading.latitude));
      setGpsLngInput(String(reading.longitude));
      setGpsAlt(reading.altitudeMeters);
      setGpsAcc(reading.accuracyMeters);
      setGpsCapturedAt(reading.capturedAtEpochMs);
      void triggerHaptic('medium');
    } catch (err) {
      setGpsError(err instanceof Error ? err.message : 'Unable to capture GPS coordinates.');
    } finally {
      setCapturingGps(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setAttemptedSubmit(true);
    if (!validation.isValid) return;

    if (hasManualGpsInputs && !hasValidGps) {
      setGpsError('Enter valid Latitude (-90..90) and Longitude (-180..180), or clear both.');
      return;
    }

    onSave(
      {
        name: name.trim(),
        buildingOrFloor: buildingOrFloor.trim() || 'Main Building',
        currentPcs: Math.floor(parsedCurrentPcs),
        projectedUsers: Math.floor(parsedProjectedUsers),
        voipRequired,
        wifiRequired,
        gpsLatitude: hasValidGps ? parsedLat : null,
        gpsLongitude: hasValidGps ? parsedLng : null,
        gpsAltitudeMeters: hasValidGps ? gpsAlt : null,
        gpsAccuracyMeters: hasValidGps ? gpsAcc : null,
        gpsCapturedAtEpochMs: hasValidGps ? (gpsCapturedAt ?? Date.now()) : null,
      },
      editingDepartment?.id ?? null,
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-xs p-0 sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="dept-editor-title"
        className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-2xl"
      >
        <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />

        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <h2
            id="dept-editor-title"
            className="text-base font-semibold text-slate-900 dark:text-slate-50"
          >
            {editingDepartment ? 'Edit Department' : 'Add Department'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close department editor"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="max-h-[82vh] overflow-y-auto p-5 space-y-4"
        >
          {/* Department Name */}
          <div>
            <label
              htmlFor="dept-name-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Department Name <span className="text-red-500">*</span>
            </label>
            <input
              id="dept-name-input"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Quality Control & Lab"
              autoFocus
              aria-invalid={Boolean(attemptedSubmit && validation.errors.name)}
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
            {attemptedSubmit && validation.errors.name ? (
              <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400" role="alert">
                {validation.errors.name}
              </p>
            ) : (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Cisco IOS identifier:{' '}
                <span className="font-mono text-sky-700 dark:text-sky-400">{ciscoToken}</span>
              </p>
            )}
          </div>

          {/* Building / Floor */}
          <div>
            <label
              htmlFor="dept-building-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Building / Floor
            </label>
            <input
              id="dept-building-input"
              type="text"
              value={buildingOrFloor}
              onChange={(e) => setBuildingOrFloor(e.target.value)}
              placeholder="Main Building"
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          {/* Numeric Counts */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="dept-current-pcs-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Current PCs
              </label>
              <input
                id="dept-current-pcs-input"
                type="number"
                min={0}
                step={1}
                value={currentPcsInput}
                onChange={(e) => setCurrentPcsInput(e.target.value)}
                aria-invalid={Boolean(attemptedSubmit && validation.errors.currentPcs)}
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
              />
              {attemptedSubmit && validation.errors.currentPcs && (
                <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400" role="alert">
                  {validation.errors.currentPcs}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="dept-projected-users-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                3–5 Yr Projected Users <span className="text-red-500">*</span>
              </label>
              <input
                id="dept-projected-users-input"
                type="number"
                min={1}
                step={1}
                value={projectedUsersInput}
                onChange={(e) => setProjectedUsersInput(e.target.value)}
                aria-invalid={Boolean(attemptedSubmit && validation.errors.projectedUsers)}
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
              />
              {attemptedSubmit && validation.errors.projectedUsers && (
                <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400" role="alert">
                  {validation.errors.projectedUsers}
                </p>
              )}
            </div>
          </div>

          {/* Non-blocking Amber Warning */}
          {validation.warnings.length > 0 && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
              <span>{validation.warnings[0]}</span>
            </div>
          )}

          {/* Service Requirements Toggles */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <label
              htmlFor="dept-voip-checkbox"
              className={`flex min-h-[48px] cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
                voipRequired
                  ? 'border-sky-500/60 bg-sky-500/10 text-slate-900 dark:text-slate-50'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 text-slate-700 dark:text-slate-300'
              }`}
            >
              <span className="flex items-center gap-2 text-sm font-medium">
                <Phone className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                VoIP Required
              </span>
              <input
                id="dept-voip-checkbox"
                type="checkbox"
                checked={voipRequired}
                onChange={(e) => setVoipRequired(e.target.checked)}
                className="h-4 w-4 accent-sky-500"
              />
            </label>

            <label
              htmlFor="dept-wifi-checkbox"
              className={`flex min-h-[48px] cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
                wifiRequired
                  ? 'border-sky-500/60 bg-sky-500/10 text-slate-900 dark:text-slate-50'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 text-slate-700 dark:text-slate-300'
              }`}
            >
              <span className="flex items-center gap-2 text-sm font-medium">
                <Wifi className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                Wi-Fi Required
              </span>
              <input
                id="dept-wifi-checkbox"
                type="checkbox"
                checked={wifiRequired}
                onChange={(e) => setWifiRequired(e.target.checked)}
                className="h-4 w-4 accent-sky-500"
              />
            </label>
          </div>

          {/* Optional Building / IDF GPS Pin */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <MapPin className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                Building / IDF GPS Pin (Optional)
              </span>
              <div className="flex items-center gap-1.5">
                {hasManualGpsInputs && (
                  <button
                    type="button"
                    onClick={() => {
                      setGpsLatInput('');
                      setGpsLngInput('');
                      setGpsAlt(null);
                      setGpsAcc(null);
                      setGpsCapturedAt(null);
                      setGpsError(null);
                    }}
                    aria-label="Clear IDF GPS pin"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-red-500/10 hover:text-red-500 transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  disabled={capturingGps}
                  onClick={handleCaptureGps}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-xs font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-500/20 disabled:opacity-60 transition-colors"
                >
                  {capturingGps ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Capture IDF GPS
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="dept-gps-lat-input"
                  className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
                >
                  Latitude
                </label>
                <input
                  id="dept-gps-lat-input"
                  type="number"
                  step="any"
                  value={gpsLatInput}
                  onChange={(e) => {
                    setGpsLatInput(e.target.value);
                    setGpsError(null);
                  }}
                  placeholder="9.31485"
                  className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="dept-gps-lng-input"
                  className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
                >
                  Longitude
                </label>
                <input
                  id="dept-gps-lng-input"
                  type="number"
                  step="any"
                  value={gpsLngInput}
                  onChange={(e) => {
                    setGpsLngInput(e.target.value);
                    setGpsError(null);
                  }}
                  placeholder="42.11905"
                  className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>

            {hasValidGps && parsedLat != null && parsedLng != null && (
              <p className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400 tabular-nums">
                Pinned: {formatGpsCoords(parsedLat, parsedLng)}
              </p>
            )}
            {gpsError && (
              <p className="text-xs font-medium text-amber-700 dark:text-amber-400" role="alert">
                {gpsError}
              </p>
            )}
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 dark:border-slate-800 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-lg px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[44px] rounded-lg bg-sky-600 dark:bg-sky-500 px-5 py-2 text-sm font-semibold text-white dark:text-slate-950 hover:bg-sky-500 dark:hover:bg-sky-400 transition-colors"
            >
              {editingDepartment ? 'Save Changes' : 'Add Department'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
