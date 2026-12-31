/**
 * DRAFTER-COVERAGE slice 1: the document template builder, shared by the
 * Customize screen form (`apps/web/src/document-template-form.ts` re-exports
 * it) and the AI drafter (`draftDocumentTemplate`). One sanitiser, two
 * callers: every field must be a listed field of the target's header query or
 * of one listed line table, and a layout the form cannot express is refused
 * (design note docs/design-notes/DRAFTER-COVERAGE.md section 2).
 */
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { DocumentTemplateRevision } from '../../canonical-model/src/document-template-schema.js';
import { unprintableInPdf } from '../../canonical-model/src/documents.js';
import {
  isLinkedPlace,
  isOwnPlace,
  placeToken,
  type PaperVia,
} from '../../canonical-model/src/linked-names.js';
import {
  isLabel,
  LABEL_SIZE_IDS,
} from '../../canonical-model/src/label-paper.js';
import {
  AMOUNT_WORDS,
  AMOUNT_WORDS_LANGUAGES,
  isWordable,
  wordsToken,
  type AmountWordsLanguage,
} from '../../canonical-model/src/amount-words.js';
import { slug } from './apply/shared.js';
import type {
  DocumentTemplateChoice,
  DocumentTemplateLinkedChoice,
  DocumentTemplateTable,
  DocumentTemplateTarget,
} from './targets.js';

/** The date format a new template starts with, in the form and the drafter. */
export const DEFAULT_TEMPLATE_DATE_STYLE = 'medium' as const;

/** PAPER-NAMES-1: a list's own fields, then those of the records it names. */
interface Shows {
  readonly fields: readonly DocumentTemplateChoice[];
  readonly names?: readonly DocumentTemplateLinkedChoice[];
}
type Choice = DocumentTemplateChoice | DocumentTemplateLinkedChoice;
const allOf = (source: Shows | undefined): readonly Choice[] => [
  ...(source?.fields ?? []),
  ...(source?.names ?? []),
];
/** PAY-FILE-1: an amount of the header, printed in words. */
type WordsChoice = Choice & {
  readonly words: AmountWordsLanguage;
  /** What stands before it on the paper; `label` is what the form offers. */
  readonly printed: string;
};
export const wordsChoices = (
  source: Shows | undefined,
): readonly WordsChoice[] =>
  allOf(source).flatMap((choice) =>
    isWordable(choice.kind)
      ? AMOUNT_WORDS_LANGUAGES.map((words) => ({
          ...choice,
          fieldId: `${choice.fieldId}${wordsToken(words)}`,
          label: `${choice.label}, in words (${AMOUNT_WORDS[words].label})`,
          words,
          printed: `${choice.label.slice(0, 71)} in words`,
        }))
      : [],
  );
const headerOf = (source: Shows | undefined): readonly Choice[] => [
  ...allOf(source),
  ...wordsChoices(source),
];
/** A place of the header as it is chosen: with the language of its words. */
export const printedToken = (place: {
  readonly fieldId: string;
  readonly via?: PaperVia | undefined;
  readonly words?: AmountWordsLanguage | undefined;
}): string => `${placeToken(place)}${wordsToken(place.words)}`;
/** What the layout holds of a choice: its field, and through which links. */
const placeOf = (choice: Choice): Printed => {
  const said = 'words' in choice ? (choice as WordsChoice) : undefined;
  const words = said?.words;
  return {
    ...('place' in choice
      ? {
          fieldId: choice.place.fieldId,
          via: choice.place.via.map((link) => ({ ...link })),
        }
      : {
          fieldId: words
            ? choice.fieldId.slice(0, -wordsToken(words).length)
            : choice.fieldId,
        }),
    label: said?.printed ?? choice.label.slice(0, 80),
    ...(words && { words }),
  };
};
interface Printed {
  readonly fieldId: string;
  readonly label: string;
  readonly via?: PaperVia | undefined;
  readonly words?: AmountWordsLanguage | undefined;
}

export const unsupportedTemplateLayout =
  'This template layout cannot be edited in this form.';

/** Fields and figures the form prints under the tables, at most. */
export const UNDER_TABLES = 6;
/** Stages the form leaves out of one table, at most. */
export const LEFT_OUT_STAGES = 6;
/** The word before a sum when nobody chose another. */
export const DEFAULT_SUM_LABEL = 'Total';
/** YEAR-SLIPS-1: over the further columns of a report on its paper. */
export const ROW_LABEL = 'In detail';

/** The order a table of records starts with: its line number, or its first
 * printed column; a paper never prints them in no order at all. */
const startingOrder = (
  fields: readonly DocumentTemplateChoice[],
  columns: readonly { readonly fieldId: string }[],
) => ({
  fieldId:
    fields.find(
      ({ fieldId, kind }) =>
        kind === 'integerFieldType' && fieldId.endsWith('_line_number'),
    )?.fieldId ?? columns[0]!.fieldId,
  direction: 'ascending' as const,
});

