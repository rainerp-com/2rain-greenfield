import type { ReleasedRecordImport } from '../../../packages/canonical-model/src/schemas.js';
import { escapeHtml } from './html.js';

import type { ImportTaskState } from '../../../packages/runtime/src/record-import.js';

const hidden = (name: string, value: string | number) =>
  `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(String(value))}">`;
const form = 'record-import-task';

export function renderRecordImportSlot(
  target: ReleasedRecordImport,
  company: string,
  state: ImportTaskState,
  slot: string,
) {
  const h = escapeHtml;
  if (slot === 'decision')
    return `<h2>${h(target.label)}</h2><p>Company ${h(company)} · Create${target.ownership === 'tenantShared' ? ' · Shared across companies' : ''}</p>`;
  if (slot === 'primaryAction') {
    const action =
      state.stage === 'file'
        ? 'Upload CSV'
        : state.stage === 'map'
          ? 'Rehearse import'
          : state.stage === 'review' && state.terms
            ? 'Confirm import'
            : null;
    return action
      ? `<button type="submit" form="${form}">${action}</button>`
      : '';
  }
  if (slot !== 'scanInput') return '';
  if (state.stage === 'file')
    return `<form id="${form}" method="post" enctype="multipart/form-data">${hidden('importAction', 'upload')}<label>CSV file <input type="file" name="artifact" required accept=".csv,text/csv"></label><p>UTF-8 CSV, up to 1 MiB, 200 records, 64 columns and 16 KiB per cell.</p></form>`;
  if (state.stage === 'committed')
    return `<h3>Receipt ${h(state.receiptId)}</h3><ol>${state.records.map((r) => '<li>Row ' + h(String(r.row)) + ' · ' + (r.href ? '<a href="' + h(r.href) + '">' + h(r.recordId) + '</a>' : h(r.recordId)) + '</li>').join('')}</ol>`;
  const identity =
    hidden('jobId', state.jobId) + hidden('revision', state.revision);
  if (state.stage === 'map') {
    const inputs = state.columns
      .map(
        ({ header, sample, choice }, i) =>
          `<label id="column-${i + 1}">${h(header)} <small>${h(sample)}</small><select required name="column-${i + 1}"><option value="">Choose field</option><option value="ignore"${choice === null ? ' selected' : ''}>Ignore column</option>${target.fields.map((field) => `<option value="${h(field.fieldId)}"${field.fieldId === choice ? ' selected' : ''}>${h(field.label)} (${h(field.fieldId)})</option>`).join('')}</select></label>`,
      )
      .join('');
    return `<form id="${form}" method="post">${hidden('importAction', 'rehearse')}${identity}${inputs}</form>`;
  }
  const rows = state.rows
    .map(
      (r) =>
        `<tr><th scope="row">${h(String(r.row))}</th><td>${h(r.outcome)}</td><td>${r.code ? '<details><summary>' + h(r.code) + '</summary>' + h(r.message ?? '') + ' ' + h(r.fieldAnchors?.join(', ') ?? '') + (r.column ? ' · Column ' + h(String(r.column)) : '') + '</details>' : ''}</td></tr>`,
    )
    .join('');
  const review = `<table><caption>Rehearsal · 0 saved</caption><thead><tr><th>Row</th><th>Outcome</th><th>Finding</th></tr></thead><tbody>${rows}</tbody></table>`;
  return (
    review +
    (state.terms
      ? `<p>Create ${state.terms.rowCount} records</p><form id="${form}" method="post">${hidden('importAction', 'confirm')}${Object.entries(
          state.terms,
        )
          .map(([k, v]) => hidden(k, v))
          .join('')}</form>`
      : '<p>Correct the file or mapping and rehearse again.</p>')
  );
}
