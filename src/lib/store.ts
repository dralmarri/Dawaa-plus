import { Preferences } from '@capacitor/preferences';
import { Medication, BloodPressureReading, Appointment, LabTest, DoseRecord, AppSettings, BloodSugarReading } from '@/types';
import { cloudStore } from '@/lib/cloudStore';

const KEYS = {
  medications: 'dawaa_medications',
  readings: 'dawaa_readings',
  appointments: 'dawaa_appointments',
  labTests: 'dawaa_labTests',
  doseRecords: 'dawaa_doseRecords',
  settings: 'dawaa_settings',
  bloodSugar: 'dawaa_bloodSugar',
};

// AuthPage UI is in Arabic, so default the app language to Arabic
// to match the main interface (especially after "continue as guest").
const detectDefaultLanguage = (): 'ar' | 'en' => 'ar';

const defaultSettings: AppSettings = {
  language: detectDefaultLanguage(),
  userName: '',
  notifications: true,
  voiceNotifications: false,
  reminderBefore: '5',
  escalationOnMissed: false,
  bpReminders: false,
  bpCustomTimes: ['10:00', '21:00'],
  bloodSugarReminders: false,
  bloodSugarCustomTimes: ['08:00', '21:00'],
};

// ── Sync cache (in-memory) ─────────────────────────────────────────
const cache: Record<string, unknown> = {};
// Bumped on every local write, so a slower read started earlier can tell that
// it would overwrite newer data (e.g. a dose logged from a notification button
// while the app was still loading on a cold launch).
const writeVersion: Record<string, number> = {};

async function loadAll() {
  // Read every key in parallel. On native each Preferences.get is a bridge
  // round-trip, so reading them sequentially made the first launch wait on
  // 7 back-to-back calls before the app could render.
  await Promise.all(
    Object.values(KEYS).map(async (key) => {
      const versionAtStart = writeVersion[key] ?? 0;
      const { value } = await Preferences.get({ key });
      // Written locally while we were reading: the cache is already newer.
      if ((writeVersion[key] ?? 0) !== versionAtStart) return;
      if (value) {
        try { cache[key] = JSON.parse(value); } catch { cache[key] = null; }
      }
    })
  );
}

function getCache<T>(key: string, fallback: T): T {
  return (cache[key] as T) ?? fallback;
}

async function setCache<T>(key: string, value: T) {
  writeVersion[key] = (writeVersion[key] ?? 0) + 1;
  cache[key] = value;
  await Preferences.set({ key, value: JSON.stringify(value) });
}

export async function initStore() {
  await loadAll();
}

/** Returns true if there is any guest data stored locally. */
export function hasLocalData(): boolean {
  const meds = getCache<unknown[]>(KEYS.medications, []);
  const readings = getCache<unknown[]>(KEYS.readings, []);
  const appts = getCache<unknown[]>(KEYS.appointments, []);
  const labs = getCache<unknown[]>(KEYS.labTests, []);
  const doses = getCache<unknown[]>(KEYS.doseRecords, []);
  return (meds.length + readings.length + appts.length + labs.length + doses.length) > 0;
}

/** Save a recoverable backup of all local data before any destructive action. */
export async function backupLocalData(): Promise<void> {
  for (const key of Object.values(KEYS)) {
    const value = cache[key];
    if (value !== undefined && value !== null) {
      await Preferences.set({ key: `${key}__backup`, value: JSON.stringify(value) });
    }
  }
  await Preferences.set({ key: 'dawaa_backup_at', value: new Date().toISOString() });
}

/** Restore the most recent local backup (if any). Returns true if data was restored. */
export async function restoreLocalBackup(): Promise<boolean> {
  let restored = false;
  for (const key of Object.values(KEYS)) {
    const { value } = await Preferences.get({ key: `${key}__backup` });
    if (value) {
      try {
        cache[key] = JSON.parse(value);
        await Preferences.set({ key, value });
        restored = true;
      } catch { /* skip corrupt backup */ }
    }
  }
  return restored;
}

/**
 * Wipe all local cached data (used when user declines to import guest data).
 * Always takes a recoverable backup first so data is never lost permanently.
 */
export async function clearLocalData() {
  await backupLocalData();
  for (const key of Object.values(KEYS)) {
    cache[key] = undefined;
    await Preferences.remove({ key });
  }
}

// ── Cloud sync helper ──────────────────────────────────────────────
let currentUid: string | null = null;

export function setStoreUid(uid: string | null) {
  currentUid = uid;
}

export function getStoreUid() {
  return currentUid;
}