export function canReviseTemplateInForm(
  revision: DocumentTemplateRevision,
  target: DocumentTemplateTarget,
): boolean {
  if (revision.layout[0]?.kind !== 'heading') return false;
  // Fields that stand under a table or a worked-out figure are a group of
  // their own, printed last (PAPERS-LINKED-1).
  const order = {
    heading: 0,
    text: 1,
    code: 2,
    company: 3,
    field: 4,
    table: 5,
    row: 5,
    linkedTable: 6,
    worked: 7,
  } as const;
  const rankOf = (index: number) =>
    revision.layout[index]!.kind === 'field' &&
    revision.layout
      .slice(0, index)
      .some(({ kind }) => order[kind] >= order.table)
      ? order.worked
      : order[revision.layout[index]!.kind];
  if (
    revision.layout.filter((_, index) => rankOf(index) === order.worked)
      .length > UNDER_TABLES
  )
    return false;
  const header = target.queries.find(
    ({ queryId }) => queryId === revision.headerQueryId,
  );
  const hasField = (
    fields: readonly DocumentTemplateChoice[] | undefined,
    fieldId: string,
  ) => fields?.some((field) => field.fieldId === fieldId) === true;
  // A place is offered again only through the very lists it was drafted with.
  const hasPlace = (
    source: Shows | undefined,
    place: { readonly fieldId: string; readonly via?: PaperVia | undefined },
  ) =>
    isLinkedPlace(place)
      ? source?.names?.some(
          ({ fieldId, place: { via } }) =>
            fieldId === placeToken(place) &&
            via.every(
              ({ queryId }, hop) => queryId === place.via[hop]!.queryId,
            ),
        ) === true
      : hasField(source?.fields, place.fieldId);
  if (
    !header ||
    (revision.identityFieldId !== null &&
      !hasField(header.fields, revision.identityFieldId)) ||
    (revision.currencyFieldId &&
      !hasField(header?.fields, revision.currencyFieldId))
  )
    return false;
  return revision.layout.every((block, index) => {
    if (
      index > 0 &&
      (rankOf(index) < rankOf(index - 1) ||
        (block.kind !== 'field' &&
          block.kind !== 'worked' &&
          block.kind !== 'code' &&
          block.kind !== 'company' &&
          block.kind === revision.layout[index - 1]!.kind))
    )
      return false;
    if (block.kind === 'code') return target.codes === true;
    if (block.kind === 'company')
      return hasField(target.company, block.fieldId);
    if (block.kind === 'field')
      return block.words
        ? wordsChoices(header).some(
            ({ fieldId }) => fieldId === printedToken(block),
          )
        : hasPlace(header, block);
    if (block.kind === 'worked') return hasField(header.worked, block.fieldId);
    if (block.kind === 'linkedTable') {
      const linked = target.linked?.find(
        ({ queryId, relationId }) =>
          queryId === block.queryId && relationId === block.relationId,
      );
      const shown = (
        rows: NonNullable<typeof block.lines>,
        table: DocumentTemplateTable | undefined,
      ) =>
        rows.columns.every((column) => hasPlace(table, column)) &&
        rows.order !== undefined &&
        hasField(table?.fields, rows.order.fieldId) &&
        (rows.leaveOut ?? []).length <= LEFT_OUT_STAGES &&
        (rows.leaveOut ?? []).every((id) =>
          table?.stages?.some(({ stateId }) => stateId === id),
        );
      const { lines } = block;
      return (
        shown(block, linked) &&
        (!lines ||
          shown(
            lines,
            linked?.lines.find(
              ({ queryId, relationId }) =>
                queryId === lines.queryId && relationId === lines.relationId,
            ),
          ))
      );
    }
    if (block.kind !== 'table') return true;
    const table = target.tables.find(
      ({ queryId, relationId }) =>
        queryId === block.queryId && relationId === block.parentRelationId,
    );
    return (
      block.columns.every((column) => hasPlace(table, column)) &&
      (!block.order || hasPlace(table, block.order)) &&
      (!block.currencyFieldId || hasField(table?.fields, block.currencyFieldId))
    );
  });
}

