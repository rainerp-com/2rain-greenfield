import { escapeHtml as h } from './html.js';
import { SERIES_COUNT, SERIES_FIRST } from './stock-numbers.js';

/** NUMBERS-MANY-1: a first number and how many, in place of typing each. What
 * was sent and is shown again stays in the boxes, never in the list as well. */
export const renderSeries = (
  key: string,
  label: string,
  form = '',
  sent: Readonly<Record<string, string>> = {},
): string => {
  const box = (name: string, words: string, more: string) =>
    `<input name="${h(key + name)}" value="${h(sent[key + name] ?? '')}"${form} autocomplete="off" aria-label="${h(`${label}, ${words}`)}" ${more}>`;
  return `<span class="stock-number" data-stock-number-series><label>or the first number ${box(SERIES_FIRST, 'first number', 'size="10" placeholder="F-001"')}</label> <label>and how many ${box(SERIES_COUNT, 'how many', 'inputmode="numeric" size="4" placeholder="5"')}</label></span>`;
};
