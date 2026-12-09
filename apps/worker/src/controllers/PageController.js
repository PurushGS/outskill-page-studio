import { findBrand } from '../../../../packages/brands/src/brands.js';
import { htmlResponse, json, messageHtml, readJson } from '../http/responses.js';
import { realLink } from '../leads/LeadService.js';

/** Public page rendering plus the studio's endpoints for page JSON. */
export class PageController {
  constructor({ pages, pageService, renderer, thankYou, auth }) {
    this.pages = pages;
    this.pageService = pageService;
    this.renderer = renderer;
    this.thankYou = thankYou;
    this.auth = auth;
  }

  renderPage = async (request, { slug }) => {
    // Templates open in the studio as starting designs; only published pages are on the web.
    const page = await this.pages.findSaved(slug);
    // A renamed page's old link (and its /<programId>/<formId> form) opens the new one. Not a permanent redirect: the name could change again.
    if (page && page.slug !== slug) {
      const url = new URL(request.url);
      url.pathname = url.pathname.replace(`/${slug}`, `/${page.slug}`);
      return new Response(null, { status: 302, headers: { Location: url.toString(), 'Cache-Control': 'public, max-age=60' } });
    }
    if (!page) return htmlResponse(messageHtml('Page not found', `No page called “${cleanSlug(slug)}”.`), { status: 404, headers: { 'Cache-Control': 'no-store' } });
    if (page.unpublished) {
      return htmlResponse(messageHtml('This page is no longer available', 'The campaign has ended. Check the latest video or post for a new link.'), { status: 404, headers: { 'Cache-Control': 'no-store' } });
    }
    // Short cache so studio edits show up within a minute, while traffic spikes from a video still hit the edge cache.
    return htmlResponse(this.renderer.render(page), { headers: { 'Cache-Control': 'public, max-age=60' } });
  };

  /**
   * The thank-you page a landing page opens after a sign-up: the same design
   * on every page, counting down to the page's Redirect URL or WhatsApp community.
   */
  renderThankYou = async (request, { slug }) => {
    const page = await this.pages.findSaved(slug);
    if (page && page.slug !== slug) {
      const url = new URL(request.url);
      url.pathname = url.pathname.replace(`/${slug}`, `/${page.slug}`);
      return new Response(null, { status: 302, headers: { Location: url.toString(), 'Cache-Control': 'public, max-age=60' } });
    }
    if (!page || page.unpublished) return htmlResponse(messageHtml('Page not found', `No page called “${cleanSlug(slug)}”.`), { status: 404, headers: { 'Cache-Control': 'no-store' } });
    const next = { whatsappUrl: realLink(page.integrations?.whatsappCommunityUrl), redirectUrl: page.campaign?.redirectUrl || '', brand: findBrand(page.brand || 'outskill') };
    return htmlResponse(this.thankYou.render(next), { headers: { 'Cache-Control': 'public, max-age=60' } });
  };

  #routingNotice() {
    if (this.pageService.publisher) return { routingNotice: 'Cache refresh pending.' };
    return this.pageService.slugSync ? { routingNotice: 'The campaign URL is registered. A new link may take a few seconds to become available.' } : {};
  }

  list = async (request) => {
    const format = new URL(request.url).searchParams.get('format');
    const pages = await this.pages.list();
    return json({ pages: format ? pages.filter((p) => p.format === format) : pages });
  };

  get = async (_request, { slug }) => json(await this.pages.get(slug));

  template = async (_request, { slug }) => json(this.pages.template(slug));

  create = async (request) => {
    this.auth.assert(request);
    const page = await this.pageService.create(await readJson(request));
    return json({ ok: true, ...this.#routingNotice(), url: `/${page.slug}`, page }, 201);
  };

  save = async (request, { slug }) => {
    this.auth.assert(request);
    const page = await this.pageService.update(slug, await readJson(request));
    return json({ ok: true, ...this.#routingNotice(), url: `/${slug}`, page });
  };

  /** Publishes the page at the link made from its new campaign name; the old link keeps working. */
  rename = async (request, { slug }) => {
    this.auth.assert(request);
    const page = await this.pageService.rename(slug, await readJson(request));
    return json({ ok: true, ...this.#routingNotice(), url: `/${page.slug}`, page, previousSlug: slug });
  };

  unpublish = async (request, { slug }) => {
    this.auth.assert(request);
    const page = await this.pageService.unpublish(slug);
    return json({ ok: true, page });
  };
}

function cleanSlug(slug) {
  return slug.replace(/[^a-z0-9-]/gi, '');
}
