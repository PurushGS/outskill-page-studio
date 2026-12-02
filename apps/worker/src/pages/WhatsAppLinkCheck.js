const WHATSAPP_HOSTS = /(^|\.)(whatsapp\.com|wa\.me)$/i;
const MAX_HOPS = 5;

/**
 * Where a "WhatsApp community" link really goes. Short links (links.….com/ABC)
 * are followed hop by hop, so a link that opens some other website instead of
 * WhatsApp is caught when the page is published, not after people apply.
 *
 * Only a definite answer counts: a link that ends on a page outside WhatsApp.
 * If the link can't be followed (network error, timeout, an error status), the
 * check gives way so a flaky short-link service never blocks publishing.
 */
export class WhatsAppLinkCheck {
  /** @param {{ fetch?: typeof fetch, timeoutMs?: number }} [deps] */
  constructor({ fetch: fetchImpl = (...args) => fetch(...args), timeoutMs = 4000 } = {}) {
    this.fetch = fetchImpl;
    this.timeoutMs = timeoutMs;
  }

  /** @returns {Promise<string>} the host the link ends on when that is not WhatsApp, else '' */
  async wrongDestination(link) {
    let url;
    try {
      url = new URL(link);
    } catch {
      return '';
    }
    for (let hop = 0; hop <= MAX_HOPS; hop++) {
      if (WHATSAPP_HOSTS.test(url.hostname)) return '';
      let response;
      try {
        response = await this.fetch(url.href, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(this.timeoutMs) });
      } catch {
        return '';
      }
      const location = response.headers.get('Location');
      if (response.status >= 300 && response.status < 400 && location) {
        url = new URL(location, url);
        continue;
      }
      return response.ok ? url.hostname : '';
    }
    return '';
  }
}
