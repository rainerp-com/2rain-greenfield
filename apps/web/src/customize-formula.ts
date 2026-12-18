/**
 * UNIVERSAL-CALCULATIONS-1: the Customize formula editor. An owner picks a
 * number field of a record type, types a formula over its fields (a field
 * picker lists every name it may use), checks it against sample values (the
 * live sample result is the server's own evaluator over the placed
 * declaration) and drafts it as one `addDerivedValue` member, the change
 * kind the AI drafter proposes too. Server-rendered, works with scripts off.
 */
import {
  formulaSampleId,
  formulaText,
  parseFormula,
  previewFormula,
  type CustomizationPatch,
  type FormulaField,
} from '../../../packages/customization/src/index.js';
import type { LiteralValidationTarget } from '../../../packages/customization/src/validation-draft.js';
import { escapeHtml } from './html.js';

type Submission = Readonly<Record<string, string>>;

/** UNIVERSAL-CALCULATIONS-2 (b): the target choice for a new value. */
export const NEW_VALUE = '__new_value__';

/** The fields a formula on `target` may read, and the ones it may fill. */
export function formulaFields(target: LiteralValidationTarget): {
  readonly picker: readonly (FormulaField & { readonly date: boolean })[];
  readonly fillable: readonly {
    fieldId: string;
    label: string;
    precision: number;
    scale: number;
  }[];
} {
  const picker = [
    ...target.fields.flatMap(({ fieldId, label, valueType }) =>
      valueType.kind === 'decimal' ||
      valueType.kind === 'integer' ||
      valueType.kind === 'date'
        ? [{ fieldId, label, date: valueType.kind === 'date' }]
        : [],
    ),
    ...(target.headerFields ?? []).map(({ fieldId, label, relationId }) => ({
      fieldId,
      label,
      relationId,
      date: false,
    })),
    // UNIVERSAL-CALCULATIONS-2 (b): the record's totals by name, and the
    // numbers of its collections, totalled with sum/count/lowest/highest.
    ...(target.totals ?? []).map(({ fieldId, label }) => ({
      fieldId,
      label,
      total: true,
      date: false,
    })),
    ...(target.collections ?? []).map(
      ({ fieldId, label, relationId, collection }) => ({
        fieldId,
        label,
        relationId,
        collection,
        date: false,
      }),
    ),
    // UNIVERSAL-CALCULATIONS-2 (a): [Link].[Field] of a linked record.
    ...(target.linkFields ?? []).map(
      ({ fieldId, label, relationId, link }) => ({
        fieldId,
        label,
        relationId,
        link,
        date: false,
      }),
    ),
  ];
  const fillable = target.fields.flatMap(({ fieldId, label, valueType }) =>
    valueType.kind === 'decimal'
      ? [
          {
            fieldId,
            label,
            precision: valueType.precision,
            scale: valueType.scale,
          },
        ]
      : [],
  );
  return { picker, fillable };
}

export function formulaSelector(
  targets: readonly LiteralValidationTarget[] | undefined,
): string {
  const offered = (targets ?? []).filter(
    (target) => formulaFields(target).fillable.length,
  );
  if (!offered.length) return '';
  const options = offered
    .map(
      ({ entityId, label }) =>
        `<option value="${escapeHtml(entityId)}">${escapeHtml(label)}</option>`,
    )
    .join('');
  return `<form method="get" data-customize-form="formulaPicker"><fieldset class="panel"><legend>Calculate a field with a formula</legend><p>Amounts, discounts, margins, commissions, hours and rental days: the system computes the field from a formula and keeps it up to date.</p><input type="hidden" name="customize" value=""><label>Record type <select name="formula" required>${options}</select></label><p><button class="primary-action">Write a formula</button></p></fieldset></form>`;
}

const HELP =
  'Use [Field name], header[Field name] for a number of the record this line belongs to, [Link].[Field name] for a number of the record a link points to (read when this record is saved; a later change there does not recalculate it), + − * /, min(a, b), max(a, b), round(x, 2) or round(x, 2, half_even | half_up | up | down), if(condition, then, otherwise) with =, <>, <, <=, >, >= and and(...), or(...), days(start, end) for whole days between two date fields, duration(start, end, hours, 2, up) for days, hours or minutes with places and rounding (half_up | up | down), weekdays(start, end) and weekend_days(start, end), shift(date, 365, days) and divide(a, b, 4) for a division kept to 4 places, sum([Lines].[Amount]), count([Lines]), lowest(...) and highest(...) for a total of the records a collection holds (a formula over totals is a new value of the record, computed when it is read). A leading minus negates a value (-[Margin]).';

