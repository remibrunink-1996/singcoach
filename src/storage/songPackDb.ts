import type { CalibrationSettings, MixerSettings, StoredSongPack } from '../types/singcoach';

const DB_NAME = 'singcoach-local-db';
const DB_VERSION = 1;
const STORE_NAME = 'songpacks';
const PACK_KEY = 'custom-pack';

const CALIBRATION_KEY = 'singcoach-calibration-v1';
const MIXER_KEY = 'singcoach-mixer-v1';
const MODE_KEY = 'singcoach-active-mode-v1';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Kon IndexedDB niet openen'));
  });
}

export async function loadStoredSongPack(): Promise<StoredSongPack | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(PACK_KEY);
      req.onsuccess = () => resolve((req.result as StoredSongPack | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function saveStoredSongPack(pack: StoredSongPack): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put({ ...pack, id: PACK_KEY, updatedAt: Date.now() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearStoredSongPack(): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(PACK_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export const DEFAULT_CALIBRATION: CalibrationSettings = {
  rmsThreshold: 0.014,
  smoothingFrames: 3,
  tolerancePreset: 'normal',
  octaveTolerance: true,
  latencyMs: 0,
  selectedMicDeviceId: '',
};

export const DEFAULT_MIXER: MixerSettings = {
  primaryMode: 'instrumental',
  backingVolume: 0.85,
  vocalVolume: 0.45,
  guideMelodyEnabled: true,
  guideMelodyVolume: 0.55,
  chordsEnabled: true,
  metronomeEnabled: false,
  playbackRate: 1,
};

export function loadCalibrationSettings(): CalibrationSettings {
  try {
    const raw = localStorage.getItem(CALIBRATION_KEY);
    if (!raw) return DEFAULT_CALIBRATION;
    return { ...DEFAULT_CALIBRATION, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_CALIBRATION;
  }
}

export function saveCalibrationSettings(settings: CalibrationSettings): void {
  try {
    localStorage.setItem(CALIBRATION_KEY, JSON.stringify(settings));
  } catch {
    // ignore quota issues
  }
}

export function loadMixerSettings(): MixerSettings {
  try {
    const raw = localStorage.getItem(MIXER_KEY);
    if (!raw) return DEFAULT_MIXER;
    return { ...DEFAULT_MIXER, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_MIXER;
  }
}

export function saveMixerSettings(settings: MixerSettings): void {
  try {
    localStorage.setItem(MIXER_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export function loadActiveSourceMode(): 'demo' | 'custom' {
  try {
    const raw = localStorage.getItem(MODE_KEY);
    return raw === 'custom' ? 'custom' : 'demo';
  } catch {
    return 'demo';
  }
}

export function saveActiveSourceMode(mode: 'demo' | 'custom'): void {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    // ignore
  }
}
