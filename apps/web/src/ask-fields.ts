/**
 * BUTTON-FORMS-1: how every button asks what it asks, on one row or on ticked
 * ones: the label above the box, one ask under the other, the explanation and
 * the refusal under the box they are about, and a box as wide as its answer. The
 * marks are those of a record's own form (`form-fields`, `form-field`); this file
 * knows no button and no ask by name.
 */
import type { FilledByLink } from '../../../packages/canonical-model/src/button-link.js';
import { escapeHtml as h } from './html.js';

/** `short`: a number, a day, a yes or no. `wide`: a text of several lines. */
export type AskWidth = 'short' | 'middle' | 'wide';

export const askHint = (says: string, id = ''): string =>
  `<p class="form-field__hint"${id ? ` id="${h(id)}"` : ''}>${h(says)}</p>`;
export const askError = (says: string, id: string): string =>
  `<p class="field-error" id="${h(id)}" data-field-error><span class="sr-only">Error: </span>${h(says)}</p>`;

export function askField({
  id,
  label,
  required,
  width,
  wraps,
  box,
  under,
}: {
  /** Of the box itself. */
  readonly id: string;
  readonly label: string;
  readonly required: boolean;
  readonly width: AskWidth;
  /** The label holds its box; else it names the box by its ID. */
  readonly wraps: boolean;
  readonly box: string;
  /** What stands under the box, as HTML. */
  readonly under: string;
}): string {
  const words = `<span>${h(label)}${required ? '<span class="form-field__required" aria-hidden="true"></span>' : ''}</span>`;
  return `<div class="form-field" data-ask-width="${width}">${wraps ? `<label>${words}${box}</label>` : `<label for="${h(id)}">${words}</label>${box}`}${under}</div>`;
}
/** The asks of one form, each on lines of its own. */
export const askFields = (html: string, anyRequired = false): string =>
  html
    ? `${anyRequired ? '<p class="form-legend">* Required</p>' : ''}<div class="form-fields" data-asks>${html}</div>`
    : '';

/** Beside a box whose value came from a link. */
export const fromLinkMark = (id: string): string =>
  `<span class="form-fill__mark" id="${h(id)}" data-from-link>From the link</span>`;
/** What a link filled in and what it could not, before the form itself. */
export const fromLinkSaid = ({ filled, left }: FilledByLink): string =>
  `<div role="status" data-link-filled><p>${
    filled.length
      ? 'A link opened this form and filled in what is marked “From the link”. Look at it before you go on: nothing is done yet.'
      : 'A link opened this form, and nothing in it was filled in from the link.'
  }</p>${left.length ? `<ul>${left.map((one) => `<li>${h(one)}</li>`).join('')}</ul>` : ''}</div>`;
