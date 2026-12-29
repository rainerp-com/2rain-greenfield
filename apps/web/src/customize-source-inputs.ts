/**
 * BOOKS-REPORT-1, REPORT-TWO-1: the boxes both halves of the report form are
 * made of. Nothing here knows a source.
 */
import type { SourceReportHost } from '@north-star/customization';

import type { EngineColumnDeclaration } from '../../../packages/canonical-model/src/engine-sources.js';
import { escapeHtml as h } from './html.js';

export const SHOW = [
  ['net', 'All of it'],
  ['in', 'What came in'],
  ['out', 'What went out'],
] as const;

export const hidden = (name: string, value: string) =>
  `<input type="hidden" name="${h(name)}" value="${h(value)}">`;
export const select = (
  name: string,
  label: string,
  options: readonly (readonly [string, string])[],
  chosen: string,
  none?: string,
) =>
  `<label>${h(label)} <select name="${h(name)}">${none === undefined ? '' : `<option value="">${h(none)}</option>`}${options
    .map(
      ([value, text]) =>
        `<option value="${h(value)}"${value === chosen ? ' selected' : ''}>${h(text)}</option>`,
    )
    .join('')}</select></label>`;
export const text = (name: string, label: string, value: string, more = '') =>
  `<label>${h(label)} <input name="${h(name)}" value="${h(value)}" maxlength="2000"${more}></label>`;
export const tick = (name: string, label: string, on: boolean) =>
  `<label><input type="checkbox" name="${h(name)}"${on ? ' checked' : ''}> ${h(label)}</label>`;

export const named = (columns: readonly EngineColumnDeclaration[]) =>
  columns.map((c) => [c.columnId, c.label] as const);

export const editing = (
  target: SourceReportHost,
  more: Record<string, string>,
) =>
  `/?${h(new URLSearchParams({ customize: '', report: target.source.listSurfaceId, ...more }).toString())}`;
