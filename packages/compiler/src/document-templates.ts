import type { VersionedNormalizedApplicationPackage } from '@north-star/canonical-model';
import {
  fieldCurrency,
  LINKED_PAPER_MAX_SOURCES,
  LINKED_PAPER_MAX_VALUES,
  paperCurrencyRefusal,
  paperPathKey,
  paperPathsOf,
  printsLinkedRecords,
  stagesOf,
  storedValueCount,
  workedCurrency,
  workedFiguresOf,
  workedRefusal,
  type LinkedTableBlock,
  type PaperCurrency,
  type WorkedFigures,
} from '../../canonical-model/src/linked-paper.js';
import {
  isLinkedPlace,
  isOwnPlace,
  linkedPlaceRefusal,
  placeToken,
  printsLinkedNames,
} from '../../canonical-model/src/linked-names.js';
import { isWordable } from '../../canonical-model/src/amount-words.js';
import { addressComponents } from '../../canonical-model/src/address.js';
import { DATE_TIME_COMPONENTS } from '../../canonical-model/src/date-time-field.js';
import {
  isLabel,
  paperCodeRefusal,
} from '../../canonical-model/src/label-paper.js';
import {
  isRowPaper,
  rowPaperRefusal,
} from '../../canonical-model/src/row-papers.js';
import {
  usesPaperGaps,
  type DocumentTemplatePointer,
  type DocumentTemplateRevision,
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
    const header = sourceQuery(definition, headerQueryId, 'get');
    if (header?.sourceEntity.targetId !== entityId)
      return refusal(
        revisionId,
        'The header needs a declared record query on the governing record type.',
      );
    const identity =
      revision.identityFieldId !== null &&
      selectedField(definition, header, revision.identityFieldId);
    // Only a contract (CONTRACT-DRAFT-1), a label or a paper of a row may go without a number: the owner
    // then prints none, and nothing they did not choose is disclosed.
    const numberless =
      revision.identityFieldId === null &&
      (revision.documentKind === 'contract' ||
        isLabel(revision) ||
        isRowPaper(revision));
    if (
      !numberless &&
      (!identity ||
        !['textFieldType', 'integerFieldType'].includes(
          identity.fieldType.kind,
        ))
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
          block.kind === 'field' && isOwnPlace(block) ? [block.fieldId] : [],
        ),
      )
    )
      return refusal(
        revisionId,
        'Money bindings use the currency declared by the field type.',
      );
    const linked =
      paperCodeRefusal(definition, revision) ??
      rowPaperRefusal(definition, revision) ??
      linkedNamesRefusal(definition, revision, header) ??
      linkedPaperRefusal(definition, revision, header);
    if (linked) return refusal(revisionId, linked);
    for (const block of revision.layout) {
      if (
        block.kind === 'field' &&
        block.words !== undefined &&
        !isWordable(
          definition.fields.find(({ fieldId }) => fieldId === block.fieldId)
            ?.fieldType.kind ?? '',
        )
      )
        return refusal(revisionId, 'Only an amount is written in words.');
      if (
        block.kind === 'field' &&
        isOwnPlace(block) &&
        !selectedField(definition, header, block.fieldId)
      )
        return refusal(
          revisionId,
          'Each header binding must name a selected and admitted result field.',
        );
      if (block.kind !== 'table') continue;
      const query = sourceQuery(definition, block.queryId, 'list');
      if (
        query &&
        block.order &&
        isOwnPlace(block.order) &&
        !selectedField(definition, query, block.order.fieldId)
      )
        return refusal(
          revisionId,
          `“${block.label}” is sorted by “${block.order.label}”, which its list does not show.`,
        );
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
        block.columns
          .filter(isOwnPlace)
          .some(({ fieldId }) => !selectedField(definition, query, fieldId)) ||
        !currencyIsBound(
          definition,
          query,
          block.currencyFieldId,
          revision.format.currency,
          block.columns.filter(isOwnPlace).map(({ fieldId }) => fieldId),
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

type Query = NonNullable<ReturnType<typeof sourceQuery>>;

/** PAPER-NAMES-1: why a field of a linked record cannot be printed, or null. */
function linkedNamesRefusal(
  definition: Definition,
  revision: DocumentTemplateRevision,
  header: Query,
): string | null {
  if (!printsLinkedNames(revision)) return null;
  const company = Boolean(header.legalEntityScope);
  for (const block of revision.layout) {
    const sorted =
      block.kind === 'table' && block.order && isLinkedPlace(block.order)
        ? block.order
        : null;
    const rows: readonly {
      readonly queryId: string;
      readonly columns: LinkedTableBlock['columns'];
    }[] =
      block.kind === 'field'
        ? [{ queryId: revision.headerQueryId, columns: [block] }]
        : block.kind === 'table'
          ? [block]
          : block.kind === 'linkedTable'
            ? [block, ...(block.lines ? [block.lines] : [])]
            : [];
    for (const { queryId, columns } of rows) {
      const from = definition.queries.find((one) => one.queryId === queryId)
        ?.sourceEntity.targetId;
      for (const column of [
        ...columns.filter(isLinkedPlace),
        ...(sorted ? [sorted] : []),
      ]) {
        const problem = linkedPlaceRefusal(
          definition,
          from ?? '',
          company,
          column,
          header.sourceEntity.targetId,
        );
        if (problem) return `“${column.label}”: ${problem}`;
      }
      if (block.kind !== 'table' && block.kind !== 'linkedTable') continue;
      if (!columns.some(isOwnPlace))
        return `“${block.label}”: show at least one column of its own beside those of linked records.`;
      if (new Set(columns.map(placeToken)).size !== columns.length)
        return `“${block.label}”: show each column of a table once.`;
    }
  }
  return null;
}

/** Why the linked tables and worked-out figures cannot be printed, or null. */
function linkedPaperRefusal(
  definition: Definition,
  revision: DocumentTemplateRevision,
  header: Query,
): string | null {
  if (!printsLinkedRecords(revision)) return null;
  const paper = revision.format.currency;
  const named = (label: string, problem: string | null) =>
    problem && `“${label}”: ${problem}`;
  /** Each amount is in the paper's currency, or says its own beside it. */
  const amount = (
    currency: PaperCurrency | null | undefined,
    queries: readonly Query[],
  ): string | null =>
    paperCurrencyRefusal(currency, paper) ??
    (currency?.kind === 'stored' &&
    !(
      queries[currency.up] &&
      selectedField(definition, queries[currency.up]!, currency.fieldId)
    )
      ? 'the currency of its amounts cannot be read with them.'
      : null);
  const columnsProblem = (
    columns: readonly { readonly fieldId: string }[],
    links: readonly string[],
    queries: readonly Query[],
  ) => {
    for (const { fieldId } of columns.filter(isOwnPlace)) {
      const problem = amount(
        fieldCurrency(definition, fieldId, links),
        queries,
      );
      if (problem) return problem;
    }
    return null;
  };
  let tables = 0;
  const totals = new Set<string>();
  let figures: WorkedFigures | string | undefined;
  for (const block of revision.layout) {
    if (block.kind === 'field') {
      if (isLinkedPlace(block)) continue;
      const problem = columnsProblem([block], [], [header]);
      if (problem) return named(block.label, problem);
    } else if (block.kind === 'worked') {
      figures ??= workedFiguresOf(definition, header);
      if (typeof figures === 'string') return figures;
      const problem =
        workedRefusal(definition, header, figures, block.fieldId, paper) ??
        amount(workedCurrency(definition, block.fieldId), [header]);
      if (problem) return named(block.label, problem);
      for (const one of paperPathsOf(figures, block.fieldId)) {
        if (!sourceQuery(definition, one.queryId, 'list'))
          return named(
            block.label,
            'the records it adds up have no plain list to compare the paper with.',
          );
        totals.add(paperPathKey(one));
      }
    } else if (block.kind === 'table') {
      tables++;
      const lines = sourceQuery(definition, block.queryId, 'list');
      const problem =
        lines &&
        columnsProblem(
          block.columns,
          [block.parentRelationId],
          [lines, header],
        );
      if (problem) return named(block.label, problem);
    } else if (block.kind === 'linkedTable') {
      tables += block.lines ? 2 : 1;
      const rows = linkedTableQueries(definition, header, block);
      const problem =
        typeof rows === 'string'
          ? rows
          : (valuesRefusal(definition, rows.linked, block) ??
            (block.lines && rows.lines
              ? valuesRefusal(definition, rows.lines, block.lines)
              : null) ??
            columnsProblem(
              block.columns,
              [block.relationId],
              [rows.linked, header],
            ) ??
            (block.lines && rows.lines
              ? columnsProblem(
                  block.lines.columns,
                  [block.lines.relationId, block.relationId],
                  [rows.lines, rows.linked, header],
                )
              : null) ??
            sumRefusal(definition, rows.linked, block));
      if (problem) return named(block.label, problem);
    }
  }
  // The header is a source too.
  return 1 + tables + totals.size > LINKED_PAPER_MAX_SOURCES
    ? `A paper is made from at most ${String(LINKED_PAPER_MAX_SOURCES)} lists of records.`
    : null;
}

const NOT_ONE_LINK =
  'choose a list of records with a link to this record, and columns that list shows.';

/** The lists of a linked table and of what stands under it, or why not. */
function linkedTableQueries(
  definition: Definition,
  header: Query,
  block: LinkedTableBlock,
): string | { readonly linked: Query; readonly lines: Query | null } {
  const rows = (
    {
      queryId,
      relationId,
      columns,
      order,
      leaveOut,
    }: NonNullable<typeof block.lines>,
    target: string,
    owned: boolean,
  ): string | Query => {
    const query = sourceQuery(definition, queryId, 'list');
    const relation = definition.relations.find(
      (one) => one.relationId === relationId,
    );
    if (
      !query ||
      !relation ||
      relation.lifecycle !== 'active' ||
      relation.sourceEntity.targetId !== query.sourceEntity.targetId ||
      relation.targetEntity.targetId !== target ||
      !(
        relation.ownership === 'reference' ||
        (owned && relation.ownership === 'parentScopedChild')
      ) ||
      Boolean(query.legalEntityScope) !== Boolean(header.legalEntityScope) ||
      columns
        .filter(isOwnPlace)
        .some(({ fieldId }) => !selectedField(definition, query, fieldId)) ||
      new Set(columns.map(placeToken)).size !== columns.length
    )
      return NOT_ONE_LINK;
    if (order && !selectedField(definition, query, order.fieldId))
      return 'choose the order from a column of the list.';
    // What a stage means is said by the company alone: a name it chose here.
    const stages = stagesOf(definition, query.sourceEntity.targetId);
    if (
      stages &&
      !query.selections.some(({ field }) => field.targetId === stages.fieldId)
    )
      return 'its list does not say the stage of a record.';
    if (
      leaveOut &&
      (new Set(leaveOut).size !== leaveOut.length ||
        !leaveOut.every((stateId) =>
          stages?.states.some((state) => state.stateId === stateId),
        ))
    )
      return 'choose the stages to leave out from the stages of those records.';
    if (stages && leaveOut?.length === stages.states.length)
      return 'every stage is left out, so nothing would be printed.';
    return query;
  };
  const linked = rows(block, header.sourceEntity.targetId, false);
  if (typeof linked === 'string') return linked;
  if (!block.lines) return { linked, lines: null };
  const lines = rows(block.lines, linked.sourceEntity.targetId, true);
  return typeof lines === 'string' ? lines : { linked, lines };
}

/** Every printed value of a record is kept, to see later whether it changed. */
function valuesRefusal(
  definition: Definition,
  query: Query,
  { columns }: Pick<LinkedTableBlock, 'columns'>,
): string | null {
  const stages = stagesOf(definition, query.sourceEntity.targetId);
  const count = storedValueCount(definition, [
    ...columns.filter(isOwnPlace).map(({ fieldId }) => fieldId),
    ...(stages ? [stages.fieldId] : []),
  ]);
  return count > LINKED_PAPER_MAX_VALUES
    ? `its columns hold ${String(count)} stored values of each record and a paper compares at most ${String(LINKED_PAPER_MAX_VALUES)}. An address holds ${String(addressComponents.length)} and a date with a time ${String(1 + DATE_TIME_COMPONENTS.length)}: take one of those columns off.`
    : null;
}

function sumRefusal(
  definition: Definition,
  query: Query,
  { columns, sum }: LinkedTableBlock,
): string | null {
  const field = sum && selectedField(definition, query, sum.fieldId);
  return !sum ||
    (columns.some((one) => isOwnPlace(one) && one.fieldId === sum.fieldId) &&
      field &&
      [
        'integerFieldType',
        'exactDecimalFieldType',
        'moneyFieldType',
        'quantityFieldType',
      ].includes(field.fieldType.kind))
    ? null
    : 'the sum adds up one of its own columns that holds numbers.';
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
  // PAPERS-GAPS-1: a statement prints its frozen lines as they are.
  if (usesPaperGaps(revision)) return false;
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
    !fields.includes(statementField('identity')) &&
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
