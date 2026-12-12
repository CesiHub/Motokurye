import type { Lang } from './types';
import { t } from './translations';

const memoryFallback = new Map<string, unknown>();

export interface SaveEnvelope<T> {
  v: number;
  savedAt: string;
  checksum: string;
  data: T;
}

export interface DiagnosticErrorEntry {
  at: string;
  source: string;
  message: string;
}

const errorLog: DiagnosticErrorEntry[] = [];
const MAX_ERRORS = 20;

export function recordDiagnosticError(source: string, message: string): void {
  errorLog.unshift({
    at: new Date().toISOString(),
    source,
    message: String(message).slice(0, 260),
  });
  if (errorLog.length > MAX_ERRORS) {
    errorLog.length = MAX_ERRORS;
  }
}

export function getDiagnosticErrors(): readonly DiagnosticErrorEntry[] {
  return errorLog;
}

/**
 * Fast deterministic FNV-1a 32-bit checksum for save corruption detection.
 */
export function computeChecksum(payload: unknown): string {
  const str = JSON.stringify(payload) ?? '';
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function wrapSaveEnvelope<T>(data: T): SaveEnvelope<T> {
  return {
    v: 1,
    savedAt: new Date().toISOString(),
    checksum: computeChecksum(data),
    data,
  };
}

export function unwrapSaveEnvelope<T>(raw: unknown): { ok: boolean; data: T | null; legacy: boolean } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, data: null, legacy: false };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.v === 1 && typeof obj.checksum === 'string' && obj.data && typeof obj.data === 'object') {
    const expected = computeChecksum(obj.data);
    if (expected !== obj.checksum) {
      return { ok: false, data: null, legacy: false };
    }
    return { ok: true, data: obj.data as T, legacy: false };
  }
  // Support legacy unwrapped saves seamlessly
  if ('finance' in obj || 'activeBike' in obj || 'career' in obj) {
    return { ok: true, data: obj as unknown as T, legacy: true };
  }
  return { ok: false, data: null, legacy: false };
}

export async function storageGet<T>(key: string, defaultValue: T): Promise<T> {
  const api = window.pillowfort?.storage;
  if (api) {
    try {
      const val = await Promise.race([
        api.get<T>(key, defaultValue),
        new Promise<T>((resolve) => setTimeout(() => resolve(defaultValue), 800)),
      ]);
      return val ?? defaultValue;
    } catch {
      return defaultValue;
    }
  }
  try {
    const raw = window.localStorage.getItem(`motokurye_${key}`);
    if (raw) return JSON.parse(raw) as T;
  } catch {
    if (memoryFallback.has(key)) return memoryFallback.get(key) as T;
  }
  return defaultValue;
}

export async function storageSet<T>(key: string, value: T): Promise<void> {
  const api = window.pillowfort?.storage;
  if (api) {
    try {
      await api.set(key, value);
      return;
    } catch {
      // fall through to memory
    }
  }
  try {
    window.localStorage.setItem(`motokurye_${key}`, JSON.stringify(value));
  } catch {
    memoryFallback.set(key, value);
  }
}

export function registerAutoSave(getter: () => Record<string, unknown>, intervalMs = 12000): () => void {
  const api = window.pillowfort?.storage;
  if (api?.onAutoSave) {
    return api.onAutoSave(() => getter(), { intervalMs });
  }
  const timer = window.setInterval(() => {
    const data = getter();
    for (const [k, v] of Object.entries(data)) {
      void storageSet(k, v);
    }
  }, intervalMs);
  return () => window.clearInterval(timer);
}

export function setTouchGamepad(active: boolean, lang: Lang = 'tr'): void {
  if (!active) {
    window.pillowfort?.gamepad?.setControls(null);
    return;
  }
  const dict = t(lang);
  window.pillowfort?.gamepad?.setControls({
    dpad: 'wasd',
    a: { label: dict.touchBrake, key: 'Space' },
    b: { label: dict.touchInteract, key: 'E' },
    x: { label: dict.touchPhone, key: 'P' },
    y: { label: dict.touchCam, key: 'C' },
  });
}

/**
 * Exports a sanitized JSON diagnostic report (no PII) via browser download or clipboard fallback.
 */
export function exportDiagnosticReport(report: Record<string, unknown>): boolean {
  try {
    const json = JSON.stringify(report, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `motokurye_diagnostic_${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    try {
      void navigator.clipboard?.writeText(JSON.stringify(report, null, 2));
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * Coalesces non-critical autosaves so driving frames never stall on storage I/O.
 */
export function createAutosaveQueue(saveFn: () => Promise<void>, debounceMs = 2500) {
  let timer: number | null = null;
  let dirty = false;

  return {
    markDirty() {
      dirty = true;
      if (timer !== null) return;
      timer = window.setTimeout(async () => {
        timer = null;
        if (!dirty) return;
        dirty = false;
        try {
          await saveFn();
        } catch (err) {
          recordDiagnosticError('autosave', String(err));
        }
      }, debounceMs);
    },
    async flush() {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
      if (!dirty) return;
      dirty = false;
      try {
        await saveFn();
      } catch (err) {
        recordDiagnosticError('autosave-flush', String(err));
      }
    },
  };
}
