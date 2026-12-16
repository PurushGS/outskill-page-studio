import { LeadValidator } from '../../../../packages/lead-flow/src/LeadValidator.js';
import { normalizeAttribution } from '../../../../packages/attribution/src/attribution.js';
import { parseFormUrl } from '../../../../packages/attribution/src/formats.js';
import { HttpError } from '../http/responses.js';

const UTM_FIELDS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];
/** The WebEngage event sent when an application completes; WebEngage journeys (e.g. the PDF email) trigger on this name. */
export const APPLICATION_EVENT = 'Lead Form Submitted';
const ANSWER_TEXT_MAX = 1000;
const EVENT_DATA_MAX = 10000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Sent with Staying Ahead leads: the backend then enrols the lead in the Staying Ahead community (Circle). */
export const STAYING_AHEAD_SOURCE = 'stayingahead';

/**
 * An application is three steps against the forms backend, the same as the
 * LP Management System and the Staying Ahead site:
 *
 *   createLead    name + email + phone + campaign + UTMs      → lead token
 *                 (checked by the backend's own rules first; the same leadUUID sent again with a new
 *                 email or phone points to a new lead; Staying Ahead leads carry source "stayingahead")
 *   saveResponse  one question's answer (the last one is sent with IsFullySubmitted)
 *   complete      marks the application done                  → what the success screen shows
 *                 (the routing service's redirect first, else the page's own),
 *                 plus the WebEngage event (APPLICATION_EVENT) with the page's part filled in:
 *                 resource link, campaign, form ids and UTMs. The browser adds the form's
 *                 details and fires it at the backend's /leads/webengage/external itself,
 *                 with distinct_id = leadUUID (so it shows in the browser's Network tab)
 *
 * The page's Form URL decides which form and campaign everything goes to.
 * The browser never chooses the form: it is always read from the saved page.
 *
 * Every call made for a visitor takes `visitor` = { ip, country }: the IP goes to the backend (X-Client-IP)
 * so it sees the visitor and not this Worker; `country` is Cloudflare's own guess, used only for the form's
 * country when the backend cannot tell.
 */
export class LeadService {
  /**
   * @param {object} deps
   * @param {FormsApiClient} deps.api
   * @param {PageRepository} deps.pages
   * @param {() => string} [deps.newId]
   * @param {LeadValidator} [deps.validator]
   * @param {string} [deps.publicBaseUrl]  where pages are shared (PUBLIC_BASE_URL); else the request's own address
   * @param {{ redirectFor(formId: number, leadUUID: string): Promise<string> }} [deps.routing]  the lead routing service
   */
  constructor({ api, pages, newId = () => crypto.randomUUID(), validator = new LeadValidator(), publicBaseUrl = '', brand = { id: 'outskill', eventName: APPLICATION_EVENT }, routing = { redirectFor: async () => '' } }) {
    this.api = api;
    this.routing = routing;
    this.brand = brand;
    this.pages = pages;
    this.newId = newId;
    this.validator = validator;
    this.publicBaseUrl = String(publicBaseUrl || '').replace(/\/+$/, '');
  }

