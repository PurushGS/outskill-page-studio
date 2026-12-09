import { HttpError } from '../http/responses.js';
import { findBrand } from '../../../../packages/brands/src/brands.js';
import { realLink } from '../leads/LeadService.js';

export class S3Publisher {
  constructor(env, renderer, thankYou) {
    this.url = env.STUDIO_PUBLISH_URL;
    this.token = env.STUDIO_PUBLISH_TOKEN;
    this.renderer = renderer;
    this.thankYou = thankYou;
  }

  async publish(page, aliases = []) {
    const slug = page.slug;
    const thanks = this.thankYou.render({ brand: findBrand(page.brand), whatsappUrl: realLink(page.integrations?.whatsappCommunityUrl), redirectUrl: page.campaign?.redirectUrl || '' });
    await this.write('publish', { slug, page: 'thank-you', html: thanks });
    await this.write('publish', { slug, page: 'campaign', html: this.renderer.render({ ...page, staticCampaign: true }) });
    for (const alias of aliases) {
      for (const kind of ['thank-you', 'campaign']) {
        const path = '/' + encodeURIComponent(slug) + (kind === 'thank-you' ? '/thank-you' : '');
        await this.write('publish', { slug: alias, page: kind, html: '<!doctype html><meta charset="utf-8"><script>location.replace(' + JSON.stringify(path) + '+location.search+location.hash)</script><a href="' + path + '">Continue</a>' });
      }
    }
  }

  unpublish(slug) {
    return this.write('unpublish', { slug });
  }

  async write(action, body) {
    if (!this.token) throw new HttpError(503, 'Studio publishing credentials are missing');
    let response;
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 30000);
    try {
      response = await fetch(new URL(action, this.url).href, { method: 'POST', redirect: 'manual', signal: abort.signal,
        headers: { 'Content-Type': 'application/json', 'X-Studio-Sync-Token': this.token }, body: JSON.stringify(body) });
    } catch (error) {
      console.error('S3 publishing transport failure', error.name, error.message);
      throw new HttpError(502, 'Publishing service unavailable. Retry to finish publishing both pages.');
    } finally {
      clearTimeout(timeout);
    }
    const receipt = await response.json().catch(() => null);
    if (response.status !== 200 || receipt?.ok !== true || receipt.slug !== body.slug) {
      throw new HttpError(502, 'Publishing service did not confirm ' + (body.page || action) + ' (HTTP ' + response.status + '). Retry after checking the endpoint.');
    }
  }
}
