import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestApp, auth, FORM_URL, validLead } from './helpers/testApp.js';
import { createApp } from '../apps/worker/src/app.js';
import { templates } from '../templates/index.js';

const saHeaders = { ...auth, 'X-Studio-Brand': 'staying-ahead' };
test('isolated Worker defaults to Staying Ahead while public hosts retain their own brand', async () => {
  const { request, env } = createTestApp({ env: { DEFAULT_BRAND: 'staying-ahead', PUBLIC_BASE_URL: 'https://outskill.live' } });
  await publish(request, 'staying-ahead');
  const config = await (await request('GET', '/api/config')).json();
  assert.equal(config.defaultBrand, 'staying-ahead');
  assert.equal(config.brands[0].id, 'staying-ahead');
  const preview = await request('GET', '/shared-campaign');
  assert.equal(preview.status, 200);
  assert.match(await preview.text(), /data-brand="staying-ahead"/);
  const app = createApp(env);
  assert.equal((await app.handle(new Request('https://outskill.live/shared-campaign'))).status, 404);
});

async function publish(request, brand, name = 'Shared campaign') {
  const page = structuredClone(templates[brand === 'staying-ahead' ? 'staying-ahead-guide' : 'guide-page']);
  page.campaign = { ...page.campaign, name, formUrl: brand === 'staying-ahead' ? 'https://applications.growthschool.io/3472/18707' : FORM_URL };
  const response = await request('POST', '/api/pages', { headers: { ...auth, 'X-Studio-Brand': brand }, body: page });
  assert.equal(response.status, 201);
  return (await response.json()).page;
}

test('brands can publish the same slug without mixing lists, templates, edits or public pages', async () => {
  const { request, env } = createTestApp({ env: { PUBLIC_BASE_URL: 'https://outskill.live' } });
  await publish(request, 'outskill');
  await publish(request, 'staying-ahead');
  const app = createApp(env);
  for (const [host, brand] of [['outskill.live', 'outskill'], ['stayingahead.live', 'staying-ahead']]) {
    const page = await app.handle(new Request(`https://${host}/shared-campaign`, { headers: { 'X-Studio-Brand': brand === 'outskill' ? 'staying-ahead' : 'outskill' } }));
    assert.equal(page.status, 200);
    assert.match(await page.text(), new RegExp(`data-brand="${brand}"`));
    assert.equal((await app.handle(new Request(`https://${host}/studio`))).status, 404);
    assert.equal((await app.handle(new Request(`https://${host}/api/pages`))).status, 404);
  }
  const list = await (await request('GET', '/api/pages', { headers: saHeaders })).json();
  assert.equal(list.pages.filter((p) => p.source === 'template').length, 1);
  assert.equal((await request('GET', '/api/templates/guide-page', { headers: saHeaders })).status, 404);
  assert.equal((await request('GET', '/api/config', { headers: { 'X-Studio-Brand': 'unknown' } })).status, 400);
  await request('POST', '/api/pages/shared-campaign/unpublish', { headers: saHeaders });
  assert.equal((await app.handle(new Request('https://stayingahead.live/shared-campaign'))).status, 404);
  assert.equal((await app.handle(new Request('https://outskill.live/shared-campaign'))).status, 200);
});

test('Staying Ahead: PDF upload → lead → answers → completion → separate event → resource download', async () => {
  const { request, env, received } = createTestApp({ env: { PUBLIC_BASE_URL: 'https://outskill.live' } });
  const uploaded = await request('POST', '/api/files?slug=shared-campaign&name=sample.pdf', { headers: saHeaders, rawBody: '%PDF-1.4\nDummy QA resource\n%%EOF' });
  assert.equal(uploaded.status, 201);
  const { file } = await uploaded.json();
  const page = await publish(request, 'staying-ahead');
  page.integrations.emailPdf = file;
  assert.equal((await request('PUT', '/api/pages/shared-campaign', { headers: saHeaders, body: page })).status, 200);
  const app = createApp(env);
  const call = (path, body) => app.handle(new Request(`https://stayingahead.live${path}`, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }));
  assert.equal((await call('/api/forms/18707/questionflow')).status, 200);
  const leadResponse = await call('/api/leads', { slug: page.slug, formUrl: page.campaign.formUrl, lead: validLead });
  assert.equal(leadResponse.status, 201);
  const lead = await leadResponse.json();
  const identity = { slug: page.slug, leadUUID: lead.leadUUID, userJwt: lead.token };
  assert.equal((await call('/api/leads/response', { ...identity, questionId: 101, responses: ['Student'], optionIds: [2], IsFullySubmitted: true })).status, 200);
  const complete = await (await call('/api/leads/complete', identity)).json();
  assert.equal(complete.webengage.eventName, 'Staying Ahead Lead Form Submitted');
  assert.equal(complete.webengage.eventData.brand, 'staying-ahead');
  assert.equal(complete.webengage.eventData.program_id, 3472);
  assert.equal(complete.webengage.eventData.form_id, 18707);
  assert.equal(received.find((call) => call.path === '/leads').query.formId, '18707');
  assert.equal(complete.webengage.eventData.resource_url, 'https://stayingahead.live/r/shared-campaign');
  assert.equal(complete.whatsappUrl, page.integrations.whatsappCommunityUrl);
  const event = { slug: page.slug, distinct_id: lead.leadUUID, email: validLead.email, eventName: complete.webengage.eventName, eventData: complete.webengage.eventData };
  assert.equal((await call('/api/leads/notify', event)).status, 200);
  assert.equal(received.at(-1).body.eventName, event.eventName);
  assert.equal((await call('/api/leads/notify', { ...event, eventName: 'Lead Form Submitted' })).status, 400);
  const redirect = await call('/r/shared-campaign');
  assert.equal(redirect.status, 302);
  const download = await app.handle(new Request(new URL(redirect.headers.get('Location'), 'https://stayingahead.live')));
  assert.equal(download.headers.get('Content-Type'), 'application/pdf');
  assert.match(await download.text(), /Dummy QA resource/);
  assert.equal((await app.handle(new Request(`https://outskill.live/files/${file.key}`))).status, 404);
});

test('each brand\'s thank-you page carries its own name and logo, never the other brand\'s', async () => {
  const { request, env } = createTestApp({ env: { PUBLIC_BASE_URL: 'https://outskill.live' } });
  await publish(request, 'outskill');
  await publish(request, 'staying-ahead');
  const app = createApp(env);
  const sa = await (await app.handle(new Request('https://stayingahead.live/shared-campaign/thank-you'))).text();
  assert.match(sa, /<title>Thank you \| Staying Ahead<\/title>/);
  assert.match(sa, /<img class="o-th-logo" src="https:\/\/stayingahead\.ai\/homepage\/salogo\.svg" alt="Staying Ahead">/);
  assert.match(sa, /valuable Staying Ahead learner/);
  assert.doesNotMatch(sa, /Outskill/);
  const os = await (await app.handle(new Request('https://outskill.live/shared-campaign/thank-you'))).text();
  assert.match(os, /<span class="o-th-wm">Outskill<\/span>/);
  assert.doesNotMatch(os, /Staying Ahead/);
});
