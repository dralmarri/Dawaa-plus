import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { LocalNotificationSchema } from '@capacitor/local-notifications';
import type { DoseRecord, Medication } from '@/types';

// ── Native plugin fakes ─────────────────────────────────────────────────
// Every bridge call takes a little while, as on a phone, so overlapping
// re-plans interleave the way they do on a device.
const tick = () => new Promise((r) => setTimeout(r, 2));

const prefs = new Map<string, string>();
let prefsDelay = 0;
vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    // The value is read when the call is made; the answer arrives later.
    get: async ({ key }: { key: string }) => {
      const value = prefs.get(key) ?? null;
      if (prefsDelay) await new Promise((r) => setTimeout(r, prefsDelay));
      return { value };
    },
    set: async ({ key, value }: { key: string; value: string }) => { prefs.set(key, value); },
    remove: async ({ key }: { key: string }) => { prefs.delete(key); },
  },
}));

const pending = new Map<number, LocalNotificationSchema>();
let delivered: LocalNotificationSchema[] = [];
const bridgeLog: string[] = [];
vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    getPending: async () => { bridgeLog.push('getPending'); await tick(); return { notifications: [...pending.values()] }; },
    cancel: async ({ notifications }: { notifications: { id: number }[] }) => {
      await tick();
      notifications.forEach((n) => pending.delete(n.id));
    },
    schedule: async ({ notifications }: { notifications: LocalNotificationSchema[] }) => {
      await tick();
      bridgeLog.push('schedule');
      notifications.forEach((n) => pending.set(n.id, n));
    },
    checkPermissions: async () => { await tick(); return { display: 'granted' }; },
    requestPermissions: async () => ({ display: 'granted' }),
    registerActionTypes: async () => {},
    createChannel: async () => {},
    addListener: async () => ({ remove: () => {} }),
    getDeliveredNotifications: async () => ({ notifications: delivered }),
    removeDeliveredNotifications: async ({ notifications }: { notifications: { id: number }[] }) => {
      const ids = new Set(notifications.map((n) => n.id));
      delivered = delivered.filter((n) => !ids.has(n.id));
    },
  },
}));

let cloudDoses: DoseRecord[] = [];
let cloudDelay = 0;
vi.mock('@/lib/cloudStore', () => ({
  cloudStore: new Proxy({}, {
    get: (_t, prop: string) => {
      if (prop === 'getDoseRecords') {
        return async () => {
          const snapshot = cloudDoses.map((d) => ({ ...d }));
          await new Promise((r) => setTimeout(r, cloudDelay));
          return snapshot;
        };
      }
      if (prop === 'getSettings') return async () => null;
      if (prop.startsWith('get')) return async () => [];
      return async () => {};
    },
  }),
}));

vi.mock('sonner', () => {
  const toast = Object.assign(() => {}, { success: () => {}, warning: () => {} });
  return { toast };
});

import { store, initStore, syncFromCloud, setStoreUid, mergeDoseRecords } from './store';
import { applyDoseChoice } from './notificationActions';
import { scheduleMedicationNotifications } from './notifications';

const med = (id: string, name: string): Medication => ({
  id, name, form: 'Pills', dosage: 1, frequency: 'Once daily', times: ['08:00'],
  isChronic: true, mealRelation: 'No preference', notes: '', stock: 30, initialStock: 30,
  createdAt: '2026-12-01T00:00:00.000Z',
});
const MEDS = [med('a', 'Aspirin'), med('b', 'Metformin'), med('c', 'Lipitor')];

const groupNotification = (): LocalNotificationSchema => ({
  id: 4242, title: '💊 حان وقت أدويتك (3)', body: '',
  extra: { kind: 'dose', route: '/', doses: MEDS.map((m) => ({ m: m.id, t: '08:00' })) },
});

