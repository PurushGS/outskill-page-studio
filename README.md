# Page Studio

Campaign landing pages for every channel: YouTube, Instagram, X, LinkedIn, Facebook and WhatsApp. Ashutosh picks a format, edits a page in **/studio** without engineering help, and publishes. Every page carries an inline application form. He pastes the application **Form URL** (`https://applications.growthschool.io/<programId>/<formId>/<campaignId>`) once, and the page then shows that form's own questions and sends every application to that form and campaign in our application backend, the same way the LP Management System does.

```
Post / video / bio link → https://<site>/<slug>?utm_source=…&utm_campaign=…&utm_content=<post>
                            ▼
   Page with inline form.  Form URL …/5122/24542/19240  =  program 5122 · form 24542 · campaign 19240
                            │  GET /api/geo                        → the form starts with the visitor's country and dial code
                            │  GET /api/forms/24542/questionflow   → the form's questions are shown
                            │  GET /api/forms/24542/conditionalquestionflow → the extra questions some answers bring
                            ▼
   Name + email + phone valid  →  POST /api/leads            →  lead created (form 24542, campaign 19240, utm_*)
                                                               (a new email or phone later: the same leadUUID points to a new lead)
   each question answered      →  POST /api/leads/response   →  answer saved
   Submit                      →  last answer (fully submitted) + POST /api/leads/complete
                            ▼
      Thank-you page → the lead routing service's redirect, else the page's own Redirect URL, else the WhatsApp community
```

