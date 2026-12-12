/**
 * INT-3: the mapping table model, a generic block (INTEGRATIONS design §3.3; reused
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
  codeOptions,
  type MappingSourceColumn,
  type ProposalRow,
} from '../../../packages/runtime/src/connection-mapping.js';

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

/** Structural markup belongs exclusively to the closed component registry. */
export interface MappingTableInput {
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
}

export function mappingTableRows(input: MappingTableInput) {
  const columns = new Map(input.columns.map((c) => [c.name, c]));
  const converters = MAPPING_CONVERTERS.filter(
    (converter) =>
      converter !== 'constant' &&
      converter !== 'skip' &&
      input.targets.some((t) =>
        CONVERTERS_FOR_KIND[t.kind].includes(converter),
      ),
  );

  const fields = [
    { value: '', label: 'Skip this column' },
    ...input.targets.map((t) => ({
      value: t.id,
      label: t.label + (t.required ? ' (required)' : ''),
    })),
  ];
  const choices = converters.map((c) => ({
    value: c,
    label: CONVERTER_LABELS[c],
  }));
  const formats = input.targets.some((t) => t.kind === 'dateFieldType')
    ? [
        { value: '', label: 'Choose the date format' },
        ...DATE_FORMATS.map((f) => ({ value: f, label: FORMAT_LABELS[f] })),
      ]
    : [];
  // A key from a different relation must never be reused on a target change.
  const relations = input.targets.filter((t) => t.kind === 'relation');
  const keys = relations.length
    ? [
        { value: '', label: 'Choose a declared link key' },
        ...relations.flatMap((t) =>
          (t.linkKeys ?? []).map((k) => ({
            value: JSON.stringify([t.id, k]),
            label: t.label + ' / ' + k,
          })),
        ),
      ]
    : [];
  return input.rows.map((row, i) => {
    const prefix = 'map-' + String(i + 1) + '-';
    const select = (
      field: string,
      label: string,
      items: readonly { value: string; label: string }[],
      selected: unknown,
    ) => ({ name: prefix + field, label, items, selected });
    return {
      column: row.column,
      samples: row.stripped
        ? []
        : (columns
            .get(row.column)
            ?.samples.slice(0, 3)
            .map((s) => s.slice(0, 80)) ?? []),
      field: select(
        'target',
        'Field for ' + row.column,
        fields,
        row.target ?? '',
      ),
      controls: [
        select(
          'converter',
          'Read ' + row.column + ' as',
          choices,
          row.converter,
        ),
        select(
          'format',
          'Date format of ' + row.column,
          formats,
          row.options?.format ?? '',
        ),
        select(
          'key',
          'Key for ' + row.column,
          keys,
          row.options?.keyFieldId
            ? JSON.stringify([row.target, row.options.keyFieldId])
            : '',
        ),
      ].filter((control) => control.items.length),
      reason: row.reason,
      stripped: row.stripped,
      check: row.check,
      by: BY_LABELS[row.proposedBy],
      confidence: CONFIDENCE_LABELS[row.confidence],
    };
  });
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
    let edited = options;
    if (converter === 'date') {
      if (!format || !DATE_FORMATS.includes(format as DateFormat)) edited = {};
      else edited = { format };
    }
    if (converter === 'link') {
      const value = form.get('map-' + n + '-key');
      const keyFieldId = chosen?.linkKeys?.find(
        (k) => JSON.stringify([target, k]) === value,
      );
      edited = keyFieldId ? { by: 'key', keyFieldId } : {};
    }
    if (same && JSON.stringify(edited) === JSON.stringify(row.options))
      return row;
    return {
      column: row.column,
      target,
      converter,
      ...(edited ? { options: edited } : {}),
      reason: 'Chosen by you.',
      confidence: 'high',
      proposedBy: 'person',
      check: false,
      ...(row.stripped ? { stripped: true as const } : {}),
    };
  });
}
