import {
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  isPossiblePhoneNumber,
  type CountryCode,
} from 'libphonenumber-js/min';

export interface CountryOption {
  iso: CountryCode;
  dial: string;   // digits only, e.g. "965"
  name: string;   // localized country name
  flag: string;   // emoji flag
}

function flagOf(iso: string): string {
  return iso
    .toUpperCase()
    .replace(/./g, (c) => String.fromCodePoint(0x1f1e6 + c.charCodeAt(0) - 65));
}

function countryName(iso: string, lang: 'ar' | 'en'): string {
  try {
    const dn = new Intl.DisplayNames([lang], { type: 'region' });
    return dn.of(iso) || iso;
  } catch {
    return iso;
  }
}

/** Every country with its calling code, sorted by name in the given language. No default country. */
export function countryOptions(lang: 'ar' | 'en'): CountryOption[] {
  const collator = new Intl.Collator(lang);
  return getCountries()
    .map((iso) => ({
      iso,
      dial: getCountryCallingCode(iso),
      name: countryName(iso, lang),
      flag: flagOf(iso),
    }))
    .sort((a, b) => collator.compare(a.name, b.name));
}

/** Split a stored international number (+E.164) into its country and national part. */
export function splitPhone(full: string, hint?: string): { iso?: CountryCode; national: string } {
  const clean = (full || '').replace(/[^\d+]/g, '');
  if (!clean) return { national: '' };
  const parsed = parsePhoneNumberFromString(clean.startsWith('+') ? clean : `+${clean}`);
  if (parsed) {
    // Several countries share a calling code (+1, +44, +7 ...): keep the saved country when it fits.
    const known = hint && (getCountries() as string[]).includes(hint) ? (hint as CountryCode) : undefined;
    const iso = known && getCountryCallingCode(known) === parsed.countryCallingCode ? known : parsed.country;
    if (iso) return { iso, national: parsed.nationalNumber };
  }
  return { national: clean.replace(/^\+/, '') };
}

/** Join a country and a national number into +E.164 (a leading trunk 0 is dropped). */
export function joinPhone(iso: CountryCode, national: string): string {
  const digits = (national || '').replace(/\D/g, '');
  const parsed = parsePhoneNumberFromString(digits, iso);
  if (parsed) return parsed.number;
  return `+${getCountryCallingCode(iso)}${digits.replace(/^0+/, '')}`;
}

/** True when the number has a plausible length for that country. */
export function isPlausiblePhone(iso: CountryCode | undefined, national: string): boolean {
  if (!iso) return false;
  const digits = (national || '').replace(/\D/g, '');
  if (digits.length < 4) return false;
  try {
    return isPossiblePhoneNumber(digits, iso);
  } catch {
    return false;
  }
}
