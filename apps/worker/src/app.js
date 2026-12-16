import { S3Publisher } from './pages/S3Publisher.js';
import { brandCachePolicy } from './http/BrandCachePolicy.js';
import { SlugSyncClient } from './pages/SlugSyncClient.js';
import { stayingAheadOrigin, VERIFIED_VIEWER_IP } from './http/StayingAheadOrigin.js';
import { BRANDS, findBrand } from '../../../packages/brands/src/brands.js';
import { createDefaultRegistry, IconLibrary, PageRenderer, PageValidator, ThankYouPage } from '../../../packages/page-kit/src/index.js';
import { templates } from '../../../templates/index.js';
import { Router } from './http/Router.js';
import { HttpError, json } from './http/responses.js';
import { StudioAuth } from './http/StudioAuth.js';
import { PageRepository } from './pages/PageRepository.js';
import { PageService } from './pages/PageService.js';
import { WhatsAppLinkCheck } from './pages/WhatsAppLinkCheck.js';
import { LeadService } from './leads/LeadService.js';
import { FormsApiClient } from './leads/FormsApiClient.js';
import { LeadRoutingClient } from './leads/LeadRoutingClient.js';
import { PageController } from './controllers/PageController.js';
import { LeadController } from './controllers/LeadController.js';
import { FileController } from './controllers/FileController.js';
import { PdfStore } from './files/PdfStore.js';

/**
 * Composition root: the only place that knows how the pieces are wired.
 * Everything else receives its collaborators through its constructor.
 */
/** Resolve the brand on every request. Public hosts cannot override their brand with a header. */
export function createApp(env) {
  const brands = BRANDS.map((brand) => ({ ...brand, baseUrl: brand.id === 'outskill'
    ? env.PUBLIC_BASE_URL || brand.baseUrl : env.STAYING_AHEAD_BASE_URL || brand.baseUrl }));
  return { async handle(request) {
    // Only the origin check may say who the visitor is behind CloudFront: a header sent by a visitor is dropped.
    if (request.headers.has(VERIFIED_VIEWER_IP)) {
      const headers = new Headers(request.headers);
      headers.delete(VERIFIED_VIEWER_IP);
      request = new Request(request, { headers });
    }
    const origin = stayingAheadOrigin(request, env);
    if (origin.response) return brandCachePolicy(origin.response, env.DEFAULT_BRAND);
    request = origin.request;
    const url = new URL(request.url);
    const publicBrand = brands.find((brand) => new URL(brand.baseUrl).host === url.host);
    const brand = publicBrand || brands.find((entry) => entry.id === (request.headers.get('X-Studio-Brand') || env.DEFAULT_BRAND || 'outskill'));
    if (!brand) return brandCachePolicy(json({ error: 'Unknown brand' }, 400), env.DEFAULT_BRAND);
    const scopedEnv = { ...env, BRAND: brand.id,
      PUBLIC_BASE_URL: brand.id === 'outskill' ? env.PUBLIC_BASE_URL : brand.baseUrl,
      BRANDS: brands };
    const response = await createScopedApp(scopedEnv).handle(request);
    return brandCachePolicy(response, env.DEFAULT_BRAND === 'staying-ahead' ? env.DEFAULT_BRAND : brand.id, url.pathname);
  } };
}

