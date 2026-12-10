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
import { slug } from './apply/shared.js';
import type {
  DocumentTemplateChoice,
  DocumentTemplateTarget,
} from './targets.js';

export const unsupportedTemplateLayout =
  'This template layout cannot be edited in this form.';

export function canReviseTemplateInForm(
  revision: DocumentTemplateRevision,
  target: DocumentTemplateTarget,
): boolean {
  if (revision.layout[0]?.kind !== 'heading') return false;
  const order = { heading: 0, text: 1, field: 2, table: 3 } as const;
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
      (order[block.kind] < order[revision.layout[index - 1]!.kind] ||
        (block.kind !== 'field' &&
          block.kind === revision.layout[index - 1]!.kind))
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
  const currentLabel = (
    field: { fieldId: string; label: string },
    prior?: { fieldId: string; label: string },
  ) => (prior?.fieldId === field.fieldId ? prior.label : field.label);
  const layout: DocumentTemplateRevision['layout'] = [
    { kind: 'heading', text: form.heading ?? '' },
    ...(form.body?.trim() ? [{ kind: 'text' as const, text: form.body }] : []),
    ...selected('field_').map((entry, index) => {
      const field = fromHeader(entry);
      return {
        kind: 'field' as const,
        ...field,
        label: currentLabel(field, previousFields?.[index]),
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
    const fromTable = (entry: string) => {
      const [query, relation, fieldId] = entry.split('/');
      if (query !== table.queryId || relation !== table.relationId)
        throw new Error('Choose columns from one line table.');
      return findField(table.fields, fieldId);
    };
    const previousTable = previous?.layout.find(
      (block) => block.kind === 'table',
    );
    layout.push({
      kind: 'table',
      queryId: table.queryId,
      parentRelationId: table.relationId,
      label: form.tableLabel ?? '',
      columns: columns.map((entry, index) => {
        const field = fromTable(entry);
        return {
          ...field,
          label: currentLabel(field, previousTable?.columns[index]),
        };
      }),
      currencyFieldId: form.lineCurrency
        ? fromTable(form.lineCurrency).fieldId
        : null,
    });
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
  identityField: id
    .optional()
    .describe('The issued number: a listed text or whole-number header field'),
  heading: z.string().trim().min(1).max(80).optional(),
  text: z
    .string()
    .max(500)
    .optional()
    .describe('Plain text under the heading; empty removes it'),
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
      label: z.string().trim().min(1).max(80).optional(),
      columns: z.array(id).min(1).max(6),
      currencyField: id.optional(),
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
  dateStyle: 'medium',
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

  const headerQueryId =
    previous?.headerQueryId ??
    target.queries.find(({ fields }) =>
      fields.some(({ fieldId }) => fieldId === edit.identityField),
    )?.queryId;
  if (!headerQueryId)
    throw new Error('Choose the issued number from the listed header fields.');
  const at = (fieldId: string) => `${headerQueryId}/${fieldId}`;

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
  if (edit.removeFields) {
    const removed = new Set(edit.removeFields);
    headerFields = headerFields.filter((fieldId) => !removed.has(fieldId));
  }
  for (const fieldId of edit.addFields ?? [])
    if (!headerFields.includes(fieldId)) headerFields.push(fieldId);
  if (new Set(headerFields).size !== headerFields.length)
    throw new Error('Show each header field once.');
  if (headerFields.length > 24)
    throw new Error('A template shows at most 24 header fields.');

  const form: Record<string, string> = {
    label: edit.label ?? previous!.label,
    documentKind: previous?.documentKind ?? edit.documentKind!,
    previousRevisionId: previous?.revisionId ?? '',
    identity: at(edit.identityField ?? previous!.identityFieldId),
    heading: edit.heading ?? block('heading')?.text ?? edit.label!,
    body: edit.text ?? block('text')?.text ?? '',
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
            const listed = target.tables.find(
              ({ relationId }) => relationId === edit.table!.relation,
            );
            if (!listed)
              throw new Error(
                'Choose a line table listed for this record type.',
              );
            return {
              queryId: listed.queryId,
              relationId: listed.relationId,
              label:
                edit.table.label ??
                (priorTable?.parentRelationId === listed.relationId
                  ? priorTable.label
                  : listed.label),
              columns: edit.table.columns,
              currencyFieldId: edit.table.currencyField ?? null,
            };
          })()
        : priorTable
          ? {
              queryId: priorTable.queryId,
              relationId: priorTable.parentRelationId,
              label: priorTable.label,
              columns: priorTable.columns.map(({ fieldId }) => fieldId),
              currencyFieldId: priorTable.currencyFieldId,
            }
          : null;
  if (table) {
    const line = (fieldId: string) =>
      `${table.queryId}/${table.relationId}/${fieldId}`;
    form.tableLabel = table.label;
    table.columns.forEach((fieldId, index) => {
      form[`column_${index}`] = line(fieldId);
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
