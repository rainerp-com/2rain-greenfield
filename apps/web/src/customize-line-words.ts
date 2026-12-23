import type { LineWords } from '../../../packages/customization/src/document-generation.js';
import {
  lineWordsSentence,
  WORDS_NONE,
  WORDS_SUGGESTED,
  type LineWordsOffer,
} from '../../../packages/customization/src/line-words-draft.js';
import { escapeHtml } from './html.js';

/**
 * INVOICE-WORDS-1: "Words on the invoice line", the same control on every
 * Customize form that makes a billing button. It comes filled in with what
 * fits; the owner may choose other fields, or none.
 */
const option = (value: string, label: string, selected = false) =>
  `<option value="${escapeHtml(value)}"${selected ? ' selected' : ''}>${escapeHtml(label)}</option>`;
const linkKey = (l: { relation: string; name: string; code?: string }) =>
  JSON.stringify([l.relation, l.name, l.code ?? null]);

/** Suggested, none, or (with `CHOOSE`) the fields on a page of their own. */
export const WORDS_CHOOSE = 'choose';
export function lineWordsMode(name: string, choose: boolean): string {
  return `<label>Words on the invoice line <select name="${escapeHtml(name)}">${option(WORDS_SUGGESTED, 'What fits: the line’s own text, or the name and code of what it links to')}${choose ? option(WORDS_CHOOSE, 'Choose the fields on the next page') : ''}${option(WORDS_NONE, 'None: only the amount')}</select></label>`;
}

/** The three fields, filled in with the suggestion. */
export function lineWordsFields(prefix: string, offer: LineWordsOffer): string {
  const { suggested } = offer;
  const select = (name: string, label: string, options: string) =>
    `<label>${escapeHtml(label)} <select name="${escapeHtml(`${prefix}${name}`)}">${options}</select></label>`;
  return `<fieldset><legend>Words on the invoice line</legend><p>${escapeHtml(lineWordsSentence(offer, suggested))} The customer reads them on the invoice. They are copied when the button is pressed, and a person may correct them until the invoice is issued.</p>${select(
    'Into',
    'Written in the invoice line’s',
    option('', 'None: only the amount') +
      offer.into
        .map((c) => option(c.id, c.label, c.id === suggested.into))
        .join(''),
  )}${select(
    'Own',
    'The line’s own text',
    option('', 'Not used') +
      offer.own
        .map((c) => option(c.id, c.label, c.id === suggested.own))
        .join(''),
  )}${select(
    'Link',
    'Or, when it has none, the name of',
    option('', 'Not used') +
      offer.links
        .map((l) =>
          option(
            linkKey(l),
            `Its ${l.label}${l.code ? ' (name and code)' : ''}`,
            l.relation === suggested.link?.relation,
          ),
        )
        .join(''),
  )}</fieldset>`;
}

/** The answer: undefined takes the suggestion, null writes no words. */
export function lineWordsAnswer(
  form: Readonly<Record<string, unknown>>,
  mode: string,
  prefix: string,
  offer: LineWordsOffer | undefined,
): LineWords | null | undefined {
  const text = (name: string) => {
    const value = form[name];
    return typeof value === 'string' ? value : '';
  };
  if (form[`${prefix}Into`] !== undefined) {
    if (!text(`${prefix}Into`)) return null;
    const link = offer?.links.find((l) => linkKey(l) === text(`${prefix}Link`));
    if (text(`${prefix}Link`) && !link)
      throw new Error('Choose a listed link for the words.');
    const own = text(`${prefix}Own`);
    if (!own && !link)
      throw new Error(
        'Choose where the words come from: the line’s own text, or the name of what it links to. Or choose none.',
      );
    return {
      into: text(`${prefix}Into`),
      ...(own && { own }),
      ...(link && {
        link: {
          relation: link.relation,
          name: link.name,
          ...(link.code && { code: link.code }),
        },
      }),
    };
  }
  return text(mode) === WORDS_NONE ? null : undefined;
}