/** The editor, with the owner's last input, a message and a sample result. */
export function formulaForm(
  target: LiteralValidationTarget | undefined,
  input: Submission = {},
  outcome = '',
): string {
  if (!target)
    return '<h1>Choose a record type</h1><p><a href="/?customize">Back to Customize</a></p>';
  const { picker, fillable } = formulaFields(target);
  const targets =
    fillable
      .map(
        ({ fieldId, label }) =>
          `<option value="${escapeHtml(fieldId)}"${input.fieldId === fieldId ? ' selected' : ''}>${escapeHtml(label)}</option>`,
      )
      .join('') +
    `<option value="${NEW_VALUE}"${input.fieldId === NEW_VALUE ? ' selected' : ''}>A new value (a formula over totals)</option>`;
  const names = picker
    .map(
      ({ label, relationId, link, collection }) =>
        `<li><code>${escapeHtml(collection !== undefined ? `sum([${collection}].[${label}])` : link !== undefined ? `[${link}].[${label}]` : relationId ? `header[${label}]` : `[${label}]`)}</code></li>`,
    )
    .join('');
  // A collection's numbers are sampled as the totals the formula uses.
  const used = parseFormula(input.formula ?? '', picker);
  const totalSamples = (
    used.status === 'parsed' ? (used.aggregates ?? []) : []
  ).map(({ label }) => {
    const key = `sample:${formulaSampleId(label)}`;
    return `<label>${escapeHtml(label)} <input name="${escapeHtml(key)}" value="${escapeHtml(input[key] ?? '')}" maxlength="40" inputmode="decimal" placeholder="number"></label>`;
  });
  const samples = picker
    .filter(({ collection }) => collection === undefined)
    .map(({ fieldId, total, label, ...rest }) => ({
      ...rest,
      label,
      fieldId: total ? formulaSampleId(label) : fieldId,
    }))
    .map(
      ({ fieldId, label, relationId, link, date }) =>
        `<label>${escapeHtml(link !== undefined ? `${link} ${label}` : relationId ? `Header ${label}` : label)} <input name="${escapeHtml(`sample:${fieldId}`)}" value="${escapeHtml(input[`sample:${fieldId}`] ?? '')}" maxlength="40" inputmode="${date ? 'text' : 'decimal'}" placeholder="${date ? 'YYYY-MM-DD' : 'number'}"></label>`,
    )
    .concat(totalSamples)
    .join('');
  return `<header class="surface-heading customize-heading"><a class="secondary-action" href="/">Back to the application</a><div><h1>${escapeHtml(`Calculate a field of ${target.label}`)}</h1></div></header><form class="panel" method="post" data-customize-form="formula"><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addFormula"><input type="hidden" name="entity" value="${escapeHtml(target.entityId)}"><label>Field the formula fills <select name="fieldId" required>${targets}</select></label><label>Name of the new value <input name="newLabel" value="${escapeHtml(input.newLabel ?? '')}" maxlength="80"></label><label>Decimal places of the new value <input name="newScale" value="${escapeHtml(input.newScale ?? '2')}" maxlength="2" inputmode="numeric"></label><label for="formula-text">Formula</label><textarea id="formula-text" name="formula" rows="3" maxlength="2000" required>${escapeHtml(input.formula ?? '')}</textarea><p class="hint">${escapeHtml(HELP)}</p><details open><summary>Fields you can use</summary><ul class="formula-fields">${names}</ul></details><fieldset><legend>Sample values</legend>${samples}</fieldset>${outcome}<p><button name="step" value="check">Check with samples</button> <button class="primary-action" name="step" value="draft">Draft formula</button></p></form><p><a href="/?customize">Back to Customize</a></p>`;
}

export type FormulaSubmission =
  | { readonly status: 'form'; readonly html: string }
  | {
      readonly status: 'draft';
      /** One addDerivedValue member, or a changeSet of them (b). */
      readonly member: CustomizationPatch;
      readonly preview: string;
    };

/**
 * Read one submission: re-show the editor with the reason or the sample
 * result (Check, or any refusal), or the member to draft (Draft).
 */
