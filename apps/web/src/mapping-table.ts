/**
 * INT-3: the mapping table, a generic block (INTEGRATIONS design §3.3; reused
 * by AI-IMPORT's review screen, AI-IMPORT.md §5 part 2). One row per source
 * column: the field it fills (or Skip), the converter, why, how sure, and
 * "Check this". The person changes any row and presses Confirm mapping; the
 * page posts the rows and the host's `confirmMapping` stores and confirms
 * them as that person. Nothing here stores anything, and the AI's proposal is
 * only ever the starting value of these inputs.
 *
 * It names no connector and no record type: the host passes the target set
 * (`mappingTargets`) and the proposal rows (`proposeMapping`).
 */
import {
  CONVERTERS_FOR_KIND,
  DATE_FORMATS,
  MAPPING_CONVERTERS,
  naturalConverter,
  type DateFormat,
  type MappingConverter,
  type MappingTarget,
} from '../../../packages/runtime/src/connection-mapping.js';
import {
  codeOptions,
  type MappingSourceColumn,
  type ProposalRow,
} from '../../../packages/postgres-provider/src/connection-mapping-proposer.js';
import { escapeHtml as h } from './html.js';

const CONVERTER_LABELS: Readonly<Record<MappingConverter, string>> = {
  text: 'Text',
  decimal: 'Number (exact)',
  integer: 'Whole number',
  date: 'Date',
  datetime: 'Date and time',
  boolean: 'Yes / no',
  choice: 'Choice',
  link: 'Link to a record',
  constant: 'Fixed value',
  skip: 'Skip',
};
const FORMAT_LABELS: Readonly<Record<DateFormat, string>> = {
  iso: '2026-12-31',
  dmy: '31/12/2026 (day first)',
  mdy: '12/31/2026 (month first)',
  serial1900: 'Spreadsheet day number (1900)',
  serial1904: 'Spreadsheet day number (1904)',
};
const CONFIDENCE_LABELS = {
  high: 'Sure',
  medium: 'Fairly sure',
  low: 'Unsure',
};
const BY_LABELS = {
  rule: 'Matched by name',
  ai: 'AI',
  person: 'You',
  none: '—',
} as const;

export const MAPPING_TABLE_ACTION = 'confirmMapping';

function samplesText(column: MappingSourceColumn | undefined): string {
  const samples = column?.samples.slice(0, 3) ?? [];
  return samples.length
    ? '<small class="mapping-samples">' +
        samples.map((sample) => h(sample.slice(0, 80))).join(' · ') +
        '</small>'
    : '';
}

