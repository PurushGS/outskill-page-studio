import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../apps/worker/src/app.js';
import { createTestApp, auth } from './helpers/testApp.js';
import { templates } from '../templates/index.js';

const config = { DEFAULT_BRAND: 'staying-ahead', STAYING_AHEAD_PROXY_ENABLED: 'true', STAYING_AHEAD_BASE_URL: 'https://stayingahead.com', ORIGIN_VERIFY_TOKEN: 'origin-test', STAYING_AHEAD_RESERVED_PATHS: '["/about/team", "pricing"]' };
const proof = { 'X-Forwarded-Host': 'stayingahead.com', 'X-Origin-Verify': 'origin-test' };
function draft(name) {
  const page = structuredClone(templates['staying-ahead-guide']);
  page.campaign = { ...page.campaign, name, formUrl: 'https://applications.growthschool.io/3472/18707' };
  return page;
}

test('verified CloudFront requests have public routing restrictions and canonical redirects', async () => {
  const { request, env } = createTestApp({ env: config });
  const created = await request('POST', '/api/pages', { headers: auth, body: draft('Origin test') });
  assert.equal(created.status, 201);
  const page = (await created.json()).page;
  const app = createApp(env);
  const call = (path, headers = {}) => app.handle(new Request(`https://staying-ahead-page-studio.engineering-279.workers.dev${path}`, { headers }));
  assert.equal((await call('/origin-test')).status, 400);
  assert.equal((await call('/api/forms/18707/questionflow')).status, 400);
  assert.equal((await call('/origin-test', { ...proof, 'X-Origin-Verify': 'wrong' })).status, 400);
  assert.equal((await call('/origin-test', { ...proof, 'X-Forwarded-Host': 'evil.test' })).status, 400);
  assert.equal((await call('/origin-test', proof)).status, 200);
  assert.equal((await call('/api/forms/18707/questionflow', proof)).status, 200);
  assert.equal((await call('/studio')).status, 200);
  assert.equal((await call('/studio', proof)).status, 400);
  assert.equal((await call('/api/pages', proof)).status, 400);
  assert.equal((await call('/apps/studio/', proof)).status, 400);
  assert.equal((await call('/packages/page-kit/styles/thank-you.css', proof)).status, 200);
  page.campaign.name = 'Renamed origin';
  assert.equal((await request('POST', '/api/pages/origin-test/rename', { headers: auth, body: page })).status, 200);
  const redirect = await call('/origin-test?utm_source=youtube', proof);
  assert.equal(redirect.headers.get('Location'), 'https://stayingahead.com/renamed-origin?utm_source=youtube');
});

test('Staying Ahead rejects dots and existing website paths without changing Outskill rules', async () => {
  const { request } = createTestApp({ env: config });
  for (const name of ['about', 'pricing', 'api', 'studio', 'guide.pdf']) {
    const result = await request('POST', '/api/pages', { headers: auth, body: draft(name) });
    assert.ok([409, 422].includes(result.status), `${name}: ${result.status}`);
  }
  const { env } = createTestApp({ env: { ...config, DEFAULT_BRAND: 'outskill' } });
  const app = createApp(env);
  assert.equal((await app.handle(new Request('https://worker.test/api/forms/18707/questionflow'))).status, 200);
});

test('proxy mode fails closed when the origin secret is missing', async () => {
  const { env } = createTestApp({ env: { ...config, ORIGIN_VERIFY_TOKEN: '' } });
  const response = await createApp(env).handle(new Request('https://worker.test/any-page', { headers: proof }));
  assert.equal(response.status, 400);
});

test('authenticated Studio preview loads questions while the direct public API stays protected', async () => {
  const { request } = createTestApp({ env: config });
  const path = '/api/studio/forms/18707/questionflow';
  assert.equal((await request('GET', path)).status, 401);
  const preview = await request('GET', path, { headers: auth });
  assert.equal(preview.status, 200);
  assert.ok((await preview.json()).defaultStandardQuestion);
  assert.equal((await request('GET', path, { headers: { ...auth, ...proof } })).status, 400);
  assert.equal((await request('GET', '/api/forms/18707/questionflow')).status, 400);
});
