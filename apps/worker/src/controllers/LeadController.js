import { json, readJson, HttpError } from '../http/responses.js';
import { VERIFIED_VIEWER_IP } from '../http/StayingAheadOrigin.js';

/** HTTP edge of LeadService: parses the request, never contains business rules. */
export class LeadController {
  constructor({ leadService }) {
    this.leadService = leadService;
  }

  questionFlow = async (_request, { formId }) => {
    const flow = await this.leadService.questionFlow(formId);
    return json(flow, 200, { 'Cache-Control': 'public, max-age=60' });
  };

  /** GET /api/forms/:formId/conditionalquestionflow?optionId[]=1&optionId[]=2 */
  conditionalQuestions = async (request, { formId }) => {
    const optionIds = new URL(request.url).searchParams.getAll('optionId[]');
    const questions = await this.leadService.conditionalQuestions(formId, optionIds);
    return json(questions, 200, { 'Cache-Control': 'public, max-age=60' });
  };

  /** GET /api/geo?slug=<page>: where this visitor is. Never cached: every visitor gets their own answer. */
  geo = async (request) => {
    const slug = new URL(request.url).searchParams.get('slug');
    if (!slug) throw new HttpError(400, 'slug is required');
    return json(await this.leadService.geo(slug, this.#visitor(request)), 200, { 'Cache-Control': 'private, no-store' });
  };

  create = async (request) => {
    const body = await this.#body(request);
    if (!body.lead) throw new HttpError(400, 'Body must include slug and lead');
    return json(await this.leadService.createLead(body.slug, body, this.#visitor(request)), 201);
  };

  saveResponse = async (request) => {
    const [slug, body] = await this.#slugAnd(request);
    return json(await this.leadService.saveResponse(slug, body, this.#visitor(request)));
  };

  notify = async (request) => json(await this.leadService.notify(...await this.#slugAnd(request)));

  // The request's own address is the fallback for links in the WebEngage event when PUBLIC_BASE_URL is not set.
  complete = async (request) => {
    const [slug, body] = await this.#slugAnd(request);
    return json(await this.leadService.complete(slug, body, new URL(request.url).origin, this.#visitor(request)));
  };

  /**
   * Who is asking. Cloudflare puts the visitor's address in CF-Connecting-IP (and their country in request.cf);
   * behind CloudFront that is CloudFront's address, so the origin check passes on the visitor's own (VERIFIED_VIEWER_IP).
   * The backend needs the address to find the country and for the ad-conversion events.
   */
  #visitor(request) {
    const ip = request.headers.get(VERIFIED_VIEWER_IP) || request.headers.get('CF-Connecting-IP') || '';
    return { ip: ip.trim(), country: String(request.cf?.country || '') };
  }

  async #slugAnd(request) {
    const body = await this.#body(request);
    return [body.slug, body];
  }

  async #body(request) {
    const body = await readJson(request);
    if (!body || typeof body !== 'object' || !body.slug) throw new HttpError(400, 'Body must include slug');
    return body;
  }
}
