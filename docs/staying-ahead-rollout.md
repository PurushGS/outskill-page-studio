# Staying Ahead rollout

Implemented on `codex/staying-ahead-domain`. An isolated Staying Ahead Worker serves https://stayingahead.live. Its Studio is at https://staying-ahead-page-studio.engineering-279.workers.dev/studio. The existing Outskill deployment is unchanged. A separate WebEngage journey has configured email content and sender settings, but activation and end-to-end email verification remain pending.

## Architecture

`packages/brands/src/brands.js` defines identities, template defaults, public URLs and event names. Requests on public domains select their brand by host; a studio header cannot override that. On the studio host, `X-Studio-Brand` selects the workspace. Unknown brands fail closed.

Outskill retains its existing `page:<slug>` KV keys and PDF object keys. Staying Ahead uses `brand:staying-ahead:page:<slug>` and `brand/staying-ahead/` PDF object prefixes. Same slugs may exist on both domains. Public pages, short resource links, edits, renames, unpublishing and lead calls use the scoped repository. Existing Outskill event payloads stay unchanged.

The new `templates/staying-ahead-guide/page.json` reuses all guide/form components. A separate, scoped stylesheet supplies the Staying Ahead palette. Text, theme tokens, fonts, icons, PDF replacement and existing form behaviour remain editable through the same studio panels.

## Isolated first deployment

Use `wrangler.staying-ahead.jsonc` for the first live test: a separate Worker, KV namespace and R2 bucket. It has only the `stayingahead.live` route. The existing `wrangler.jsonc`, Outskill Worker, Outskill storage and automatic main deployment are unchanged. This isolated studio cannot edit existing production Outskill pages; the switch operates within its own storage. After live verification, the shared studio can be rolled out deliberately with both routes and the desired data migration.

1. Confirm stayingahead.live is in the Cloudflare account and has no conflicting origin to replace.
2. Provision the new config's KV/R2 resources (Wrangler can provision the missing KV ID). Record the generated ID in this config.
3. Set STUDIO_TOKEN, FORM_API_URL, FORMS_API_TOKEN and (for where finished leads go) LEAD_ROUTING_URL on the new Worker; the token and the studio password use secure secret input. Do not copy or print secrets into tickets or source.
   - For the visitor's own address to reach the backend (country on the lead, ad-conversion events), the CloudFront origin request policy must forward the `CloudFront-Viewer-Address` header to the Worker origin. The Worker trusts it only on requests that passed the `X-Origin-Verify` check; without it, the backend sees CloudFront's address instead.
4. Run `npm run check:staying-ahead`, then `npm run deploy:staying-ahead`.
5. Open the new Worker's /studio using its sign-in link; select Staying Ahead. Create a QA-only campaign, use the Staying Ahead form (program 3472 / form 18707), upload a real dummy PDF, and publish.

Staying Ahead defaults to `https://applications.growthschool.io/3472/18707` on every new draft. Its form picker is scoped to this brand; Outskill retains its existing program 1426 and form list. No numeric campaign ID was supplied, so none is invented.

## WebEngage journey

The existing journey was inspected without modification. The separate draft is [Staying Ahead - Resource email (QA)](https://dashboard.in.webengage.com/accounts/in~~c2ab368c/journeys/~hh38di), triggered by `Staying Ahead Lead Form Submitted` with `campaign equal to staying-ahead-e2e-qa`. The backend's delivery of this distinct event and its brand/domain fields is verified on the test recipient's WebEngage profile. Do not activate until the duplicated email content and event personalization are reviewed.

Reuse the supplied `resource_url` for the email download CTA. It is `https://stayingahead.live/r/<campaign>` and resolves to that brand's current PDF. Other event data includes resource_name, page_url, campaign, campaign_name, format, program_id, form_id, optional campaign_id, whatsapp_url, UTMs and the form's existing contact/answer fields. Identity remains leadUUID.

An accepted event is not proof of email delivery. Verify the user profile/event, journey entry, communication delivery status and the received email's actual download separately. A WhatsApp redirect or click does not prove community membership. The existing app's redirect flow is reused; this change does not add external membership verification.

## Verification status

- Automated tests cover same-slug isolation, public host precedence, hidden editing endpoints, separate templates, unpublish isolation, PDF upload/download isolation, lead creation, question answer, completion, correct resource host, event name and relay rejection of the other brand's event.
- All 96 automated tests pass, including existing Outskill regressions and independently movable guide steps.
- Browser preview: brand switch, desktop/mobile layout and safe preview form submission checked.
- Deployment dry run passes.
- Live isolated deployment: `wrangler.staying-ahead-preview.jsonc`, with no custom-domain route. Both Staying Ahead configs reference KV `c95271aaf0fe44888ddefc2daa1986e8` and R2 `staying-ahead-page-files`. DEFAULT_BRAND selects Staying Ahead on workers.dev and in the studio.
- QA campaign: https://staying-ahead-page-studio.engineering-279.workers.dev/staying-ahead-e2e-qa. Real questionflow for form 18707 loads successfully. The uploaded dummy PDF downloads through `/r/staying-ahead-e2e-qa` and matches the original bytes. Its visible verification code is `SA-RESOURCE-QA-01`.
- FORM_API_URL, FORMS_API_TOKEN and a separate strong STUDIO_TOKEN are configured on the isolated Worker. The token was supplied through Wrangler's secret prompt and was not added to source files.
- Real browser submission completed on 27 November 2026 at 18:12 IST. WebEngage shows `Application Form Started`, `Application Form Completed`, and `Staying Ahead Lead Form Submitted`; the latter was received at 18:13:08 IST. Verified fields include program 3472, form 18707, brand staying-ahead, domain stayingahead.live, QA campaign, PDF name/URL and all four answers.
- The event payload contains leadUUID/distinct_id; WebEngage displayed it under the recipient's pre-existing email-based profile. Do not assume a new UUID-named profile will appear in user search.
- Browser redirect reached the WhatsApp group invite through the configured Staying Ahead link. This verifies navigation, not membership.
- On 30 November 2026, connected `stayingahead.live/*` to the existing isolated Worker using `wrangler triggers deploy --config wrangler.staying-ahead.jsonc`. The proxied apex A record (192.64.119.139), www parking CNAME, MX and TXT records were retained. The route handles apex requests; www is not connected. No Worker code was deployed by this operation.
- Verified HTTPS on the final domain: `/staying-ahead-e2e-qa` returns 200; `/r/staying-ahead-e2e-qa` redirects to the final-domain PDF, which returns 200/application-pdf and matches the original SHA-256 exactly.
- Email content now has Staying Ahead branding and dynamic journey `state-3` resource_url and whatsapp_url links. Sender settings saved on 30 November: ESP `WE_SPK_updates.stayingahead.ai`, from `updates@stayingahead.ai`, display name Staying Ahead. The November 27 manual test shows Sent (using the previous sender and a preview resource URL override).
- Pending: testing the new sender, journey activation/entry/delivery verification, and recipient confirmation of the emailed final-domain PDF download. Journey remains a QA-only draft. Domain connection alone does not establish automatic email delivery.
- Published `Staying Ahead Studio Test Nov 30` through the deployed Studio. Its landing page at https://stayingahead.live/staying-ahead-studio-test-nov-30 and resource shortlink both return HTTP 200 (the latter after redirect, with application/pdf). Verified switching Outskill → Staying Ahead with separate page lists and correct domain links. Fixed the initial workspace URL selection and deployed version `cfce6ae2-b67c-4edf-a4fe-ce23602d7796`.
