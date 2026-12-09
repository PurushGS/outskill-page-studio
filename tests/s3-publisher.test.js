import test from 'node:test';
import assert from 'node:assert/strict';
import { S3Publisher } from '../apps/worker/src/pages/S3Publisher.js';

test('S3 publish confirms thank-you before replacing campaign and reports a partial failure', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push([new URL(url).pathname, body.page, body.slug]);
    assert.equal(init.redirect, 'manual');
    assert.equal(init.headers['X-Studio-Sync-Token'], 'test');
    return Response.json({ ok: body.page !== 'campaign', slug: body.slug }, { status: body.page === 'campaign' ? 502 : 200 });
  });
  const publisher = new S3Publisher({ STUDIO_PUBLISH_URL: 'https://example.com/', STUDIO_PUBLISH_TOKEN: 'test' },
    { render: page => { assert.equal(page.staticCampaign, true); return 'campaign'; } }, { render: () => 'thanks' });
  await assert.rejects(publisher.publish({ slug: 'test', brand: 'staying-ahead' }), /campaign.*502/);
  await publisher.unpublish('test');
  assert.deepEqual(calls, [['/publish','thank-you','test'], ['/publish','campaign','test'], ['/unpublish',undefined,'test']]);
});