/** The table and its form; `formId` is the id the Confirm button submits. */
export function renderMappingTable(input: {
  readonly formId: string;
  readonly caption: string;
  readonly rows: readonly ProposalRow[];
  readonly columns: readonly MappingSourceColumn[];
  readonly targets: readonly MappingTarget[];
  readonly hidden?: Readonly<Record<string, string>>;
  readonly issues?: readonly {
    readonly target?: string;
    readonly message: string;
  }[];
}): string {
  const columns = new Map(input.columns.map((c) => [c.name, c]));
  const converters = MAPPING_CONVERTERS.filter(
    (converter) =>
      converter !== 'constant' &&
      converter !== 'skip' &&
      input.targets.some((t) =>
        CONVERTERS_FOR_KIND[t.kind].includes(converter),
      ),
  );
  const body = input.rows
    .map((row, index) => {
      const n = String(index + 1);
      const fieldSelect =
        `<select name="map-${n}-target" aria-label="Field for ${h(row.column)}">` +
        `<option value="">Skip this column</option>` +
        input.targets
          .map(
            (t) =>
              `<option value="${h(t.id)}"${t.id === row.target ? ' selected' : ''}>${h(t.label)}${t.required ? ' (required)' : ''}</option>`,
          )
          .join('') +
        '</select>';
      const converterSelect =
        `<select name="map-${n}-converter" aria-label="Read ${h(row.column)} as">` +
        converters
          .map(
            (c) =>
              `<option value="${c}"${c === row.converter ? ' selected' : ''}>${h(CONVERTER_LABELS[c])}</option>`,
          )
          .join('') +
        '</select>';
      const format =
        row.converter === 'date'
          ? `<select name="map-${n}-format" aria-label="Date format of ${h(row.column)}">` +
            DATE_FORMATS.map(
              (f) =>
                `<option value="${f}"${row.options?.format === f ? ' selected' : ''}>${h(FORMAT_LABELS[f])}</option>`,
            ).join('') +
            '</select>'
          : '';
      const check = row.check
        ? ' <strong class="mapping-check">Check this</strong>'
        : '';
      const stripped = row.stripped
        ? ' <em class="mapping-stripped">Never sent to the AI</em>'
        : '';
      return (
        `<tr data-mapping-row="${n}"><th scope="row">${h(row.column)} ${samplesText(columns.get(row.column))}</th>` +
        `<td>${fieldSelect}</td><td>${converterSelect} ${format}</td>` +
        `<td>${h(row.reason)}${stripped}</td>` +
        `<td>${h(BY_LABELS[row.proposedBy])} · ${h(CONFIDENCE_LABELS[row.confidence])}${check}</td></tr>`
      );
    })
    .join('');
  const issues = input.issues?.length
    ? '<ul class="mapping-issues" role="alert">' +
      input.issues.map((issue) => `<li>${h(issue.message)}</li>`).join('') +
      '</ul>'
    : '';
  const hidden = Object.entries({
    mappingAction: MAPPING_TABLE_ACTION,
    ...(input.hidden ?? {}),
  })
    .map(([k, v]) => `<input type="hidden" name="${h(k)}" value="${h(v)}">`)
    .join('');
  return (
    `<form id="${h(input.formId)}" method="post" class="mapping-table">${hidden}${issues}` +
    `<table><caption>${h(input.caption)}</caption><thead><tr><th scope="col">Column</th><th scope="col">Field</th>` +
    `<th scope="col">Read as</th><th scope="col">Why</th><th scope="col">Proposed by</th></tr></thead>` +
    `<tbody>${body}</tbody></table>` +
    `<p>Nothing is imported until you press Confirm mapping. The AI only proposes.</p>` +
    `<button type="submit">Confirm mapping</button></form>`
  );
}

/**
 * Read the posted table back into rows. A row the person left as proposed
 * keeps its proposal (options, reason, who proposed it); a row they changed is
 * theirs (`person`), with the options code derives for the new choice. An
 * unknown field or converter is kept as posted, so `confirmMapping` refuses it
 * by name rather than this reader guessing.
 */
export function readMappingTable(
  form: URLSearchParams,
  proposal: readonly ProposalRow[],
  columns: readonly MappingSourceColumn[],
  targets: readonly MappingTarget[],
): ProposalRow[] {
  const byId = new Map(targets.map((t) => [t.id, t]));
  const samples = new Map(columns.map((c) => [c.name, c.samples]));
  return proposal.map((row, index): ProposalRow => {
    const n = String(index + 1);
    const target = form.get(`map-${n}-target`) || null;
    if (target === null)
      return row.target === null
        ? row
        : {
            ...row,
            target: null,
            converter: 'skip',
            reason: 'Skipped by you.',
            proposedBy: 'none',
            check: false,
          };
    const chosen = byId.get(target);
    const posted = (form.get(`map-${n}-converter`) ?? '') as MappingConverter;
    // A new field with a converter it cannot take reads with its own kind's;
    // anything else is kept as posted and refused by name at confirm.
    const converter =
      chosen &&
      target !== row.target &&
      !CONVERTERS_FOR_KIND[chosen.kind].includes(posted)
        ? naturalConverter(chosen.kind)
        : posted;
    const format = form.get(`map-${n}-format`);
    const same = target === row.target && converter === row.converter;
    const options = same
      ? row.options
      : chosen
        ? codeOptions(converter, chosen, samples.get(row.column) ?? []).options
        : undefined;
    const withFormat =
      converter === 'date' && format ? { ...(options ?? {}), format } : options;
    if (same && (converter !== 'date' || format === row.options?.format))
      return row;
    return {
      column: row.column,
      target,
      converter,
      ...(withFormat ? { options: withFormat } : {}),
      reason: 'Chosen by you.',
      confidence: 'high',
      proposedBy: 'person',
      check: false,
      ...(row.stripped ? { stripped: true as const } : {}),
    };
  });
}
