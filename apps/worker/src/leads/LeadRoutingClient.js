/**
 * The lead routing service: where a finished lead should go, picked by rules from the lead's saved
 * answers and country (the same call the application form makes after it completes).
 *
 *   GET {LEAD_ROUTING_URL}/route-redirect?formId=&leadUUID=   → { redirectUrl: string | null, ruleId }
 *
 * Called from the Worker, so the routing service's browser-origin (CORS) list does not matter.
 * It never throws: no address, an error, a timeout or "no rule" all give '' and the page's own
 * redirect is used instead.
 */
export class LeadRoutingClient {
  constructor({ baseUrl = '', timeoutMs = 8000, fetchImpl = (...args) => fetch(...args) } = {}) {
    this.baseUrl = String(baseUrl || '').trim().replace(/\/+$/, '');
    this.timeoutMs = timeoutMs;
    this.fetch = fetchImpl;
  }

  /** @returns {Promise<string>} a web link, or '' when routing has no answer */
  async redirectFor(formId, leadUUID) {
    if (!this.baseUrl) return '';
    try {
      const response = await this.fetch(`${this.baseUrl}/route-redirect?formId=${encodeURIComponent(formId)}&leadUUID=${encodeURIComponent(leadUUID)}`, {
        headers: { 'User-Agent': 'page-studio-worker', Accept: 'application/json' },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!response.ok) return '';
      const data = await response.json().catch(() => ({}));
      return typeof data?.redirectUrl === 'string' && /^https?:\/\//i.test(data.redirectUrl) ? data.redirectUrl : '';
    } catch (err) {
      console.error('Lead routing failed', err.message);
      return '';
    }
  }
}
