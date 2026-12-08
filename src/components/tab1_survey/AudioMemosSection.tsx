import {
  AudioLines,
  Mic,
  Pause,
  Play,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatAudioDuration } from '../../domain/fieldToolsEngine';
import type { AudioMemoEntity, DepartmentEntity } from '../../domain/models';
import {
  blobToDataUrl,
  pickSupportedAudioMimeType,
  triggerHaptic,
} from '../../services/androidHardware';

interface AudioMemosSectionProps {
  memos: AudioMemoEntity[];
  departments: DepartmentEntity[];
  onAddMemo: (payload: {
    title: string;
    audioDataUrl: string;
    mimeType: string;
    durationSeconds: number;
    departmentId?: string | null;
    departmentName?: string;
  }) => void;
  onDeleteMemo: (memoId: string) => void;
}

type RecordingStatus = 'idle' | 'recording' | 'paused' | 'saving';

const DEFAULT_BARS = [18, 28, 42, 34, 56, 46, 64, 38, 52, 30, 44, 24];

function formatMemoTimestamp(epochMs: number): string {
  try {
    return new Date(epochMs).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function AudioMemosSection({
  memos,
  departments,
  onAddMemo,
  onDeleteMemo,
}: AudioMemosSectionProps) {
  const [title, setTitle] = useState('');
  const [selectedDeptId, setSelectedDeptId] = useState<string>('');
  const [status, setStatus] = useState<RecordingStatus>('idle');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [waveformLevels, setWaveformLevels] = useState<number[]>(DEFAULT_BARS);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const elapsedRef = useRef(0);
  const cancelDiscardRef = useRef(false);

  const stopMeterLoop = () => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  const stopTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const cleanupMediaResources = () => {
    stopTimer();
    stopMeterLoop();
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      }
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
      analyserRef.current = null;
    }
    mediaRecorderRef.current = null;
  };

  useEffect(() => {
    return () => {
      cancelDiscardRef.current = true;
      cleanupMediaResources();
    };
  }, []);

  useEffect(() => {
    if (!savedBanner) return;
    const id = window.setTimeout(() => setSavedBanner(null), 2800);
    return () => window.clearTimeout(id);
  }, [savedBanner]);

  const resolveDepartmentTag = (): { departmentId: string | null; departmentName: string } => {
    if (!selectedDeptId) {
      return { departmentId: null, departmentName: 'Site-Wide / Main MDF' };
    }
    const dept = departments.find((d) => d.id === selectedDeptId);
    return dept
      ? { departmentId: dept.id, departmentName: dept.name }
      : { departmentId: null, departmentName: 'Site-Wide / Main MDF' };
  };

  const startWaveformAnimation = (stream: MediaStream) => {
    try {
      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtxCtor) return;
      const ctx = new AudioCtxCtor();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!analyserRef.current) return;
        analyserRef.current.getByteFrequencyData(dataArray);
        const bars: number[] = [];
        for (let i = 0; i < 12; i++) {
          const val = dataArray[i] ?? 0;
          const pct = Math.max(14, Math.min(100, Math.round((val / 255) * 100)));
          bars.push(pct);
        }
        setWaveformLevels(bars);
        rafRef.current = window.requestAnimationFrame(tick);
      };
      rafRef.current = window.requestAnimationFrame(tick);
    } catch {
      // Fallback gracefully when Web Audio API is unavailable (e.g., headless environments)
    }
  };

  const startTimer = () => {
    stopTimer();
    timerRef.current = window.setInterval(() => {
      elapsedRef.current += 1;
      setElapsedSeconds(elapsedRef.current);
    }, 1000);
  };

  const handleStartRecording = async () => {
    setErrorMessage(null);
    setSavedBanner(null);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      setErrorMessage(
        'Audio recording is unavailable in this browser context. Use HTTPS or the native Android APK to record stakeholder voice memos.',
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      chunksRef.current = [];
      cancelDiscardRef.current = false;
      elapsedRef.current = 0;
      setElapsedSeconds(0);

      const mimeType = pickSupportedAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        setErrorMessage('Audio recorder encountered an unexpected hardware error.');
        cleanupMediaResources();
        setStatus('idle');
      };

      recorder.onstop = async () => {
        const shouldDiscard = cancelDiscardRef.current;
        const recordedDuration = Math.max(1, elapsedRef.current);
        const resolvedMime = recorder.mimeType || mimeType || 'audio/webm';
        const chunks = [...chunksRef.current];
        cleanupMediaResources();

        if (shouldDiscard) {
          setStatus('idle');
          setElapsedSeconds(0);
          return;
        }

        setStatus('saving');
        try {
          const blob = new Blob(chunks, { type: resolvedMime });
          const dataUrl = await blobToDataUrl(blob);
          const deptTag = resolveDepartmentTag();
          const finalTitle =
            title.trim() || `Interview — ${deptTag.departmentName} (${memos.length + 1})`;

          onAddMemo({
            title: finalTitle,
            audioDataUrl: dataUrl,
            mimeType: resolvedMime,
            durationSeconds: recordedDuration,
            departmentId: deptTag.departmentId,
            departmentName: deptTag.departmentName,
          });
          setTitle('');
          setElapsedSeconds(0);
          setSavedBanner(`Saved "${finalTitle}" offline to SQLite.`);
          void triggerHaptic('success');
        } catch (err) {
          setErrorMessage(
            err instanceof Error ? err.message : 'Unable to save voice memo offline.',
          );
        } finally {
          setStatus('idle');
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setStatus('recording');
      startTimer();
      startWaveformAnimation(stream);
      void triggerHaptic('light');
    } catch (err) {
      cleanupMediaResources();
      setStatus('idle');
      const domName = err instanceof DOMException ? err.name : '';
      if (domName === 'NotAllowedError' || domName === 'PermissionDeniedError') {
        setErrorMessage(
          'Microphone permission denied. Grant microphone access in Android or browser settings to record interviews.',
        );
      } else if (domName === 'NotFoundError' || domName === 'DevicesNotFoundError') {
        setErrorMessage('No microphone device detected on this hardware.');
      } else {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Unable to access microphone. Verify hardware permissions.',
        );
      }
    }
  };

  const handleTogglePause = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;

    try {
      if (status === 'recording' && typeof recorder.pause === 'function') {
        recorder.pause();
        stopTimer();
        stopMeterLoop();
        setStatus('paused');
        void triggerHaptic('light');
      } else if (status === 'paused' && typeof recorder.resume === 'function') {
        recorder.resume();
        startTimer();
        if (mediaStreamRef.current) {
          startWaveformAnimation(mediaStreamRef.current);
        }
        setStatus('recording');
        void triggerHaptic('light');
      }
    } catch {
      setErrorMessage('Pause/resume is not supported by this device audio encoder.');
    }
  };

  const handleStopAndSave = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;
    cancelDiscardRef.current = false;
    stopTimer();
    stopMeterLoop();
    try {
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
    } catch {
      cleanupMediaResources();
      setStatus('idle');
    }
  };

  const handleCancelRecording = () => {
    const recorder = mediaRecorderRef.current;
    cancelDiscardRef.current = true;
    stopTimer();
    stopMeterLoop();
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        cleanupMediaResources();
        setStatus('idle');
      }
    } else {
      cleanupMediaResources();
      setStatus('idle');
    }
    setElapsedSeconds(0);
  };

  const isActive = status === 'recording' || status === 'paused';

  return (
    <section
      data-testid="audio-memos-section"
      aria-labelledby="audio-memos-heading"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C31] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2
            id="audio-memos-heading"
            className="text-base font-semibold text-slate-900 dark:text-slate-50"
          >
            Audio Interview Memos
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Record stakeholder interviews on-site and replay them offline without internet.
          </p>
        </div>
        <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          {memos.length} {memos.length === 1 ? 'memo' : 'memos'}
        </span>
      </div>

      {/* Metadata Inputs */}
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-12 gap-2.5">
        <div className="sm:col-span-5">
          <label htmlFor="audio-memo-department" className="sr-only">
            Linked department or zone
          </label>
          <select
            id="audio-memo-department"
            value={selectedDeptId}
            disabled={isActive}
            onChange={(e) => setSelectedDeptId(e.target.value)}
            className="min-h-[42px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none disabled:opacity-60"
          >
            <option value="">Site-Wide / Main MDF</option>
            {departments.map((dept) => (
              <option key={dept.id} value={dept.id}>
                {dept.name} ({dept.buildingOrFloor || 'Building'})
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-7">
          <label htmlFor="audio-memo-title" className="sr-only">
            Voice memo title
          </label>
          <input
            id="audio-memo-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title (e.g., IT Manager interview — Fiber path & UPS)"
            className="min-h-[42px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Recorder Bar */}
      <div className="mt-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-3.5">
        {!isActive ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300">
              <AudioLines className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
              <span>
                {status === 'saving'
                  ? 'Encoding and storing audio memo offline...'
                  : 'Ready to record offline voice interview via device microphone.'}
              </span>
            </div>
            <button
              type="button"
              disabled={status === 'saving'}
              onClick={handleStartRecording}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-sky-600 dark:bg-sky-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-sky-500 dark:hover:bg-sky-400 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              <Mic className="h-4 w-4" aria-hidden="true" />
              Start Voice Memo
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className={`h-2.5 w-2.5 rounded-full ${
                    status === 'recording' ? 'bg-red-500 animate-pulse' : 'bg-amber-500'
                  }`}
                />
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {status === 'recording' ? 'Recording Live' : 'Recording Paused'}
                </span>
                <span
                  data-testid="audio-recording-timer"
                  className="font-mono text-sm font-bold tabular-nums text-red-600 dark:text-red-400"
                >
                  {formatAudioDuration(elapsedSeconds)}
                </span>
              </div>

              {/* Live Waveform Bars */}
              <div
                aria-hidden="true"
                className="flex h-7 items-end gap-1 px-1"
              >
                {waveformLevels.map((lvl, idx) => (
                  <span
                    key={idx}
                    className={`w-1 rounded-full transition-[height] duration-100 ${
                      status === 'recording'
                        ? 'bg-sky-500 dark:bg-sky-400'
                        : 'bg-slate-400 dark:bg-slate-600'
                    }`}
                    style={{ height: `${status === 'recording' ? Math.max(20, lvl) : 20}%` }}
                  />
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleTogglePause}
                className="inline-flex min-h-[42px] flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-sky-500/60 transition-colors whitespace-nowrap"
              >
                {status === 'recording' ? (
                  <>
                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    Resume
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleStopAndSave}
                className="inline-flex min-h-[42px] flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-lg bg-emerald-600 dark:bg-emerald-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-emerald-500 dark:hover:bg-emerald-400 transition-colors whitespace-nowrap"
              >
                <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                Stop &amp; Save
              </button>

              <button
                type="button"
                onClick={handleCancelRecording}
                aria-label="Discard current recording"
                className="inline-flex min-h-[42px] items-center justify-center gap-1 rounded-lg px-3 py-2 text-xs font-medium text-slate-500 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Discard
              </button>
            </div>
          </div>
        )}
      </div>

      {errorMessage && (
        <p className="mt-2.5 text-xs font-medium text-red-600 dark:text-red-400" role="alert">
          {errorMessage}
        </p>
      )}

      {savedBanner && (
        <p className="mt-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-400" role="status">
          {savedBanner}
        </p>
      )}

      {/* Recorded Memos List */}
      {memos.length === 0 ? (
        <div className="mt-4 flex items-center gap-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-800 px-4 py-5 text-xs text-slate-500 dark:text-slate-400">
          <Mic className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          <span>
            No stakeholder voice memos recorded yet. Capture interviews offline while walking the facility.
          </span>
        </div>
      ) : (
        <ul
          data-testid="audio-memo-list"
          className="mt-4 divide-y divide-slate-200 dark:divide-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40"
        >
          {memos.map((memo) => (
            <li key={memo.id} className="p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-2.5">
                <div className="min-w-0">
                  <p className="truncate text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {memo.title}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>{memo.departmentName || 'Site-Wide / Main MDF'}</span>
                    <span aria-hidden="true" className="mx-1.5">
                      ·
                    </span>
                    <span className="font-mono font-medium text-sky-700 dark:text-sky-400">
                      {formatAudioDuration(memo.durationSeconds)}
                    </span>
                    <span aria-hidden="true" className="mx-1.5">
                      ·
                    </span>
                    <span>{formatMemoTimestamp(memo.createdAtEpochMs)}</span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onDeleteMemo(memo.id)}
                  aria-label={`Delete audio memo ${memo.title}`}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-red-500/10 hover:text-red-500 transition-colors"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <audio
                controls
                preload="metadata"
                src={memo.audioDataUrl}
                aria-label={`Play ${memo.title}`}
                className="h-9 w-full"
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
