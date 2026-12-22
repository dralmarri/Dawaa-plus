import { describe, it, expect } from 'vitest';
import { openStateAt, isAlwaysOpen } from './openingHours';

// 2026-12-22 is a Tuesday
const at = (day: number, h: number, m = 0) => new Date(2026, 11, 20 + day, h, m);

describe('openingHours', () => {
  it('treats 24/7 as always open', () => {
    expect(isAlwaysOpen('24/7')).toBe(true);
    expect(isAlwaysOpen('Mo-Su 00:00-24:00')).toBe(true);
    expect(openStateAt('24/7', at(2, 3))).toBe('open');
  });
  it('reads day ranges, including ones that wrap the week', () => {
    const v = 'Sa-Th 08:00-23:00; Fr 16:00-23:00';
    expect(openStateAt(v, at(2, 9))).toBe('open'); // Tuesday 9:00
    expect(openStateAt(v, at(5, 9))).toBe('closed'); // Friday 9:00
    expect(openStateAt(v, at(5, 17))).toBe('open'); // Friday 17:00
    expect(openStateAt(v, at(6, 23, 30))).toBe('closed'); // Saturday 23:30
  });
  it('handles split hours and hours past midnight', () => {
    expect(openStateAt('Mo-Su 08:00-13:00,16:00-22:00', at(2, 14))).toBe('closed');
    expect(openStateAt('Mo-Su 08:00-13:00,16:00-22:00', at(2, 17))).toBe('open');
    expect(openStateAt('Mo-Su 09:00-02:00', at(3, 1))).toBe('open');
    expect(openStateAt('Mo-Su 09:00-02:00', at(3, 3))).toBe('closed');
  });
  it('applies off and gives unknown for what it cannot read', () => {
    expect(openStateAt('Mo-Su 08:00-22:00; Fr off', at(5, 10))).toBe('closed');
    expect(openStateAt(undefined)).toBe('unknown');
    expect(openStateAt('sunrise-sunset')).toBe('unknown');
    expect(openStateAt('by appointment')).toBe('unknown');
  });
});