export function formulaSubmission(
  target: LiteralValidationTarget | undefined,
  submission: Submission,
): FormulaSubmission {
  if (!target) return { status: 'form', html: formulaForm(undefined) };
  const { picker, fillable } = formulaFields(target);
  const message = (text: string) =>
    `<p role="alert" data-formula-refusal>${escapeHtml(text)}</p>`;
  const again = (text: string): FormulaSubmission => ({
    status: 'form',
    html: formulaForm(target, submission, message(text)),
  });
  // UNIVERSAL-CALCULATIONS-2 (b): a formula over totals fills a new value of
  // the record (a derived total, computed when read), named here.
  const fresh = submission.fieldId === NEW_VALUE;
  const newLabel = (submission.newLabel ?? '').trim();
  const newScale = Number((submission.newScale ?? '2').trim());
  const fill = fresh
    ? newLabel && Number.isInteger(newScale) && newScale >= 0 && newScale <= 6
      ? { fieldId: NEW_VALUE, label: newLabel, precision: 18, scale: newScale }
      : undefined
    : fillable.find(({ fieldId }) => fieldId === submission.fieldId);
  if (!fill)
    return again(
      fresh
        ? 'Name the new value and give it 0 to 6 decimal places.'
        : 'Choose the number field the formula fills.',
    );
  const parsed = parseFormula(submission.formula ?? '', picker);
  if (parsed.status === 'refused') return again(parsed.message);
  const aggregates = parsed.aggregates ?? [];
  const readsTotals =
    aggregates.length > 0 || formulaReadsTotals(parsed.term, picker);
  if (readsTotals && !fresh)
    return again(
      'A formula over totals is a new value of the record, computed when it is read: choose “A new value” and name it.',
    );
  const samples = Object.fromEntries(
    [
      ...picker.map(({ fieldId, total, label }) =>
        total ? formulaSampleId(label) : fieldId,
      ),
      ...aggregates.map(({ label }) => formulaSampleId(label)),
    ].flatMap((fieldId) => {
      const value = (submission[`sample:${fieldId}`] ?? '').trim();
      return value ? [[fieldId, value]] : [];
    }),
  );
  const result = previewFormula(parsed.term, fill, samples);
  const sample =
    result.status === 'value'
      ? `<p role="status" data-formula-sample="${escapeHtml(result.value)}">With these samples, ${escapeHtml(fill.label)} is ${escapeHtml(result.value)}.</p>`
      : result.status === 'empty'
        ? `<p role="status" data-formula-sample="">With these samples, ${escapeHtml(fill.label)} stays empty: give every value the formula reads.</p>`
        : message(result.message);
  if (submission.step !== 'draft')
    return { status: 'form', html: formulaForm(target, submission, sample) };
  const members = fresh
    ? [
        ...aggregates.map((entry) => ({
          kind: 'addDerivedValue' as const,
          schemaVersion: 'v6' as const,
          entity: target.entityId,
          value: {
            kind: 'total' as const,
            label: entry.label,
            relationId: entry.relationId,
            operator: entry.operator,
            ...(entry.aggregandFieldId
              ? { aggregandFieldId: entry.aggregandFieldId }
              : {}),
          },
        })),
        {
          kind: 'addDerivedValue' as const,
          schemaVersion: 'v6' as const,
          entity: target.entityId,
          value: {
            kind: 'derivedTotal' as const,
            label: fill.label,
            scale: fill.scale,
            expression: parsed.term,
          },
        },
      ]
    : [
        {
          kind: 'addDerivedValue' as const,
          schemaVersion: 'v6' as const,
          entity: target.entityId,
          value: {
            kind: 'derived' as const,
            fieldId: fill.fieldId,
            expression: parsed.term,
          },
        },
      ];
  return {
    status: 'draft',
    member: (members.length === 1
      ? members[0]!
      : { kind: 'changeSet', patches: members }) as CustomizationPatch,
    preview: `<section class="panel" aria-label="Formula preview"><p>${escapeHtml(`${fill.label} = ${formulaText(parsed.term, picker, aggregates)}`)}</p>${Object.keys(samples).length ? sample : ''}</section>`,
  };
}

/** The formula names one of the record's totals (a derived total reads it). */
function formulaReadsTotals(
  term: unknown,
  picker: readonly FormulaField[],
): boolean {
  if (!term || typeof term !== 'object') return false;
  const row = term as Record<string, unknown>;
  if (
    row.kind === 'value' &&
    picker.some((field) => field.total && field.label === row.label)
  )
    return true;
  return Object.values(row).some((value) =>
    Array.isArray(value)
      ? value.some((item) => formulaReadsTotals(item, picker))
      : formulaReadsTotals(value, picker),
  );
}
