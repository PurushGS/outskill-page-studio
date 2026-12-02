import { el } from '../dom.js';
import { Panel, field } from './Panel.js';
import { FieldEditor } from './FieldEditor.js';
import { FORMATS, findFormat, parseFormUrl } from '../../../../packages/attribution/src/formats.js';
import { applicationFormsFor, findApplicationForm, formLabel, formUrlFor } from '../../../../packages/attribution/src/applicationForms.js';
import { buildTrackedLink, slugify } from '../../../../packages/attribution/src/attribution.js';
import { QuestionFlow } from '../../../../packages/lead-flow/src/QuestionFlow.js';

const RESOURCE_SCHEMA = [{
  key: 'resources',
  label: 'Resource links (shown after someone applies)',
  kind: 'list',
  itemSchema: [
    { key: 'label', label: 'Button text, e.g. Open the full guide', kind: 'text' },
    { key: 'url', label: 'Link (Google Drive, Notion, any https:// link)', kind: 'url' },
  ],
}];

/**
 * Everything about a page that isn't design: which campaign it belongs to,
 * its link, the application form's URL, what people get after applying,
 * and tracked links to share.
 */
export class CampaignPanel extends Panel {
  /**
   * @param {PageStore} store
   * @param {object} deps
   * @param {StudioApi} deps.api
   * @param {string} deps.publicBaseUrl  where pages are shared, e.g. https://outskill.com/resources
   * @param {(message: string, tone?: string, link?: string) => void} deps.onStatus
   * @param {(formatId: string) => void} [deps.onFormatChange]  a new page or copy was moved to another format
   */
  constructor(store, { api, publicBaseUrl, onStatus, onFormatChange = () => {} }) {
    super(store);
    this.api = api;
    this.publicBaseUrl = publicBaseUrl;
    this.onStatus = onStatus;
    this.onFormatChange = onFormatChange;
    this.fields = new FieldEditor(store, null);
  }

  render() {
    const { campaign } = this.store.page;
    const format = findFormat(campaign.format);
    return [
      el('div', { class: 'campaign-head' }, el('span', { class: 'format-badge' }, `${format.label} page`)),
      el('h3', { class: 'panel__title' }, 'Campaign'),
      this.store.isDraft ? this.#formatField(format) : null,
      this.#campaignFields(),
      el('h3', { class: 'panel__title' }, 'After someone applies'),
      this.#emailPdf(),
      this.fields.render(RESOURCE_SCHEMA, ['integrations']),
      this.#input(['integrations', 'whatsappCommunityUrl'], 'WhatsApp community invite link', 'e.g. https://chat.whatsapp.com/… After applying, people get the thank-you page, then a 5-second countdown takes them here (unless a Redirect URL is set). Must open WhatsApp; Publish checks it. Leave empty for no redirect'),
      el('h3', { class: 'panel__title' }, 'Sharing & SEO'),
      this.#input(['meta', 'title'], 'Page title', 'Browser tab and link previews on WhatsApp, X, LinkedIn'),
      this.#input(['meta', 'description'], 'Description'),
      this.#input(['meta', 'image'], 'Preview image URL', 'Optional. 1200×630 works best'),
      this.store.isDraft ? null : this.#trackedLinks(format),
    ];
  }