// ── Store API ──────────────────────────────────────────────────────
export const store = {
  getMedications: (): Medication[] =>
    getCache(KEYS.medications, []),

  saveMedication: async (med: Medication) => {
    const all = store.getMedications();
    const idx = all.findIndex(m => m.id === med.id);
    if (idx >= 0) all[idx] = med; else all.push(med);
    await setCache(KEYS.medications, all);
    if (currentUid) await cloudStore.saveMedication(currentUid, med);
  },

  deleteMedication: async (id: string) => {
    await setCache(KEYS.medications, store.getMedications().filter(m => m.id !== id));
    if (currentUid) await cloudStore.deleteMedication(currentUid, id);
  },

  getReadings: (): BloodPressureReading[] =>
    getCache(KEYS.readings, []),

  saveReading: async (r: BloodPressureReading) => {
    const all = store.getReadings().filter(x => x.id !== r.id);
    all.unshift(r);
    await setCache(KEYS.readings, all);
    if (currentUid) await cloudStore.saveReading(currentUid, r);
  },

  deleteReading: async (id: string) => {
    await setCache(KEYS.readings, store.getReadings().filter(r => r.id !== id));
    if (currentUid) await cloudStore.deleteReading(currentUid, id);
  },

  getAppointments: (): Appointment[] =>
    getCache(KEYS.appointments, []),

  saveAppointment: async (a: Appointment) => {
    const all = store.getAppointments();
    const idx = all.findIndex(x => x.id === a.id);
    if (idx >= 0) all[idx] = a; else all.push(a);
    await setCache(KEYS.appointments, all);
    if (currentUid) await cloudStore.saveAppointment(currentUid, a);
  },

  deleteAppointment: async (id: string) => {
    await setCache(KEYS.appointments, store.getAppointments().filter(a => a.id !== id));
    if (currentUid) await cloudStore.deleteAppointment(currentUid, id);
  },

  getLabTests: (): LabTest[] =>
    getCache(KEYS.labTests, []),

  saveLabTest: async (t: LabTest) => {
    const all = store.getLabTests().filter(x => x.id !== t.id);
    all.unshift(t);
    await setCache(KEYS.labTests, all);
    if (currentUid) await cloudStore.saveLabTest(currentUid, t);
  },

  deleteLabTest: async (id: string) => {
    await setCache(KEYS.labTests, store.getLabTests().filter(t => t.id !== id));
    if (currentUid) await cloudStore.deleteLabTest(currentUid, id);
  },

  getDoseRecords: (): DoseRecord[] =>
    getCache(KEYS.doseRecords, []),

  saveDoseRecord: async (d: DoseRecord) => {
    activeSyncDoseWrites.forEach(set => set.add(d.id));
    const all = store.getDoseRecords();
    const idx = all.findIndex(x => x.id === d.id);
    if (idx >= 0) all[idx] = d; else all.push(d);
    await setCache(KEYS.doseRecords, all);
    if (currentUid) await cloudStore.saveDoseRecord(currentUid, d);
  },

  /** Bulk replace all dose records (used for deduplication cleanup) */
  _setDoseRecords: async (records: DoseRecord[]) => {
    await setCache(KEYS.doseRecords, records);
  },

  /** Delete all dose records for a specific medication on a specific date */
  deleteDosesForMedDate: async (medicationId: string, date: string) => {
    const all = store.getDoseRecords();
    const cleaned = all.filter(d => !(d.medicationId === medicationId && d.date === date));
    await setCache(KEYS.doseRecords, cleaned);
    if (currentUid) await cloudStore.deleteDoseRecordsForMedDate(currentUid, medicationId, date);
  },

  /** Clear all dose records (reset counters) */
  clearDoseRecords: async () => {
    await setCache(KEYS.doseRecords, []);
    if (currentUid) await cloudStore.deleteAllDoseRecords(currentUid);
  },

  getSettings: (): AppSettings =>
    getCache(KEYS.settings, defaultSettings),

  saveSettings: async (s: AppSettings) => {
    await setCache(KEYS.settings, s);
    if (currentUid) await cloudStore.saveSettings(currentUid, s);
  },

  // Blood sugar readings (local only)
  getBloodSugarReadings: (): BloodSugarReading[] =>
    getCache(KEYS.bloodSugar, []),

  saveBloodSugarReading: async (r: BloodSugarReading) => {
    const all = store.getBloodSugarReadings().filter(x => x.id !== r.id);
    all.unshift(r);
    await setCache(KEYS.bloodSugar, all);
  },

  deleteBloodSugarReading: async (id: string) => {
    await setCache(KEYS.bloodSugar, store.getBloodSugarReadings().filter(r => r.id !== id));
  },
};

