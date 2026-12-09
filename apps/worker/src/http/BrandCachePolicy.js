/** The Staying Ahead origin must not be cached by the website proxy or browsers. */
export function brandCachePolicy(response, brand, pathname = '') {
  if (brand !== 'staying-ahead') return response;
  // Preserve streamed PDFs and immutable asset/redirect responses without buffering.
  const missingFile = response.status === 404 && /^\/(?:files|r|packages)(?:\/|$)/.test(pathname);
  const result = new Response(response.body, {
    status: missingFile ? 410 : response.status,
    statusText: missingFile ? 'Gone' : response.statusText,
    headers: response.headers,
  });
  // A relative resource redirect preserves the visitor's host behind CloudFront.
  if (pathname.startsWith('/r/') && response.status === 302 && response.headers.has('Location')) {
    const target = new URL(response.headers.get('Location'));
    if (target.pathname.startsWith('/files/pdfs/')) result.headers.set('Location', target.pathname + target.search);
  }
  result.headers.set('Cache-Control', 'no-store');
  result.headers.delete('CDN-Cache-Control');
  result.headers.delete('Cloudflare-CDN-Cache-Control');
  return result;
}
