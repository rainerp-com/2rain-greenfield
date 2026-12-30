import {
  CONDITION_ROWS,
  conditionHows,
  conditionOfRows,
  rowsOfCondition,
} from '../../../packages/customization/src/condition-draft.js';
import {
  conditionWords,
  operandKey,
  type Condition,
  type ConditionValue,
} from '../../../packages/canonical-model/src/condition.js';
import { escapeHtml } from './html.js';

export function customizeTable(
  headings: readonly string[],
  rows: readonly { cells: readonly string[]; attributes?: string }[],
  firstColumnIsRowHeading = false,
): string {
  const header = headings
    .map((label) => `<th scope="col" role="columnheader">${label}</th>`)
    .join('');
  const body = rows
    .map(({ cells, attributes }) => {
      const content = cells
        .map((cell, index) =>
          firstColumnIsRowHeading && index === 0
            ? `<th scope="row" role="rowheader">${cell}</th>`
            : `<td role="cell">${headings[index] ? `<span class="customize-cell-label" aria-hidden="true">${headings[index]}</span>` : ''}${cell}</td>`,
        )
        .join('');
      return `<tr${attributes ? ' ' + attributes : ''} role="row">${content}</tr>`;
    })
    .join('');
  return `<table class="customize-table" role="table"><thead role="rowgroup"><tr role="row">${header}</tr></thead><tbody role="rowgroup">${body}</tbody></table>`;
}

/**
 * SMART-LIST-1: the rows in which a condition is said. What it can be asked of
 * travels with the form, so that the draft needs no second read of the design.
 */
export function conditionRows(
  values: readonly ConditionValue[],
  ofCompany: boolean,
  now?: Condition,
  /** What keeps to it, and an ID of its own where a page has several. */
  asked: {
    readonly keep: string;
    readonly id: string;
    readonly legend?: string;
    /** The names its fields are posted under, where a form has several. */
    readonly prefix?: string;
    /** What was typed, shown as it was typed. */
    readonly typed?: ReturnType<typeof rowsOfCondition>;
    /** Whoever reads the form knows the values: they do not travel with it. */
    readonly known?: true;
    readonly note?: string;
  } = { keep: 'Keep a record when', id: 'saved-view' },
): string {
  if (!values.length) return '';
  const prefix = asked.prefix ?? 'view';
  const said = asked.typed ?? (now ? rowsOfCondition(now, values) : null);
  // One that no rows can say stays as it is until the person says another.
  const kept =
    now && !said
      ? `<input type="hidden" name="${prefix}_condition" value="${escapeHtml(JSON.stringify(now))}"><p role="status">Now it is only records where ${escapeHtml(conditionWords(now, values))}. That stays as it is while the rows below say nothing.</p>`
      : '';
  const option = (value: string, words: string, chosen?: string) =>
    `<option value="${escapeHtml(value)}"${value === chosen ? ' selected' : ''}>${escapeHtml(words)}</option>`;
  const what = (chosen?: string) =>
    values
      .map(({ operand, label }) => option(operandKey(operand), label, chosen))
      .join('');
  const how = (chosen?: string) =>
    conditionHows(values, ofCompany)
      .map(([is, words]) => option(is, words, chosen))
      .join('');
  const codes = [
    ...new Set(
      values.flatMap(({ currency }) =>
        !currency
          ? []
          : currency.kind === 'fixed'
            ? [currency.code]
            : currency.codes,
      ),
    ),
  ];
  const choices = [
    ...new Set([
      ...values.flatMap(({ options = [] }) =>
        options.map(({ label }) => label),
      ),
      ...(values.some(({ kind }) => kind === 'yesNo') ? ['Yes', 'No'] : []),
    ]),
  ];
  const row = (n: number) => {
    const at = said?.rows[n - 1];
    const typed = (value?: string) =>
      value ? ` value="${escapeHtml(value)}"` : '';
    return {
      cells: [
        `<select name="${prefix}_test_${n}_of" aria-label="Condition ${n}: what"><option value="">Nothing</option>${what(at?.of)}</select>`,
        `<select name="${prefix}_test_${n}_is" aria-label="Condition ${n}: how">${how(at?.is)}</select>`,
        `<input name="${prefix}_test_${n}_a" maxlength="240" list="${escapeHtml(asked.id)}-choices" aria-label="Condition ${n}: number, day or choice"${typed(at?.a)}>`,
        `<input name="${prefix}_test_${n}_b" maxlength="40" aria-label="Condition ${n}: up to"${typed(at?.b)}>`,
        ...(codes.length
          ? [
              `<select name="${prefix}_test_${n}_currency" aria-label="Condition ${n}: currency"><option value="">None</option>${codes.map((code) => option(code, code, at?.currency)).join('')}</select>`,
            ]
          : []),
      ],
    };
  };
  const table = (from: number, to: number) =>
    customizeTable(
      [
        'What',
        'How',
        'Number, day or choice',
        'Up to',
        ...(codes.length ? ['Currency'] : []),
      ],
      Array.from({ length: to - from + 1 }, (_, at) => row(from + at)),
    );
  return `<fieldset class="panel"><legend>${escapeHtml(asked.legend ?? 'By a condition')}</legend><p class="muted">Leave a row at “Nothing” and it does not matter. A day is written 2026-06-30. ${ofCompany ? 'Today is the own day of each record’s company. ' : ''}An amount is compared in one currency.${asked.note ? ` ${escapeHtml(asked.note)}` : ''}</p>${kept}${asked.known ? '' : `<input type="hidden" name="${prefix}_values" value="${escapeHtml(JSON.stringify(values.map(({ operand, label, kind, options }) => ({ operand, label, kind, options }))))}">`}<datalist id="${escapeHtml(asked.id)}-choices">${choices.map((label) => `<option value="${escapeHtml(label)}"></option>`).join('')}</datalist><label for="${escapeHtml(asked.id)}-match">${escapeHtml(asked.keep)}</label> <select id="${escapeHtml(asked.id)}-match" name="${prefix}_match"><option value="all">all of these are true</option><option value="any"${said?.match === 'any' ? ' selected' : ''}>any of these is true</option></select>${table(1, 3)}<details><summary>More conditions</summary>${table(4, CONDITION_ROWS)}</details></fieldset>`;
}