// ── Load cloud data into local cache ──────────────────────────────
// Dose records saved locally while a cloud sync is in flight, by sync.
const activeSyncDoseWrites = new Set<Set<string>>();

/**
 * Merge freshly fetched cloud dose records with the local list. Records saved
 * locally after the fetch started (ids in `writtenDuringSync`) are newer than
 * the cloud copy, so they win; everything else comes from the cloud.
 */
export function mergeDoseRecords(cloud: DoseRecord[], local: DoseRecord[], writtenDuringSync: Set<string>): DoseRecord[] {
  if (writtenDuringSync.size === 0) return cloud;
  const fresh = local.filter(r => writtenDuringSync.has(r.id));
  const freshIds = new Set(fresh.map(r => r.id));
  return [...cloud.filter(r => !freshIds.has(r.id)), ...fresh];
}

export async function syncFromCloud(uid: string) {
  const doseWrites = new Set<string>();
  activeSyncDoseWrites.add(doseWrites);
  try {
    const [medications, readings, appointments, labTests, doseRecords, settings] = await Promise.all([
      cloudStore.getMedications(uid),
      cloudStore.getReadings(uid),
      cloudStore.getAppointments(uid),
      cloudStore.getLabTests(uid),
      cloudStore.getDoseRecords(uid),
      cloudStore.getSettings(uid),
    ]);

    if (medications.length) await setCache(KEYS.medications, medications);
    if (readings.length) await setCache(KEYS.readings, readings.sort((a, b) => b.date.localeCompare(a.date)));
    if (appointments.length) await setCache(KEYS.appointments, appointments);
    if (labTests.length) await setCache(KEYS.labTests, labTests.sort((a, b) => b.date.localeCompare(a.date)));
    if (doseRecords.length) {
      // Keep doses logged while the fetch was running (e.g. "Taken" pressed on
      // a notification that launched the app), instead of reverting them.
      await setCache(KEYS.doseRecords, mergeDoseRecords(doseRecords, store.getDoseRecords(), doseWrites));
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('doses-updated'));
    }
    if (settings) {
      // Preserve the language the user had selected before sign-in/up
      // so the UI doesn't unexpectedly switch after login.
      const localSettings = getCache<AppSettings>(KEYS.settings, defaultSettings);
      const merged: AppSettings = { ...settings, language: localSettings.language };
      await setCache(KEYS.settings, merged);
      if (settings.language !== localSettings.language) {
        await cloudStore.saveSettings(uid, merged);
      }
    }
  } catch (err) {
    console.error("Cloud sync error:", err);
  } finally {
    activeSyncDoseWrites.delete(doseWrites);
  }
}

// ── Migrate local data to cloud ──────────────────────────────────
export async function getMigratedFlag(uid: string): Promise<string | null> {
  const key = `dawaa_migrated_${uid}`;
  const { value } = await Preferences.get({ key });
  if (value) return value;
  // Backward compat: fall back to localStorage, then migrate it forward
  try {
    const legacy = localStorage.getItem(key);
    if (legacy) {
      await Preferences.set({ key, value: legacy });
      return legacy;
    }
  } catch { /* localStorage unavailable */ }
  return null;
}

export async function setMigratedFlag(uid: string, value: string): Promise<void> {
  const key = `dawaa_migrated_${uid}`;
  await Preferences.set({ key, value });
  try { localStorage.setItem(key, value); } catch { /* localStorage unavailable */ }
}

export async function migrateLocalToCloud(uid: string): Promise<number> {
  if (await getMigratedFlag(uid)) return 0;



  let count = 0;
  try {
    const meds = store.getMedications();
    const readings = store.getReadings();
    const appointments = store.getAppointments();
    const labTests = store.getLabTests();
    const doseRecords = store.getDoseRecords();

    for (const m of meds) { await cloudStore.saveMedication(uid, m); count++; }
    for (const r of readings) { await cloudStore.saveReading(uid, r); count++; }
    for (const a of appointments) { await cloudStore.saveAppointment(uid, a); count++; }
    for (const t of labTests) { await cloudStore.saveLabTest(uid, t); count++; }
    for (const d of doseRecords) { await cloudStore.saveDoseRecord(uid, d); count++; }

    const settings = store.getSettings();
    if (settings.userName) {
      await cloudStore.saveSettings(uid, settings);
      count++;
    }

    await setMigratedFlag(uid, "true");
  } catch (err) {
    console.error("Migration error:", err);
  }
  return count;
}
