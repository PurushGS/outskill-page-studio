/** Case/accent-insensitive country-name, ISO-code and calling-code matching. */
export function matchesCountry(country, query) {
  const normalize = (value) => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const text = normalize(query);
  return !text || normalize(`${country.name} ${country.code} ${country.dial}`).includes(text);
}

/** Searchable popup backed by the original select for form data and validation. */
export class CountrySearch {
  constructor(select) {
    this.select = select;
    this.options = Array.from(select.options, (option) => ({
      code: option.value, name: option.textContent, dial: option.textContent.match(/\+\d+/)?.[0] || '',
    }));
  }

  start() {
    if (this.select.dataset.searchable) return;
    this.select.dataset.searchable = 'true';
    const doc = this.select.ownerDocument;
    const create = (tag, className) => {
      const node = doc.createElement(tag);
      node.className = className;
      return node;
    };
    const root = create('div', 'pk-country-picker');
    const trigger = create('button', 'pk-country-trigger');
    trigger.type = 'button';
    trigger.setAttribute('aria-label', 'Country code');
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    const popup = create('div', 'pk-country-popup');
    popup.hidden = true;
    const search = create('input', 'pk-country-search');
    search.type = 'text';
    search.placeholder = 'Search country or code';
    search.setAttribute('role', 'combobox');
    search.setAttribute('aria-label', 'Search country or calling code');
    search.setAttribute('aria-autocomplete', 'list');
    search.setAttribute('aria-expanded', 'false');
    search.autocomplete = 'off';
    search.spellcheck = false;
    const list = create('div', 'pk-country-options');
    list.id = `country-options-${CountrySearch.nextId++}`;
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', 'Countries');
    search.setAttribute('aria-controls', list.id);
    trigger.setAttribute('aria-controls', list.id);
    const status = create('div', 'pk-country-search-status');
    status.setAttribute('role', 'status');
    popup.append(search, list, status);
    root.append(trigger, popup);
    this.select.before(root);
    this.select.hidden = true;
    let matches = [];
    let active = 0;
    const updateLabel = () => {
      trigger.textContent = `${this.select.selectedOptions[0]?.textContent || 'Choose country'} ▾`;
    };
    const highlight = () => {
      Array.from(list.children).forEach((option, index) => {
        option.classList.toggle('is-active', index === active);
      });
      const option = list.children[active];
      if (option) {
        search.setAttribute('aria-activedescendant', option.id);
        option.scrollIntoView({ block: 'nearest' });
      } else search.removeAttribute('aria-activedescendant');
    };
    const close = (restoreFocus = false) => {
      popup.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
      search.setAttribute('aria-expanded', 'false');
      if (restoreFocus) trigger.focus();
    };
    const choose = (country) => {
      if (!country) return;
      this.select.value = country.code;
      this.select.dispatchEvent(new Event('change', { bubbles: true }));
      updateLabel();
      close(true);
    };
    const render = () => {
      matches = this.options.filter((country) => matchesCountry(country, search.value));
      active = Math.max(0, matches.findIndex((country) => country.code === this.select.value));
      list.replaceChildren(...matches.map((country, index) => {
        const option = create('div', 'pk-country-option');
        option.id = `${list.id}-${country.code}`;
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', String(country.code === this.select.value));
        option.textContent = country.name;
        option.addEventListener('click', () => choose(country));
        return option;
      }));
      status.textContent = matches.length ? '' : 'No countries found';
      highlight();
    };
    const open = () => {
      popup.hidden = false;
      trigger.setAttribute('aria-expanded', 'true');
      search.setAttribute('aria-expanded', 'true');
      search.value = '';
      render();
      search.focus();
    };
    trigger.addEventListener('click', () => popup.hidden ? open() : close());
    trigger.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown') { event.preventDefault(); open(); }
    });
    search.addEventListener('input', (event) => {
      event.stopPropagation(); // Search is not an application answer.
      render();
    });
    search.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { event.preventDefault(); close(true); }
      if (event.key === 'Enter') { event.preventDefault(); choose(matches[active]); }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        active = Math.max(0, Math.min(matches.length - 1, active + (event.key === 'ArrowDown' ? 1 : -1)));
        highlight();
      }
    });
    root.addEventListener('focusout', (event) => {
      if (!root.contains(event.relatedTarget)) close();
    });
    // Keep focus in the combobox until an option's click selects it.
    list.addEventListener('mousedown', (event) => event.preventDefault());
    doc.addEventListener('click', (event) => { if (!root.contains(event.target)) close(); });
    this.select.addEventListener('change', updateLabel);
    this.select.form?.addEventListener('reset', () => setTimeout(updateLabel, 0));
    updateLabel();
  }

  static nextId = 0;
}