export function templatePatchFromForm(
  form: Readonly<Record<string, string>>,
  target: DocumentTemplateTarget | undefined,
) {
  if (!target) throw new Error('Choose a record type.');
  const previous = target.templates.find(
    ({ revisionId }) => revisionId === form.previousRevisionId,
  );
  if (form.previousRevisionId && !previous)
    throw new Error('The template revision has changed.');
  if (previous && !canReviseTemplateInForm(previous, target))
    throw new Error(unsupportedTemplateLayout);
  const label = (form.label ?? '').trim();
  const [headerQueryId, numberField] = (form.identity ?? '').split('/');
  // `query/` with nothing after it says it has no number.
  const kind = previous?.documentKind ?? form.documentKind;

  const identityFieldId =
    kind === 'label' ||
    kind === 'reportRow' ||
    (numberField === '' && kind === 'contract')
      ? null
      : numberField!;
  const header = target.queries.find(
    ({ queryId }) => queryId === headerQueryId,
  );
  // The issued number is one of the header's listed text or whole-number
  // fields, the only ones the form offers (DRAFTER-COVERAGE slice 1).
  if (
    !header ||
    (identityFieldId !== null &&
      !header.fields.some(
        ({ fieldId, kind }) =>
          fieldId === identityFieldId &&
          (kind === 'textFieldType' || kind === 'integerFieldType'),
      ))
  )
    throw new Error('Choose the source of the issued number.');
  const selected = (prefix: string) =>
    Array.from({ length: 24 }, (_, i) => form[prefix + i]).filter(
      Boolean,
    ) as string[];
  const findField = (
    choices: readonly Choice[],
    fieldId: string | undefined,
  ): Printed => {
    const field = choices.find((entry) => entry.fieldId === fieldId);
    if (!field) throw new Error('Choose a field from the selected source.');
    return placeOf(field);
  };
  const fromHeader = (entry: string, own = false) => {
    const [queryId, fieldId] = entry.split('/');
    if (queryId !== headerQueryId)
      throw new Error(
        'The issued number, header fields and currency must use the same record query.',
      );
    return findField(own ? header.fields : headerOf(header), fieldId);
  };
  const previousFields = previous?.layout.filter(
    (block) => block.kind === 'field',
  );
  // A renamed label follows its field, not its position: the nth time a field
  // is shown it takes the label the nth showing of that field had.
  const labelled = (prior: readonly Printed[] | undefined) => {
    const seen = new Map<string, number>();
    return (field: Printed) => {
      const place = printedToken(field);
      const nth = seen.get(place) ?? 0;
      seen.set(place, nth + 1);
      const same = (prior ?? []).filter((one) => printedToken(one) === place);
      return same[nth]?.label ?? field.label;
    };
  };
  const headerLabel = labelled(previousFields);
  /** PAPERS-GAPS-1: each slot with its own answer for an empty field. */
  const slots = (prefix: string) =>
    Array.from({ length: 24 }, (_, index) => index).flatMap((index) =>
      form[prefix + String(index)]
        ? [{ entry: form[prefix + String(index)]!, index }]
        : [],
    );
  const whenEmpty = (answer: string | undefined) => {
    if (!answer) return {};
    if (answer !== 'leaveOut' && answer !== 'stop')
      throw new Error('Choose what an empty field does.');
    return { empty: answer } as const;
  };
  const companyLabel = labelled(
    previous?.layout.filter((block) => block.kind === 'company'),
  );
  const layout: DocumentTemplateRevision['layout'] = [
    { kind: 'heading', text: form.heading ?? '' },
    ...(form.body?.trim() ? [{ kind: 'text' as const, text: form.body }] : []),
    // SCAN-1: the code of the record, above its fields.
    ...(['qr', 'link', 'bars'] as const).flatMap((draw) => {
      if (form[`code_${draw}`] !== 'on') return [];
      if (!target.codes)
        throw new Error(
          'These records have no codes to scan. Turn those on first, then print them.',
        );
      return [{ kind: 'code' as const, draw }];
    }),
    // YEAR-SLIPS-1: fields of the company, on a layout for a row of a report.
    ...selected('company_').map((fieldId) => {
      const field = findField(target.company ?? [], fieldId);
      return {
        kind: 'company' as const,
        fieldId: field.fieldId,
        label: companyLabel(field),
      };
    }),
    ...slots('field_').map(({ entry, index }) => {
      const field = fromHeader(entry);
      return {
        kind: 'field' as const,
        ...inLayout(field),
        label: headerLabel(field),
        ...whenEmpty(form[`empty_${String(index)}`]),
      };
    }),
  ];
  const columns = selected('column_');
  if (columns.length) {
    const [queryId, relationId] = columns[0]!.split('/');
    const table = target.tables.find(
      (entry) => entry.queryId === queryId && entry.relationId === relationId,
    );
    if (!table) throw new Error('Choose a line table.');
    const fromTable = (entry: string, own = false) => {
      const [query, relation, fieldId] = entry.split('/');
      if (query !== table.queryId || relation !== table.relationId)
        throw new Error('Choose columns from one line table.');
      return findField(own ? table.fields : allOf(table), fieldId);
    };
    const previousTable = previous?.layout.find(
      (block) =>
        block.kind === 'table' &&
        block.queryId === table.queryId &&
        block.parentRelationId === table.relationId,
    );
    const columnLabel = labelled(
      previousTable?.kind === 'table' ? previousTable.columns : undefined,
    );
    const shown = slots('column_').map(({ entry, index }) => {
      const field = fromTable(entry);
      return {
        ...inLayout(field),
        label: columnLabel(field),
        ...(form[`needed_${String(index)}`] === 'on' && {
          empty: 'stop' as const,
        }),
      };
    });
    const sortedBy = form.lineOrder ? fromTable(form.lineOrder) : null;
    ownFirst(shown, table.label);
    layout.push({
      kind: 'table',
      queryId: table.queryId,
      parentRelationId: table.relationId,
      label: form.tableLabel ?? '',
      columns: shown,
      currencyFieldId: form.lineCurrency
        ? fromTable(form.lineCurrency, true).fieldId
        : null,
      ...(sortedBy && {
        order: {
          ...inLayout(sortedBy),
          direction:
            form.lineOrderDirection === 'descending'
              ? ('descending' as const)
              : ('ascending' as const),
        },
      }),
    });
  } else if (form.lineOrder)
    throw new Error('Choose the columns of the lines before their order.');
  if (kind === 'reportRow')
    layout.push({ kind: 'row', label: form.rowLabel?.trim() || ROW_LABEL });
  layout.push(...linkedTableFromForm(form, target, previous, labelled));
  const workedLabel = labelled(
    previous?.layout.filter((block) => block.kind === 'worked'),
  );
  for (const { entry, index } of slots('under_')) {
    const [queryId, fieldId] = entry.split('/');
    const figure =
      queryId === headerQueryId &&
      header.worked?.find((one) => one.fieldId === fieldId);
    const field = figure
      ? { fieldId: figure.fieldId, label: figure.label }
      : fromHeader(entry);
    layout.push(
      figure
        ? { kind: 'worked', ...figureOf(field), label: workedLabel(field) }
        : {
            kind: 'field',
            ...inLayout(field),
            label: headerLabel(field),
            ...whenEmpty(form[`underEmpty_${String(index)}`]),
          },
    );
  }
  // Refused here, not when somebody presses Generate PDF on a live record.
  for (const name of layout.flatMap((block) =>
    block.kind === 'field' ||
    block.kind === 'worked' ||
    block.kind === 'row' ||
    block.kind === 'company'
      ? [block.label]
      : block.kind === 'table' || block.kind === 'linkedTable'
        ? [
            block.label,
            ...block.columns.map((column) => column.label),
            ...(block.kind === 'linkedTable'
              ? [
                  ...(block.sum ? [block.sum.label] : []),
                  ...(block.lines?.columns ?? []).map((column) => column.label),
                ]
              : []),
          ]
        : [],
  )) {
    const character = unprintableInPdf(name);
    if (character !== null)
      throw new Error(
        `The printed document cannot show the character “${character}” in “${name}”. Rename it, or leave it out.`,
      );
  }
  const namespace = target.entityId.split(':')[0]!;
  return {
    kind: 'addDocumentTemplateRevision',
    ...(form.retireCustomerLinks
      ? { retireCustomerLinks: form.retireCustomerLinks.split(' ') }
      : {}),
    schemaVersion: 'northstar.document-template-revision/v1',
    templateId:
      previous?.templateId ?? `${namespace}:template.custom_${slug(label)}`,
    revisionId: `${namespace}:revision.custom_${randomUUID()}`,
    previousRevisionId: previous?.revisionId ?? null,
    entityId: target.entityId,
    label,
    documentKind: previous?.documentKind ?? form.documentKind,
    // A customer statement keeps the frozen source it reads (its account and
    // certified companies); the compiler refuses the kind without it.
    ...(previous?.statementSource
      ? { statementSource: previous.statementSource }
      : {}),
    headerQueryId,
    identityFieldId,
    currencyFieldId: form.currencyField
      ? fromHeader(form.currencyField, true).fieldId
      : null,
    format: {
      locale: form.locale,
      timeZone: form.timeZone,
      currency: form.currency,
      dateStyle: form.dateStyle,
      numberGrouping: form.numberGrouping === 'on',
      pageSize: form.pageSize,
    },
    layout,
    pageNumbers: form.pageNumbers === 'on',
  };
}

