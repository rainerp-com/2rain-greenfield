import type { VersionedNormalizedApplicationPackage } from '@north-star/canonical-model';
import type {
  DocumentTemplatePointer,
  DocumentTemplateRevision,
} from '../../canonical-model/src/document-template-schema.js';

import {
  LEGACY_RECEIVABLES_SOURCE,
  STATEMENT_ENTITY,
  STATEMENT_HEADER,
  STATEMENT_CHILDREN,
  STATEMENT_PARENT,
  STATEMENT_HEADER_FIELDS,
  STATEMENT_LINE_FIELDS,
  statementField,
} from '../../canonical-model/src/customer-statement.js';

type Definition = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>;

type Templates = {
  readonly revisions: readonly DocumentTemplateRevision[];
  readonly pointers: readonly DocumentTemplatePointer[];
};

export function compileDocumentTemplates(
  definition: Definition,
):
  | { templates?: Templates; message?: never; subjectId?: never }
  | { message: string; subjectId: string; templates?: never } {
  const revisions = definition.documentTemplateRevisions ?? [];
  const pointers = definition.documentTemplatePointers ?? [];
  if (!revisions.length && !pointers.length) return {};
  const revisionsById = new Map(
    revisions.map((revision) => [revision.revisionId, revision]),
  );
  const pointersById = new Map(
    pointers.map((pointer) => [pointer.templateId, pointer.activeRevisionId]),
  );
  const refusal = (subjectId: string, message: string) => ({
    subjectId,
    message,
  });
  if (
    revisionsById.size !== revisions.length ||
    pointersById.size !== pointers.length
  )
    return refusal(
      definition.package.packageId,
      'Template and revision IDs must be unique.',
    );
  for (const pointer of pointers) {
    if (
      !revisions.some(
        (revision) => revision.templateId === pointer.templateId,
      ) ||
      (pointer.activeRevisionId !== null &&
        revisionsById.get(pointer.activeRevisionId)?.templateId !==
          pointer.templateId)
    )
      return refusal(
        pointer.templateId,
        'A template pointer must name a revision of that template or retirement.',
      );
  }
  const firstByTemplate = new Map<string, (typeof revisions)[number]>();
  for (const revision of revisions) {
    const { templateId, revisionId, entityId, headerQueryId } = revision;
    const first = firstByTemplate.get(templateId);
    if (
      !pointersById.has(templateId) ||
      (first &&
        (first.entityId !== entityId ||
          first.documentKind !== revision.documentKind))
    )
      return refusal(
        revisionId,
        'A template keeps its record type and document kind across revisions.',
      );
    firstByTemplate.set(templateId, revision);
    // Immutable historical revisions survive retirement and remain usable as evidence.
    if (pointersById.get(templateId) !== revisionId) continue;
    if (
      revision.format.pageSize === 'ROLL_80MM' &&
      revision.documentKind !== 'receipt'
    )
      return refusal(
        revisionId,
        'Till-roll paper (80 mm) is for receipts; choose Letter or A4 for this document kind.',
      );
    if (revision.documentKind === 'customerStatement') {
      if (!statementTemplateIsBound(definition, revision))
        return refusal(
          revisionId,
          'The statement template needs an active account List and the exact retained header and line fields.',
        );
      continue;
    }
    if (revision.statementSource || entityId === STATEMENT_ENTITY)
      return refusal(
        revisionId,
        'The frozen statement reader requires the customer statement document kind.',
      );
    // A receipt is a printed copy only: no issue, posting or signing branches on it.
    // A built-in payment's receipt waits for that record type to open (S8b).
    if (
      revision.documentKind === 'receipt' &&
      !(entityId.split(':')[1] ?? '').startsWith('entity.custom_')
    )
      return refusal(
        revisionId,
        'A receipt prints from a record type you built; receipts for built-in records are not available yet.',
      );
    const header = sourceQuery(definition, headerQueryId, 'get');
    if (header?.sourceEntity.targetId !== entityId)
      return refusal(
        revisionId,
        'The header needs a declared record query on the governing record type.',
      );
    const identity = selectedField(
      definition,
      header,
      revision.identityFieldId,
    );
    if (
      !identity ||
      !['textFieldType', 'integerFieldType'].includes(identity.fieldType.kind)
    )
      return refusal(
        revisionId,
        'The issued identity must bind to a selected text or integer field.',
      );
    if (
      !currencyIsBound(
        definition,
        header,
        revision.currencyFieldId,
        revision.format.currency,
        revision.layout.flatMap((block) =>
          block.kind === 'field' ? [block.fieldId] : [],
        ),
      )
    )
      return refusal(
        revisionId,
        'Money bindings use the currency declared by the field type.',
      );
    for (const block of revision.layout) {
      if (
        block.kind === 'field' &&
        !selectedField(definition, header, block.fieldId)
      )
        return refusal(
          revisionId,
          'Each header binding must name a selected and admitted result field.',
        );
      if (block.kind !== 'table') continue;
      const query = sourceQuery(definition, block.queryId, 'list');
      const relation = definition.relations.find(
        ({ relationId }) => relationId === block.parentRelationId,
      );
      if (
        !query ||
        !relation ||
        relation.sourceEntity.targetId !== query.sourceEntity.targetId ||
        relation.targetEntity.targetId !== entityId ||
        relation.ownership !== 'parentScopedChild' ||
        relation.lifecycle !== 'active' ||
        Boolean(query.legalEntityScope) !== Boolean(header.legalEntityScope) ||
        block.columns.some(
          ({ fieldId }) => !selectedField(definition, query, fieldId),
        ) ||
        !currencyIsBound(
          definition,
          query,
          block.currencyFieldId,
          revision.format.currency,
          block.columns.map(({ fieldId }) => fieldId),
        )
      )
        return refusal(
          revisionId,
          'A table needs selected result fields from a declared child list with the same record ownership.',
        );
    }
  }
  return { templates: { revisions, pointers } };
}

