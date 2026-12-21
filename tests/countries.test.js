import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { COUNTRIES } from '../packages/lead-flow/src/countries.js';
import { LeadValidator } from '../packages/lead-flow/src/LeadValidator.js';
import { parsePhoneNumberFromString } from '../packages/lead-flow/vendor/phone.js';
import { createTestApp, auth, validLead } from './helpers/testApp.js';
import { templates } from '../templates/index.js';

const validator = new LeadValidator();

test('every supported country example normalizes and can be submitted again', async () => {
  const examples = JSON.parse(await readFile(new URL('../node_modules/libphonenumber-js/examples.mobile.json', import.meta.url), 'utf8'));
  assert.equal(COUNTRIES.length, 245);
  assert.equal(new Set(COUNTRIES.map((country) => country.code)).size, 245);
  for (const country of COUNTRIES) {
    const national = examples[country.code];
    const international = `${country.dial}${national}`;
    const parsed = parsePhoneNumberFromString(international, country.code);
    for (const phone of [national, international, parsed.formatNational(), parsed.formatInternational()]) {
      const result = validator.validate({ ...validLead, country: country.code, phone });
      assert.equal(result.lead?.phone, international, `${country.code} ${phone}`);
      assert.deepEqual(validator.validate(result.lead).lead, result.lead);
    }
  }
});

test('fixed-line-only numbers fail the WhatsApp check across countries', () => {
  for (const [country, phone] of [['IT', '02 36618 300'], ['GB', '+44 20 7946 0018'], ['FR', '01 23 45 67 89']]) {
    assert.equal(parsePhoneNumberFromString(phone, country).getType(), 'FIXED_LINE');
    assert.match(validator.validate({ ...validLead, country, phone }).errors.phone, /WhatsApp/);
  }
});

test('national mobile trunk prefixes normalize correctly', () => {
  for (const [country, phone, expected] of [
    ['DE', '01512 3456789', '+4915123456789'],
    ['FR', '06 12 34 56 78', '+33612345678'],
    ['IT', '312 345 6789', '+393123456789'],
  ]) {
    const result = validator.validate({ ...validLead, country, phone });
    assert.ok(result.valid, country);
    assert.equal(result.lead.phone, expected);
  }
  assert.equal(validator.validate({ ...validLead, country: 'ZZ' }).valid, false);
  assert.equal(validator.validate({ ...validLead, country: 'DE', phone: '+919876543210' }).valid, false);
  assert.equal(validator.validate({ ...validLead, phone: '9876543210 ext 123' }).valid, false);
});

test('both brand forms render the full country list with India selected', async () => {
  const { request } = createTestApp();
  for (const [brand, template] of [['outskill', 'guide-page'], ['staying-ahead', 'staying-ahead-guide']]) {
    const page = structuredClone(templates[template]);
    page.campaign.name = `${brand} countries`;
    page.campaign.formUrl = 'https://applications.growthschool.io/3472/18707';
    const headers = { ...auth, 'X-Studio-Brand': brand };
    const response = await request('POST', '/api/pages', { headers, body: page });
    assert.equal(response.status, 201);
    const saved = (await response.json()).page;
    const html = await (await request('GET', `/${saved.slug}`, { headers })).text();
    const select = html.match(/<select name="country"[\s\S]*?<\/select>/)[0];
    assert.equal((select.match(/<option /g) || []).length, 245);
    assert.match(select, /value="IN" selected/);
    assert.match(select, /Germany \(\+49\)/);
  }
});
