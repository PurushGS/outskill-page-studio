import { HttpError } from '../http/responses.js';

/** Registers public campaign routes. Deleting routes is deliberately not supported here. */
export class SlugSyncClient {
  constructor({ baseUrl = '', token = '', fetchImpl = (...args) => fetch(...args), wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), timeoutMs = 5000 } = {}) {
    this.baseUrl = baseUrl;
    this.token = token;
    this.fetch = fetchImpl;
    this.wait = wait;
    this.timeoutMs = timeoutMs;
  }

  async register(slug) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new HttpError(422, 'Invalid campaign slug');
    let endpoint;
    try {
      const base = new URL(this.baseUrl);
      if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash || !this.token) throw new Error();
      endpoint = `${base.href.replace(/\/+$/, '')}/slugs`;
    } catch {
      throw new HttpError(503, 'Campaign routing is not configured yet');
    }
    // Upserts are idempotent: a timed-out write can be retried without duplicate routes.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      let status = 0;
      try {
        const response = await this.fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Studio-Sync-Token': this.token },
          body: JSON.stringify({ slug }),
          redirect: 'error',
          signal: AbortSignal.timeout(this.timeoutMs),
        });
        status = response.status;
        await response.body?.cancel();
      } catch {
        // Do not expose endpoint credentials or provider response text to the browser/logs.
      }
      if (status === 200) return;
      if (![0, 429, 500, 502, 503, 504].includes(status) || attempt === 2) break;
      await this.wait(250 * (2 ** attempt));
    }
    throw new HttpError(503, 'Could not register the campaign URL. Your page changes were not published; please try again');
  }
}
