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
import {
  TEMPLATE_TOTAL_FIELD_KINDS,
  type DocumentTemplateRevision,
} from '../../canonical-model/src/document-template-schema.js';
import { slug } from './apply/shared.js';
import type {
  DocumentTemplateChoice,
  DocumentTemplateTarget,
} from './targets.js';

/** The date format a new template starts with, in the form and the drafter. */
export const DEFAULT_TEMPLATE_DATE_STYLE = 'medium' as const;

export const unsupportedTemplateLayout =
  'This template layout cannot be edited in this form.';

/**
 * OWNER-PRINT-1: the form's two free texts. The opening text follows the
 * heading; a text after the fields or the table is the closing text.
 */
export function templateTexts(revision: DocumentTemplateRevision | undefined) {
  const { layout = [] } = revision ?? {};
  const text = (at: number) => {
    const block = layout[at];
    return block?.kind === 'text' ? block.text : undefined;
  };
  const opening = text(1);
  const closing =
    layout.length > (opening === undefined ? 1 : 2)
      ? text(layout.length - 1)
      : undefined;
  return { opening, closing };
}

export function canReviseTemplateInForm(
  revision: DocumentTemplateRevision,
  target: DocumentTemplateTarget,
): boolean {
  if (revision.layout[0]?.kind !== 'heading') return false;
  const order = { heading: 0, text: 1, field: 2, table: 3 } as const;
  const rank = (index: number) => {
    const { kind } = revision.layout[index]!;
    // The last text, after a field, the table or the opening text, closes.
    return kind === 'text' && index > 1 && index === revision.layout.length - 1
      ? 4
      : order[kind];
  };
  const header = target.queries.find(
    ({ queryId }) => queryId === revision.headerQueryId,
  );
  const hasField = (
    fields: readonly DocumentTemplateChoice[] | undefined,
    fieldId: string,
  ) => fields?.some((field) => field.fieldId === fieldId) === true;
  if (
    !hasField(header?.fields, revision.identityFieldId) ||
    (revision.currencyFieldId &&
      !hasField(header?.fields, revision.currencyFieldId))
  )
    return false;
  return revision.layout.every((block, index) => {
    if (
      index > 0 &&
      (rank(index) < rank(index - 1) ||
        (block.kind !== 'field' && rank(index) === rank(index - 1)))
    )
      return false;
    if (block.kind === 'field') return hasField(header?.fields, block.fieldId);
    if (block.kind !== 'table') return true;
    const table = target.tables.find(
      ({ queryId, relationId }) =>
        queryId === block.queryId && relationId === block.parentRelationId,
    );
    return (
      block.columns.every(({ fieldId }) => hasField(table?.fields, fieldId)) &&
      (!block.currencyFieldId || hasField(table?.fields, block.currencyFieldId))
    );
  });
}

