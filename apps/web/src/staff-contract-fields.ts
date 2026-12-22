import type { ContractChoice } from '../../../packages/customization/src/contract-draft.js';
import { escapeHtml } from './html.js';

/**
 * CONTRACT-DRAFT-1: the part of a signed-in Builder form that adds a document
 * the customer signs to a record type with stages. A host form places
 * `contractFields` among its own controls, reads them back with
 * `staffContractChoice` and posts them again with `staffContractControls`.
 * The provider drafts and checks every choice again.
 */
export const CONTRACT_CONTROLS = [
  'designContract',
  'designContractTitle',
  'designContractText',
  'designContractFields',
  'designContractNumber',
  'designContractSignsAs',
  'designContractConsentTitle',
  'designContractConsent',
  'designContractSlot',
] as const;
type Control = (typeof CONTRACT_CONTROLS)[number];

/** The longest value each control may post. */
export const CONTRACT_CONTROL_LIMITS: Readonly<Record<Control, number>> = {
  designContract: 3,
  designContractTitle: 60,
  designContractText: 500,
  designContractFields: 1000,
  designContractNumber: 100,
  designContractSignsAs: 60,
  designContractConsentTitle: 60,
  designContractConsent: 4000,
  designContractSlot: 60,
};

/** How a chosen number is posted: a field's label, or that there is none. The
 * mark keeps a field somebody named "none" apart from no number. */
const NUMBER_FIELD = 'field:';
const NO_NUMBER = 'none';

export type ContractValues = Readonly<Record<string, string | undefined>>;

/**
 * The controls. `action` is the host's move that will wait, and `fields` the
 * labels it offers to print; the person may add the names of their own
 * amounts. The consent words, the number and what the customer signs as have
 * no default: the owner chooses them.
 */
export function contractFields(
  action: string,
  fields: readonly string[],
  values: ContractValues,
): string {
  const input = (label: string, name: Control, usual = '') =>
    `<label>${label}<input name="${name}" maxlength="${String(CONTRACT_CONTROL_LIMITS[name])}" value="${escapeHtml(values[name] ?? usual)}"></label>`;
  const area = (label: string, name: Control, rows: number, usual = '') =>
    `<label>${label}<textarea name="${name}" rows="${String(rows)}" maxlength="${String(CONTRACT_CONTROL_LIMITS[name])}">${escapeHtml(values[name] ?? usual)}</textarea></label>`;
  const chosen = values.designContract === 'yes';
  const option = (value: string, words: string, selected: boolean) =>
    `<option value="${value}"${selected ? ' selected' : ''}>${escapeHtml(words)}</option>`;
  const number = values.designContractNumber ?? '';
  const numbers = [
    ...new Set([
      ...fields,
      ...(number.startsWith(NUMBER_FIELD)
        ? [number.slice(NUMBER_FIELD.length)]
        : []),
    ]),
  ];
  return (
    `<label>Document to sign<select name="designContract">${option('', 'No document to sign', !chosen)}${option('yes', `${action} waits until the customer has signed a document`, chosen)}</select></label>` +
    input('Document name', 'designContractTitle') +
    area('Text printed under the name', 'designContractText', 4) +
    area(
      'Fields to print, one name on each line',
      'designContractFields',
      Math.min(12, fields.length + 3),
      fields.join('\n'),
    ) +
    '<p>Add the name of each amount you want to print, and keep Currency with it. The document prints the amounts typed on the record. They are not compared with the published prices that are billed.</p>' +
    `<label>The document’s number, printed at the top<select name="designContractNumber">${option('', 'Choose', number === '')}${option(NO_NUMBER, 'No number', number === NO_NUMBER)}${numbers.map((label) => option(NUMBER_FIELD + label, label, number === NUMBER_FIELD + label)).join('')}</select></label>` +
    '<p>The customer reads every field you print, through a link that works from outside your company.</p>' +
    input(
      'The customer signs as, such as Customer for a private person or Authorized representative for a company',
      'designContractSignsAs',
    ) +
    input('Signature name', 'designContractSlot', 'Customer signature') +
    input('Consent title', 'designContractConsentTitle') +
    area(
      'What the customer agrees to when signing, in your own words (20 to 4000 characters)',
      'designContractConsent',
      5,
    )
  );
}

/**
 * The posted choice: null when no document is asked for, 'invalid' when the
 * controls are not ones this form drew. Names and words the drafter refuses
 * are passed on, so the person reads its sentence.
 */
export function staffContractChoice(
  form: ContractValues,
  action: string,
): ContractChoice | null | 'invalid' {
  for (const name of CONTRACT_CONTROLS) {
    // A posted textarea ends each line with CRLF; its limit counts one.
    const value = (form[name] ?? '').replaceAll('\r\n', '\n');
    if ([...value].length > CONTRACT_CONTROL_LIMITS[name]) return 'invalid';
  }
  const wanted = form.designContract ?? '';
  if (wanted === '') return null;
  if (wanted !== 'yes') return 'invalid';
  const value = (name: Control) =>
    (form[name] ?? '').replaceAll('\r\n', '\n').trim();
  const number = value('designContractNumber');
  if (number && number !== NO_NUMBER && !number.startsWith(NUMBER_FIELD))
    return 'invalid';
  return {
    title: value('designContractTitle'),
    text: value('designContractText'),
    fields: value('designContractFields')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== ''),
    // Nothing chosen is passed on as such: the drafter asks for a choice.
    number:
      number === NO_NUMBER ? null : number.slice(NUMBER_FIELD.length).trim(),
    signsAs: value('designContractSignsAs'),
    consentTitle: value('designContractConsentTitle'),
    consentText: value('designContractConsent'),
    slotName: value('designContractSlot'),
    action,
  };
}

/** The controls that post `choice` again, for Save draft and Send for review. */
export function staffContractControls(
  choice: ContractChoice,
): readonly (readonly [name: Control, value: string])[] {
  return [
    ['designContract', 'yes'],
    ['designContractTitle', choice.title],
    ['designContractText', choice.text],
    ['designContractFields', choice.fields.join('\n')],
    [
      'designContractNumber',
      choice.number === null ? NO_NUMBER : NUMBER_FIELD + choice.number,
    ],
    ['designContractSignsAs', choice.signsAs],
    ['designContractConsentTitle', choice.consentTitle],
    ['designContractConsent', choice.consentText],
    ['designContractSlot', choice.slotName],
  ];
}
