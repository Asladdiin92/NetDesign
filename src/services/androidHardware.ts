import type {
  NetworkConnectionKind,
  NetworkDiagnosticSnapshot,
} from '../domain/fieldToolsEngine';

/**
 * Native Android Hardware Bridge (Capacitor runtime plugin detection + clean Web API fallbacks).
 * Intentionally avoids bare static `@capacitor/*` imports so Vite builds cleanly both inside
 * desktop web previews and inside Android Capacitor APKs.
 */

interface CapacitorGeolocationPlugin {
  getCurrentPosition?: (options?: {
    enableHighAccuracy?: boolean;
    timeout?: number;
    maximumAge?: number;
  }) => Promise<{
    coords: {
      latitude: number;
      longitude: number;
      altitude?: number | null;
      accuracy?: number | null;
    };
    timestamp?: number;
  }>;
}

interface CapacitorCameraPlugin {
  getPhoto?: (options?: {
    quality?: number;
    allowEditing?: boolean;
    resultType?: 'dataUrl' | 'base64' | 'uri';
    source?: 'CAMERA' | 'PHOTOS' | 'PROMPT';
    correctOrientation?: boolean;
  }) => Promise<{
    dataUrl?: string;
    base64String?: string;
    format?: string;
  }>;
}

interface CapacitorFilesystemPlugin {
  writeFile?: (options: {
    path: string;
    data: string;
    directory?: string;
    encoding?: string;
  }) => Promise<{ uri: string }>;
}

interface CapacitorSharePlugin {
  share?: (options: {
    title?: string;
    text?: string;
    url?: string;
    files?: string[];
    dialogTitle?: string;
  }) => Promise<unknown>;
}

interface CapacitorHapticsPlugin {
  impact?: (options?: { style?: 'HEAVY' | 'MEDIUM' | 'LIGHT' }) => Promise<void>;
  notification?: (options?: { type?: 'SUCCESS' | 'WARNING' | 'ERROR' }) => Promise<void>;
  vibrate?: (options?: { duration?: number }) => Promise<void>;
}

interface CapacitorNetworkStatus {
  connected: boolean;
  connectionType?: string;
}

interface CapacitorPluginListenerHandle {
  remove: () => Promise<void> | void;
}

interface CapacitorNetworkPlugin {
  getStatus?: () => Promise<CapacitorNetworkStatus>;
  addListener?: (
    eventName: 'networkStatusChange',
    listenerFunc: (status: CapacitorNetworkStatus) => void,
  ) => Promise<CapacitorPluginListenerHandle> | CapacitorPluginListenerHandle;
}

interface CapacitorStatusBarPlugin {
  setStyle?: (options: { style: 'DARK' | 'LIGHT' | 'DEFAULT' }) => Promise<void>;
  setBackgroundColor?: (options: { color: string }) => Promise<void>;
}

interface CapacitorRuntime {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: {
    Geolocation?: CapacitorGeolocationPlugin;
    Camera?: CapacitorCameraPlugin;
    Filesystem?: CapacitorFilesystemPlugin;
    Share?: CapacitorSharePlugin;
    Haptics?: CapacitorHapticsPlugin;
    Network?: CapacitorNetworkPlugin;
    StatusBar?: CapacitorStatusBarPlugin;
  };
}

interface BrowserNetworkInformation extends EventTarget {
  type?: string;
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
  saveData?: boolean;
}

interface ScreenWakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: 'release', listener: () => void) => void;
}

export interface CapturedGpsReading {
  latitude: number;
  longitude: number;
  altitudeMeters: number | null;
  accuracyMeters: number | null;
  capturedAtEpochMs: number;
  source: 'capacitor' | 'web';
}

export interface CapturedPhotoResult {
  dataUrl: string;
  source: 'capacitor' | 'web';
}

export interface ExportFileResult {
  method: 'native-share' | 'browser-download';
  filename: string;
}

export type HapticFeedbackKind = 'light' | 'medium' | 'success' | 'warning';

function getCapacitorRuntime(): CapacitorRuntime | null {
  if (typeof window === 'undefined') return null;
  const runtime = (window as unknown as { Capacitor?: CapacitorRuntime }).Capacitor;
  return runtime && typeof runtime === 'object' ? runtime : null;
}

function getBrowserConnection(): BrowserNetworkInformation | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as unknown as {
    connection?: BrowserNetworkInformation;
    mozConnection?: BrowserNetworkInformation;
    webkitConnection?: BrowserNetworkInformation;
  };
  return nav.connection ?? nav.mozConnection ?? nav.webkitConnection ?? null;
}

