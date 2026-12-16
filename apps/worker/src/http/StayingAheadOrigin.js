import { timingSafeEqual } from './StudioAuth.js';
import { json } from './responses.js';

/** Set only by the origin check below (anything a visitor sends under this name is removed first, in app.js). */
export const VERIFIED_VIEWER_IP = 'X-Verified-Viewer-IP';

/**
 * The visitor's address from CloudFront's "CloudFront-Viewer-Address" header ("203.0.113.9:46532"; IPv6 without brackets),
 * or '' when it is missing or not an address. Only trusted on a request that passed the origin check below.
 */
export function viewerIp(value) {
  const match = /^(.*):\d{1,5}$/.exec(String(value ?? '').trim());
  const ip = (match ? match[1] : String(value ?? '').trim()).replace(/^\[|\]$/g, '');
  return /^[0-9a-fA-F:.]{3,45}$/.test(ip) ? ip : '';
}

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
    if (/^\/(?:api|studio|apps|templates)(?:\/|$)/.test(url.pathname) && !/^\/(?:api\/(?:forms\/[^/]+\/(?:questionflow|conditionalquestionflow)|geo|leads(?:\/(?:response|complete|notify))?)$|r\/|files\/pdfs\/|packages\/)/.test(url.pathname)) {
      return { response: json({ error: 'Unknown public route' }, 400, { 'Cache-Control': 'no-store' }) };
    }
    url.protocol = publicUrl.protocol;
    url.host = publicUrl.host;
    const verified = new Request(url, request);
    // Behind CloudFront the connecting address is CloudFront's, so the visitor's own comes from its header: set here, only on a verified request.
    const viewer = viewerIp(request.headers.get('CloudFront-Viewer-Address'));
    if (viewer) verified.headers.set(VERIFIED_VIEWER_IP, viewer);
    return { request: verified };
  }
  // The editor renders its preview locally. Public pages, forms and downloads require CloudFront proof.
  const studioPath = /^\/(?:studio\/?|apps\/studio\/.*|packages\/.*|templates\/.*|api\/(?:studio\/forms\/\d+\/questionflow|config|pages(?:\/.*)?|templates\/[^/]+|files))$/;
  if (url.pathname !== '/' && !studioPath.test(url.pathname)) {
    return { response: json({ error: 'Public routes require the verified website origin' }, 400, { 'Cache-Control': 'no-store' }) };
  }
  return { request };
}
