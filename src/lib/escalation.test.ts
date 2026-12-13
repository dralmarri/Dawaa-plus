import { describe, it, expect } from 'vitest';
import { findEscalation, escalationUrl } from './escalation';
import type { DoseRecord } from '@/types';

const rec = (id: string, date: string, time: string, status: DoseRecord['status']): DoseRecord =>
  ({ id, medicationId: 'm', medicationName: 'Aspirin', scheduledTime: time, date, status });
const now = new Date('2026-12-13T20:00:00');
const on = { enabled: true, hasContact: true, now };

describe('findEscalation', () => {
  it('fires on two recent missed doses in a row', () => {
    const r = [rec('a', '2026-12-13', '08:00', 'missed'), rec('b', '2026-12-13', '14:00', 'missed'), rec('c', '2026-12-13', '22:00', 'pending')];
    expect(findEscalation(r, on)?.key).toBe('a,b');
  });
  it('does not fire when the last dose was taken', () => {
    const r = [rec('a', '2026-12-13', '08:00', 'missed'), rec('b', '2026-12-13', '14:00', 'taken')];
    expect(findEscalation(r, on)).toBeNull();
  });
  it('does not fire when switched off, already handled or old', () => {
    const r = [rec('a', '2026-12-13', '08:00', 'missed'), rec('b', '2026-12-13', '14:00', 'missed')];
    expect(findEscalation(r, { ...on, enabled: false })).toBeNull();
    expect(findEscalation(r, { ...on, handledKey: 'a,b' })).toBeNull();
    expect(findEscalation(r, { ...on, now: new Date('2026-12-20T10:00:00') })).toBeNull();
  });
  it('builds WhatsApp and SMS links', () => {
    expect(escalationUrl({ name: 'A', phone: '+96550000000', method: 'whatsapp' }, 'hi')).toBe('https://wa.me/96550000000?text=hi');
    expect(escalationUrl({ name: 'A', phone: '+15551234567', method: 'sms' }, 'hi')).toBe('sms:+15551234567?&body=hi');
  });
});