export function isNativeAndroidRuntime(): boolean {
  const cap = getCapacitorRuntime();
  if (!cap) return false;
  if (typeof cap.isNativePlatform === 'function') {
    return cap.isNativePlatform();
  }
  return Boolean(
    cap.Plugins &&
      (cap.Plugins.Geolocation ||
        cap.Plugins.Camera ||
        cap.Plugins.Share ||
        cap.Plugins.Haptics ||
        cap.Plugins.Network),
  );
}

/**
 * Triggers subtle native haptic feedback via Capacitor Haptics plugin on Android,
 * falling back cleanly to `navigator.vibrate` on supported web browsers.
 */
export async function triggerHaptic(kind: HapticFeedbackKind = 'light'): Promise<void> {
  const capHaptics = getCapacitorRuntime()?.Plugins?.Haptics;
  if (capHaptics) {
    try {
      if ((kind === 'success' || kind === 'warning') && typeof capHaptics.notification === 'function') {
        await capHaptics.notification({ type: kind === 'success' ? 'SUCCESS' : 'WARNING' });
        return;
      }
      if (typeof capHaptics.impact === 'function') {
        await capHaptics.impact({
          style: kind === 'light' ? 'LIGHT' : 'MEDIUM',
        });
        return;
      }
      if (typeof capHaptics.vibrate === 'function') {
        await capHaptics.vibrate({ duration: kind === 'light' ? 15 : 30 });
        return;
      }
    } catch {
      // Fall through silently if native haptics plugin rejects
    }
  }

  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      if (kind === 'success') {
        navigator.vibrate([14, 35, 22]);
      } else if (kind === 'warning') {
        navigator.vibrate([25, 40, 25]);
      } else if (kind === 'medium') {
        navigator.vibrate(24);
      } else {
        navigator.vibrate(12);
      }
    } catch {
      // Ignore browser autoplay/vibration gesture restrictions
    }
  }
}

/**
 * Syncs the native Android Status Bar styling via `Capacitor.Plugins.StatusBar` when available.
 */
export async function syncNativeStatusBar(mode: 'dark' | 'light' | 'torch'): Promise<void> {
  const statusBar = getCapacitorRuntime()?.Plugins?.StatusBar;
  if (!statusBar) return;

  try {
    if (mode === 'dark') {
      await statusBar.setStyle?.({ style: 'DARK' });
      await statusBar.setBackgroundColor?.({ color: '#0F172A' });
    } else if (mode === 'torch') {
      await statusBar.setStyle?.({ style: 'LIGHT' });
      await statusBar.setBackgroundColor?.({ color: '#FFFFFF' });
    } else {
      await statusBar.setStyle?.({ style: 'LIGHT' });
      await statusBar.setBackgroundColor?.({ color: '#F8FAFC' });
    }
  } catch {
    // Safe no-op on non-Capacitor web environments
  }
}

function normalizeConnectionType(rawType: string | undefined, online: boolean): NetworkConnectionKind {
  if (!online) return 'none';
  const normalized = (rawType ?? '').trim().toLowerCase();
  if (normalized === 'wifi') return 'wifi';
  if (normalized === 'cellular' || normalized === '4g' || normalized === '3g' || normalized === '5g' || normalized === '2g') {
    return 'cellular';
  }
  if (normalized === 'ethernet') return 'ethernet';
  if (normalized === 'none') return 'none';
  return 'unknown';
}

function readBrowserNetworkSnapshot(): NetworkDiagnosticSnapshot {
  const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  const conn = getBrowserConnection();
  const connectionType = normalizeConnectionType(conn?.type, online);

  return {
    online,
    connectionType,
    effectiveType: typeof conn?.effectiveType === 'string' ? conn.effectiveType : null,
    downlinkMbps:
      typeof conn?.downlink === 'number' && Number.isFinite(conn.downlink) ? conn.downlink : null,
    rttMs: typeof conn?.rtt === 'number' && Number.isFinite(conn.rtt) ? conn.rtt : null,
    source: 'web',
  };
}

/**
 * Reads live connectivity & bandwidth metadata via `Capacitor.Plugins.Network` + `navigator.connection`.
 */
export async function getNetworkDiagnostic(): Promise<NetworkDiagnosticSnapshot> {
  const webSnap = readBrowserNetworkSnapshot();
  const capNetwork = getCapacitorRuntime()?.Plugins?.Network;

  if (capNetwork && typeof capNetwork.getStatus === 'function') {
    try {
      const status = await capNetwork.getStatus();
      const online = Boolean(status.connected);
      return {
        online,
        connectionType: normalizeConnectionType(status.connectionType, online),
        effectiveType: webSnap.effectiveType,
        downlinkMbps: webSnap.downlinkMbps,
        rttMs: webSnap.rttMs,
        source: 'capacitor',
      };
    } catch {
      return webSnap;
    }
  }

  return webSnap;
}

/**
 * Subscribes to live network status and bandwidth changes across Capacitor Network plugin
 * and Web `online`/`offline` + `navigator.connection` events.
 */
