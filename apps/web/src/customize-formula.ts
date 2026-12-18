/**
 * UNIVERSAL-CALCULATIONS-1: the Customize formula editor. An owner picks a
 * number field of a record type, types a formula over its fields (a field
 * picker lists every name it may use), checks it against sample values (the
 * live sample result is the server's own evaluator over the placed
 * declaration) and drafts it as one `addDerivedValue` member, the change
 * kind the AI drafter proposes too. Server-rendered, works with scripts off.
 */
import {
  formulaText,
  parseFormula,
  previewFormula,
  type DerivedValueTerm,
  type FormulaField,
} from '../../../packages/customization/src/index.js';
import type { LiteralValidationTarget } from '../../../packages/customization/src/validation-draft.js';
import { escapeHtml } from './html.js';

type Submission = Readonly<Record<string, string>>;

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
  'Use [Field name], header[Field name] for a number of the record this line belongs to, [Link].[Field name] for a number of the record a link points to (read when this record is saved; a later change there does not recalculate it), + − * /, min(a, b), max(a, b), round(x, 2) or round(x, 2, half_even | half_up | up | down), if(condition, then, otherwise) with =, <>, <, <=, >, >= and and(...), or(...), days(start, end) for whole days between two date fields, duration(start, end, hours, 2, up) for days, hours or minutes with places and rounding (half_up | up | down), weekdays(start, end) and weekend_days(start, end), shift(date, 365, days) and divide(a, b, 4) for a division kept to 4 places. A leading minus negates a value (-[Margin]).';

/** The editor, with the owner's last input, a message and a sample result. */
export function formulaForm(
  target: LiteralValidationTarget | undefined,
  input: Submission = {},
  outcome = '',
): string {
  if (!target)
    return '<h1>Choose a record type</h1><p><a href="/?customize">Back to Customize</a></p>';
  const { picker, fillable } = formulaFields(target);
  const targets = fillable
    .map(
      ({ fieldId, label }) =>
        `<option value="${escapeHtml(fieldId)}"${input.fieldId === fieldId ? ' selected' : ''}>${escapeHtml(label)}</option>`,
    )
    .join('');
  const names = picker
    .map(
      ({ label, relationId, link }) =>
        `<li><code>${escapeHtml(link !== undefined ? `[${link}].[${label}]` : relationId ? `header[${label}]` : `[${label}]`)}</code></li>`,
    )
    .join('');
  const samples = picker
    .map(
      ({ fieldId, label, relationId, link, date }) =>
        `<label>${escapeHtml(link !== undefined ? `${link} ${label}` : relationId ? `Header ${label}` : label)} <input name="${escapeHtml(`sample:${fieldId}`)}" value="${escapeHtml(input[`sample:${fieldId}`] ?? '')}" maxlength="40" inputmode="${date ? 'text' : 'decimal'}" placeholder="${date ? 'YYYY-MM-DD' : 'number'}"></label>`,
    )
    .join('');
  return `<header class="surface-heading customize-heading"><a class="secondary-action" href="/">Back to the application</a><div><h1>${escapeHtml(`Calculate a field of ${target.label}`)}</h1></div></header><form class="panel" method="post" data-customize-form="formula"><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addFormula"><input type="hidden" name="entity" value="${escapeHtml(target.entityId)}"><label>Field the formula fills <select name="fieldId" required>${targets}</select></label><label for="formula-text">Formula</label><textarea id="formula-text" name="formula" rows="3" maxlength="2000" required>${escapeHtml(input.formula ?? '')}</textarea><p class="hint">${escapeHtml(HELP)}</p><details open><summary>Fields you can use</summary><ul class="formula-fields">${names}</ul></details><fieldset><legend>Sample values</legend>${samples}</fieldset>${outcome}<p><button name="step" value="check">Check with samples</button> <button class="primary-action" name="step" value="draft">Draft formula</button></p></form><p><a href="/?customize">Back to Customize</a></p>`;
}

export type FormulaSubmission =
  | { readonly status: 'form'; readonly html: string }
  | {
      readonly status: 'draft';
      readonly member: {
        readonly kind: 'addDerivedValue';
        readonly schemaVersion: 'v6';
        readonly entity: string;
        readonly value: {
          readonly kind: 'derived';
          readonly fieldId: string;
          readonly expression: DerivedValueTerm;
        };
      };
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
  const fill = fillable.find(({ fieldId }) => fieldId === submission.fieldId);
  const message = (text: string) =>
    `<p role="alert" data-formula-refusal>${escapeHtml(text)}</p>`;
  if (!fill)
    return {
      status: 'form',
      html: formulaForm(
        target,
        submission,
        message('Choose the number field the formula fills.'),
      ),
    };
  const parsed = parseFormula(submission.formula ?? '', picker);
  if (parsed.status === 'refused')
    return {
      status: 'form',
      html: formulaForm(target, submission, message(parsed.message)),
    };
  const samples = Object.fromEntries(
    picker.flatMap(({ fieldId }) => {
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
  return {
    status: 'draft',
    member: {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: target.entityId,
      value: {
        kind: 'derived',
        fieldId: fill.fieldId,
        expression: parsed.term,
      },
    },
    preview: `<section class="panel" aria-label="Formula preview"><p>${escapeHtml(`${fill.label} = ${formulaText(parsed.term, picker)}`)}</p>${Object.keys(samples).length ? sample : ''}</section>`,
  };
}
