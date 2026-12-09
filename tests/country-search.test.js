import test from 'node:test';
import assert from 'node:assert/strict';
import { COUNTRIES } from '../packages/lead-flow/src/countries.js';
import { matchesCountry } from '../packages/lead-flow/src/CountrySearch.js';

test('country search handles country names, ISO abbreviations, shared calling codes and accents', () => {
  const find = (query) => COUNTRIES.filter((country) => matchesCountry(country, query));
  assert.ok(find('Germany').some((country) => country.code === 'DE'));
  assert.ok(find(' in ').some((country) => country.code === 'IN'));
  assert.ok(find('+91').some((country) => country.code === 'IN'));
  assert.ok(find('+1').some((country) => country.code === 'CA'));
  assert.ok(find('+1').some((country) => country.code === 'US'));
  assert.ok(find('cote').some((country) => country.code === 'CI'));
  assert.equal(find('no-such-country').length, 0);
  assert.equal(find('').length, 245);
});
