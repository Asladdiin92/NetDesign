import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  formatNetworkDiagnostic,
  type NetworkDiagnosticSnapshot,
} from '../domain/fieldToolsEngine';
import type { ThemeMode } from '../domain/models';
import {
  getNetworkDiagnostic,
  isScreenWakeLockSupported,
  requestScreenWakeLock,
  subscribeNetworkDiagnostics,
  syncNativeStatusBar,
  triggerHaptic,
} from '../services/androidHardware';

export type ClosetLightTint = 'daylight' | 'warm';

interface WakeLockSentinelHandle {
  released: boolean;
  release: () => Promise<void>;
}

const INITIAL_DIAGNOSTIC: NetworkDiagnosticSnapshot = {
  online: typeof navigator === 'undefined' ? true : navigator.onLine !== false,
  connectionType: 'unknown',
  effectiveType: null,
  downlinkMbps: null,
  rttMs: null,
  source: 'web',
};

export function useFieldHardware(themeMode: ThemeMode) {
  const [networkDiagnostic, setNetworkDiagnostic] =
    useState<NetworkDiagnosticSnapshot>(INITIAL_DIAGNOSTIC);
  const [wakeLockEnabled, setWakeLockEnabled] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [wakeLockNote, setWakeLockNote] = useState<string | null>(null);
  const [closetLightOn, setClosetLightOn] = useState(false);
  const [closetLightTint, setClosetLightTint] = useState<ClosetLightTint>('daylight');

  const wakeSentinelRef = useRef<WakeLockSentinelHandle | null>(null);
  const wakeWantedRef = useRef(false);

  // Subscribe to live Capacitor Network + browser online/offline + navigator.connection
  useEffect(() => {
    return subscribeNetworkDiagnostics((snap) => {
      setNetworkDiagnostic(snap);
    });
  }, []);

  // Sync native Android Status Bar styling with app theme or Closet Inspection Light
  useEffect(() => {
    void syncNativeStatusBar(closetLightOn ? 'torch' : themeMode);
  }, [themeMode, closetLightOn]);

  const releaseWakeLockInternal = useCallback(async () => {
    const sentinel = wakeSentinelRef.current;
    wakeSentinelRef.current = null;
    if (sentinel && !sentinel.released) {
      try {
        await sentinel.release();
      } catch {
        // Ignore release errors
      }
    }
    setWakeLockActive(false);
  }, []);

  const acquireWakeLockInternal = useCallback(async () => {
    if (!isScreenWakeLockSupported()) {
      setWakeLockActive(false);
      setWakeLockNote(
        'Screen Wake Lock API is not supported by this browser; works natively on Android Chrome/APK.',
      );
      return false;
    }

    try {
      const sentinel = await requestScreenWakeLock(() => {
        if (!wakeWantedRef.current) {
          setWakeLockActive(false);
        }
      });
      wakeSentinelRef.current = sentinel;
      const acquired = Boolean(sentinel);
      setWakeLockActive(acquired);
      setWakeLockNote(
        acquired
          ? 'Screen Wake Lock active — display will stay awake while typing IOS CLI or inspecting racks.'
          : 'Unable to acquire screen wake lock.',
      );
      return acquired;
    } catch (err) {
      setWakeLockActive(false);
      setWakeLockNote(
        err instanceof Error
          ? `Wake Lock blocked: ${err.message}`
          : 'Screen Wake Lock was declined by the OS.',
      );
      return false;
    }
  }, []);

  const toggleWakeLock = useCallback(async () => {
    const nextWanted = !wakeWantedRef.current;
    wakeWantedRef.current = nextWanted;
    setWakeLockEnabled(nextWanted);
    void triggerHaptic('light');

    if (nextWanted) {
      await acquireWakeLockInternal();
    } else {
      await releaseWakeLockInternal();
      setWakeLockNote('Screen Wake Lock released — normal display timeout restored.');
    }
  }, [acquireWakeLockInternal, releaseWakeLockInternal]);

  // Re-acquire Wake Lock when returning to foreground tab/app
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && wakeWantedRef.current) {
        void acquireWakeLockInternal();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      wakeWantedRef.current = false;
      void releaseWakeLockInternal();
    };
  }, [acquireWakeLockInternal, releaseWakeLockInternal]);

  const toggleClosetLight = useCallback((next?: boolean) => {
    setClosetLightOn((prev) => {
      const resolved = typeof next === 'boolean' ? next : !prev;
      void triggerHaptic(resolved ? 'medium' : 'light');
      return resolved;
    });
  }, []);

  const refreshNetworkDiagnostic = useCallback(async () => {
    const latest = await getNetworkDiagnostic();
    setNetworkDiagnostic(latest);
    void triggerHaptic('light');
    return latest;
  }, []);

  const networkDisplay = useMemo(
    () => formatNetworkDiagnostic(networkDiagnostic),
    [networkDiagnostic],
  );

  return {
    networkDiagnostic,
    networkDisplay,
    refreshNetworkDiagnostic,
    wakeLockEnabled,
    wakeLockActive,
    wakeLockSupported: isScreenWakeLockSupported(),
    wakeLockNote,
    toggleWakeLock,
    closetLightOn,
    closetLightTint,
    setClosetLightTint,
    toggleClosetLight,
  };
}