function createScopedApp(env) {
  const basePath = publicBasePath(env);
  const registry = createDefaultRegistry();
  const auth = new StudioAuth(env.STUDIO_TOKEN);
  const pages = new PageRepository(env.PAGES, templates, env.BRAND);

  const renderer = new PageRenderer({ registry, icons: new IconLibrary(), assetBase: basePath });
  const thankYou = new ThankYouPage({ assetBase: basePath });
  const publisher = env.BRAND === 'staying-ahead' && env.STUDIO_PUBLISH_URL ? new S3Publisher(env, renderer, thankYou) : null;

  const pageController = new PageController({
    pages,
    pageService: new PageService({ publisher, pages, validator: new PageValidator(registry), whatsapp: new WhatsAppLinkCheck(), reservedPaths: env.BRAND === 'staying-ahead' ? env.STAYING_AHEAD_RESERVED_PATHS : undefined,
      slugSync: !publisher && env.BRAND === 'staying-ahead' && env.STAYING_AHEAD_SLUG_SYNC_ENABLED === 'true'
        ? new SlugSyncClient({ baseUrl: env.STUDIO_SLUG_SYNC_URL, token: env.STUDIO_SLUG_SYNC_TOKEN }) : null }),
    // Pages load their CSS/JS and post applications under the public path, so they work behind outskill.com/<path>/.
    renderer,
    thankYou,
    auth,
  });
  const forms = new FormsApiClient({ baseUrl: env.FORM_API_URL, token: env.FORMS_API_TOKEN });
  const routing = new LeadRoutingClient({ baseUrl: env.LEAD_ROUTING_URL });
  const leadService = new LeadService({ api: forms, pages, publicBaseUrl: env.PUBLIC_BASE_URL, brand: findBrand(env.BRAND), routing });
  const leadController = new LeadController({ leadService });
  const fileController = new FileController({ files: new PdfStore(env.FILES, { brand: env.BRAND }), pages, auth, basePath });

  const router = new Router()
    .get('/studio', (request) => env.ASSETS.fetch(new URL('/apps/studio/', request.url)))
    .get('/api/pages', pageController.list)
    .post('/api/pages', pageController.create)
    .get('/api/pages/:slug', pageController.get)
    .put('/api/pages/:slug', pageController.save)
    .post('/api/pages/:slug/rename', pageController.rename)
    .post('/api/pages/:slug/unpublish', pageController.unpublish)
    .get('/api/templates/:slug', pageController.template)
    .get('/api/config', (request) => json({ publicBaseUrl: publicBaseUrl(env, request), brands: [...env.BRANDS].sort((a, b) => Number(b.id === env.DEFAULT_BRAND) - Number(a.id === env.DEFAULT_BRAND)), defaultBrand: env.DEFAULT_BRAND || 'outskill' }))
    .get('/api/studio/forms/:formId(\\d+)/questionflow', (request, params) => {
      auth.assert(request);
      return leadController.questionFlow(request, params);
    })
    .get('/api/forms/:formId/questionflow', leadController.questionFlow)
    .get('/api/forms/:formId/conditionalquestionflow', leadController.conditionalQuestions)
    .get('/api/geo', leadController.geo)
    .post('/api/leads', leadController.create)
    .post('/api/leads/response', leadController.saveResponse)
    .post('/api/leads/complete', leadController.complete)
    .post('/api/leads/notify', leadController.notify)
    .post('/api/files', fileController.upload)
    .get('/files/:key(pdfs/.+)', fileController.download)
    .get('/r/:slug', fileController.shortLink)
    .get('/', (request) => Response.redirect(new URL('/studio', request.url), 302))
    .get('/:slug', pageController.renderPage)
    // After someone applies, the page shows its form in the address: /<campaign>/<programId>/<formId>/<campaignId?>. That link opens the same page.
    .get('/:slug/:programId(\\d+)/:formId(\\d+)', pageController.renderPage)
    .get('/:slug/:programId(\\d+)/:formId(\\d+)/:campaignId(\\d+)', pageController.renderPage)
    // After applying, the visitor is sent to the thank-you page: the same address with /thank-you on the end.
    .get('/:slug/thank-you', pageController.renderThankYou)
    .get('/:slug/:programId(\\d+)/:formId(\\d+)/thank-you', pageController.renderThankYou)
    .get('/:slug/:programId(\\d+)/:formId(\\d+)/:campaignId(\\d+)/thank-you', pageController.renderThankYou);

  return {
    async handle(request) {
      const url = new URL(request.url);
      const path = stripBasePath(url.pathname, basePath);
      // The public domain shows pages only; the studio and editing API stay on the app's own address.
      if ((isPublicHost(env, url) || url.hostname === 'stayingahead.live') && !PUBLIC_PATHS.test(path)) return notFoundPage();
      // Studio files run through the Worker (wrangler.jsonc run_worker_first) so the check above covers them too.
      if (/^\/(apps|templates|packages)\//.test(url.pathname)) return env.ASSETS.fetch(request);
      const match = router.match(request.method, path);
      if (!match) {
        // Files requested under the public path (e.g. /resources/packages/…css) come from the static assets.
        if (request.method === 'GET' && path !== url.pathname) return env.ASSETS.fetch(new URL(path + url.search, url));
        return json({ error: 'Not found' }, 404);
      }
      try {
        return await match.handler(request, match.params);
      } catch (err) {
        if (err instanceof HttpError) return json({ error: err.message, details: err.details }, err.status);
        console.error(err);
        return json({ error: 'Something went wrong' }, 500);
      }
    },
  };
}

/**
 * What the public domain serves: a page (/<campaign>, or /<campaign>/<programId>/<formId>/<campaignId?>), its thank-you page (the same + /thank-you), its CSS/JS,
 * the application form's calls, and the emailed PDF (/r/<campaign> and /files/…). Everything else there is "not found".
 */
const PUBLIC_PATHS = /^\/(?:(?!studio\/?$)[a-z0-9-]+(?:\/\d+){0,3}(?:\/thank-you)?\/?|packages\/.+|files\/pdfs\/.+|r\/[a-z0-9-]+\/?|api\/forms\/[^/]+\/(?:questionflow|conditionalquestionflow)|api\/geo|api\/leads(?:\/response|\/complete|\/notify)?)$/;

function isPublicHost(env, url) {
  return Boolean(env.PUBLIC_BASE_URL) && new URL(env.PUBLIC_BASE_URL).host === url.host;
}

function notFoundPage() {
  return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Not found</title><p style="font:16px system-ui;text-align:center;margin-top:20vh">This page does not exist.</p>', {
    status: 404,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

/**
 * The address pages are shared on, e.g. https://outskill.com/resources. Set PUBLIC_BASE_URL
 * once the domain is connected; until then links use the address the studio is on.
 */
export function publicBaseUrl(env, request) {
  return (env.PUBLIC_BASE_URL || new URL(request.url).origin).replace(/\/+$/, '');
}

/** "/resources" for https://outskill.com/resources, "" for a bare domain. */
function publicBasePath(env) {
  return env.PUBLIC_BASE_URL ? new URL(env.PUBLIC_BASE_URL).pathname.replace(/\/+$/, '') : '';
}

/**
 * Requests can arrive with the public path (a Worker route on outskill.com/resources/*,
 * or the workers.dev address) or without it (a proxy that strips it). Routing ignores it
 * either way; handlers get the original request, so Cloudflare's visitor info (request.cf) is kept.
 */
function stripBasePath(pathname, basePath) {
  if (!basePath || (pathname !== basePath && !pathname.startsWith(`${basePath}/`))) return pathname;
  return pathname.slice(basePath.length) || '/';
}
