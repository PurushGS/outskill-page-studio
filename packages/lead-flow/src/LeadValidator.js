import { parsePhoneNumberFromString } from '../vendor/phone.js';
import { DEFAULT_COUNTRY, findCountry } from './countries.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_TEXT = 120;
// Some Indian mobile prefixes overlap with landline area codes.
const INDIA_MOBILE_TYPES = new Set(['MOBILE', 'FIXED_LINE_OR_MOBILE']);

/**
 * Validates and normalises a sign-up. The same class runs in the browser
 * (instant feedback) and in the Worker (the check that actually counts),
 * so the rules can never drift apart.
 */
export class LeadValidator {
  /**
   * @param {object} input  raw form values
   * @returns {{ valid: boolean, errors: Record<string,string>, lead: object|null }}
   */
  validate(input = {}) {
    const errors = {};
    const name = clean(input.name);
    const email = clean(input.email).toLowerCase();
    const country = findCountry(input.country || DEFAULT_COUNTRY);
    const phone = country ? parsePhoneNumberFromString(String(input.phone ?? '').trim(), { defaultCountry: country.code, extract: false }) : undefined;

    if (name.length < 2) errors.name = 'Please enter your name';
    if (!EMAIL.test(email)) errors.email = 'Please enter a valid email address';
    if (!country || !phone?.isValid() || phone.ext ||
        `+${phone.countryCallingCode}` !== country.dial ||
        (country.code === 'IN' && !INDIA_MOBILE_TYPES.has(phone.getType()))) {
      errors.phone = country ? `Please enter a valid ${country.name} WhatsApp number` : 'Please select a valid country code';
    }

    if (Object.keys(errors).length) return { valid: false, errors, lead: null };

    return {
      valid: true,
      errors,
      lead: {
        name,
        email,
        country: country.code,
        phone: phone.number,
        whatsappOptIn: input.whatsappOptIn === true || input.whatsappOptIn === 'on',
      },
    };
  }
}

function clean(value) {
  return String(value ?? '').trim().slice(0, MAX_TEXT);
}


