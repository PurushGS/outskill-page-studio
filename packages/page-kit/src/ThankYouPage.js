import { html, raw, safeUrl } from './core/html.js';

const WHATSAPP_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 20.5l1.3-4.2A8.5 8.5 0 1 1 8 19.3z"/><path d="M9.2 8.6c.2-.5.5-.5.8-.5h.5c.2 0 .4.1.5.4l.7 1.7c.1.2 0 .4-.1.6l-.5.6c-.1.1-.1.3 0 .5.6 1 1.4 1.8 2.4 2.4.2.1.4.1.5 0l.6-.6c.2-.2.4-.2.6-.1l1.6.8c.2.1.3.3.3.5v.5c0 .4-.2.8-.6 1-.6.3-1.4.4-2.3.1-2.3-.8-4.2-2.7-5-5-.3-.9-.2-1.7 0-2.3z"/></svg>';
const CLOCK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';

/**
 * The page every landing page opens after someone signs up, the same on all
 * of them: "Thank you", when the resource arrives, then a 5-second countdown
 * to the next step. The next step is the page's Redirect URL if it has one,
 * else its WhatsApp community; with neither, the countdown and button are left out.
 * The brand's name (and logo, if it has one) replaces "Outskill" for other brands.
 * The look is styles/thank-you.css; the countdown is client/thank-you.js.
 */
export class ThankYouPage {
  static SECONDS = 5;

  /** @param {{ assetBase?: string }} deps  origin prefix for /packages/... URLs, as for PageRenderer */
  constructor({ assetBase = '' } = {}) {
    this.assetBase = assetBase;
  }

  /**
   * @param {{ whatsappUrl?: string, redirectUrl?: string, brand?: { label: string, logo?: string } }} next
   *   where the visitor goes after the countdown, and whose page it is
   * @returns {string} a complete HTML document
   */
  render({ whatsappUrl = '', redirectUrl = '', brand = { label: 'Outskill' } } = {}) {
    const name = brand.label;
    const isLink = (url) => /^https?:\/\//i.test(url || '');
    const redirect = isLink(redirectUrl);
    const goUrl = redirect ? redirectUrl : isLink(whatsappUrl) ? whatsappUrl : '';
    const seconds = ThankYouPage.SECONDS;
    return `${html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<title>Thank you | ${name}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fira+Sans:wght@400;500;600&display=swap">
<link rel="stylesheet" href="${this.assetBase}/packages/page-kit/styles/thank-you.css">
</head>
<body>
<div class="o-thanks" id="o-thanks" data-go-url="${goUrl}" data-seconds="${seconds}">
  <div class="o-th-bg" aria-hidden="true"></div>
  <header class="o-th-head">${brand.logo ? html`<img class="o-th-logo" src="${safeUrl(brand.logo)}" alt="${name}">` : html`<span class="o-th-wm">${name}</span>`}</header>
  <main class="o-th-wrap"><section class="o-th-card" aria-labelledby="o-th-t">
    <div class="o-th-l">
      <p class="o-th-k">Sign-up complete</p>
      <h1 class="o-th-t" id="o-th-t">Thank you for signing up.</h1>
      <p class="o-th-p">We’ve shared the resource to your email and WhatsApp.</p>
      <p class="o-th-wait">${raw(CLOCK_ICON)}<span>It might take up to <mark>10–15 minutes</mark> to reach you.</span></p>
      <p class="o-th-p2">You’re a valuable ${name} learner for us.${redirect ? ' We’re taking you to the next step.' : goUrl ? ' We’re redirecting you to the world’s largest AI community.' : ''}</p>
    </div>
    <div class="o-th-r">
      <dl class="o-th-dt">
        <div><dt>Resource</dt><dd>Sent</dd></div>
        <div><dt>Sent to</dt><dd>Email and WhatsApp</dd></div>
        <div><dt>Arrives in</dt><dd class="hl">10–15 minutes</dd></div>
        ${goUrl ? html`<div><dt>Next</dt><dd>${redirect ? 'Your next step' : `${name} AI community`}</dd></div>` : ''}
      </dl>
      ${goUrl ? html`<div class="o-th-go">
        <p class="o-th-cd"><span class="o-th-ring" aria-hidden="true"><svg viewBox="0 0 100 100"><circle class="tr" cx="50" cy="50" r="44"/><circle class="pr" cx="50" cy="50" r="44"/></svg><b class="o-th-n" id="o-th-n">${seconds}</b></span><span>Redirecting in <b id="o-th-s">${seconds} seconds</b></span></p>
        <a class="o-th-btn" id="o-th-btn" href="${safeUrl(goUrl)}">${redirect ? 'Continue' : html`${raw(WHATSAPP_ICON)}Join the WhatsApp community`}</a>
        <p class="o-th-foot">If nothing happens, tap the button above.</p>
      </div>` : ''}
    </div>
  </section></main>
</div>
<script type="module" src="${this.assetBase}/packages/page-kit/src/client/thank-you.js"></script>
</body>
</html>`}`;
  }
}
