/**
 * NEW-YEAR-1: the box a report asks a day in, with what is wrong with that day
 * beside it. One box for every report; it knows none by name.
 */
import { escapeHtml as h } from './html.js';

export function reportBox(
  name: string,
  label: string,
  type: string,
  value: string,
  refused: string | null,
  more = '',
): string {
  const id = `refused-${name}`;
  return `<label>${h(label)} <input type="${h(type)}" name="${h(name)}" value="${h(value)}"${more}${
    refused ? ` aria-invalid="true" aria-describedby="${h(id)}"` : ''
  }></label>${
    refused
      ? `<small class="field-error" id="${h(id)}" role="alert">${h(refused)}</small>`
      : ''
  }`;
}