type Layout = DocumentTemplateRevision['layout'];
type Labelled = (
  prior: readonly Printed[] | undefined,
) => (field: Printed) => string;
const figureOf = ({ fieldId, label }: Printed) => ({ fieldId, label });
const inLayout = ({ via, ...field }: Printed) => ({
  ...field,
  ...(via && { via: [...via] }),
});

/** The columns of the table itself: a sum, an order and a count need one. */
function ownFirst<T extends Printed>(
  columns: readonly T[],
  table: string,
): readonly T[] {
  const own = columns.filter(isOwnPlace);
  if (!own.length)
    throw new Error(
      `“${table}”: show at least one column of its own beside those of linked records.`,
    );
  return own;
}

/** PAPERS-LINKED-1: the form's table of linked records, or nothing. */
function linkedTableFromForm(
  form: Readonly<Record<string, string>>,
  target: DocumentTemplateTarget,
  previous: DocumentTemplateRevision | undefined,
  labelled: Labelled,
): Layout {
  const chosen = (prefix: string) =>
    Array.from({ length: 6 }, (_, index) => form[prefix + String(index)])
      .filter((entry): entry is string => Boolean(entry))
      .map((entry) => entry.split('/'));
  const columns = chosen('linked_');
  const lineColumns = chosen('linkedLine_');
  if (!columns.length) {
    if (
      lineColumns.length ||
      form.linkedSum ||
      form.linkedOrder ||
      chosen('linkedLeave_').length
    )
      throw new Error(
        'Choose the columns of the linked records first; an order, a sum, stages left out and the lines under them belong to that table.',
      );
    return [];
  }
  const [queryId, relationId] = columns[0]!;
  const table = target.linked?.find(
    (entry) => entry.queryId === queryId && entry.relationId === relationId,
  );
  if (!table) throw new Error('Choose records that link to this record.');
  const pick = (
    fields: readonly Choice[],
    entry: readonly string[],
    scope: readonly string[],
  ): Printed => {
    const field = fields.find(({ fieldId }) => fieldId === entry.at(-1));
    if (
      !field ||
      entry.length !== scope.length + 1 ||
      scope.some((part, index) => entry[index] !== part)
    )
      throw new Error(
        'Choose the columns, the order and the sum of one table from one list of linked records.',
      );
    return placeOf(field);
  };
  const rows = (
    from: DocumentTemplateTable,
    entries: readonly (readonly string[])[],
    leave: readonly (readonly string[])[],
    scope: readonly string[],
    order: string | undefined,
    direction: string | undefined,
    prior: readonly Printed[] | undefined,
  ) => {
    const name = labelled(prior);
    const shown = entries.map((entry) => {
      const field = pick(allOf(from), entry, scope);
      return { ...inLayout(field), label: name(field) };
    });
    const own = ownFirst(shown, from.label);
    if (new Set(shown.map(placeToken)).size !== shown.length)
      throw new Error('Show each column of a table once.');
    const leaveOut = [
      ...new Set(
        leave.map((entry) => {
          const stage = from.stages?.find(
            ({ stateId }) => stateId === entry.at(-1),
          );
          if (
            !stage ||
            entry.length !== scope.length + 1 ||
            scope.some((part, index) => entry[index] !== part)
          )
            throw new Error(
              'Choose the stages to leave out from the stages of the records in that table.',
            );
          return stage.stateId;
        }),
      ),
    ];
    return {
      queryId: from.queryId,
      relationId: from.relationId,
      ...(leaveOut.length && { leaveOut }),
      columns: shown,
      order: order
        ? {
            fieldId: pick(from.fields, order.split('/'), scope).fieldId,
            direction:
              direction === 'descending'
                ? ('descending' as const)
                : ('ascending' as const),
          }
        : startingOrder(from.fields, own),
    };
  };
  const before = previous?.layout.find(
    (block) =>
      block.kind === 'linkedTable' &&
      block.queryId === table.queryId &&
      block.relationId === table.relationId,
  );
  const prior = before?.kind === 'linkedTable' ? before : undefined;
  const scope = [table.queryId, table.relationId];
  const own = rows(
    table,
    columns,
    chosen('linkedLeave_'),
    scope,
    form.linkedOrder,
    form.linkedOrderDirection,
    prior?.columns,
  );
  const sum = form.linkedSum
    ? pick(table.fields, form.linkedSum.split('/'), scope)
    : null;
  if (
    sum &&
    !own.columns.some((one) => isOwnPlace(one) && one.fieldId === sum.fieldId)
  )
    throw new Error('Show the column that is added up.');
  const [, , lineQuery, lineRelation] = lineColumns[0] ?? [];
  const under = table.lines.find(
    (entry) => entry.queryId === lineQuery && entry.relationId === lineRelation,
  );
  if (lineColumns.length && !under)
    throw new Error('Choose lines that stand under the linked records.');
  if (!lineColumns.length && form.linkedLineOrder)
    throw new Error('Choose the columns of the lines before their order.');
  return [
    {
      kind: 'linkedTable',
      label: form.linkedLabel?.trim() || table.label.slice(0, 80),
      ...own,
      ...(sum && {
        sum: {
          fieldId: sum.fieldId,
          label: form.linkedSumLabel?.trim() || DEFAULT_SUM_LABEL,
        },
      }),
      ...(under && {
        lines: rows(
          under,
          lineColumns,
          chosen('linkedLineLeave_'),
          [...scope, under.queryId, under.relationId],
          form.linkedLineOrder,
          form.linkedLineOrderDirection,
          prior?.lines?.columns,
        ),
      }),
    },
  ];
}