const todayRecords = () => store.getDoseRecords().filter((r) => r.date === '2026-12-17');
// Follow-ups for today's 08:00 dose (once it is logged, tomorrow's is armed instead).
const followUps = () => [...pending.values()]
  .filter((n) => n.title.includes('لم تسجّل') && (n.extra as { date?: string })?.date === '2026-12-17');

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-17T08:05:00'));
  prefs.clear();
  pending.clear();
  delivered = [];
  cloudDoses = [];
  cloudDelay = 0;
  prefsDelay = 0;
  localStorage.clear();
  prefs.set('dawaa_medications', JSON.stringify(MEDS));
  prefs.set('dawaa_settings', JSON.stringify({ language: 'ar', notifications: true, reminderBefore: '0' }));
  prefs.set('dawaa_doseRecords', JSON.stringify([]));
  setStoreUid(null);
  await initStore();
  await scheduleMedicationNotifications();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('group "Taken" on a dose reminder', () => {
  it('logs every medication of the dose and leaves no follow-up for any of them', async () => {
    expect(followUps()).toHaveLength(1); // armed for 08:30 before anything is logged

    await applyDoseChoice(groupNotification(), 'taken');
    // Let any re-plan still in flight finish.
    await scheduleMedicationNotifications();

    const recs = todayRecords();
    expect(recs).toHaveLength(3);
    expect(recs.every((r) => r.status === 'taken')).toBe(true);
    expect(followUps()).toHaveLength(0);
    expect(store.getMedications().map((m) => m.stock)).toEqual([29, 29, 29]);
  });

  it('clears reminders for that dose already showing on screen', async () => {
    delivered = [
      { id: 4242, title: 'group', body: '', extra: groupNotification().extra },
      { id: 77, title: 'earlier reminder', body: '', extra: groupNotification().extra },
      { id: 88, title: 'other dose', body: '', extra: { kind: 'dose', doses: [{ m: 'a', t: '20:00' }] } },
    ];
    await applyDoseChoice(groupNotification(), 'taken');
    expect(delivered.map((n) => n.id)).toEqual([88]);
  });
});

describe('re-planning reminders', () => {
  it('never runs two re-plans at the same time', async () => {
    bridgeLog.length = 0;
    const runs = await Promise.all([
      scheduleMedicationNotifications(),
      scheduleMedicationNotifications(),
      scheduleMedicationNotifications(),
    ]);
    expect(runs.every((n) => typeof n === 'number')).toBe(true);
    // Each run finishes (schedule) before the next one reads (getPending).
    expect(bridgeLog.join(',')).toBe('getPending,schedule,getPending,schedule');
    // A follow-up is still armed (nothing was logged) and only once.
    expect(followUps()).toHaveLength(1);
  });
});

describe('loading data while a dose is logged', () => {
  it('a cloud sync that started earlier does not undo a dose logged meanwhile', async () => {
    const stale: DoseRecord = { id: 'r1', medicationId: 'a', medicationName: 'Aspirin', scheduledTime: '08:00', status: 'pending', date: '2026-12-17' };
    cloudDoses = [stale];
    prefs.set('dawaa_doseRecords', JSON.stringify([stale]));
    await initStore();
    setStoreUid('user-1');
    cloudDelay = 30;

    const sync = syncFromCloud('user-1');
    await applyDoseChoice(groupNotification(), 'taken');
    await sync;

    const recs = todayRecords().filter((r) => r.medicationId === 'a');
    expect(recs.some((r) => r.status === 'taken')).toBe(true);
    expect(recs.some((r) => r.id === 'r1' && r.status === 'pending')).toBe(false);
    setStoreUid(null);
  });

  it('reading saved data on launch does not overwrite a dose logged meanwhile', async () => {
    prefsDelay = 20;
    const loading = initStore();
    await store.saveDoseRecord({ id: 'x', medicationId: 'a', medicationName: 'Aspirin', scheduledTime: '08:00', status: 'taken', date: '2026-12-17' });
    await loading;
    expect(store.getDoseRecords().find((r) => r.id === 'x')?.status).toBe('taken');
  });

  it('mergeDoseRecords keeps local records written during the sync', () => {
    const cloud: DoseRecord[] = [
      { id: '1', medicationId: 'a', medicationName: 'A', scheduledTime: '08:00', status: 'pending', date: 'd' },
      { id: '2', medicationId: 'b', medicationName: 'B', scheduledTime: '08:00', status: 'taken', date: 'd' },
    ];
    const local: DoseRecord[] = [{ ...cloud[0], status: 'taken' }, { ...cloud[1], status: 'pending' }];
    const merged = mergeDoseRecords(cloud, local, new Set(['1']));
    expect(merged.find((r) => r.id === '1')?.status).toBe('taken');
    expect(merged.find((r) => r.id === '2')?.status).toBe('taken');
    expect(mergeDoseRecords(cloud, local, new Set())).toBe(cloud);
  });
});