  /** The form's questions. Public and read-only, so the page can show them before anyone applies. */
  async questionFlow(formId) {
    const id = Number(formId);
    if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'Invalid form id');
    if (!this.api.canRead) throw new HttpError(503, 'Form questions are not connected yet: FORM_API_URL is not set on the server');
    return this.#backend(() => this.api.questionFlow(id), 'Could not load the form questions');
  }

  /** The extra questions the picked options bring (Founder, Student, "Coding"...). Public and read-only, like the form's questions. */
  async conditionalQuestions(formId, optionIds) {
    const id = Number(formId);
    if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'Invalid form id');
    const options = [...new Set((optionIds || []).map(Number))];
    if (!options.length || options.length > 10 || !options.every((n) => Number.isInteger(n) && n > 0)) throw new HttpError(400, 'optionId[] must be 1 to 10 positive numbers');
    if (!this.api.canRead) throw new HttpError(503, 'Form questions are not connected yet: FORM_API_URL is not set on the server');
    return this.#backend(() => this.api.conditionalQuestions(id, options), 'Could not load the form questions');
  }

  /**
   * Where the visitor is, for the form's country and dial code: the backend finds it from their IP (the same
   * lookup that stores the country on their lead). Without an IP, or if the backend cannot answer, Cloudflare's
   * country is used; with neither, nothing (the form keeps its default).
   */
  async geo(slug, visitor = {}) {
    const { ids } = await this.#livePage(slug);
    let countryCode = '';
    if (visitor.ip && this.api.canRead) {
      try {
        const geo = await this.api.formGeo(ids.programId, ids.formId, visitor.ip);
        countryCode = String(geo?.countryCode || '').toUpperCase();
      } catch (err) {
        console.error('Forms backend could not place the visitor', err.status ?? '', err.message);
      }
    }
    if (!/^[A-Z]{2}$/.test(countryCode)) countryCode = /^[A-Za-z]{2}$/.test(visitor.country || '') ? visitor.country.toUpperCase() : '';
    return { countryCode };
  }

  /**
   * @param {{ formUrl: string, lead: object, attribution: object, honeypot: string, leadUUID?: string }} submission
   *   `leadUUID` is the one this visitor already has: sent again with changed contact details, it points to the new lead
   */
  async createLead(slug, submission, visitor = {}) {
    const { page, ids } = await this.#livePage(slug);
    if (submission.formUrl !== page.campaign.formUrl) {
      // The page was republished with a different form since this visitor loaded it.
      throw new HttpError(409, 'This page was just updated. Please refresh and submit again.');
    }
    const leadUUID = UUID.test(String(submission.leadUUID ?? '')) ? submission.leadUUID : this.newId();
    // Bots fill the hidden field; they get the normal-looking answer but nothing is created.
    if (submission.honeypot) return { leadUUID, token: '' };

    const { valid, errors, lead: checked } = this.validator.validate(submission.lead);
    if (!valid) throw new HttpError(422, 'Please fix the highlighted fields', errors);
    this.#assertWritable();
    const lead = await this.#backendValidation(checked);

    const utm = this.#utm(submission.attribution, page.slug);
    const created = await this.#backend(() => this.api.createLead(ids.formId, {
      name: lead.name,
      email: lead.email,
      phone: lead.phone,
      leadUUID,
      ...(ids.campaignId ? { campaign_id: ids.campaignId } : {}),
      ...(this.brand.id === 'staying-ahead' ? { source: STAYING_AHEAD_SOURCE } : {}),
      ...utm,
    }, { ip: visitor.ip }), 'We could not save your application just now. Please try again in a moment.');
    if (!created.token) {
      console.error('Forms backend created a lead without a token', ids.formId);
      throw new HttpError(503, 'We could not save your application just now. Please try again in a moment.');
    }
    return { leadUUID, token: created.token };
  }

  /** One answer. `body` is the browser's answer payload; only known fields are forwarded. */
  async saveResponse(slug, body, visitor = {}) {
    const { ids } = await this.#livePage(slug);
    if (!body.userJwt) return {}; // the bots' empty token: nothing was created, so nothing to save
    this.#assertWritable();
    const answer = cleanAnswer(body);
    if (!body.leadUUID || answer.questionId == null) throw new HttpError(400, 'Answer needs leadUUID and questionId');
    const data = await this.#backend(() => this.api.saveResponse(ids.formId, body.leadUUID, body.userJwt, answer, { ip: visitor.ip }), 'We could not save your answer. Please try again.');
    return { formsApplicationId: data.formsApplicationId ?? null, formsApplicationMetadataId: data.formsApplicationMetadataId ?? null };
  }

  /** Marks the application complete and returns what the success screen shows (the page's links and redirect). */
  async complete(slug, body, origin = '', visitor = {}) {
    const { page, ids } = await this.#livePage(slug);
    // The redirect URL is set in the studio (Campaign tab); the backend's answer has none.
    const result = { resources: (page.integrations?.resources || []).filter((r) => r.url), whatsappUrl: realLink(page.integrations?.whatsappCommunityUrl), redirectUrl: page.campaign.redirectUrl || '' };
    if (!body.userJwt) return result;
    this.#assertWritable();
    if (!body.leadUUID) throw new HttpError(400, 'Body must include leadUUID');
    await this.#backend(() => this.api.completeApplication(body.leadUUID, body.userJwt, { ip: visitor.ip }), 'We could not finish your application. Please try again.');
    // The routing service decides first (it reads the lead's saved answers and country); the page's own redirect is the fallback.
    const routed = UUID.test(String(body.leadUUID)) ? await this.routing.redirectFor(ids.formId, body.leadUUID) : '';
    return { ...result, ...(routed ? { redirectUrl: routed } : {}), webengage: this.#webengageEvent(page, ids, body, origin) };
  }

  /**
   * The event WebEngage journeys use for follow-up comms, with what only the
   * server knows. The browser adds the form's details (name, email, phone,
   * answers) and sends it, so a failure there never affects the application.
   */
  #webengageEvent(page, ids, body, origin) {
    const base = this.publicBaseUrl || String(origin).replace(/\/+$/, '');
    const pdf = page.integrations?.emailPdf;
    const firstResource = (page.integrations?.resources || []).find((r) => r.url);
    const eventData = {
      ...(this.brand.id === 'staying-ahead' ? { brand: this.brand.id, domain: new URL(base).hostname } : {}),
      // The emailed PDF's short link: it always opens the page's current PDF.
      resource_url: pdf?.key ? `${base}/r/${page.slug}` : firstResource?.url || '',
      resource_name: pdf?.name || firstResource?.label || '',
      page_url: `${base}/${page.slug}`,
      campaign: page.slug,
      campaign_name: page.campaign.name || '',
      format: page.campaign.format || '',
      program_id: ids.programId,
      form_id: ids.formId,
      ...(ids.campaignId ? { campaign_id: ids.campaignId } : {}),
      whatsapp_url: realLink(page.integrations?.whatsappCommunityUrl),
      ...this.#utm(body.attribution, page.slug),
    };
    return { url: this.api.webengageUrl, eventName: this.brand.eventName, eventData };
  }

  /**
   * Fallback for the WebEngage event: the browser sends it here when its own
   * call to the backend failed or was blocked (ad blockers often block
   * "webengage" addresses). Only the application event, for a lead on a live
   * page, is forwarded, and it is tried twice.
   */
  async notify(slug, body) {
    await this.#livePage(slug);
    if (body.eventName !== this.brand.eventName) throw new HttpError(400, `Only the "${this.brand.eventName}" event is accepted`);
    if (!UUID.test(String(body.distinct_id || ''))) throw new HttpError(400, 'distinct_id must be the leadUUID');
    if (!body.eventData || typeof body.eventData !== 'object' || JSON.stringify(body.eventData).length > EVENT_DATA_MAX) throw new HttpError(400, 'eventData must be an object of at most 10 KB');
    const event = { eventName: body.eventName, distinct_id: body.distinct_id, email: body.email, eventTime: validTime(body.eventTime), eventData: { ...body.eventData, ...(this.brand.id === 'staying-ahead' ? { brand: this.brand.id, domain: new URL(this.publicBaseUrl).hostname } : {}) } };
    for (let attempt = 1; ; attempt++) {
      try {
        await this.api.webengageEvent(event);
        return { ok: true };
      } catch (err) {
        console.error('WebEngage event failed', attempt, err.status ?? '', err.message);
        if (attempt === 2) throw new HttpError(503, 'Could not send the event');
      }
    }
  }

  async #livePage(slug) {
    const page = await this.pages.get(slug);
    if (page.unpublished) throw new HttpError(410, 'This page is no longer accepting applications.');
    const ids = parseFormUrl(page.campaign?.formUrl);
    if (!ids) throw new HttpError(409, 'This page is not set up for applications yet. Publish it from the studio first.');
    return { page, ids };
  }

  /**
   * The backend's own checks (disposable and role-based emails, and so on), on top of ours.
   * Only its explicit "not valid" answer (422) stops the sign-up; if it cannot be reached or answers
   * anything else, the sign-up goes on with our own validated values.
   */
  async #backendValidation(lead) {
    try {
      const data = await this.api.validateLead({ name: lead.name, email: lead.email, phone: lead.phone, country: lead.country });
      return { ...lead, ...(data?.normalized ?? {}) };
    } catch (err) {
      if (err.status === 422 && err.data?.errors && Object.keys(err.data.errors).length) throw new HttpError(422, 'Please fix the highlighted fields', err.data.errors);
      return lead;
    }
  }

  #assertWritable() {
    if (!this.api.canWrite) throw new HttpError(503, 'Applications are not connected yet: FORM_API_URL and FORMS_API_TOKEN must be set on the server');
  }

  /**
   * The visit that converted, as the snake_case fields the backend knows.
   * utm_campaign always starts with the page's slug. If the visitor's link also
   * had a utm_campaign of its own, it follows after a slash: "slug/example".
   * (Our own tracked links carry the slug itself, which is sent once.)
   */
  #utm(attribution, slug) {
    const touch = normalizeAttribution(attribution);
    const utm = Object.fromEntries(UTM_FIELDS.filter((key) => touch[key]).map((key) => [key, touch[key]]));
    const own = String(touch.utm_campaign ?? '').trim();
    return { ...utm, utm_campaign: own && own.toLowerCase() !== slug ? `${slug}/${own}` : slug };
  }

  async #backend(call, friendlyMessage) {
    try {
      return await call();
    } catch (err) {
      console.error('Forms backend failed', err.status ?? '', err.message);
      throw new HttpError(503, friendlyMessage);
    }
  }
}

