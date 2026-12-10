import { timingSafeEqual } from './StudioAuth.js';
import { json } from './responses.js';

/** CloudFront public requests and direct Studio requests share a Worker origin. */
export function stayingAheadOrigin(request, env) {
  if (env.DEFAULT_BRAND !== 'staying-ahead' || env.STAYING_AHEAD_PROXY_ENABLED !== 'true') return { request };
  const url = new URL(request.url);
  if (url.hostname === 'stayingahead.live') return { request };
  const forwarded = request.headers.get('X-Forwarded-Host');
  const proof = request.headers.get('X-Origin-Verify');
  if (forwarded !== null || proof !== null) {
    const publicUrl = new URL('https://stayingahead.com');
    if (!env.ORIGIN_VERIFY_TOKEN || !timingSafeEqual(proof || '', env.ORIGIN_VERIFY_TOKEN) || (forwarded !== null && forwarded !== publicUrl.host)) {
      return { response: json({ error: 'Unverified origin request' }, 400, { 'Cache-Control': 'no-store' }) };
    }
    // Never build redirects from an arbitrary forwarded host. Keep method, body and query intact.
    if (/^\/(?:api|studio|apps|templates)(?:\/|$)/.test(url.pathname) && !/^\/(?:api\/(?:forms\/[^/]+\/questionflow|leads(?:\/(?:response|complete|notify))?)$|r\/|files\/pdfs\/|packages\/)/.test(url.pathname)) {
      return { response: json({ error: 'Unknown public route' }, 400, { 'Cache-Control': 'no-store' }) };
    }
    url.protocol = publicUrl.protocol;
    url.host = publicUrl.host;
    return { request: new Request(url, request) };
  }
  // The editor renders its preview locally. Public pages, forms and downloads require CloudFront proof.
  const studioPath = /^\/(?:studio\/?|apps\/studio\/.*|packages\/.*|templates\/.*|api\/(?:studio\/forms\/\d+\/questionflow|config|pages(?:\/.*)?|templates\/[^/]+|files))$/;
  if (url.pathname !== '/' && !studioPath.test(url.pathname)) {
    return { response: json({ error: 'Public routes require the verified website origin' }, 400, { 'Cache-Control': 'no-store' }) };
  }
  return { request };
}