The Worker calls the application backend (`FORM_API_URL`) for all of this (`apps/worker/src/leads/FormsApiClient.js`) and the lead routing service (`LEAD_ROUTING_URL`, `LeadRoutingClient.js`). The browser never talks to the backend directly and never chooses the form. Every call made for a visitor carries their IP to the backend (`X-Client-IP`, from Cloudflare's `CF-Connecting-IP`), so the backend sees the visitor and not this Worker.

> **Setup needed:** the Worker needs the backend address and token from its environment: `FORM_API_URL` (a Worker variable) and `FORMS_API_TOKEN` (`npx wrangler secret put FORMS_API_TOKEN`); locally both go in `.dev.vars`. Without them, pages work but the form's questions and applications are refused with "not connected". Also set `LEAD_ROUTING_URL` (a Worker variable, `https://lead-routing-service.growthschool.io`): without it, no one is routed and the page's own Redirect URL is used.

## For Ashutosh: making and changing pages

You never deploy anything. **Publish** in the studio is all it takes to put a page live.

1. **First time only:** open the studio link your engineer sent you (`https://…/studio#token=…`). It signs you in on this browser. Bookmark the page it opens.
2. **Pick a format** at the top left (YouTube, Instagram, X…). The number shows how many pages that format has.
   - If it has pages, pick one from **Page**.
   - If it has none, the template opens as a new page, ready to edit.
   - **+ New page** starts a new page in the selected format with the design you're looking at.
   - **Duplicate** copies the page you're on into a new page with everything kept (application form, PDF, links, redirect). Rename the campaign, which makes the new link, then Publish. In the Content list, **⧉** copies a single section right below itself.
   - **The Outskill guide page is the default design** (the guide itself is the landing page): Outskill logo at the top, video thumbnail beside the title, the first two steps open, the sign-up card below them, and every other step blurred until someone applies. Open **Guide page · Showcase** (or pick a format with no pages yet) and press **+ New page**. Its sections are Guide card, Guide steps, the application form (Look: Guide) and Locked steps. Set **How many steps are open** in Guide steps (2 by default).
   - **After someone applies** (every page): "Thanks for signing up!" with the resource text, a 3, 2, 1 countdown, then the WhatsApp community opens (Campaign tab → WhatsApp community invite link; the templates use https://links.stayingahead.com/SA-RC).
   - **The Outskill library design** (dark hero, colour cards, white form card): open **Workflow library · Showcase** under YouTube, then press **+ New page**. Its sections are the "Showcase · …" blocks; each light or dark section can be switched under **Section colour**. The application form uses its **Showcase** look (form block → **Look**).
3. On the **Campaign** tab of a new page:
   - Type the **campaign name**. The page link is made from it (`AI Jobs · Nov 2026` → `/ai-jobs-nov-2026`) and cannot change after publishing. Renaming the campaign later keeps the same link.
   - Choose the **Application form** from the list (YouTube, Instagram, LinkedIn, X, YouTube IPs, Instagram IPs; IND or INTL). The form link (`https://applications.growthschool.io/1426/<formId>`) is built for you. It's required, and you can change it later. The form's questions appear under it and in the preview. The list lives in `packages/attribution/src/applicationForms.js`; change the forms or program there.
   - The campaign ID is the page link, filled in automatically.
   - **Redirect URL** (optional, under Page link): after someone applies they see a thank-you, a 5-second countdown and a Continue button, then are sent to this link. Leave it empty to show the resource links and the WhatsApp button instead.
   - **PDF sent by email:** Upload PDF (up to 25 MB). It's stored in the R2 bucket `outskill-page-files` and served at `/files/…`. Emails use the page's short link `/r/<campaign-name>`, which always opens the current PDF, so Replace PDF also reaches people with older emails.
   - Add the **resource links** people get after applying and the **WhatsApp community link**. With a WhatsApp link (and no Redirect URL), the thank-you screen counts down 5 seconds and then opens the community. "Stay on this page", or clicking any button there, stops the countdown.
4. **Content**: click any text or icon in the preview to edit it. Move sections with ↑ ↓, remove with ✕, add with **+ Add section**. The application form has a 🔒: it stays on every page.
5. **Style**: palettes, colours, fonts, corner roundness. Check **Mobile** before publishing.
6. Press **Publish** (⌘S). The green bar gives you the **tracked link** for that format. Paste it in the post, video description or bio.
7. **One link per post:** on the Campaign tab, under "Tracked link to share", type a short name for the post (e.g. `jobs-video-1`, `story-nov-20`) and copy that link. Each application then records which post it came from.

**Campaign over?** Press **Unpublish**. Visitors see "This page is no longer available" and the form stops taking applications. The page stays in the studio, marked *(unpublished)*. **Publish again** brings it back at the same link.

Undo (button or ⌘Z) goes back one change at a time. If Publish asks for a password, open your studio link once more.

## For engineers

```bash
cp .dev.vars.example .dev.vars                          # STUDIO_TOKEN=dev-token for local use
npm test                                                 # node:test, no install needed (Node 20+)
npx wrangler dev                                         # http://localhost:8787/studio#token=dev-token
```

### Layout

```
packages/                      reusable libraries: no build step, no dependencies
  page-kit/                    JSON → HTML page builder
    src/core/                  Component, ComponentRegistry, PageRenderer, PageValidator, html + media helpers
    src/components/            Header, GuideHero, Hero, Checklist, ToolStrip, GuideLibrary, TopVideos,
                               ShortsRow, FeatureGrid, LeadForm (application form), Faq, Footer
    src/theme/, src/icons/     theming and icons
    styles/page-kit.css        mobile-first styles driven by theme variables
  lead-flow/                   application form behaviour (validation shared with the server, submit, success screen)
  attribution/                 formats (YT/IG/X/LI/FB/WA), source resolution, tracked links, first-touch collector
apps/
  worker/                      Cloudflare Worker
    pages/                     PageRepository (KV + bundled templates), PageService (create/update rules)
    leads/                     LeadService (create lead → answers → complete) + FormsApiClient (the backend)
    controllers/, http/        HTTP layer: routing, auth, request context (device, geo)
  studio/                      the editor: PageStore (state, undo, drafts), panels, live preview
templates/<slug>/page.json     bundled starter pages (outskill-ai-resources is the base template)
scripts/                       new-page.js, setup-cloudflare.js
tests/                         libraries, every block, Worker end-to-end (create page → questions → lead → answers → complete, against a fake backend)
```

### Formats, form URLs and campaigns

- Formats live in `packages/attribution/src/formats.js`. Adding a channel means adding one entry.
- Each page has `campaign: { format, name, id, formUrl, redirectUrl? }`. The editor pastes `formUrl` in the studio. Any host works (`applications.growthschool.io`, `applications.outskill.com`). The path is numbers only: **program ID / form ID / campaign ID**, where the campaign ID is optional, so `…/1426/17216` is valid (`parseFormUrl` in `formats.js`). Without a campaign ID, no `campaign_id` is sent to the backend. `id` is set by the server to the page link (it becomes `utm_campaign` in tracked links) and is not edited. Several pages may share one form URL. It can be edited; the format cannot.
- The page slug is made from the campaign name on first publish (`slugify`) and is fixed afterwards. A name whose link already exists gets `409`. Every page must contain exactly one application form.

### How applications reach the backend (engineering)

The same calls as the LP Management System, made by the Worker with the `FORMS_API_TOKEN` secret (`FORM_API_URL` is the backend address; both come from the environment only, with no defaults in the code):

| Step | Backend call | Sent |
|---|---|---|
| Country | `GET /forms/form?programId=&form_id=` | none; header `X-Client-IP`. Returns the visitor's `countryCode` and `callingCode` (found from their IP). Cloudflare's country is the fallback |
| Questions | `GET /forms/:formId/questionflow` | none (read-only, public) |
| Extra questions | `GET /forms/:formId/conditionalquestionflow?optionId[]=` | the option ids picked on the standard question and on follow-ups marked `allowConditionality` (Founder, Student, "Coding"). Read-only |
| Check | `POST /leads/validate` | `name`, `email`, `phone`, `country`. The backend's own rules (disposable and role-based emails…). Only its explicit "not valid" (422) stops a sign-up; any other failure lets it through |
| Lead | `POST /leads?formId=` | `name`, `email`, `phone` (E.164), `leadUUID`, `campaign_id`, `utm_source/medium/content/term` and `utm_campaign` (= the page slug, plus `/<link's own>` if it has one), `source: "stayingahead"` for the Staying Ahead brand only (the backend then enrols the lead in the community). Header `X-Client-IP`. Returns the lead's token |
| Answers | `POST /leads/form/responses?formId=&leadUUID=` | `questionId`, `responses`, `optionIds` (none for custom questions), …, `IsFullySubmitted`; header `gs-forms-user-auth-token`. No row ids: the backend finds the lead's row for each question, so a changed answer updates in place |
| Complete | `PATCH /leads/application/completed?leadUUID=` | none. Returns no redirect URL |
| Redirect | `GET {LEAD_ROUTING_URL}/route-redirect?formId=&leadUUID=` | the routing service picks a rule from the lead's saved answers and country. Asked after the application is complete. Returns `redirectUrl` (null when no rule matches) |

- The lead is created in the background as soon as name, email and phone are valid, and answers are sent one by one as they are given, so someone who leaves half way is still captured. If the email or phone change afterwards, the browser sends the same `leadUUID` again: the backend points it to a new lead, and the answers given so far are sent to that one too. The answer that completes the form (the one after which every shown question is answered) is held back, and Submit sends it with `IsFullySubmitted: true`, then completes the application. This is the same sequence as the Staying Ahead site and the LP Management System.
- Where the visitor goes next: the routing service's redirect first; if it has none (or is unreachable, or `LEAD_ROUTING_URL` is not set), the page's Redirect URL; else the WhatsApp community. The Worker asks the routing service after completing, and the form leaves the answer for the thank-you page in `sessionStorage` (`ps.next`, used once).
- The form ID always comes from the saved page's Form URL, never from the browser. A visitor on a stale page (Form URL changed since they loaded it) is asked to refresh.
- If the backend fails or `FORMS_API_TOKEN` is missing, the visitor sees "please try again" / "not connected", so nothing is lost silently.
- Not sent: the "send updates to my WhatsApp" tick box, device, first touch and click IDs. The backend has no fields for them (as far as the LP Management System's calls show). The visitor's country is not sent either: the backend finds it from the IP.

`utm_source/medium/content/term` are the visit's own values (the tracked link sets them); a visitor with none sends none. `utm_campaign` always starts with the page's slug (the page link). If the visitor's link has its own `utm_campaign`, it follows after a slash: `ai-jobs-nov-2026/example`. A link whose value is the slug itself (our tracked links) sends the slug once.

Spam: a hidden honeypot field. Bots that fill it get a normal-looking response, but nothing is created in the backend.

### Design rules

- **Pages are data.** A page is JSON: `meta`, `theme`, `integrations` and an ordered `blocks` list. The studio edits that JSON, and the Worker renders it.
- **Components describe themselves.** Each block class declares `static schema` and `static defaults`. The studio builds its forms and its "Add section" list from these, so a new block needs no studio code.
- **One renderer everywhere.** `PageRenderer` runs in the Worker and in the studio preview, so what you edit is what ships.
- **Dependencies are injected.** `apps/worker/src/app.js` and `apps/studio/src/main.js` are the only places where things are wired together.
- **Safe by default.** Text is escaped, `javascript:` links are blocked, and theme values and pages are validated before they are saved.

### Adding a block

```js
export class Testimonials extends Component {
  static type = 'testimonials';
  static label = 'Testimonials';
  static schema = [{ key: 'title', label: 'Title', kind: 'text' } /* text | textarea | url | icon | choice | list */];
  static defaults = { title: 'What people say' };
  renderContent() { return html`<div class="pk-container">…</div>`; }
}
```

Register it in `createDefaultRegistry()` and add its CSS. It then shows up under **+ Add section** in the studio.

A family of blocks with its own look can bring its own files: `static stylesheet = 'showcase'` and `static script = 'showcase'` load `packages/page-kit/styles/showcase.css` and `packages/page-kit/src/client/showcase.js`, only on pages that use one of those blocks. The showcase blocks (`components/showcase/`, the Outskill library design) work this way.

### Adding analytics (WebEngage) later

The page already calls a `Tracker` at the right moments: page viewed, form submitted (with the form URL), resource opened, WhatsApp clicked. Implement `class WebEngageTracker extends Tracker` and return it from `createTracker()` in `packages/lead-flow/src/browser.js`. Nothing else changes. For server-side events, add the call in `LeadService.submit()`.

## Deploy (Cloudflare Workers)

Who does what:

| Task | Who | How |
|---|---|---|
| Edit or create pages | Ashutosh | **Publish** in the studio: live in about a minute, no deploy |
| First deploy (once) | Engineer | `npx wrangler login`, then `npm run setup` |
| Code changes | Nobody, it's automatic | push to `main`; GitHub Actions runs the tests and deploys |
| Undo a bad code deploy | Engineer | `npx wrangler rollback` |

**First deploy.** `npm run setup` creates the KV namespace (create-only: it stops instead of touching anything that already exists), deploys, generates the studio password and writes the editor's sign-in link to `.studio-link`. Send that link to Ashutosh privately (it is a password; don't post it in a channel). Both files are git- and asset-ignored. Commit the updated `wrangler.jsonc`; it now contains the KV ids.

**Automatic deploys.** Push the repo to GitHub and add two repository secrets: `CLOUDFLARE_API_TOKEN` (create it with the "Edit Cloudflare Workers" template) and `CLOUDFLARE_ACCOUNT_ID`. Then `.github/workflows/deploy.yml` tests and deploys every push to `main`.

**Public domain (`outskill.live`).** Pages are shared as `https://outskill.live/<campaign-name>`. After someone applies, the address becomes `/<campaign-name>/<programId>/<formId>/<campaignId?>` (UTM tags kept), and that link opens the same page. The studio stays on `workers.dev`: on the public domain the Worker serves only pages, their CSS/JS and the form's calls, and answers everything else (studio, editing API, templates) with "not found" (`isPublicHost` in `app.js`). Pages can also live under a path (`outskill.live/<path>/<campaign-name>`). Then:
1. Set `PUBLIC_BASE_URL` to `https://outskill.live` (or `https://outskill.live/<path>`) in `wrangler.jsonc` (`vars`). Pages then load their files and send applications under that path, and the studio shows and copies those links.
2. Send `outskill.live/<path>/*` to the Worker, whichever applies:
   - **outskill.live is on this Cloudflare account:** uncomment the `routes` line in `wrangler.jsonc` (a custom domain for the whole domain, or a route for just the path).
   - **The domain is hosted elsewhere** (e.g. Vercel, Webflow, Netlify): add a rewrite/reverse proxy on that host from `/<path>/:rest*` to `https://outskill-page-studio.engineering-279.workers.dev/<path>/:rest*`. The Worker accepts requests with or without the path. Have the proxy forward the visitor's country (e.g. a header), because `request.cf` geo would otherwise be the proxy's location.
3. Push to `main`. Old `workers.dev` links keep working.

Campaign names that would take the site's own paths (`studio`, `api`, `apps`, …) are refused; see `RESERVED_SLUGS` in `PageService.js`.

**New editor or leaked link?** Delete `.studio-token` and `.studio-link`, then run `npm run setup` again. It sets a new password (the old link stops working) and writes a fresh link.


## Known limits

- The studio password is one shared token. Put Cloudflare Access in front of `/studio` and `/api/pages/*` when more people edit.
- There is no bot protection on `/api/leads` yet. Add Cloudflare Turnstile before a big video drops.
- First touch lives in the visitor's browser (localStorage), so it's per device and cleared if they clear site data.