/** The names one condition is posted under. */
export const conditionNames = (prefix: string): readonly string[] => [
  `${prefix}_condition`,
  `${prefix}_match`,
  ...Array.from({ length: CONDITION_ROWS }, (_, at) =>
    ['of', 'is', 'a', 'b', 'currency'].map(
      (part) => `${prefix}_test_${String(at + 1)}_${part}`,
    ),
  ).flat(),
];
/** What was typed into them; the rows left at “Nothing” are no rows. */
export function typedCondition(
  form: Readonly<Record<string, string | undefined>>,
  prefix: string,
) {
  const said = (at: number, part: string) =>
    String(form[`${prefix}_test_${String(at + 1)}_${part}`] ?? '').trim();
  return {
    match:
      form[`${prefix}_match`] === 'any' ? ('any' as const) : ('all' as const),
    rows: Array.from({ length: CONDITION_ROWS }, (_, at) => ({
      of: said(at, 'of'),
      is: said(at, 'is'),
      a: said(at, 'a'),
      b: said(at, 'b'),
      currency: said(at, 'currency'),
    })).filter(({ of }) => of !== ''),
    ...(form[`${prefix}_condition`] && { kept: form[`${prefix}_condition`]! }),
  };
}

/** The condition a form describes; Customize judges it. */
export function conditionFromForm(
  form: Readonly<Record<string, string | undefined>>,
) {
  const values = ((): readonly ConditionValue[] => {
    try {
      const said: unknown = JSON.parse(String(form.view_values ?? '[]'));
      return Array.isArray(said) ? (said as ConditionValue[]) : [];
    } catch {
      return [];
    }
  })();
  const condition = conditionOfRows(
    Array.from({ length: CONDITION_ROWS }, (_, at) => {
      const said = (part: string) =>
        String(form[`view_test_${at + 1}_${part}`] ?? '').trim();
      return {
        of: said('of'),
        is: said('is'),
        a: said('a'),
        b: said('b'),
        currency: said('currency'),
      };
    }),
    form.view_match === 'any' ? 'any' : 'all',
    values,
  );
  if (condition) return { conditions: condition };
  try {
    // As it stood, where no rows say it; Customize judges it like any other.
    return form.view_condition
      ? { conditions: JSON.parse(String(form.view_condition)) as Condition }
      : {};
  } catch {
    return {};
  }
}
