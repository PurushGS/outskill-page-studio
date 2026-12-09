import { getCountries, getCountryCallingCode } from '../vendor/phone.js';

/** All supported countries and territories, using the same metadata as phone validation. */
const names = new Intl.DisplayNames(['en'], { type: 'region' });
export const COUNTRIES = getCountries().map((code) => ({
  code,
  name: names.of(code) || code,
  dial: `+${getCountryCallingCode(code)}`,
})).sort((a, b) => a.name.localeCompare(b.name, 'en'));

export const DEFAULT_COUNTRY = 'IN';

export function findCountry(code) {
  return COUNTRIES.find((country) => country.code === code);
}
