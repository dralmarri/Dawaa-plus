import { describe, it, expect } from 'vitest';
import { countryOptions, splitPhone, joinPhone, isPlausiblePhone } from './phone';

describe('phone', () => {
  it('lists every country with a calling code', () => {
    const list = countryOptions('en');
    expect(list.length).toBeGreaterThan(200);
    expect(list.find((c) => c.iso === 'JP')?.dial).toBe('81');
    expect(list.find((c) => c.iso === 'BR')?.dial).toBe('55');
  });
  it('joins and splits numbers', () => {
    expect(joinPhone('GB', '07911 123456')).toBe('+447911123456');
    expect(splitPhone('+447911123456', 'GB')).toEqual({ iso: 'GB', national: '7911123456' });
    expect(splitPhone('+15551234567', 'CA').iso).toBe('CA');
    expect(splitPhone('+96550000000').iso).toBe('KW');
  });
  it('checks length per country', () => {
    expect(isPlausiblePhone('US', '2015550123')).toBe(true);
    expect(isPlausiblePhone('US', '12')).toBe(false);
    expect(isPlausiblePhone(undefined, '2015550123')).toBe(false);
  });
});
