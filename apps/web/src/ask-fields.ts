/**
 * BUTTON-FORMS-1: how every button asks what it asks, on one row or on ticked
 * ones: the label above the box, one ask under the other, the explanation and
 * the refusal under the box they are about, and a box as wide as its answer. The
 * marks are those of a record's own form (`form-fields`, `form-field`); this file
 * knows no button and no ask by name.
 */
import {
  leftEmpty,
  readButtonLink,
  turnedLink,
  type FilledByLink,
} from '../../../packages/canonical-model/src/button-link.js';
import { openedRecordKey } from '../../../packages/runtime/src/opened-record-run.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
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
  box,
  under,
}: {
  /** Of the box itself. */
  readonly id: string;
  readonly label: string;
  readonly required: boolean;
  readonly width: AskWidth;
  readonly box: string;
  /** What stands under the box, as HTML. */
  readonly under: string;
}): string {
  const words = `<span>${h(label)}${required ? '<span class="form-field__required" aria-hidden="true"></span>' : ''}</span>`;
  return `<div class="form-field" data-ask-width="${width}"><label for="${h(id)}">${words}</label>${box}${under}</div>`;
}
/** The asks of one form, each on lines of its own. */
export const askFields = (html: string, anyRequired = false): string =>
  html
    ? `${anyRequired ? '<p class="form-legend">* Required</p>' : ''}<div class="form-fields" data-asks>${html}</div>`
    : '';

/** Beside a box whose value came from a link. */
export const fromLinkMark = (id: string): string =>
  `<span class="form-fill__mark" id="${h(id)}" data-from-link>From the link</span>`;
/** Goes along with a form, by the name of its box: what a link put there. It is
 * believed for the mark alone, and the mark goes when something else is typed. */
export const LINKED = 'linked:';
const line = (value: string) => value.replace(/\r\n?/gu, '\n').trim();
export const stillLinked = (value: string, linked: string | undefined) =>
  linked !== undefined && line(linked) !== '' && line(linked) === line(value);
/** Goes along with a form that a link opened, to the yes: the address of that one
 * opening. Whoever changes it changes their own form alone. */
export const OPENED_BY = 'openedBy';
export interface LinkTurn {
  /** That address, as it goes along. */
  readonly sent: string;
  /** The key of the form: this person's, for this address and this opening. */
  readonly key: string;
  /** The link itself: opened again it is a new turn. */
  readonly address: string;
  /** The rows it ticked. */
  readonly ticked: readonly string[];
}
export function linkTurn(
  view: Pick<RequestRuntimeView, 'tenantId' | 'environmentId' | 'principalId'>,
  sent: string | undefined,
): LinkTurn | null {
  if (!sent?.startsWith('/?')) return null;
  const link = readButtonLink(new URL(sent, 'http://surface.local'));
  if (!link?.turn) return null;
  const { address, turn, ticked } = link;
  return {
    sent: turnedLink(address, turn),
    key: openedRecordKey(
      turn,
      `link ${JSON.stringify([view.tenantId, view.environmentId, view.principalId, address])}`,
    ),
    address,
    ticked,
  };
}
/** A form that a link opened did its work before. Nobody is stuck there: the
 * link opens it anew, and that only fills it in. */
export const openAnew = (address: string, rest?: string): string =>
  `<div data-link-anew><p>It was done with what the form said then. Anything filled in since was not used.</p>${rest ? `<p><a href="${h(rest)}" data-link-rest>Open the form for the rows that were not done</a></p>` : ''}<p><a href="${h(address)}">Open the form anew</a>, to do it once more. The link fills it in again, and nothing is done until you say yes.</p></div>`;
/** Over ticked rows the rows are the choice: the link made it, and that is said
 * whatever else it filled in. */
const rowsSaid = (rows: number, also: boolean): string =>
  ` The link ${also ? 'also ' : ''}ticked ${rows === 1 ? 'this row. Check that it is the one' : `these ${String(rows)} rows. Check that they are the ones`} you mean.`;
/** The same beside what will happen. */
export const rowsByLink = (rows: number, someLeft: boolean): string =>
  `<div role="status" data-link-rows><p>A link opened this form.${rowsSaid(rows, false)}</p>${someLeft ? `<ul><li>${h(leftEmpty(LINK_ROWS))}</li></ul>` : ''}</div>`;
/** What the rows of a link are called where some of them are not there. */
export const LINK_ROWS = 'Ticked rows';
/** What a link filled in and what it could not, before the form itself. */
export const fromLinkSaid = ({ filled, left, rows }: FilledByLink): string =>
  `<div role="status" data-link-filled><p>${
    filled.length
      ? 'A link opened this form and filled in what is marked “From the link”. Look at it before you go on: nothing is done yet.'
      : rows
        ? 'A link opened this form. Nothing is done yet.'
        : 'A link opened this form, and nothing in it was filled in from the link.'
  }${rows ? rowsSaid(rows, filled.length > 0) : ''}</p>${left.length ? `<ul>${left.map((one) => `<li>${h(one)}</li>`).join('')}</ul>` : ''}</div>`;
