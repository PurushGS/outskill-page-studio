import { parseFormUrl } from './formats.js';

/**
 * The application forms pages can use. Every page's Form URL is
 * FORM_HOST/PROGRAM_ID/<formId>; only the form changes, so the studio offers
 * this list instead of a link to type. Change the forms here (or the program
 * and host above them) and the studio's dropdown follows.
 */
export const FORM_HOST = 'https://applications.growthschool.io';
export const PROGRAM_ID = 1426; // Outskill.Live

export const APPLICATION_FORMS = Object.freeze([
  { channel: 'YouTube', region: 'IND', formId: 24774 },
  { channel: 'YouTube', region: 'INTL', formId: 24775 },
  { channel: 'Instagram', region: 'IND', formId: 24777 },
  { channel: 'Instagram', region: 'INTL', formId: 24778 },
  { channel: 'LinkedIn', region: 'IND', formId: 24779 },
  { channel: 'LinkedIn', region: 'INTL', formId: 24780 },
  { channel: 'X', region: 'IND', formId: 24781 },
  { channel: 'X', region: 'INTL', formId: 24782 },
  { channel: 'YouTube IPs', region: 'IND', formId: 24783 },
  { channel: 'YouTube IPs', region: 'INTL', formId: 24784 },
  { channel: 'Instagram IPs', region: 'IND', formId: 24785 },
  { channel: 'Instagram IPs', region: 'INTL', formId: 24786 },
]);

const STAYING_AHEAD_FORMS = Object.freeze([
  Object.freeze({ channel: 'Staying Ahead', formId: 18707 }),
]);

/** Brand-scoped choices; no region is assumed for the shared Staying Ahead form. */
export function applicationFormsFor(brand = 'outskill') {
  if (brand === 'staying-ahead') return STAYING_AHEAD_FORMS;
  return brand === 'outskill' ? APPLICATION_FORMS : [];
}

function programIdFor(brand) {
  if (brand === 'staying-ahead') return 3472;
  if (brand === 'outskill') return PROGRAM_ID;
  throw new Error(`Unknown application form brand: ${brand}`);
}

export function defaultFormUrlFor(brand = 'outskill') {
  return brand === 'staying-ahead' ? formUrlFor(18707, brand) : '';
}

/** Build a form URL using the selected brand's program. */
export function formUrlFor(formId, brand = 'outskill') {
  return `${FORM_HOST}/${programIdFor(brand)}/${formId}`;
}

/** The list entry a Form URL points at (same program and form), or null for any other link. */
export function findApplicationForm(formUrl, brand = 'outskill') {
  const ids = parseFormUrl(formUrl);
  if (!ids || ids.programId !== programIdFor(brand)) return null;
  return applicationFormsFor(brand).find((form) => form.formId === ids.formId) ?? null;
}

/** "YouTube · IND (24774)" */
export function formLabel(form) {
  return `${form.channel}${form.region ? ` · ${form.region}` : ''} (${form.formId})`;
}
