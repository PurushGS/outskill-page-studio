import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FORMATS, findFormat, parseFormUrl, normalizeAttribution, resolveSource, buildTrackedLink, slugify } from '../packages/attribution/src/index.js';
import { AttributionCollector } from '../packages/attribution/src/AttributionCollector.js';

test('six formats', () => {
  assert.equal(FORMATS.length, 6);
  assert.equal(findFormat('youtube').utmSource, 'youtube');
});

test('a form URL is program ID / form ID / optional campaign ID, on any host', () => {
  assert.deepEqual(parseFormUrl('https://applications.growthschool.io/5122/24542/19240'), { programId: 5122, formId: 24542, campaignId: 19240 });
  assert.deepEqual(parseFormUrl('https://applications.outskill.com/1426/17216'), { programId: 1426, formId: 17216, campaignId: null }, 'the campaign ID is optional');
  assert.deepEqual(parseFormUrl('https://applications.growthschool.io/1426/17216'), { programId: 1426, formId: 17216, campaignId: null });
  assert.deepEqual(parseFormUrl(' https://applications.growthschool.io/1/2/3/ '), { programId: 1, formId: 2, campaignId: 3 }, 'trailing slash and spaces are fine');
  for (const bad of ['', 'nope', '5122/24542/19240', 'javascript:alert(1)', 'https://x.io/1', 'https://x.io/1/2/3/4', 'https://x.io/a/2/3', 'https://x.io/0/2/3', 'https://x.io/1/-2/3', 'https://x.io/1/2/3x']) {
    assert.equal(parseFormUrl(bad), null, `"${bad}" should not parse`);
  }
});

test('source: utm_source wins, then src, then the referring channel, then direct', () => {
  assert.equal(resolveSource({ utm_source: 'Newsletter', src: 'x' }, 'https://youtube.com'), 'newsletter');
  assert.equal(resolveSource({ src: 'Channel-A' }), 'channel-a');
  assert.equal(resolveSource({}, 'https://m.youtube.com/watch?v=1'), 'youtube');
  assert.equal(resolveSource({}, 'https://t.co/abc'), 'x');
  assert.equal(resolveSource({}, 'https://l.instagram.com/?u=x'), 'instagram');
  assert.equal(resolveSource({}, 'https://www.google.com/'), 'google.com');
  assert.equal(resolveSource({}, ''), 'direct');
});

test('normalize keeps known keys only, picks a click ID and keeps the first touch', () => {
  const touch = normalizeAttribution({
    params: { utm_source: 'youtube', gclid: 'G1', evil: '<script>' },
    referrer: 'https://youtube.com',
    firstTouch: { params: { utm_campaign: 'first' }, referrer: 'https://x.com', at: '2026-01-01' },
  });
  assert.equal(touch.evil, undefined);
  assert.equal(touch.clickId, 'gclid:G1');
  assert.equal(touch.firstTouch.source, 'x');
  assert.equal(touch.firstTouch.utm_campaign, 'first');
  assert.equal(normalizeAttribution().source, 'direct');
});

test('tracked links carry the format defaults, campaign and post', () => {
  const link = buildTrackedLink({ baseUrl: 'https://go.example', slug: 'ai-jobs', format: findFormat('instagram'), campaignId: 'ai-jobs-nov', content: 'Story Nov 20' });
  assert.equal(link, 'https://go.example/ai-jobs?utm_source=instagram&utm_medium=bio_link&utm_campaign=ai-jobs-nov&utm_content=story-nov-20');
  assert.equal(slugify('AI Jobs · Nov 2026!'), 'ai-jobs-nov-2026');
  assert.match(buildTrackedLink({ baseUrl: 'https://outskill.com/resources/', slug: 'ai-jobs', format: findFormat('youtube'), campaignId: 'c' }), /^https:\/\/outskill\.com\/resources\/ai-jobs\?utm_source=youtube/, 'a base path is kept');
  assert.doesNotMatch(slugify(`${'a'.repeat(59)} b`), /-$/, 'trimming to 60 characters never leaves a trailing dash');
});

test('collector remembers the first touch and a stable visitor id', () => {
  const store = new Map();
  const storage = { get: (k) => store.get(k) ?? null, set: (k, v) => store.set(k, v) };
  const visit = (search, referrer) => new AttributionCollector({
    location: { search, origin: 'https://go.example', pathname: '/p' },
    documentRef: { referrer },
    storage,
  });
  const first = visit('?utm_source=youtube', 'https://youtube.com').collect();
  const second = visit('?utm_source=instagram', '');
  assert.equal(second.collect().params.utm_source, 'instagram');
  assert.equal(second.collect().firstTouch.params.utm_source, 'youtube');
  assert.equal(first.firstTouch.params.utm_source, 'youtube');
  assert.equal(second.visitorId(), second.visitorId());
});

test('the studio form list: links are built from the program and form ID, and found again from a saved link', async () => {
  const { APPLICATION_FORMS, PROGRAM_ID, findApplicationForm, formLabel, formUrlFor } = await import('../packages/attribution/src/applicationForms.js');
  assert.equal(PROGRAM_ID, 1426);
  assert.equal(APPLICATION_FORMS.length, 12);
  assert.equal(new Set(APPLICATION_FORMS.map((f) => f.formId)).size, 12, 'no form listed twice');
  assert.equal(formUrlFor(24774), 'https://applications.growthschool.io/1426/24774');
  assert.deepEqual(parseFormUrl(formUrlFor(24786)), { programId: 1426, formId: 24786, campaignId: null });
  assert.equal(formLabel(findApplicationForm('https://applications.growthschool.io/1426/24777')), 'Instagram · IND (24777)');
  assert.equal(findApplicationForm('https://applications.growthschool.io/5122/24774'), null, 'another program is not one of ours');
  assert.equal(findApplicationForm('https://applications.growthschool.io/1426/99999'), null);
  assert.equal(findApplicationForm(''), null);
});

test('Staying Ahead has its own program, picker and new-page default', async () => {
  const { applicationFormsFor, defaultFormUrlFor, formUrlFor, findApplicationForm, formLabel } = await import('../packages/attribution/src/applicationForms.js');
  const url = 'https://applications.growthschool.io/3472/18707';
  assert.equal(defaultFormUrlFor('staying-ahead'), url);
  assert.equal(defaultFormUrlFor('outskill'), '');
  assert.equal(formUrlFor(18707, 'staying-ahead'), url);
  assert.equal(applicationFormsFor('staying-ahead').length, 1);
  assert.equal(formLabel(findApplicationForm(url, 'staying-ahead')), 'Staying Ahead (18707)');
  assert.equal(findApplicationForm(url), null);
  assert.equal(findApplicationForm(formUrlFor(24774), 'staying-ahead'), null);
  assert.equal(applicationFormsFor('outskill').length, 12);
});