export function templatePatchFromForm(
  form: Readonly<Record<string, string>>,
  target: DocumentTemplateTarget | undefined,
  /** The signed-in form names the same revision on every step of one design. */
  revisionKey: string = randomUUID(),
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
  const [headerQueryId, identityFieldId] = (form.identity ?? '').split('/');
  const header = target.queries.find(
    ({ queryId }) => queryId === headerQueryId,
  );
  // The issued number is one of the header's listed text or whole-number
  // fields, the only ones the form offers (DRAFTER-COVERAGE slice 1).
  if (
    !header ||
    !header.fields.some(
      ({ fieldId, kind }) =>
        fieldId === identityFieldId &&
        (kind === 'textFieldType' || kind === 'integerFieldType'),
    )
  )
    throw new Error('Choose the source of the issued number.');
  const selected = (prefix: string) =>
    Array.from({ length: 24 }, (_, i) => form[prefix + i]).filter(
      Boolean,
    ) as string[];
  const findField = (
    choices: readonly DocumentTemplateChoice[],
    fieldId: string | undefined,
  ) => {
    const field = choices.find((entry) => entry.fieldId === fieldId);
    if (!field) throw new Error('Choose a field from the selected source.');
    return { fieldId: field.fieldId, label: field.label };
  };
  const fromHeader = (entry: string) => {
    const [queryId, fieldId] = entry.split('/');
    if (queryId !== headerQueryId)
      throw new Error(
        'The issued number, header fields and currency must use the same record query.',
      );
    return findField(header.fields, fieldId);
  };
  const previousFields = previous?.layout.filter(
    (block) => block.kind === 'field',
  );
  // A renamed label follows its field, not its position: the nth time a field
  // is shown it takes the label the nth showing of that field had.
  const labelled = (
    prior: readonly { fieldId: string; label: string }[] | undefined,
  ) => {
    const seen = new Map<string, number>();
    return (field: { fieldId: string; label: string }) => {
      const nth = seen.get(field.fieldId) ?? 0;
      seen.set(field.fieldId, nth + 1);
      const same = (prior ?? []).filter(
        ({ fieldId }) => fieldId === field.fieldId,
      );
      return same[nth]?.label ?? field.label;
    };
  };
  const headerLabel = labelled(previousFields);
  const layout: DocumentTemplateRevision['layout'] = [
    { kind: 'heading', text: form.heading ?? '' },
    ...(form.body?.trim() ? [{ kind: 'text' as const, text: form.body }] : []),
    ...selected('field_').map((entry) => {
      const field = fromHeader(entry);
      return {
        kind: 'field' as const,
        ...field,
        label: headerLabel(field),
      };
    }),
  ];
  const columns = selected('column_');
  // A total belongs to its column's own slot of the form.
  const totalled = Array.from({ length: 24 }, (_, i) =>
    form['total_' + i] === 'on' ? form['column_' + i] : undefined,
  );
  if (
    Array.from({ length: 24 }, (_, i) => i).some(
      (i) => form['total_' + i] === 'on' && !form['column_' + i],
    )
  )
    throw new Error('Choose the column to add up.');
  if (columns.length) {
    const [queryId, relationId] = columns[0]!.split('/');
    const table = target.tables.find(
      (entry) => entry.queryId === queryId && entry.relationId === relationId,
    );
    if (!table) throw new Error('Choose a line table.');
    const fromTable = (entry: string) => {
      const [query, relation, fieldId] = entry.split('/');
      if (query !== table.queryId || relation !== table.relationId)
        throw new Error('Choose columns from one line table.');
      return findField(table.fields, fieldId);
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
    const totals = [
      ...new Set(
        totalled.flatMap((entry) => (entry ? [fromTable(entry).fieldId] : [])),
      ),
    ];
    for (const total of totals) {
      const field = table.fields.find(({ fieldId }) => fieldId === total)!;
      if (!TEMPLATE_TOTAL_FIELD_KINDS.includes(field.kind))
        throw new Error(
          `Only a number column can be added up; ${JSON.stringify(field.label)} is not one.`,
        );
    }
    layout.push({
      kind: 'table',
      queryId: table.queryId,
      parentRelationId: table.relationId,
      label: form.tableLabel ?? '',
      columns: columns.map((entry) => {
        const field = fromTable(entry);
        return { ...field, label: columnLabel(field) };
      }),
      currencyFieldId: form.lineCurrency
        ? fromTable(form.lineCurrency).fieldId
        : null,
      ...(totals.length ? { totals } : {}),
    });
  }
  if (form.closing?.trim()) layout.push({ kind: 'text', text: form.closing });
  const namespace = target.entityId.split(':')[0]!;
  return {
    kind: 'addDocumentTemplateRevision',
    ...(form.retireCustomerLinks
      ? { retireCustomerLinks: form.retireCustomerLinks.split(' ') }
      : {}),
    schemaVersion: 'northstar.document-template-revision/v1',
    templateId:
      previous?.templateId ?? `${namespace}:template.custom_${slug(label)}`,
    revisionId: `${namespace}:revision.custom_${revisionKey}`,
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
      ? fromHeader(form.currencyField).fieldId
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

// ------------------------------------------------------------- the drafter

const id = z.string().min(1).max(180);
const ids = z.array(id).max(24);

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
    ])
    .optional()
    .describe('Required when creating; a revision keeps its kind'),
  query: id
    .optional()
    .describe(
      'The header query ID (shown beside the header fields); needed only when more than one lists the fields',
    ),
  identityField: id
    .optional()
    .describe('The issued number: a listed text or whole-number header field'),
  heading: z.string().trim().min(1).max(80).optional(),
  text: z
    .string()
    .max(500)
    .optional()
    .describe('Plain text under the heading; empty removes it'),
  closingText: z
    .string()
    .max(500)
    .optional()
    .describe(
      'Plain text at the end, after the fields and the line table (payment terms, a thank-you); empty removes it',
    ),
  fields: ids
    .optional()
    .describe('Every header field shown, in order (replaces the list)'),
  addFields: ids
    .optional()
    .describe('Header fields to show after the current ones'),
  removeFields: ids.optional().describe('Header fields to stop showing'),
  table: z
    .strictObject({
      relation: id.describe('A listed line table relation ID'),
      query: id
        .optional()
        .describe(
          'The line table query ID; needed only when more than one lists the columns',
        ),
      label: z.string().trim().min(1).max(80).optional(),
      columns: z.array(id).min(1).max(6),
      currencyField: id
        .nullable()
        .optional()
        .describe('The line currency; omit keeps it, null clears it'),
      totals: z
        .array(id)
        .max(6)
        .optional()
        .describe(
          'Shown number columns to add up in a last row; omit keeps them, empty removes them',
        ),
    })
    .nullable()
    .optional()
    .describe('The line table; null removes it'),
  currencyField: id.nullable().optional(),
  format: z
    .strictObject({
      locale: z.enum(['en-CA', 'en-US', 'fr-CA']).optional(),
      timeZone: z.string().min(1).max(64).optional(),
      currency: z.enum(['CAD', 'USD', 'EUR', 'GBP']).optional(),
      dateStyle: z.enum(['short', 'medium', 'long']).optional(),
      numberGrouping: z.boolean().optional(),
      pageSize: z.enum(['A4', 'LETTER']).optional(),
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
  } else if (!edit.label || !edit.documentKind || !edit.identityField)
    throw new Error(
      'A new template needs a label, a document kind and the issued number field.',
    );
  else if (edit.documentKind === 'customerStatement')
    throw new Error(
      'A customer statement template reads a certified account and companies, so revise a listed one instead of creating one.',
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
    const wanted = [
      edit.identityField!,
      ...(edit.fields ?? []),
      ...(edit.addFields ?? []),
    ];
    const withIdentity = target.queries.filter(({ fields }) =>
      lists(fields, [edit.identityField!]),
    );
    headerQueryId = pick(
      withIdentity,
      edit.query,
      ({ fields }) => lists(fields, wanted),
      'header query',
      'Choose the issued number from the listed header fields.',
    ).queryId;
  }
  const headerListed =
    target.queries.find(({ queryId }) => queryId === headerQueryId)?.fields ??
    [];
  // Only exactly listed ids are composed into 'query/field' entries.
  const listedHeader = (fieldId: string) => {
    if (!headerListed.some((field) => field.fieldId === fieldId))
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
  let headerFields =
    edit.fields ??
    (previous?.layout ?? []).flatMap((b) =>
      b.kind === 'field' ? [b.fieldId] : [],
    );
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

  const form: Record<string, string> = {
    label: edit.label ?? previous!.label,
    documentKind: previous?.documentKind ?? edit.documentKind!,
    previousRevisionId: previous?.revisionId ?? '',
    identity: at(edit.identityField ?? previous!.identityFieldId),
    heading: edit.heading ?? block('heading')?.text ?? edit.label!,
    body: edit.text ?? templateTexts(previous).opening ?? '',
    closing: edit.closingText ?? templateTexts(previous).closing ?? '',
  };
  headerFields.forEach((fieldId, index) => {
    form[`field_${index}`] = at(fieldId);
  });
  const currency =
    edit.currencyField === undefined
      ? (previous?.currencyFieldId ?? null)
      : edit.currencyField;
  if (currency) form.currencyField = at(currency);

  const priorTable = block('table');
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
              lists(candidate.fields, request.columns);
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
              if (!listed.fields.some((field) => field.fieldId === fieldId))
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
              totals:
                request.totals?.map((fieldId) => {
                  if (!request.columns.includes(fieldId))
                    throw new Error('A total needs a column the table shows.');
                  return fieldId;
                }) ??
                (sameTable
                  ? (priorTable.totals ?? []).filter((fieldId) =>
                      request.columns.includes(fieldId),
                    )
                  : []),
              currencyFieldId:
                request.currencyField === undefined
                  ? sameTable
                    ? priorTable.currencyFieldId
                    : null
                  : request.currencyField === null
                    ? null
                    : listedColumn(request.currencyField),
            };
          })()
        : priorTable
          ? {
              queryId: priorTable.queryId,
              relationId: priorTable.parentRelationId,
              label: priorTable.label,
              columns: priorTable.columns.map(({ fieldId }) => fieldId),
              totals: priorTable.totals ?? [],
              currencyFieldId: priorTable.currencyFieldId,
            }
          : null;
  if (table) {
    const line = (fieldId: string) =>
      `${table.queryId}/${table.relationId}/${fieldId}`;
    form.tableLabel = table.label;
    table.columns.forEach((fieldId, index) => {
      form[`column_${index}`] = line(fieldId);
      if (table.totals.includes(fieldId)) form[`total_${index}`] = 'on';
    });
    if (table.currencyFieldId) form.lineCurrency = line(table.currencyFieldId);
  }

  const base = previous?.format ?? FORMAT_DEFAULTS;
  const set = edit.format ?? {};
  form.locale = set.locale ?? base.locale;
  form.timeZone = set.timeZone ?? base.timeZone;
  form.currency = set.currency ?? base.currency;
  form.dateStyle = set.dateStyle ?? base.dateStyle;
  form.pageSize = set.pageSize ?? base.pageSize;
  if (set.numberGrouping ?? base.numberGrouping) form.numberGrouping = 'on';
  if (edit.pageNumbers ?? previous?.pageNumbers ?? true)
    form.pageNumbers = 'on';
  return templatePatchFromForm(form, target);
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
