// Store screenshots for Dawaa+ (Huawei AppGallery and other Android stores).
// Seeds sample data in guest mode, opens each screen of a local preview build
// and saves 1080×1920 PNGs (9:16 portrait).
//
//   npm run build && npx vite preview --port 4173 &
//   SHOT_LANG=ar OUT_DIR=out/ar node scripts/shoot-store.mjs
import { chromium } from '@playwright/test';
import fs from 'fs';
import path from 'path';

const URL = process.env.PREVIEW_URL || 'http://localhost:4173';
const LANG = process.env.SHOT_LANG === 'en' ? 'en' : 'ar';
const OUT = process.env.OUT_DIR || `store-screenshots/${LANG}`;
const ar = LANG === 'ar';

const now = new Date();
const ymd = (d) => d.toISOString().slice(0, 10);
const day = (n) => { const d = new Date(now); d.setDate(d.getDate() + n); return ymd(d); };
const created = (n) => new Date(Date.now() - n * 86400000).toISOString();
const hour = now.getHours();

const meds = [
  { id: 'm1', name: 'Amlodipine', dosage: 1, concentration: '5 mg', form: 'Pills', frequency: 'Twice daily',
    times: ['08:00', '20:00'], stock: 28, initialStock: 60, notes: ar ? 'لضغط الدم' : 'For blood pressure',
    startDate: day(-30), isChronic: true, mealRelation: 'No preference', createdAt: created(30) },
  { id: 'm2', name: 'Metformin', dosage: 1, concentration: '500 mg', form: 'Pills', frequency: 'Three times daily',
    times: ['08:00', '14:00', '20:00'], stock: 45, initialStock: 90, notes: ar ? 'بعد الأكل' : 'After food',
    startDate: day(-20), isChronic: true, mealRelation: 'After meal', createdAt: created(20) },
  { id: 'm3', name: 'Atorvastatin', dosage: 1, concentration: '20 mg', form: 'Pills', frequency: 'Once daily',
    times: ['22:00'], stock: 6, initialStock: 30, notes: ar ? 'قبل النوم' : 'At bedtime',
    startDate: day(-15), isChronic: true, mealRelation: 'No preference', createdAt: created(15) },
  { id: 'm4', name: 'Vitamin D3', dosage: 1, concentration: '50000 IU', form: 'Capsules', frequency: 'Once daily',
    times: ['09:00'], stock: 8, initialStock: 12, notes: '', startDate: day(-10), isChronic: false,
    durationDays: 30, mealRelation: 'With meal', createdAt: created(10) },
  { id: 'm5', name: 'Fucidin', dosage: 1, concentration: '2 %', form: 'Ointment', frequency: 'Twice daily',
    times: ['09:00', '21:00'], stock: 1, initialStock: 1, notes: '', applicationSite: 'Skin',
    startDate: day(-3), isChronic: false, durationDays: 7, mealRelation: 'No preference', createdAt: created(3) },
];

const bp = [0, 1, 2, 3, 4, 5, 6].map((n, i) => ({
  id: `b${i}`, systolic: [128, 135, 122, 130, 125, 132, 127][i], diastolic: [82, 86, 80, 84, 79, 85, 81][i],
  heartRate: [72, 78, 70, 74, 71, 76, 73][i], period: 'Morning', date: day(-n), time: '08:15', notes: '',
}));

const labs = [
  { id: 'l1', name: 'CBC', notes: '', date: day(-7) },
  { id: 'l2', name: 'Lipid Panel', notes: '', date: day(-14) },
  { id: 'l3', name: 'Diabetes Panel', notes: '', date: day(-21) },
];
const labResults = {
  l1: [
    { testName: 'WBC', value: 6.5, unit: '×10³/µL', normalRange: { min: 4, max: 11 }, status: 'normal', category: 'CBC' },
    { testName: 'Hemoglobin', value: 13.2, unit: 'g/dL', normalRange: { min: 12, max: 17.5 }, status: 'normal', category: 'CBC' },
  ],
  l2: [
    { testName: 'LDL', value: 115, unit: 'mg/dL', normalRange: { min: 0, max: 100 }, status: 'high', category: 'Lipids' },
    { testName: 'HDL', value: 55, unit: 'mg/dL', normalRange: { min: 40, max: 60 }, status: 'normal', category: 'Lipids' },
  ],
  l3: [
    { testName: 'HbA1c', value: 6.8, unit: '%', normalRange: { min: 4, max: 5.6 }, status: 'high', category: 'Diabetes' },
  ],
};

