import test from 'node:test';
import assert from 'node:assert/strict';
import { brandCachePolicy } from '../apps/worker/src/http/BrandCachePolicy.js';
import { createTestApp } from './helpers/testApp.js';

test('Staying Ahead overrides cacheable responses while preserving PDF body and metadata', async () => {
  const source = new Response('%PDF-test', { headers: {
    'Cache-Control': 'public, max-age=31536000, immutable',
    'CDN-Cache-Control': 'max-age=600',
    'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="guide.pdf"',
  } });
  const result = brandCachePolicy(source, 'staying-ahead');
  assert.equal(result.headers.get('Cache-Control'), 'no-store');
  assert.equal(result.headers.get('CDN-Cache-Control'), null);
  assert.equal(result.headers.get('Content-Type'), 'application/pdf');
  assert.equal(result.headers.get('Content-Disposition'), 'attachment; filename="guide.pdf"');
  assert.equal(await result.text(), '%PDF-test');
  const redirect = brandCachePolicy(Response.redirect('https://stayingahead.com/r/guide', 302), 'staying-ahead');
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers.get('Location'), 'https://stayingahead.com/r/guide');
  assert.equal(redirect.headers.get('Cache-Control'), 'no-store');
});

test('Staying Ahead applies no-store to APIs, assets, errors and redirects; Outskill keeps its cache policy', async () => {
  const { request } = createTestApp({ env: { DEFAULT_BRAND: 'staying-ahead' } });
  for (const path of ['/api/forms/18707/questionflow', '/packages/page-kit/styles/page-kit.css', '/missing', '/', '/r/missing', '/files/pdfs/missing.pdf']) {
    const response = await request('GET', path);
    assert.equal(response.headers.get('Cache-Control'), 'no-store', path);
    if (path.startsWith('/packages/')) assert.equal(response.status, 200);
  }
  const { request: outskill } = createTestApp();
  assert.equal((await outskill('GET', '/api/forms/18707/questionflow')).headers.get('Cache-Control'), 'public, max-age=60');
});

test('missing Staying Ahead downloads use 410 without changing Outskill errors', async () => {
  for (const brand of ['staying-ahead', 'outskill']) {
    const { request } = createTestApp({ env: { DEFAULT_BRAND: brand } });
    for (const path of ['/r/missing', '/files/pdfs/missing.pdf', '/files/not-a-pdf', '/files/pdfs/']) {
      const response = await request('GET', path);
      assert.equal(response.status, brand === 'staying-ahead' ? 410 : 404, path);
    }
  }
});

test('resource redirect stays on the visitors host behind CloudFront', () => {
  const response = brandCachePolicy(Response.redirect('https://worker.test/files/pdfs/guide/file.pdf', 302), 'staying-ahead', '/r/guide');
  assert.equal(response.headers.get('Location'), '/files/pdfs/guide/file.pdf');
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(new URL(response.headers.get('Location'), 'https://stayingahead.com/r/guide').host, 'stayingahead.com');
});