// ------------------------------------------------------------- the drafter

const id = z.string().min(1).max(180);
/** PAPER-NAMES-1: or a listed link, or two, and a field, with > between. */
const place = z.string().min(1).max(560);
const ids = z.array(place).max(24);

const linkedRowsEdit = {
  columns: z.array(place).min(1).max(6),
  order: z
    .strictObject({
      field: id,
      direction: z.enum(['ascending', 'descending']),
    })
    .optional(),
  leaveOutStages: z
    .array(z.string().min(1).max(80))
    .max(LEFT_OUT_STAGES)
    .optional()
    .describe(
      'Listed stages whose records are not printed, only when the person names them; without it every record is printed with its stage beside it',
    ),
};

/**
 * A structured edit of one listed template, or a new template (no
 * `template`). On a revision every omitted key keeps the current value.
 */
export const TemplateEditSchema = z.strictObject({
  template: id
    .optional()
    .describe('A listed active template ID to revise; omit to create one'),
  label: z.string().trim().min(1).max(80).optional(),
  documentKind: z
    .enum([
      'quote',
      'purchaseOrder',
      'invoice',
      'workOrder',
      'contract',
      'customerStatement',
      'label',
      'reportRow',
    ])
    .optional()
    .describe(
      'Required when creating; a revision keeps its kind. label: a sticker of its own small size, with a heading, a text, a few fields and the code to scan. reportRow: for each row of a report whose papers.layout names it, without a table or an identityField (list a number among its fields); the figures come from the report',
    ),
  query: id
    .optional()
    .describe(
      'The header query ID (shown beside the header fields); needed only when more than one lists the fields',
    ),
  identityField: id
    .nullable()
    .optional()
    .describe(
      'The issued number: a listed text or whole-number header field; null for a contract without a number',
    ),
  heading: z.string().trim().min(1).max(80).optional(),
  text: z
    .string()
    .max(500)
    .optional()
    .describe('Plain text under the heading; empty removes it'),
  codes: z
    .array(z.enum(['qr', 'bars', 'link']))
    .max(2)
    .optional()
    .describe(
      'Print the code of the record as a QR code, as bars, or both; only where codes to scan are on. On a label, link in place of qr is a QR code with an address, which a phone opens for a signed-in person. An empty list takes it off',
    ),
  fields: ids
    .optional()
    .describe('Every header field shown, in order (replaces the list)'),
  addFields: ids
    .optional()
    .describe('Header fields to show after the current ones'),
  removeFields: ids.optional().describe('Header fields to stop showing'),
  whenEmpty: z
    .array(
      z.strictObject({
        field: place,
        do: z.enum(['blank', 'leaveOut', 'stop']),
      }),
    )
    .max(24)
    .optional()
    .describe(
      'For shown header fields, only when the person says so: blank (the default) prints nothing after the name, leaveOut drops the line, stop makes no paper and names the field',
    ),
  table: z
    .strictObject({
      relation: id.describe('A listed line table relation ID'),
      query: id
        .optional()
        .describe(
          'The line table query ID; needed only when more than one lists the columns',
        ),
      label: z.string().trim().min(1).max(80).optional(),
      columns: z.array(place).min(1).max(6),
      currencyField: id
        .nullable()
        .optional()
        .describe('The line currency; omit keeps it, null clears it'),
      needed: z
        .array(place)
        .max(6)
        .optional()
        .describe('Columns without which no paper is made (replaces the list)'),
      sortBy: z
        .strictObject({
          field: place,
          direction: z.enum(['ascending', 'descending']),
        })
        .nullable()
        .optional()
        .describe(
          'Sort the lines by a field of the line or of a linked record; null prints them in their own order',
        ),
    })
    .nullable()
    .optional()
    .describe('The line table; null removes it'),
  linked: z
    .strictObject({
      relation: id.describe('A listed relation of records that link here'),
      query: id.optional(),
      label: z.string().trim().min(1).max(80).optional(),
      ...linkedRowsEdit,
      sum: id
        .nullable()
        .optional()
        .describe('A shown number column to add up in a last row'),
      sumLabel: z.string().trim().min(1).max(80).optional(),
      lines: z
        .strictObject({
          relation: id.describe('A listed relation under those records'),
          query: id.optional(),
          ...linkedRowsEdit,
        })
        .nullable()
        .optional()
        .describe('Rows printed under each linked record'),
    })
    .nullable()
    .optional()
    .describe('A table of the records that link here; null removes it'),
  under: z
    .array(place)
    .max(UNDER_TABLES)
    .optional()
    .describe(
      'Printed under the tables, in order: listed header fields and worked-out figures (replaces the list)',
    ),
  companyFields: ids
    .optional()
    .describe(
      'reportRow only: listed fields of the company itself, in order (replaces the list)',
    ),
  rowLabel: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .optional()
    .describe('reportRow only: the name over the further columns'),
  currencyField: id.nullable().optional(),
  format: z
    .strictObject({
      locale: z.enum(['en-CA', 'en-US', 'fr-CA']).optional(),
      timeZone: z.string().min(1).max(64).optional(),
      currency: z.enum(['CAD', 'USD', 'EUR', 'GBP']).optional(),
      dateStyle: z.enum(['short', 'medium', 'long']).optional(),
      numberGrouping: z.boolean().optional(),
      pageSize: z.enum(['A4', 'LETTER', ...LABEL_SIZE_IDS]).optional(),
    })
    .optional(),
  pageNumbers: z.boolean().optional(),
});
export type TemplateEdit = z.infer<typeof TemplateEditSchema>;

export const DocumentTemplateDraftSchema = z.strictObject({
  kind: z.literal('addDocumentTemplateRevision'),
  entity: id.describe('A record type listed under document template targets'),
  templateEdit: TemplateEditSchema,
});

export const DocumentTemplateRetireDraftSchema = z.strictObject({
  kind: z.literal('retireDocumentTemplate'),
  templateId: id.describe('A listed active template ID'),
});