  /**
   * Any design can be used for any format: a new page or a copy picks its
   * format here before its first Publish. After that the format stays, so the
   * page's tracked links keep their channel.
   */
  #formatField(format) {
    const select = el('select', {
      class: 'input',
      onchange: (e) => {
        this.store.set(['campaign', 'format'], e.target.value);
        this.onFormatChange(e.target.value);
      },
    }, FORMATS.map((f) => el('option', { value: f.id, selected: f.id === format.id }, f.label)));
    return field('Format', select, 'Which channel this page is for. Any design works for every format; this can\'t be changed after the first Publish');
  }

  /**
   * The page link is made from the campaign name. Renaming a published page
   * moves it to the new link on Publish, and the old link keeps opening it.
   * The campaign ID (utm_campaign in tracked links) is the page link, so
   * there is nothing extra to type.
   */
  #campaignFields() {
    const { campaign, slug } = this.store.page;
    const draft = this.store.isDraft;

    const pageLink = el('code', { class: 'page-link' });
    const linkNote = el('small', { class: 'hint' });
    const host = this.publicBaseUrl.replace(/^https?:\/\//, '');
    const showLink = (value) => {
      pageLink.textContent = `${host}/${value || '…'}`;
      const moving = !draft && value && value !== slug;
      linkNote.textContent = moving ? `Publish to move the page here. The old link, ${host}/${slug}, will open the new one.` : '';
    };
    showLink(slug);

    const formIds = el('small', { class: 'hint' });
    const showFormIds = (value) => {
      formIds.textContent = parseFormUrl(value) ? `Form link: ${value}. The form's questions show on the page` : '';
    };
    showFormIds(campaign.formUrl);
    const questions = this.#questionList();
    questions.show(campaign.formUrl);
    const formSelect = this.#formSelect(campaign.formUrl, (formUrl) => {
      showFormIds(formUrl);
      questions.show(formUrl);
      this.store.set(['campaign', 'formUrl'], formUrl);
    });
    const redirectInput = el('input', { class: 'input input--code', type: 'url', value: campaign.redirectUrl ?? '', placeholder: 'https://…', oninput: (e) => this.store.set(['campaign', 'redirectUrl'], e.target.value.trim()) });
    const nameInput = el('input', {
      class: 'input',
      value: campaign.name,
      placeholder: 'e.g. AI Jobs guide · Nov 2026',
      oninput: (e) => {
        const entries = [[['campaign', 'name'], e.target.value]];
        // A published page keeps its slug until Publish moves it, so its saves still go to the right page.
        if (draft) entries.push([['slug'], slugify(e.target.value)], [['campaign', 'id'], slugify(e.target.value)]);
        showLink(slugify(e.target.value) || (draft ? '' : slug));
        this.store.setMany(entries);
      },
    });

    return [
      field('Campaign name', nameInput, draft
        ? 'Saved with every application. The page link is made from it'
        : 'Saved with every application. Renaming changes the page link when you Publish; links already shared keep working'),
      field('Page link', [pageLink, linkNote]),
      field('Redirect URL', redirectInput, 'Optional. After someone applies, they see the thank-you page and a 5-second countdown, then go to this link. Takes the place of the WhatsApp community redirect'),
      field('Application form', [formSelect, formIds, questions.root], 'Required. Applications from this page go to this form; the form link is built for you'),
    ];
  }

  /**
   * The forms from applicationForms.js, grouped by channel. Choosing one sets
   * the page's Form URL. A page saved with a link that isn't in the list keeps
   * it, shown as "Current link", until another form is chosen.
   */
  #formSelect(formUrl, onChange) {
    const brand = this.store.page.brand || 'outskill';
    const forms = applicationFormsFor(brand);
    const known = findApplicationForm(formUrl, brand);
    // A template's placeholder link is no form at all: show the prompt instead.
    const other = !known && parseFormUrl(formUrl) ? formUrl : '';
    const channels = [...new Set(forms.map((f) => f.channel))];
    return el('select', { class: 'input', onchange: (e) => onChange(e.target.value) },
      el('option', { value: '', disabled: true, selected: !known && !other }, 'Choose the application form…'),
      other ? el('option', { value: other, selected: true }, `Current link: ${other}`) : null,
      channels.map((channel) => el('optgroup', { label: channel },
        forms.filter((f) => f.channel === channel).map((f) =>
          el('option', { value: formUrlFor(f.formId, brand), selected: known === f }, formLabel(f))))),
    );
  }

  /**
   * "Questions on this form", like the LP admin: fetched from the form named by
   * the Form URL (after a short pause in typing) and listed in the order the page shows them.
   */
  #questionList() {
    const root = el('div', { class: 'q-preview', hidden: true });
    let timer;
    let latest = 0;
    const note = (text, tone = '') => root.replaceChildren(el('p', { class: `hint${tone ? ` hint--${tone}` : ''}` }, text));

    const load = async (formId) => {
      const mine = ++latest;
      note('Fetching questions…');
      try {
        const questions = new QuestionFlow(await this.api.getQuestionFlow(formId)).all();
        if (mine !== latest) return;
        if (!questions.length) return note('No dynamic questions found for this form.');
        root.replaceChildren(
          el('p', { class: 'q-preview__title' }, 'Questions on this form'),
          ...questions.map((q, i) => el('div', { class: 'q-preview__item' },
            el('span', { class: 'q-preview__num' }, String(i + 1)),
            el('div', {},
              el('p', { class: 'q-preview__q' }, q.title, q.isRequired ? el('span', { class: 'q-preview__req' }, '*') : null),
              el('p', { class: 'q-preview__meta' }, `${q.questionCategory}${q.options?.length ? ` · ${q.options.length} options` : ''}`),
            ))),
        );
      } catch {
        if (mine === latest) note('Could not fetch questions. Check the URL.', 'error');
      }
    };

    return {
      root,
      show(formUrl) {
        clearTimeout(timer);
        latest++;
        const ids = parseFormUrl(formUrl);
        root.hidden = !ids;
        if (ids) timer = setTimeout(() => load(ids.formId), 600);
      },
    };
  }

  /**
   * The PDF the confirmation email links to. Uploaded to the app's file
   * storage; emails use the page's short link /r/<campaign>, which always
   * opens the current file, so Replace also reaches people with older emails.
   */
  #emailPdf() {
    const path = ['integrations', 'emailPdf'];
    const current = el('div', { class: 'pdf-file' });
    const status = el('small', { class: 'hint' });
    const input = el('input', { type: 'file', accept: 'application/pdf,.pdf', hidden: true });
    const pick = el('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => input.click() });

    const show = () => {
      const pdf = this.store.get(path);
      pick.textContent = pdf ? 'Replace PDF' : 'Upload PDF';
      current.replaceChildren(...(pdf
        ? [
          el('a', { href: `/files/${pdf.key}`, target: '_blank', rel: 'noopener' }, pdf.name),
          el('span', { class: 'hint' }, ` · ${pdf.size < 1024 * 1024 ? `${Math.max(1, Math.round(pdf.size / 1024))} KB` : `${(pdf.size / 1024 / 1024).toFixed(1)} MB`}`),
          el('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => { this.store.set(path, undefined); show(); status.textContent = 'Removed. Publish to save.'; } }, 'Remove'),
        ]
        : [el('span', { class: 'hint' }, 'No PDF yet')]));
    };

    input.addEventListener('change', async () => {
      const file = input.files[0];
      input.value = '';
      if (!file) return;
      if (file.size > 25 * 1024 * 1024) return void (status.textContent = 'PDFs can be up to 25 MB.');
      status.className = 'hint';
      status.textContent = `Uploading ${file.name}…`;
      pick.disabled = true;
      try {
        const { file: saved } = await this.api.uploadPdf(this.store.page.slug, file);
        this.#ensureParent(path);
        this.store.set(path, saved);
        show();
        status.textContent = 'Uploaded. Publish to save it with the page.';
      } catch (err) {
        status.className = 'hint hint--error';
        status.textContent = err.status === 401 ? 'Uploading needs your studio link. Open the studio from the link you were sent.' : err.message;
      } finally {
        pick.disabled = false;
      }
    });
    show();

    const { slug } = this.store.page;
    const shortLink = this.store.isDraft
      ? el('small', { class: 'hint' }, 'The download link for emails appears here after publishing.')
      : [el('code', { class: 'page-link' }, `${this.publicBaseUrl}/r/${slug}`), el('small', { class: 'hint' }, 'Use this link in emails. It always opens the current PDF.')];
    // A div, not field()'s <label>: clicking a label would press the first button inside it (Remove).
    return el('div', { class: 'field' },
      el('span', { class: 'field__label' }, 'PDF sent by email'),
      current, pick, input, status, shortLink,
      el('small', { class: 'field__hint' }, 'One PDF, up to 25 MB. People get it in the confirmation email'));
  }

  #trackedLinks(format) {
    const { slug, campaign } = this.store.page;
    const output = el('code', { class: 'tracked-link' });
    const update = (content) => {
      output.textContent = buildTrackedLink({ baseUrl: this.publicBaseUrl, slug, format, campaignId: campaign.id, content });
    };
    const content = el('input', { class: 'input', placeholder: 'e.g. jobs-video-1 or story-nov-20', oninput: (e) => update(e.target.value) });
    update('');
    return [
      el('h3', { class: 'panel__title' }, 'Tracked link to share'),
      field(`Which ${format.label} video or post is this for? (optional)`, content, 'Use a different name per post to see which one brought the applications'),
      output,
      el('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => this.#copy(output.textContent) }, 'Copy tracked link'),
    ];
  }

  async #copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      this.onStatus('Copied:', 'ok', text);
    } catch {
      this.onStatus('Copy this link:', '', text);
    }
  }

  #input(path, label, hint) {
    return field(label, el('input', {
      class: 'input',
      value: this.store.get(path) ?? '',
      oninput: (e) => {
        this.#ensureParent(path);
        this.store.set(path, e.target.value);
      },
    }), hint);
  }

  /** Older page JSON may not have e.g. meta.image yet. */
  #ensureParent(path) {
    let node = this.store.page;
    for (const key of path.slice(0, -1)) node = node[key] ??= {};
  }
}