export function subscribeNetworkDiagnostics(
  onChange: (snapshot: NetworkDiagnosticSnapshot) => void,
): () => void {
  let active = true;
  let capHandle: CapacitorPluginListenerHandle | null = null;

  const emitLatest = async () => {
    const snap = await getNetworkDiagnostic();
    if (active) onChange(snap);
  };

  void emitLatest();

  const handleWindowChange = () => {
    void emitLatest();
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('online', handleWindowChange);
    window.addEventListener('offline', handleWindowChange);
  }

  const conn = getBrowserConnection();
  conn?.addEventListener?.('change', handleWindowChange);

  const capNetwork = getCapacitorRuntime()?.Plugins?.Network;
  if (capNetwork && typeof capNetwork.addListener === 'function') {
    Promise.resolve(
      capNetwork.addListener('networkStatusChange', (status) => {
        if (!active) return;
        const webSnap = readBrowserNetworkSnapshot();
        const online = Boolean(status.connected);
        onChange({
          online,
          connectionType: normalizeConnectionType(status.connectionType, online),
          effectiveType: webSnap.effectiveType,
          downlinkMbps: webSnap.downlinkMbps,
          rttMs: webSnap.rttMs,
          source: 'capacitor',
        });
      }),
    )
      .then((handle) => {
        if (!active) {
          void handle?.remove?.();
        } else {
          capHandle = handle ?? null;
        }
      })
      .catch(() => {
        // Ignore Capacitor listener errors in non-native environments
      });
  }

  return () => {
    active = false;
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', handleWindowChange);
      window.removeEventListener('offline', handleWindowChange);
    }
    conn?.removeEventListener?.('change', handleWindowChange);
    if (capHandle) {
      void capHandle.remove();
      capHandle = null;
    }
  };
}

/**
 * Screen Wake Lock helper (`navigator.wakeLock`) for keeping screen awake while typing Cisco IOS CLI
 * or inspecting dark server racks.
 */
export function isScreenWakeLockSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'wakeLock' in navigator &&
    typeof (navigator as unknown as { wakeLock?: { request?: unknown } }).wakeLock?.request ===
      'function'
  );
}

export async function requestScreenWakeLock(
  onReleased?: () => void,
): Promise<ScreenWakeLockSentinelLike | null> {
  if (!isScreenWakeLockSupported()) return null;
  const wakeLockApi = (
    navigator as unknown as {
      wakeLock: { request: (type: 'screen') => Promise<ScreenWakeLockSentinelLike> };
    }
  ).wakeLock;
  const sentinel = await wakeLockApi.request('screen');
  if (onReleased && typeof sentinel.addEventListener === 'function') {
    sentinel.addEventListener('release', onReleased);
  }
  return sentinel;
}

/**
 * Requests DeviceOrientation permission on platforms that require an explicit user gesture (e.g. iOS 13+).
 */
export async function requestCompassSensorPermission(): Promise<'granted' | 'denied' | 'unsupported'> {
  if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
    return 'unsupported';
  }
  const doe = window.DeviceOrientationEvent as unknown as {
    requestPermission?: () => Promise<'granted' | 'denied'>;
  };
  if (typeof doe.requestPermission === 'function') {
    try {
      const res = await doe.requestPermission();
      return res === 'granted' ? 'granted' : 'denied';
    } catch {
      return 'denied';
    }
  }
  return 'granted';
}

/**
 * Picks the best locally supported audio MIME type for MediaRecorder.
 */
export function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return 'audio/webm';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    } catch {
      // Try next candidate
    }
  }
  return '';
}

/**
 * Converts a recorded Blob (audio memo) into an offline Base64 Data URL for local SQLite/IndexedDB persistence.
 */
export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to encode recorded audio memo.'));
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.readAsDataURL(blob);
  });
}

/**
 * Captures high-accuracy GPS coordinates via Capacitor Geolocation plugin on Android,
 * falling back cleanly to browser `navigator.geolocation`.
 */