const FORMAT_DEFAULTS = {
  locale: 'en-CA',
  timeZone: 'UTC',
  currency: 'CAD',
  dateStyle: DEFAULT_TEMPLATE_DATE_STYLE,
  numberGrouping: true,
  pageSize: 'LETTER',
} as const;

function refuseLinked(
  target: DocumentTemplateTarget,
  revision: DocumentTemplateRevision,
): void {
  const links = (target.linkedPublications ?? []).filter(
    (link) => link.revisionId === revision.revisionId,
  );
  if (links.length)
    throw new Error(
      `Customer links publish “${revision.label}” (${links.map((l) => l.label).join(', ')}); change it in Customize → Documents, where retiring those links is your choice.`,
    );
}

/**
 * The drafted template edit as the member the screen form would produce:
 * the edit is written as the form's fields and handed to
 * `templatePatchFromForm`, so the drafter is refused exactly what the form is.
 */
export function draftDocumentTemplate(
  targets: readonly DocumentTemplateTarget[],
  input: unknown,
): ReturnType<typeof templatePatchFromForm> {
  const { entity, templateEdit: edit } =
    DocumentTemplateDraftSchema.parse(input);
  const target = targets.find(({ entityId }) => entityId === entity);
  if (!target)
    throw new Error(
      'Choose a record type listed under document template targets.',
    );
  const previous = edit.template
    ? target.templates.find(({ templateId }) => templateId === edit.template)
    : undefined;
  if (edit.template && !previous)
    throw new Error('Choose an active template listed for this record type.');
  if (previous) {
    refuseLinked(target, previous);
    if (edit.documentKind && edit.documentKind !== previous.documentKind)
      throw new Error("A template's document kind cannot change.");
  } else if (
    !edit.label ||
    !edit.documentKind ||
    (edit.identityField === undefined &&
      edit.documentKind !== 'label' &&
      edit.documentKind !== 'reportRow')
  )
    throw new Error(
      'A new template needs a label, a document kind and the issued number field.',
    );
  else if (edit.documentKind === 'customerStatement')
    throw new Error(
      'A customer statement template reads a certified account and companies, so revise a listed one instead of creating one.',
    );

  if (
    edit.identityField &&
    (previous?.documentKind ?? edit.documentKind) === 'reportRow'
  )
    throw new Error(
      'A layout for the rows of a report has no number at the top: list the number among its fields.',
    );

  // Choose the one listed query/table that covers what was asked; a plain
  // sentence when none or more than one does (a query key names the one).
  const pick = <T extends { queryId: string }>(
    candidates: readonly T[],
    named: string | undefined,
    covers: (candidate: T) => boolean,
    what: string,
    none: string,
  ): T => {
    const pool =
      named === undefined
        ? candidates
        : candidates.filter(({ queryId }) => queryId === named);
    if (!pool.length) throw new Error(none);
    const covering = pool.filter(covers);
    if (covering.length === 1) return covering[0]!;
    if (covering.length > 1)
      throw new Error(
        `More than one ${what} lists all of those fields (${covering.map(({ queryId }) => queryId).join(', ')}); name the one to use with "query".`,
      );
    if (pool.length === 1) return pool[0]!;
    throw new Error(
      `No single ${what} lists all of those fields; ask for fields from one of ${pool.map(({ queryId }) => queryId).join(', ')}.`,
    );
  };
  const lists = (
    fields: readonly { fieldId: string }[],
    wanted: readonly string[],
  ) => wanted.every((w) => fields.some(({ fieldId }) => fieldId === w));

  let headerQueryId: string;
  if (previous) {
    headerQueryId = previous.headerQueryId;
    if (edit.query !== undefined && edit.query !== headerQueryId)
      throw new Error("A template's header query cannot change.");
  } else {
    const number = edit.identityField ? [edit.identityField] : [];
    const wanted = [
      ...number,
      ...(edit.fields ?? []),
      ...(edit.addFields ?? []),
    ];
    const withIdentity = target.queries.filter(({ fields }) =>
      lists(fields, number),
    );
    headerQueryId = pick(
      withIdentity,
      edit.query,
      (query) => lists(headerOf(query), wanted),
      'header query',
      'Choose the issued number from the listed header fields.',
    ).queryId;
  }
  const headerListed =
    target.queries.find(({ queryId }) => queryId === headerQueryId)?.fields ??
    [];
  const headerPlaces = headerOf(
    target.queries.find(({ queryId }) => queryId === headerQueryId),
  );
  // Only exactly listed ids are composed into 'query/field' entries.
  const listedHeader = (fieldId: string) => {
    if (!headerPlaces.some((field) => field.fieldId === fieldId))
      throw new Error('Choose a field from the selected source.');
    return fieldId;
  };
  if (
    edit.identityField &&
    !headerListed.some(({ fieldId }) => fieldId === edit.identityField)
  )
    throw new Error('Choose the source of the issued number.');
  const at = (fieldId: string) => `${headerQueryId}/${listedHeader(fieldId)}`;

  const block = <K extends DocumentTemplateRevision['layout'][number]['kind']>(
    kind: K,
  ) =>
    previous?.layout.find(
      (
        b,
      ): b is Extract<
        DocumentTemplateRevision['layout'][number],
        { kind: K }
      > => b.kind === kind,
    );
  // Fields after the tables are the ones printed under them.
  const under = (previous?.layout ?? []).findIndex(
    ({ kind }) =>
      kind === 'table' ||
      kind === 'row' ||
      kind === 'linkedTable' ||
      kind === 'worked',
  );
  const above = under < 0 ? previous?.layout : previous?.layout.slice(0, under);
  let headerFields =
    edit.fields ??
    (above ?? []).flatMap((b) => (b.kind === 'field' ? [printedToken(b)] : []));
  if (edit.fields && new Set(edit.fields).size !== edit.fields.length)
    throw new Error('Show each header field once.');
  if (edit.removeFields) {
    const shown = new Set(headerFields);
    const missing = edit.removeFields.find((fieldId) => !shown.has(fieldId));
    if (missing !== undefined)
      throw new Error(
        `The template does not show ${JSON.stringify(missing)}, so it cannot be removed.`,
      );
    const removed = new Set(edit.removeFields);
    headerFields = headerFields.filter((fieldId) => !removed.has(fieldId));
  }
  for (const fieldId of edit.addFields ?? [])
    if (!headerFields.includes(fieldId)) headerFields.push(fieldId);
  if (headerFields.length > 24)
    throw new Error('A template shows at most 24 header fields.');

  const label =
    previous === undefined ? edit.documentKind === 'label' : isLabel(previous);
  const number =
    edit.identityField === undefined
      ? (previous?.identityFieldId ?? null)
      : edit.identityField;
  const form: Record<string, string> = {
    label: edit.label ?? previous!.label,
    documentKind: previous?.documentKind ?? edit.documentKind!,
    previousRevisionId: previous?.revisionId ?? '',
    identity: number === null ? `${headerQueryId}/` : at(number),
    heading: edit.heading ?? block('heading')?.text ?? edit.label!,
    body: edit.text ?? block('text')?.text ?? '',
  };
  for (const draw of edit.codes ??
    (previous?.layout ?? []).flatMap((b) =>
      b.kind === 'code' ? [b.draw] : [],
    ))
    form[`code_${draw}`] = 'on';
  // PAPERS-GAPS-1: what each shown field did when empty, unless said anew.
  const answers = new Map<string, string>(
    (previous?.layout ?? []).flatMap((b) =>
      b.kind === 'field' && b.empty ? [[placeToken(b), b.empty]] : [],
    ),
  );
  for (const { field, do: answer } of edit.whenEmpty ?? [])
    answers.set(field, answer === 'blank' ? '' : answer);
  const answered = new Set<string>();
  const answerOf = (fieldId: string) => {
    answered.add(fieldId);
    return answers.get(fieldId) ?? '';
  };
  headerFields.forEach((fieldId, index) => {
    form[`field_${index}`] = at(fieldId);
    form[`empty_${index}`] = answerOf(fieldId);
  });
  (
    edit.companyFields ??
    (previous?.layout ?? []).flatMap((b) =>
      b.kind === 'company' ? [b.fieldId] : [],
    )
  ).forEach((fieldId, index) => {
    form[`company_${index}`] = fieldId;
  });
  if ((previous?.documentKind ?? edit.documentKind) === 'reportRow')
    form.rowLabel = edit.rowLabel ?? block('row')?.label ?? ROW_LABEL;
  const currency =
    edit.currencyField === undefined
      ? (previous?.currencyFieldId ?? null)
      : edit.currencyField;
  if (currency) form.currencyField = at(currency);

  const priorTable = block('table');
  type Table = NonNullable<typeof priorTable>;
  const neededOf = (columns: Table['columns']) =>
    columns.filter(({ empty }) => empty).map(placeToken);
  const orderOf = ({ order }: Table) =>
    order ? { field: placeToken(order), direction: order.direction } : null;
  const table =
    edit.table === null
      ? null
      : edit.table
        ? (() => {
            const request = edit.table;
            const sameRelation =
              priorTable?.parentRelationId === request.relation;
            const sameRelationTables = target.tables.filter(
              ({ relationId }) => relationId === request.relation,
            );
            const covers = (candidate: (typeof target.tables)[number]) =>
              lists(allOf(candidate), request.columns);
            const kept = sameRelationTables.find(
              ({ queryId }) => queryId === priorTable?.queryId,
            );
            const listed =
              request.query === undefined &&
              sameRelation &&
              kept &&
              covers(kept)
                ? kept
                : pick(
                    sameRelationTables,
                    request.query,
                    covers,
                    'line table',
                    'Choose a line table listed for this record type.',
                  );
            const listedColumn = (fieldId: string) => {
              if (!allOf(listed).some((field) => field.fieldId === fieldId))
                throw new Error('Choose a field from the selected source.');
              return fieldId;
            };
            const sameTable =
              sameRelation && priorTable?.queryId === listed.queryId;
            return {
              queryId: listed.queryId,
              relationId: listed.relationId,
              label:
                request.label ?? (sameTable ? priorTable.label : listed.label),
              columns: request.columns.map(listedColumn),
              currencyFieldId:
                request.currencyField === undefined
                  ? sameTable
                    ? priorTable.currencyFieldId
                    : null
                  : request.currencyField === null
                    ? null
                    : listedColumn(request.currencyField),
              needed:
                request.needed ??
                (sameTable ? neededOf(priorTable.columns) : []),
              sortBy:
                request.sortBy === undefined
                  ? sameTable
                    ? orderOf(priorTable)
                    : null
                  : request.sortBy === null
                    ? null
                    : {
                        field: listedColumn(request.sortBy.field),
                        direction: request.sortBy.direction,
                      },
            };
          })()
        : priorTable
          ? {
              queryId: priorTable.queryId,
              relationId: priorTable.parentRelationId,
              label: priorTable.label,
              columns: priorTable.columns.map(placeToken),
              currencyFieldId: priorTable.currencyFieldId,
              needed: neededOf(priorTable.columns),
              sortBy: orderOf(priorTable),
            }
          : null;
  if (table) {
    const line = (fieldId: string) =>
      `${table.queryId}/${table.relationId}/${fieldId}`;
    form.tableLabel = table.label;
    table.columns.forEach((fieldId, index) => {
      form[`column_${index}`] = line(fieldId);
      if (table.needed.includes(fieldId)) form[`needed_${index}`] = 'on';
    });
    const unshown = table.needed.find((one) => !table.columns.includes(one));
    if (edit.table?.needed && unshown !== undefined)
      throw new Error('Only a shown column can be needed.');
    if (table.sortBy) {
      form.lineOrder = line(table.sortBy.field);
      form.lineOrderDirection = table.sortBy.direction;
    }
    if (table.currencyFieldId) form.lineCurrency = line(table.currencyFieldId);
  }

  linkedEditToForm(form, target, edit, block('linkedTable'));
  const figures =
    target.queries.find(({ queryId }) => queryId === headerQueryId)?.worked ??
    [];
  (
    edit.under ??
    (under < 0 ? [] : previous!.layout.slice(under)).flatMap((b) =>
      b.kind === 'field'
        ? [printedToken(b)]
        : b.kind === 'worked'
          ? [b.fieldId]
          : [],
    )
  ).forEach((fieldId, index) => {
    const figure = figures.some((one) => one.fieldId === fieldId);
    form[`under_${index}`] = figure
      ? `${headerQueryId}/${fieldId}`
      : at(fieldId);
    if (!figure) form[`underEmpty_${index}`] = answerOf(fieldId);
  });
  if (edit.whenEmpty?.some(({ field }) => !answered.has(field)))
    throw new Error(
      'Say what an empty field does only for a header field that is shown.',
    );

  const base = previous?.format ?? FORMAT_DEFAULTS;
  const set = edit.format ?? {};
  form.locale = set.locale ?? base.locale;
  form.timeZone = set.timeZone ?? base.timeZone;
  form.currency = set.currency ?? base.currency;
  form.dateStyle = set.dateStyle ?? base.dateStyle;
  form.pageSize =
    set.pageSize ?? (label && !previous ? LABEL_SIZE_IDS[0] : base.pageSize);
  if (set.numberGrouping ?? base.numberGrouping) form.numberGrouping = 'on';
  if (edit.pageNumbers ?? previous?.pageNumbers ?? !label)
    form.pageNumbers = 'on';
  return templatePatchFromForm(form, target);
}