const appts = [
  { id: 'a1', doctorName: ar ? 'د. أحمد الكندري' : 'Dr. Ahmad Al-Kandari', specialty: 'Cardiologist', date: day(3),
    time: '10:00', location: ar ? 'مستشفى الأمير' : 'City Hospital', reminderBefore: '30 minutes', notes: '', completed: false },
  { id: 'a2', doctorName: ar ? 'د. منى العلي' : 'Dr. Mona Al-Ali', specialty: 'General Practitioner', date: day(10),
    time: '13:30', location: ar ? 'عيادة النخبة' : 'Elite Clinic', reminderBefore: '60 minutes', notes: '', completed: false },
];

const doses = [];
for (let d = 0; d < 7; d++) {
  const date = day(-d);
  for (const m of meds) for (const t of m.times) {
    const h = parseInt(t, 10);
    let status = 'taken';
    if (d === 0) status = h <= hour - 1 ? 'taken' : h <= hour ? 'missed' : 'pending';
    else if ((d + h) % 9 === 0) status = 'missed';
    doses.push({ id: `d-${m.id}-${date}-${t}`, medicationId: m.id, medicationName: m.name, date,
      scheduledTime: t, status, takenAt: status === 'taken' ? `${date}T${t}:00` : undefined });
  }
}

const settings = { language: LANG, theme: 'light', notifications: true, voiceNotifications: false,
  reminderBefore: '5', escalationOnMissed: false, dailySummary: true, dailySummaryTime: '08:00',
  userName: ar ? 'محمد' : 'Sarah' };

const seed = {
  'CapacitorStorage.dawaa_medications': JSON.stringify(meds),
  'CapacitorStorage.dawaa_readings': JSON.stringify(bp),
  'CapacitorStorage.dawaa_appointments': JSON.stringify(appts),
  'CapacitorStorage.dawaa_labTests': JSON.stringify(labs),
  'CapacitorStorage.dawaa_doseRecords': JSON.stringify(doses),
  'CapacitorStorage.dawaa_settings': JSON.stringify(settings),
  dawaa_lab_results: JSON.stringify(labResults),
  dawaa_guest_mode: 'true',
  dawaa_lang_selected: '1',
  language: LANG,
};

const screens = [
  ['01-home', '/'],
  ['02-medications', '/medications'],
  ['03-add-medication', '/medications/add'],
  ['04-history', '/history'],
  ['05-blood-pressure', '/blood-pressure'],
  ['06-appointments', '/appointments'],
  ['07-lab-tests', '/lab-tests'],
  ['08-reports', '/reports'],
];

fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 360, height: 640 }, deviceScaleFactor: 3,
  locale: ar ? 'ar-KW' : 'en-US', isMobile: true, hasTouch: true,
});
await ctx.addInitScript((data) => {
  if (sessionStorage.getItem('seeded')) return;
  for (const [k, v] of Object.entries(data)) localStorage.setItem(k, v);
  sessionStorage.setItem('seeded', '1');
}, seed);
const page = await ctx.newPage();
await page.goto(URL + '/', { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(2500);

for (const [name, route] of screens) {
  await page.evaluate((r) => {
    window.history.pushState({}, '', r);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, route);
  await page.waitForTimeout(2500);
  const file = path.join(OUT, `${LANG}-${name}.png`);
  await page.screenshot({ path: file });
  console.log('saved', file);
}
await browser.close();