function sourceQuery(definition: Definition, id: string, type: 'get' | 'list') {
  const query = definition.queries.find(({ queryId }) => queryId === id);
  return query &&
    query.queryType === type &&
    query.tier === 'q0' &&
    query.lifecycle === 'active' &&
    !query.readModel &&
    query.filter.kind === 'booleanPredicate' &&
    query.filter.value === true &&
    query.parameters.length === (query.legalEntityScope ? 1 : 0)
    ? query
    : undefined;
}

function selectedField(
  definition: Definition,
  query: NonNullable<ReturnType<typeof sourceQuery>>,
  fieldId: string,
) {
  if (!query.selections.some(({ field }) => field.targetId === fieldId)) return;
  return definition.fields.find(
    (field) =>
      field.fieldId === fieldId &&
      field.entity.targetId === query.sourceEntity.targetId &&
      field.lifecycle === 'active' &&
      (field.classification === 'public' ||
        field.classification === 'internal'),
  );
}

function currencyIsBound(
  definition: Definition,
  query: NonNullable<ReturnType<typeof sourceQuery>>,
  currencyFieldId: string | null,
  currency: string,
  fields: readonly string[],
) {
  const moneyTypes = fields.flatMap((id) => {
    const field = selectedField(definition, query, id);
    return field?.fieldType.kind === 'moneyFieldType' ? [field.fieldType] : [];
  });
  // Canonical Money has a fixed currency code. An arbitrary text value has no
  // authority to reinterpret its amount.
  if (moneyTypes.length)
    return (
      currencyFieldId === null &&
      moneyTypes.every((field) => field.currencyCode === currency)
    );
  return (
    currencyFieldId === null ||
    selectedField(definition, query, currencyFieldId)?.fieldType.kind ===
      'textFieldType'
  );
}

function statementTemplateIsBound(
  definition: Definition,
  revision: DocumentTemplateRevision,
) {
  const source = revision.statementSource;
  const account = definition.surfaces.find(
    (surface) =>
      surface.surfaceId === source?.accountSurfaceId &&
      surface.lifecycle === 'active' &&
      surface.openItemAccount,
  )?.openItemAccount;
  if (
    !source ||
    !account ||
    hasUnreconciledReceivableRoute(definition, account.counterpartyEntityId) ||
    revision.entityId !== STATEMENT_ENTITY ||
    revision.headerQueryId !== STATEMENT_HEADER ||
    revision.identityFieldId !== statementField('identity') ||
    revision.currencyFieldId !== statementField('currency') ||
    // The statement reader serves these currencies only.
    !['CAD', 'USD', 'EUR'].includes(revision.format.currency)
  )
    return false;
  const fields = revision.layout.flatMap((block) =>
    block.kind === 'field' ? [block.fieldId] : [],
  );
  const tables = revision.layout.filter((block) => block.kind === 'table');
  const table = tables[0];
  return (
    Object.keys(STATEMENT_HEADER_FIELDS)
      .filter((role) => role !== 'identity')
      .every((role) => fields.includes(statementField(role))) &&
    !fields.includes(revision.identityFieldId) &&
    fields.every((id) =>
      Object.keys(STATEMENT_HEADER_FIELDS).some(
        (role) => statementField(role) === id,
      ),
    ) &&
    tables.length === 1 &&
    table?.queryId === STATEMENT_CHILDREN &&
    table.parentRelationId === STATEMENT_PARENT &&
    table.currencyFieldId === null &&
    table.columns.length === Object.keys(STATEMENT_LINE_FIELDS).length &&
    Object.keys(STATEMENT_LINE_FIELDS).every((role) =>
      table.columns.some(({ fieldId }) => fieldId === statementField(role)),
    )
  );
}

function hasUnreconciledReceivableRoute(
  definition: Definition,
  counterparty: string,
) {
  return (
    counterparty === LEGACY_RECEIVABLES_SOURCE.counterpartyEntityId &&
    definition.operations.some(
      (operation) =>
        operation.lifecycle === 'active' &&
        operation.effect.kind === 'registeredCapabilityEffect' &&
        operation.effect.capability.targetId ===
          LEGACY_RECEIVABLES_SOURCE.capabilityId,
    )
  );
}