export async function captureGpsPosition(): Promise<CapturedGpsReading> {
  const capGeo = getCapacitorRuntime()?.Plugins?.Geolocation;

  if (capGeo && typeof capGeo.getCurrentPosition === 'function') {
    const pos = await capGeo.getCurrentPosition({
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 0,
    });
    return {
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
      altitudeMeters:
        typeof pos.coords.altitude === 'number' && Number.isFinite(pos.coords.altitude)
          ? Math.round(pos.coords.altitude * 10) / 10
          : null,
      accuracyMeters:
        typeof pos.coords.accuracy === 'number' && Number.isFinite(pos.coords.accuracy)
          ? Math.round(pos.coords.accuracy * 10) / 10
          : null,
      capturedAtEpochMs: pos.timestamp ?? Date.now(),
      source: 'capacitor',
    };
  }

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    throw new Error('GPS geolocation is unavailable in this browser. Enter coordinates manually below.');
  }

  return new Promise<CapturedGpsReading>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          altitudeMeters:
            typeof pos.coords.altitude === 'number' && Number.isFinite(pos.coords.altitude)
              ? Math.round(pos.coords.altitude * 10) / 10
              : null,
          accuracyMeters:
            typeof pos.coords.accuracy === 'number' && Number.isFinite(pos.coords.accuracy)
              ? Math.round(pos.coords.accuracy * 10) / 10
              : null,
          capturedAtEpochMs: pos.timestamp || Date.now(),
          source: 'web',
        });
      },
      (err) => {
        if (err.code === 1) {
          reject(new Error('Location permission denied. Enable GPS permission or enter coordinates manually.'));
        } else if (err.code === 3) {
          reject(new Error('GPS fix timed out. Move near a window/outdoors or enter coordinates manually.'));
        } else {
          reject(new Error('Unable to acquire GPS fix. Enter coordinates manually if indoors.'));
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      },
    );
  });
}

/**
 * Resizes and compresses any image Data URL via offscreen HTML5 Canvas
 * (max width 1280px, JPEG 0.78 quality) to keep local SQLite storage fast and lightweight.
 */
export function compressImageDataUrl(
  rawDataUrl: string,
  maxWidth = 1280,
  jpegQuality = 0.78,
): Promise<string> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || typeof Image === 'undefined') {
      resolve(rawDataUrl);
      return;
    }

    const img = new Image();
    img.onload = () => {
      let width = img.naturalWidth || img.width;
      let height = img.naturalHeight || img.height;
      if (width > maxWidth) {
        const ratio = maxWidth / width;
        width = maxWidth;
        height = Math.max(1, Math.round(height * ratio));
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      try {
        resolve(canvas.toDataURL('image/jpeg', jpegQuality));
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

export function readAndCompressImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected image file.'));
    reader.onload = async () => {
      const rawUrl = String(reader.result ?? '');
      if (!rawUrl) {
        reject(new Error('Selected image file was empty.'));
        return;
      }
      const compressed = await compressImageDataUrl(rawUrl, 1280, 0.78);
      resolve(compressed);
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Uses native Android Capacitor Camera plugin when available.
 * Returns `null` on desktop/web browsers so callers can open the native `<input type="file" capture="environment">` fallback.
 */
export async function captureNativeCameraPhoto(): Promise<CapturedPhotoResult | null> {
  const capCamera = getCapacitorRuntime()?.Plugins?.Camera;
  if (!capCamera || typeof capCamera.getPhoto !== 'function') {
    return null;
  }

  const photo = await capCamera.getPhoto({
    quality: 85,
    allowEditing: false,
    resultType: 'dataUrl',
    source: 'CAMERA',
    correctOrientation: true,
  });

  const rawDataUrl =
    photo.dataUrl ||
    (photo.base64String
      ? `data:image/${photo.format || 'jpeg'};base64,${photo.base64String}`
      : null);

  if (!rawDataUrl) {
    throw new Error('Camera returned no image data.');
  }

  const compressed = await compressImageDataUrl(rawDataUrl, 1280, 0.78);
  return { dataUrl: compressed, source: 'capacitor' };
}

/**
 * Exports or shares a generated text file (.md, .txt, .json).
 * On Android Capacitor APK: writes to CACHE via Filesystem and launches the native Share sheet
 * (Telegram, WhatsApp, Bluetooth, Drive). On web browsers: triggers a standard Blob download.
 */
export async function exportOrShareTextFile(options: {
  filename: string;
  content: string;
  mimeType: string;
  title?: string;
  dialogTitle?: string;
}): Promise<ExportFileResult> {
  const plugins = getCapacitorRuntime()?.Plugins;
  const fs = plugins?.Filesystem;
  const share = plugins?.Share;

  if (fs && typeof fs.writeFile === 'function' && share && typeof share.share === 'function') {
    try {
      const writeRes = await fs.writeFile({
        path: options.filename,
        data: options.content,
        directory: 'CACHE',
        encoding: 'utf8',
      });
      await share.share({
        title: options.title ?? options.filename,
        text: `NetDesign Companion export: ${options.filename}`,
        url: writeRes.uri,
        files: [writeRes.uri],
        dialogTitle: options.dialogTitle ?? 'Share Network Design File',
      });
      return { method: 'native-share', filename: options.filename };
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (msg.includes('cancel')) {
        return { method: 'native-share', filename: options.filename };
      }
    }
  }

  const blob = new Blob([options.content], { type: options.mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = options.filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);

  return { method: 'browser-download', filename: options.filename };
}
