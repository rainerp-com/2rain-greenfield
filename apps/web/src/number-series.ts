import { escapeHtml as h } from './html.js';
import { SERIES_COUNT, SERIES_FIRST } from './stock-numbers.js';

/** NUMBERS-MANY-1: a first number and how many, in place of typing each. */
export const renderSeries = (key: string, label: string, form = ''): string =>
  `<span class="stock-number" data-stock-number-series><label>or the first number <input name="${h(key + SERIES_FIRST)}"${form} autocomplete="off" size="10" placeholder="F-001" aria-label="${h(`${label}, first number`)}"></label> <label>and how many <input name="${h(key + SERIES_COUNT)}"${form} inputmode="numeric" autocomplete="off" size="4" placeholder="5" aria-label="${h(`${label}, how many`)}"></label></span>`;
