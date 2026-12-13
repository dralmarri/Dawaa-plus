import { describe, it, expect } from 'vitest';
import { parseLead, apptLeadToStore, medLeadToStore, leadLabel, inLabel } from './reminderLead';

describe('reminder lead', () => {
  it('reads old and new stored values', () => {
    expect(parseLead('10', 5)).toBe(10);
    expect(parseLead('At time', 120)).toBe(0);
    expect(parseLead('120 minutes', 0)).toBe(120);
    expect(parseLead('1 day', 0)).toBe(1440);
    expect(parseLead('45 minutes', 0)).toBe(45);
    expect(parseLead('nonsense', 15)).toBe(15);
  });
  it('stores values older versions can read', () => {
    expect(apptLeadToStore(0)).toBe('At time');
    expect(apptLeadToStore(1440)).toBe('1 day');
    expect(apptLeadToStore(90)).toBe('90 minutes');
    expect(medLeadToStore(45)).toBe('45');
    expect(medLeadToStore(99999)).toBe('720');
  });
  it('labels in Arabic and English', () => {
    expect(leadLabel(0, true)).toBe('في الوقت');
    expect(leadLabel(90, true)).toBe('قبل ساعة و30 دقيقة');
    expect(leadLabel(2880, true)).toBe('قبل يومين');
    expect(inLabel(45, true)).toBe('بعد 45 دقيقة');
    expect(leadLabel(90, false)).toBe('1 hour 30 minutes before');
  });
});
