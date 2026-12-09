import test from 'node:test';
import assert from 'node:assert/strict';
import { SlugSyncClient } from '../apps/worker/src/pages/SlugSyncClient.js';
import { createTestApp, auth } from './helpers/testApp.js';
import { templates } from '../templates/index.js';

function draft(name, brand = 'staying-ahead') {
  const page = structuredClone(templates[brand === 'staying-ahead' ? 'staying-ahead-guide' : 'guide-page']);
  page.campaign = { ...page.campaign, name, formUrl: 'https://applications.growthschool.io/3472/18707' };
  return page;
}
const syncEnv = { DEFAULT_BRAND: 'staying-ahead', STAYING_AHEAD_SLUG_SYNC_ENABLED: 'true', STUDIO_SLUG_SYNC_URL: 'https://sync.test', STUDIO_SLUG_SYNC_TOKEN: 'private-test-token' };
function setup() {
  const app = createTestApp({ env: syncEnv });
  const backendFetch = globalThis.fetch;
  const calls = [];
  let status = 200;
  globalThis.fetch = async (url, init) => {
    if (url !== 'https://sync.test/slugs') return backendFetch(url, init);
    calls.push({ url, ...init, body: JSON.parse(init.body) });
    return new Response('', { status });
  };
  return { ...app, calls, fail: (value) => { status = value; } };
}

test('upsert uses the confirmed contract and retries only transient failures', async () => {
  const calls = [], waits = [];
  const statuses = [502, 503, 200];
  const client = new SlugSyncClient({ baseUrl: 'https://sync.test/', token: 'secret', wait: async (ms) => waits.push(ms), fetchImpl: async (url, init) => {
    calls.push({ url, ...init });
    return new Response('', { status: statuses.shift() });
  } });
  await client.register('new-campaign');
  assert.equal(calls.length, 3);
  assert.deepEqual(waits, [250, 500]);
  for (const call of calls) {
    assert.equal(call.url, 'https://sync.test/slugs');
    assert.equal(call.method, 'POST');
    assert.equal(call.headers['X-Studio-Sync-Token'], 'secret');
    assert.equal(call.body, '{"slug":"new-campaign"}');
    assert.equal(call.redirect, 'error');
  }
  let attempts = 0;
  const denied = new SlugSyncClient({ baseUrl: 'https://sync.test', token: 'secret', fetchImpl: async () => { attempts++; return new Response('private details', { status: 401 }); } });
  await assert.rejects(denied.register('campaign'), (error) => error.status === 503 && !error.message.includes('private details'));
  assert.equal(attempts, 1);
});

test('network failures retry, missing config fails closed, and only HTTP 200 confirms registration', async () => {
  let attempts = 0;
  const client = new SlugSyncClient({ baseUrl: 'https://sync.test', token: 'secret', wait: async () => {}, fetchImpl: async () => {
    attempts++;
    if (attempts < 3) throw new Error('timeout');
    return new Response('', { status: 200 });
  } });
  await client.register('campaign');
  assert.equal(attempts, 3);
  await assert.rejects(new SlugSyncClient().register('campaign'), { status: 503 });
  await assert.rejects(new SlugSyncClient({ baseUrl: 'http://sync.test', token: 'secret' }).register('campaign'), { status: 503 });
  await assert.rejects(new SlugSyncClient({ baseUrl: 'https://sync.test', token: 'secret', fetchImpl: async () => new Response('', { status: 202 }) }).register('campaign'), { status: 503 });
});

test('publish, update and rename upsert; unpublish retains routing even during endpoint outages', async () => {
  const { request, calls, fail } = setup();
  const response = await request('POST', '/api/pages', { headers: auth, body: draft('Campaign one') });
  assert.equal(response.status, 201);
  const created = await response.json();
  assert.match(created.routingNotice, /few seconds/);
  const page = created.page;
  assert.deepEqual(calls.map((call) => call.body.slug), ['campaign-one']);
  assert.equal((await request('PUT', '/api/pages/campaign-one', { headers: auth, body: page })).status, 200);
  page.campaign.name = 'Campaign two';
  const renamed = await request('POST', '/api/pages/campaign-one/rename', { headers: auth, body: page });
  assert.equal(renamed.status, 200);
  assert.deepEqual(calls.slice(-2).map((call) => call.body.slug), ['campaign-one', 'campaign-two']);
  assert.equal((await request('GET', '/campaign-one')).status, 302);
  const before = calls.length;
  fail(503);
  assert.equal((await request('POST', '/api/pages/campaign-two/unpublish', { headers: auth })).status, 200);
  assert.equal(calls.length, before, 'unpublish never deletes or needs a routing write');
  assert.equal((await request('GET', '/campaign-two')).status, 404);
  fail(200);
  const ended = await (await request('GET', '/api/pages/campaign-two')).json();
  assert.equal((await request('PUT', '/api/pages/campaign-two', { headers: auth, body: ended })).status, 200);
  assert.equal((await request('GET', '/campaign-two')).status, 200);
  assert.ok(calls.every((call) => call.method === 'POST'));
});

test('failed registration leaves drafts, previous content and rename pointers unchanged; Outskill never syncs', async () => {
  const { request, calls, fail } = setup();
  fail(401);
  assert.equal((await request('POST', '/api/pages', { headers: auth, body: draft('Draft one') })).status, 503);
  assert.equal((await request('GET', '/api/pages/draft-one')).status, 404);
  fail(200);
  const { page } = await (await request('POST', '/api/pages', { headers: auth, body: draft('Draft one') })).json();
  fail(401);
  page.title = 'Unpublished edit';
  assert.equal((await request('PUT', '/api/pages/draft-one', { headers: auth, body: page })).status, 503);
  const unchanged = await (await request('GET', '/api/pages/draft-one')).json();
  assert.notEqual(unchanged.title, 'Unpublished edit');
  page.campaign.name = 'Draft two';
  assert.equal((await request('POST', '/api/pages/draft-one/rename', { headers: auth, body: page })).status, 503);
  assert.equal((await request('GET', '/draft-one')).status, 200);
  assert.equal((await request('GET', '/draft-two')).status, 404);
  const count = calls.length;
  assert.equal((await request('POST', '/api/pages', { headers: { ...auth, 'X-Studio-Brand': 'outskill' }, body: draft('Outskill campaign', 'outskill') })).status, 201);
  assert.equal(calls.length, count);
});