/** PAPERS-LINKED-1: the drafter's linked table, written as the form's fields. */
function linkedEditToForm(
  form: Record<string, string>,
  target: DocumentTemplateTarget,
  edit: TemplateEdit,
  prior:
    | Extract<
        DocumentTemplateRevision['layout'][number],
        { kind: 'linkedTable' }
      >
    | undefined,
): void {
  const one = <T extends { queryId: string; relationId: string }>(
    tables: readonly T[],
    relation: string,
    query: string | undefined,
  ): T => {
    const found = tables.filter(
      ({ queryId, relationId }) =>
        relationId === relation && (query === undefined || queryId === query),
    );
    if (found.length !== 1)
      throw new Error(
        found.length
          ? `More than one list shows those records (${found.map(({ queryId }) => queryId).join(', ')}); name the one to use with "query".`
          : 'Choose records listed as linking to this record type.',
      );
    return found[0]!;
  };
  const wanted =
    edit.linked === undefined
      ? prior && {
          relation: prior.relationId,
          query: prior.queryId,
          label: prior.label,
          columns: prior.columns.map(placeToken),
          order: prior.order && {
            field: prior.order.fieldId,
            direction: prior.order.direction,
          },
          sum: prior.sum?.fieldId,
          sumLabel: prior.sum?.label,
          leaveOutStages: prior.leaveOut,
          lines: prior.lines && {
            relation: prior.lines.relationId,
            query: prior.lines.queryId,
            columns: prior.lines.columns.map(placeToken),
            leaveOutStages: prior.lines.leaveOut,
            order: prior.lines.order && {
              field: prior.lines.order.fieldId,
              direction: prior.lines.order.direction,
            },
          },
        }
      : edit.linked;
  if (!wanted) return;
  const leave = (
    table: DocumentTemplateTable,
    named: readonly string[] | undefined,
    prefix: string,
    scope: readonly string[],
  ) =>
    (named ?? []).forEach((name, index) => {
      const stage = table.stages?.find(
        ({ stateId, label }) =>
          stateId === name || label.toLowerCase() === name.trim().toLowerCase(),
      );
      if (!stage)
        throw new Error(
          `${table.label} has no stage ${JSON.stringify(name)}. ${table.stages ? `Its stages are: ${table.stages.map(({ label }) => label).join(', ')}.` : 'It has no stages.'}`,
        );
      form[`${prefix}${index}`] = [...scope, stage.stateId].join('/');
    });
  const table = one(target.linked ?? [], wanted.relation, wanted.query);
  const at = [table.queryId, table.relationId];
  form.linkedLabel = wanted.label ?? '';
  leave(table, wanted.leaveOutStages, 'linkedLeave_', at);
  wanted.columns.forEach((fieldId, index) => {
    form[`linked_${index}`] = [...at, fieldId].join('/');
  });
  if (wanted.order) {
    form.linkedOrder = [...at, wanted.order.field].join('/');
    form.linkedOrderDirection = wanted.order.direction;
  }
  if (wanted.sum) form.linkedSum = [...at, wanted.sum].join('/');
  if (wanted.sumLabel) form.linkedSumLabel = wanted.sumLabel;
  const { lines } = wanted;
  if (!lines) return;
  const under = one(table.lines, lines.relation, lines.query);
  const below = [...at, under.queryId, under.relationId];
  leave(under, lines.leaveOutStages, 'linkedLineLeave_', below);
  lines.columns.forEach((fieldId, index) => {
    form[`linkedLine_${index}`] = [...below, fieldId].join('/');
  });
  if (lines.order) {
    form.linkedLineOrder = [...below, lines.order.field].join('/');
    form.linkedLineOrderDirection = lines.order.direction;
  }
}

/** Retire a listed active template (the form's *Draft retirement*). */
export function draftDocumentTemplateRetirement(
  targets: readonly DocumentTemplateTarget[],
  input: unknown,
) {
  const { templateId } = DocumentTemplateRetireDraftSchema.parse(input);
  for (const target of targets) {
    const revision = target.templates.find(
      (candidate) => candidate.templateId === templateId,
    );
    if (!revision) continue;
    refuseLinked(target, revision);
    return {
      kind: 'retireDocumentTemplate' as const,
      schemaVersion: 'northstar.document-template-retire/v1' as const,
      templateId,
      previousRevisionId: revision.revisionId,
    };
  }
  throw new Error('Choose an active template listed for retirement.');
}