/** Only the fields the backend's response API takes, with sane sizes. */
function cleanAnswer(body) {
  const text = (value) => String(value ?? '').slice(0, ANSWER_TEXT_MAX);
  // Like the application form: custom questions are stored by their text (no option id), standard ones keep the option id.
  // No row ids are forwarded: the backend finds the lead's row for each question itself, so a changed answer updates in place
  // and one answer can never overwrite another question's row.
  const custom = /^CUSTOM_/.test(String(body.questionType));
  return {
    questionId: body.questionId,
    formsQuestionIdentityId: body.formsQuestionIdentityId,
    questionType: body.questionType,
    questionCategory: body.questionCategory,
    responses: (Array.isArray(body.responses) ? body.responses : []).slice(0, 20).map(text),
    ...(custom ? { optionIds: [] } : Array.isArray(body.optionIds) ? { optionIds: body.optionIds.slice(0, 20) } : {}),
    IsFullySubmitted: body.IsFullySubmitted === true,
  };
}

/**
 * Templates ship with "…REPLACE_WITH_COMMUNITY_INVITE" until the editor pastes
 * the real invite. Such a link is treated as not set: no button, and the
 * thank-you screen does not send people to a broken invite.
 */
export function realLink(url) {
  return url && !/REPLACE_WITH/i.test(url) ? url : '';
}

/** The browser's event time if it is a real date, else now. */
function validTime(value) {
  const time = Date.parse(value);
  return Number.isNaN(time) ? new Date().toISOString() : new Date(time).toISOString();
}
