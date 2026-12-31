import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import {
  addressPaperText,
  canonicalize,
  SavedDateTimeSchema,
  formatRecordZone,
} from '@north-star/canonical-model';
import {
  DOCUMENT_TEMPLATE_MAX_LINES,
  DOCUMENT_TEMPLATE_MAX_ROWS,
  unprintableInPdf,
  type DOCUMENT_TEMPLATE_RENDERER,
} from '../../canonical-model/src/documents.js';
import {
  amountInWords,
  type AmountWordsLanguage,
} from '../../canonical-model/src/amount-words.js';
import type { DocumentTemplateRevision } from '../../canonical-model/src/document-template-schema.js';
import {
  DocumentRequestError,
  type DocumentTarget,
} from '../../runtime/src/document-gateway.js';
import {
  SHARED_LIST_QUERY_VERSION,
  type SharedListCoverage,
} from '../../runtime/src/list-behavior/index.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type RegisteredQueryDefinition,
  type SemanticQueryGateway,
  type SemanticQueryResultEnvelope,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { readCivilDate } from '../../runtime/src/civil-date.js';
import { valueWords } from '../../runtime/src/value-words.js';
import { hasAddress } from './address-storage.js';
import { documentDigest } from './document-content.js';
import { ModuleRuntimeInterpreterError } from './module-runtime-interpreter.js';
import type { DocumentPdfInput } from './document-pdf.js';
import {
  codeAddress,
  NO_ADDRESS_HERE,
  drawnCode,
  NO_CODE_TO_PRINT,
  type PrintedCode,
} from './paper-code.js';
import {
  linkedPaperReader,
  type LinkedPaperBlock,
} from './document-linked-sources.js';
import {
  isLinkedPlace,
  isOwnPlace,
  placeToken,
  printsLinkedNames,
} from '../../canonical-model/src/linked-names.js';
import {
  linkedNamesReader,
  type AddedOrder,
  type AsIssued,
  type LinkedNames,
  type LinkedNameSource,
} from './document-linked-names.js';
import {
  printsLinkedRecords,
  type PaperDefinition,
} from '../../canonical-model/src/linked-paper.js';

type StorageEntity = StorageTargetPayloadV1['entities'][number];
type StorageRelation = StorageTargetPayloadV1['relations'][number];

export interface DocumentFieldAuthority {
  readonly classification:
    'public' | 'internal' | 'confidential' | 'restricted';
  readonly fieldKind: string;
  readonly currencyCode?: string;
  /** The record type does not let a record go without it. */
  readonly required?: true;
}

interface FieldSource extends DocumentFieldAuthority {
  readonly fieldId: string;
  readonly absentText?: string;
  readonly negativeLabel?: string;
  /** PAPERS-GAPS-1: left empty, its place on the paper is empty. */
  readonly mayBeEmpty?: true;
}

/** PAPERS-GAPS-1: what the record's page says for a choice, stage or yes/no. */
export type PaperWords = (
  fieldId: string,
  value: unknown,
) => string | undefined;

/** The words of one design, for every paper of it. */
export const paperWords =
  (view: RequestRuntimeView, definition: () => PaperDefinition): PaperWords =>
  (fieldId, value) =>
    valueWords(view, fieldId, value, () => {
      const own = definition().fields.find(
        (field) => String(field.fieldId) === fieldId,
      )?.fieldType;
      if (own) return own;
      const states = definition().stateMachines.find(
        ({ stateField }) => String(stateField.fieldId) === fieldId,
      )?.states;
      return (
        states && {
          kind: 'enumFieldType',
          options: states.map(({ stateId, label }) => ({
            optionId: String(stateId),
            label,
          })),
        }
      );
    });

export interface DocumentQuerySource {
  readonly queryId: string;
  readonly queryDigest: string;
  readonly entityId: string;
  readonly companyId: string | null;
  readonly parentRelationId: string | null;
  /**
   * PAPERS-LINKED-1: the links from these records to the printed one, nearest
   * to them first; its first is `parentRelationId`. Only on records that link
   * here or stand under one, and on records a printed figure was added up from.
   */
  readonly path?: readonly string[];
  /**
   * With a path: for each link the stages whose records are left out, by the
   * stored stage of the record at that end; null where none is.
   */
  readonly leaveOut?: ReadonlyArray<{
    readonly fieldId: string;
    readonly stateIds: readonly string[];
  } | null>;
  /** With a path: the stored columns that a row's `was` may name. */
  readonly compare?: readonly string[];
  /** On the header alone: the printed figures its read works out. */
  readonly worked?: readonly string[];
  readonly fields: readonly FieldSource[];
  readonly rows: ReadonlyArray<{
    readonly recordId: string;
    readonly revision: number;
    /**
     * With a path: what was printed or counted of this record, by stored
     * column. Only a change of one of these makes the paper untrue.
     */
    readonly was?: Readonly<Record<string, string | null>>;
    /** The stages in which it is counted, or left out, as it was. */
    readonly stages?: {
      readonly fieldId: string;
      readonly stateIds: readonly string[];
    };
  }>;
}

export interface GeneratedDocumentSource {
  readonly templateId: string;
  readonly revisionId: string;
  /** Null on a contract without a number of its own. */
  readonly issuedIdentity: string | null;
  readonly inputDigest: string;
  readonly releaseRoot: string;
  readonly brandRevision: string;
  readonly companyBrandSource: DocumentQuerySource | null;
  readonly renderer: typeof DOCUMENT_TEMPLATE_RENDERER;
  readonly recordId: string;
  readonly queries: readonly DocumentQuerySource[];
  readonly logo: null;
  /** PAPERS-LINKED-1: parts the maker may not see and agreed to leave out. */
  readonly leftOut?: readonly string[];
  /** PAPER-NAMES-1: whose fields stand on it, of records it links to. */
  readonly linkedNames?: readonly LinkedNameSource[];
}

export interface DocumentSourceContext {
  readonly storage: StorageTargetPayloadV1;
  readonly fields: ReadonlyMap<string, DocumentFieldAuthority>;
}

export function documentSourceQuery(
  view: RequestRuntimeView,
  context: DocumentSourceContext,
  source: Pick<
    DocumentQuerySource,
    'queryId' | 'companyId' | 'parentRelationId' | 'path'
  >,
  governingEntityId: string,
): {
  query: RegisteredQueryDefinition;
  entity: StorageEntity;
  relation: StorageRelation | null;
  /** The record between these records and the printed one, if there is one. */
  between: { entity: StorageEntity; relation: StorageRelation } | null;
} {
  const query = registeredQueryFromPinnedView(view, source.queryId);
  const entity = context.storage.entities.find(
    (entity) => entity.entityId === query?.sourceEntityId,
  );
  const relation = source.parentRelationId
    ? context.storage.relations.find(
        ({ relationId }) => relationId === source.parentRelationId,
      )
    : null;
  const outer = source.path?.[1]
    ? context.storage.relations.find(
        ({ relationId }) => relationId === source.path?.[1],
      )
    : null;
  const middle = outer
    ? context.storage.entities.find(
        ({ entityId }) => entityId === outer.sourceEntityId,
      )
    : null;
  if (
    !query ||
    !entity ||
    query.lifecycle !== 'active' ||
    entity.lifecycle !== 'active' ||
    query.tier !== 'q0' ||
    query.readModel ||
    query.filter.kind !== 'booleanPredicate' ||
    query.filter.value !== true ||
    Boolean(query.legalEntityScope) !== Boolean(source.companyId) ||
    Boolean(entity.legalEntity) !== Boolean(source.companyId) ||
    (query.parameters?.length ?? 0) !== (source.companyId ? 1 : 0) ||
    (source.parentRelationId
      ? query.queryType !== 'list' ||
        relation?.sourceEntityId !== entity.entityId ||
        relation.targetEntityId !==
          (outer ? outer.sourceEntityId : governingEntityId) ||
        // PAPERS-LINKED-1: a path may go through a link as well as a line.
        (relation.ownership !== 'parentScopedChild' &&
          !(source.path && relation.ownership === 'reference'))
      : query.queryType !== 'get' ||
        query.sourceEntityId !== governingEntityId) ||
    (source.path !== undefined &&
      (source.path[0] !== source.parentRelationId ||
        source.path.length > 2 ||
        (source.path.length === 2 &&
          (outer?.targetEntityId !== governingEntityId ||
            middle?.lifecycle !== 'active' ||
            Boolean(middle.legalEntity) !== Boolean(source.companyId) ||
            (outer.ownership !== 'parentScopedChild' &&
              outer.ownership !== 'reference')))))
  )
    throw unavailableBinding();
  return {
    query,
    entity,
    relation: relation ?? null,
    between: outer && middle ? { entity: middle, relation: outer } : null,
  };
}

export function documentSourceField(
  context: DocumentSourceContext,
  query: RegisteredQueryDefinition,
  entity: StorageEntity,
  fieldId: string,
): FieldSource {
  const field = context.fields.get(fieldId);
  const column = entity.columns.find(
    ({ canonicalFieldId }) => canonicalFieldId === fieldId,
  );
  if (
    !field ||
    (field.classification !== 'public' &&
      field.classification !== 'internal') ||
    // An address is stored in parts; its column holds the text of it.
    (field.fieldKind === 'addressFieldType'
      ? !hasAddress(entity, fieldId)
      : field.fieldKind !== column?.fieldContract.fieldKind) ||
    !query.selections.some((selection) => selection.fieldId === fieldId)
  )
    throw unavailableBinding();
  // What a kept paper says of its fields stays as it was.
  const authority: { -readonly [K in keyof FieldSource]: FieldSource[K] } = {
    ...field,
    fieldId,
  };
  delete authority.required;
  return authority;
}

export function documentQueryDigest(query: RegisteredQueryDefinition): string {
  return documentDigest(
    Buffer.from(
      canonicalize({
        filter: query.filter,
        legalEntityScope: query.legalEntityScope ?? null,
        parameters: query.parameters ?? [],
        permissionId: query.permissionId,
        queryId: query.queryId,
        queryType: query.queryType,
        sourceEntityId: query.sourceEntityId,
        tier: query.tier,
      }),
    ),
  );
}

/**
 * PAPERS-GAPS-1: the order a paper asks a list in: the one chosen for it, and
 * the line number a person sees on screen, which also settles ties. A list
 * without line numbers is asked as before.
 */
export function paperSort(
  query: RegisteredQueryDefinition,
  chosen?: { readonly fieldId: string; readonly direction: string },
) {
  const number = `${query.sourceEntityId.replace(':entity.', ':field.')}_line_number`;
  return [
    ...(chosen
      ? [{ fieldId: chosen.fieldId, direction: chosen.direction }]
      : []),
    ...(chosen?.fieldId !== number &&
    query.selections.some(({ fieldId }) => fieldId === number)
      ? [{ fieldId: number, direction: 'ascending' }]
      : []),
  ];
}

export async function readDocumentTemplateSources(
  view: RequestRuntimeView,
  target: DocumentTarget,
  template: DocumentTemplateRevision,
  context: DocumentSourceContext,
  gateway: SemanticQueryGateway,
  preview: boolean,
  signal: AbortSignal,
  /** Parsed only for a paper of linked records. */
  definition: () => unknown,
  /** LOT-EXPIRY-1: the day of the lot each printed line names. */
  lotDays: LotDaysOfLines = () => Promise.resolve(null),
  /** PAPER-NAMES-1: what linked records said when a bill was issued. */
  asIssued: () => Promise<AsIssued | null> = () => Promise.resolve(null),
  /** SCAN-1: the code of the record, as this person may see it. */
  codeOf: () => Promise<PrintedCode | null> = () => Promise.resolve(null),
  /** PARTNER-CODES-1: which of several rows was added last. */
  addedOrder: AddedOrder = () => Promise.resolve(new Map()),
) {
  const used: DocumentQuerySource[] = [];
  const read = async (
    queryId: string,
    parentRelationId: string | null,
    fieldIds: readonly string[],
  ) => {
    signal.throwIfAborted();
    const { query, entity } = documentSourceQuery(
      view,
      context,
      { queryId, parentRelationId, companyId: target.companyId },
      template.entityId,
    );
    const fields = [...new Set(fieldIds)].map((fieldId) =>
      documentSourceField(context, query, entity, fieldId),
    );
    const scope = query.legalEntityScope;
    const page = (cursor: string | null) => ({
      ...(parentRelationId
        ? {
            list: {
              schemaVersion: SHARED_LIST_QUERY_VERSION,
              cursor,
              pageSize: DOCUMENT_TEMPLATE_MAX_ROWS,
              search: '',
              matchMode: 'prefix',
              sort: paperSort(query),
              relationLabels: [],
              parentScope: {
                relationId: parentRelationId,
                recordId: target.recordId,
              },
            },
          }
        : { recordId: target.recordId }),
      ...(scope && target.companyId
        ? {
            [scope.operand.parameterId]:
              scope.cardinality === 'exactlyOne'
                ? target.companyId
                : [target.companyId],
          }
        : {}),
    });
    const records: SemanticRecordDto[] = [];
    let cursor: string | null = null;
    do {
      const result: SemanticQueryResultEnvelope = await gateway
        .invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId,
          arguments: page(cursor),
        })
        .catch((error: unknown) => {
          signal.throwIfAborted();
          if (isDocumentSqlCancellation(error))
            throw new DocumentRequestError(408, 'The file response expired.');
          throw unavailableBinding();
        });
      signal.throwIfAborted();
      const coverage: SharedListCoverage | undefined = result.listCoverage;
      if (
        result.outcome !== 'exact' ||
        (parentRelationId
          ? !coverage
          : result.records.length !== 1 ||
            result.records[0]?.recordId !== target.recordId) ||
        result.records.some(
          (row) => row.archived || row.entityId !== entity.entityId,
        )
      )
        throw unavailableBinding();
      if (coverage && coverage.totalCount > DOCUMENT_TEMPLATE_MAX_LINES)
        throw new DocumentRequestError(
          422,
          `This record has ${String(coverage.totalCount)} lines and a paper prints at most ${String(DOCUMENT_TEMPLATE_MAX_LINES)}, so it was not made.`,
        );
      records.push(...result.records);
      cursor = coverage?.hasMore ? coverage.nextCursor : null;
      if (
        coverage &&
        (coverage.hasMore ? !cursor : records.length !== coverage.totalCount)
      )
        throw unavailableBinding();
    } while (cursor);
    used.push({
      queryId,
      parentRelationId,
      companyId: target.companyId,
      entityId: entity.entityId,
      queryDigest: documentQueryDigest(query),
      fields,
      rows: records.map(({ recordId, revision }) => ({
        recordId,
        revision,
      })),
    });
    return {
      rows: parentRelationId
        ? await withLotDays(records, entity.entityId, fieldIds)
        : records,
      fields: new Map<string, FieldSource>(
        fields.map((field) => [
          field.fieldId,
          context.fields.get(field.fieldId)?.required
            ? field
            : { ...field, mayBeEmpty: true },
        ]),
      ),
    };
  };
  const typeOf = (fieldId: string) =>
    (definition() as PaperDefinition).fields.find(
      (field) => String(field.fieldId) === fieldId,
    )?.fieldType;
  const wordsOf = paperWords(view, () => definition() as PaperDefinition);
  const withLotDays: LotDayWriter = async (rows, entityId, fieldIds) => {
    const found = await lotDays(
      entityId,
      fieldIds,
      rows.map(({ recordId }) => recordId),
    );
    signal.throwIfAborted();
    return found
      ? rows.map((row) => {
          const day = found.days.get(row.recordId);
          const lot = row.values[found.fieldId];
          return day && typeof lot === 'string'
            ? {
                ...row,
                values: {
                  ...row.values,
                  [found.fieldId]: lotDayText(lot, day, template),
                },
              }
            : row;
        })
      : rows;
  };

  const names = printsLinkedNames(template)
    ? linkedNamesReader({
        view,
        target,
        template,
        context,
        gateway,
        signal,
        definition: definition() as PaperDefinition,
        asIssued,
        wordsOf,
        addedOrder,
      })
    : undefined;
  const linkedNames = names?.sources ?? [];
  if (!printsLinkedRecords(template)) {
    const output = await materializeDocumentTemplate(
      template,
      preview,
      read,
      undefined,
      names,
      codeOf,
      typeOf,
      wordsOf,
    );
    return {
      ...output,
      queries: used,
      leftOut: names?.leftOut ?? [],
      linkedNames,
    };
  }
  // A line of the record itself may say its own currency.
  const linked = linkedPaperReader({
    view,
    target,
    template,
    context,
    gateway,
    signal,
    // The release this view is pinned to, parsed when it was loaded; only v6
    // has these blocks.
    definition: definition() as PaperDefinition,
    used,
    withLotDays,
    names,
    wordsOf,
  });
  const output = await materializeDocumentTemplate(
    template,
    preview,
    async (queryId, parentRelationId, fieldIds) => {
      const found = await read(queryId, parentRelationId, fieldIds);
      linked.checkCurrencies(parentRelationId, fieldIds, found.rows);
      return found;
    },
    linked.block,
    names,
    codeOf,
    typeOf,
    wordsOf,
  );
  await linked.recordsBehindFigures();
  return {
    ...output,
    queries: used,
    leftOut: [...linked.leftOut, ...(names?.leftOut ?? [])],
    linkedNames,
  };
}

export type LotDaysOfLines = (
  entityId: string,
  fieldIds: readonly string[],
  lineIds: readonly string[],
) => Promise<{
  readonly fieldId: string;
  readonly days: ReadonlyMap<string, string>;
} | null>;
/** The same rows, each lot of a line with its day beside it. */
export type LotDayWriter = (
  rows: readonly SemanticRecordDto[],
  entityId: string,
  fieldIds: readonly string[],
) => Promise<readonly SemanticRecordDto[]>;

/** "L-17 (use by Jan 31, 2027)", as this paper writes its days. */
export function lotDayText(
  lot: string,
  day: string,
  template: DocumentTemplateRevision,
): string {
  const said = formatField(
    { values: { day } },
    { fieldId: 'day', classification: 'internal', fieldKind: 'dateFieldType' },
    template,
    () => undefined,
  );
  return template.format.locale === 'fr-CA'
    ? `${lot} (bon jusqu’au ${said})`
    : `${lot} (use by ${said})`;
}

export async function materializeDocumentTemplate<
  Row extends Pick<SemanticRecordDto, 'values'>,
>(
  template: DocumentTemplateRevision,
  preview: boolean,
  read: (
    queryId: string,
    parentRelationId: string | null,
    fieldIds: readonly string[],
  ) => Promise<{
    rows: readonly Row[];
    fields: ReadonlyMap<string, FieldSource>;
  }>,
  /** PAPERS-LINKED-1: the two blocks that read more than one's own lines. */
  linked?: (
    block: LinkedPaperBlock,
    index: number,
    record: Row,
  ) => Promise<readonly DocumentPdfInput['blocks'][number][]>,
  names?: LinkedNames,
  codeOf: () => Promise<PrintedCode | null> = () => Promise.resolve(null),
  /** PAPERS-GAPS-1: asked only of what the lines are sorted by. */
  typeOf: (fieldId: string) => SortedType | undefined = () => undefined,
  wordsOf: PaperWords = () => undefined,
) {
  const header = await read(template.headerQueryId, null, [
    ...(!preview && template.identityFieldId !== null
      ? [template.identityFieldId]
      : []),
    ...template.layout.flatMap((block) =>
      block.kind === 'field' && isOwnPlace(block) ? [block.fieldId] : [],
    ),
    ...(template.currencyFieldId ? [template.currencyFieldId] : []),
  ]);
  const record = header.rows[0]!;
  const numberField = preview ? null : template.identityFieldId;
  if (numberField !== null && isEmpty(record.values[numberField]))
    throw neededHere('The number of this paper', 'empty');
  const identity =
    numberField === null ? null : issueIdentity(record.values[numberField]);
  const blocks: DocumentPdfInput['blocks'][number][] = [];
  const headerNames = await names?.header();
  for (const [index, block] of template.layout.entries()) {
    if (block.kind === 'worked' || block.kind === 'linkedTable') {
      if (!linked) throw unavailableBinding();
      blocks.push(...(await linked(block, index, record)));
    } else if (block.kind === 'field') {
      if (isLinkedPlace(block) && !headerNames) throw unavailableBinding();
      // An empty field of its own prints nothing; of a linked record, a dash.
      const state = isLinkedPlace(block)
        ? headerNames!.state(index)
        : isEmpty(record.values[block.fieldId])
          ? 'empty'
          : 'value';
      if (block.empty === 'stop' && state !== 'value')
        throw neededHere(`“${block.label}”`, state);
      if (block.empty === 'leaveOut' && state === 'empty') continue;
      const value = isLinkedPlace(block)
        ? headerNames!(index)
        : formatField(
            record,
            header.fields.get(block.fieldId)!,
            template,
            wordsOf,
            {
              words: block.words,
              currency: template.currencyFieldId
                ? record.values[template.currencyFieldId]
                : null,
            },
          );
      blocks.push({
        kind: 'text',
        text: safeDocumentPdfText(block.label + ': ' + value),
      });
    } else if (block.kind === 'table') {
      const { order } = block;
      const table = await read(block.queryId, block.parentRelationId, [
        ...block.columns.filter(isOwnPlace).map(({ fieldId }) => fieldId),
        ...(block.currencyFieldId ? [block.currencyFieldId] : []),
        ...(order && isOwnPlace(order) ? [order.fieldId] : []),
      ]);
      const linkedColumns = block.columns.filter(isLinkedPlace);
      // What the lines are sorted by is read as a column is, shown or not.
      if (
        order &&
        isLinkedPlace(order) &&
        !linkedColumns.some((one) => placeToken(one) === placeToken(order))
      )
        linkedColumns.push(order);
      if (linkedColumns.length && !names) throw unavailableBinding();
      const idOf = (row: Row) => (row as unknown as SemanticRecordDto).recordId;
      const said = linkedColumns.length
        ? await names!.table(
            index,
            'whole',
            `“${block.label}”`,
            block.queryId,
            table.rows.map(idOf),
            linkedColumns,
          )
        : null;
      // In the order of the list, so that a line is named by its number there.
      for (const [line, row] of table.rows.entries())
        for (const column of block.columns) {
          if (column.empty !== 'stop') continue;
          const state = isLinkedPlace(column)
            ? said!.state(idOf(row), column)
            : isEmpty(row.values[column.fieldId])
              ? 'empty'
              : 'value';
          if (state !== 'value')
            throw neededHere(
              `“${column.label}” on line ${String(line + 1)} of “${block.label}”`,
              state,
            );
        }
      let rows = table.rows;
      if (order) {
        // Sorted by what its maker may not see, the lines would tell of it:
        // they stay in the order of their list, and the maker is told so.
        const key = isLinkedPlace(order)
          ? (row: Row) =>
              said!.state(idOf(row), order) === 'value'
                ? said!.value(idOf(row), order)
                : null
          : (row: Row) => {
              const value = row.values[order.fieldId];
              if (value === undefined)
                throw new DocumentRequestError(
                  403,
                  `“${block.label}” is sorted by “${order.label}”, which you may not see. Nothing was made.`,
                );
              return value;
            };
        rows = sortedRows(
          table.rows,
          key,
          typeOf(order.fieldId),
          order.direction,
          template.format.locale,
        );
      }
      blocks.push({
        kind: 'table',
        title: safeDocumentPdfText(block.label),
        columns: block.columns.map(({ label }) => safeDocumentPdfText(label)),
        rows: rows.map((row) =>
          block.columns.map((column) =>
            isLinkedPlace(column)
              ? said!(idOf(row), column)
              : safeDocumentPdfText(
                  formatField(
                    row,
                    table.fields.get(column.fieldId)!,
                    template,
                    wordsOf,
                  ),
                ),
          ),
        ),
      });
    } else if (block.kind === 'row' || block.kind === 'company') {
      // Only a report makes a paper with these (YEAR-SLIPS-1).
      throw unavailableBinding();
    } else if (block.kind === 'code') {
      const found = await codeOf();
      if (found === null) throw new DocumentRequestError(409, NO_CODE_TO_PRINT);
      const { code, part, origin } = found;
      // Which batch or unit it is, for a person who has no scanner.
      const said = part === null ? null : safeDocumentPdfText(`No. ${part}`);
      if (said && !blocks.some((one) => 'text' in one && one.text === said))
        blocks.push({ kind: 'text', text: said });
      if (block.draw === 'link' && origin === undefined)
        throw new DocumentRequestError(422, NO_ADDRESS_HERE);
      const drawn =
        block.draw === 'link'
          ? drawnCode('qr', code, codeAddress(origin!, code))
          : drawnCode(block.draw, code);
      blocks.push({
        ...drawn,
        // The QR code says every sign; the line under it only what the font has.
        text: unprintableInPdf(code) === null ? code : '',
      });
    } else {
      blocks.push({ kind: block.kind, text: safeDocumentPdfText(block.text) });
    }
  }
  return {
    record,
    input: {
      identity,
      paper: template.format.pageSize,
      pageNumbers: template.pageNumbers,
      blocks,
    } satisfies Omit<
      DocumentPdfInput,
      'name' | 'ink' | 'accent' | 'logoDataUri'
    >,
  };
}

export function formatField(
  record: Pick<SemanticRecordDto, 'values'>,
  field: FieldSource,
  template: DocumentTemplateRevision,
  wordsOf: PaperWords,
  /** PAY-FILE-1: in words, with the currency the record itself names. */
  written: {
    readonly words?: AmountWordsLanguage | undefined;
    readonly currency?: unknown;
  } = {},
): string {
  const value = record.values[field.fieldId];
  if (value === null && field.absentText) return field.absentText;
  if (value === null && field.mayBeEmpty) return '';
  const { locale, currency, numberGrouping, dateStyle, timeZone } =
    template.format;
  // A yes/no is written below, in the language of the paper.
  const said =
    field.fieldKind === 'booleanFieldType'
      ? undefined
      : wordsOf(field.fieldId, value);
  if (said !== undefined) return said;
  switch (field.fieldKind) {
    case 'booleanFieldType':
      if (typeof value !== 'boolean') throw unavailableBinding();
      return locale === 'fr-CA'
        ? value
          ? 'Oui'
          : 'Non'
        : value
          ? 'Yes'
          : 'No';
    case 'integerFieldType':
    case 'exactDecimalFieldType':
    case 'quantityFieldType':
    case 'moneyFieldType': {
      const exact =
        typeof value === 'number' && Number.isSafeInteger(value)
          ? String(value)
          : value;
      if (
        typeof exact !== 'string' ||
        !/^-?\d{1,38}(?:\.\d{1,20})?$/u.test(exact)
      )
        throw unavailableBinding();
      const money = field.fieldKind === 'moneyFieldType';
      if (money && field.currencyCode !== currency) throw unavailableBinding();
      if (written.words) {
        const code = money ? currency : written.currency;
        const words = amountInWords(
          exact,
          written.words,
          typeof code === 'string' && code.trim() ? code.trim() : null,
        );
        if (words === null)
          throw new DocumentRequestError(
            422,
            'An amount on this paper is too long to be written in words. Nothing was made.',
          );
        return words;
      }
      const fraction = exact.split('.')[1]?.length ?? 0;
      const formatter = new Intl.NumberFormat(locale, {
        useGrouping: numberGrouping,
        maximumFractionDigits: fraction,
        minimumFractionDigits: fraction,
        ...(money
          ? { style: 'currency', currency, currencyDisplay: 'code' }
          : {}),
      });
      // Intl takes a decimal string as an exact mathematical value in the pinned Node runtime.
      const formatted = formatter.format(exact as `${number}`);
      return field.negativeLabel && exact.startsWith('-')
        ? formatted + ' (' + field.negativeLabel + ')'
        : formatted;
    }
    case 'dateFieldType':
    case 'dateTimeFieldType': {
      if (
        field.fieldKind === 'dateTimeFieldType' &&
        typeof value === 'object'
      ) {
        const capture = SavedDateTimeSchema.safeParse(value);
        if (!capture.success) throw unavailableBinding();
        // PDFKit's WinAnsi fonts encode the offset sign as ASCII hyphen-minus.
        return formatRecordZone(capture.data).replace('UTC−', 'UTC-');
      }
      if (typeof value !== 'string') throw unavailableBinding();
      const civil = readCivilDate(field.fieldKind, value);
      if (!civil && field.fieldKind === 'dateFieldType')
        throw unavailableBinding();
      const date = civil ?? new Date(value);
      if (!Number.isFinite(date.getTime())) throw unavailableBinding();
      return new Intl.DateTimeFormat(locale, {
        dateStyle,
        ...(civil ? {} : { timeStyle: 'short' }),
        timeZone: civil ? 'UTC' : timeZone,
      }).format(date);
    }
    case 'addressFieldType':
      return typeof value === 'object' && value !== null
        ? addressPaperText(value, locale)
        : String(value);
    default:
      // A choice was said in words above; its ID is never printed.
      if (typeof value !== 'string' || field.fieldKind === 'enumFieldType')
        throw unavailableBinding();
      return value;
  }
}

const isEmpty = (value: unknown) => value === null || value === '';

/** PAPERS-GAPS-1: said before anything is made, by the name on the paper. */
const neededHere = (where: string, state: 'empty' | 'unseen' | 'value') =>
  new DocumentRequestError(
    422,
    state === 'unseen'
      ? `${where} is needed on this paper, and you may not see it. Nothing was made.`
      : `${where} is needed on this paper and is empty. Nothing was made.`,
  );

interface SortedType {
  readonly kind: string;
  readonly options?: readonly { readonly optionId: string }[];
}

/** Numbers by their size, choices as the company lists them, words as the
 * paper's language has them; empty last, and alike as they stood. */
function sortedRows<Row>(
  rows: readonly Row[],
  key: (row: Row) => unknown,
  type: SortedType | undefined,
  direction: 'ascending' | 'descending',
  locale: string,
): readonly Row[] {
  const words = new Intl.Collator(locale, { numeric: true });
  const said = (value: unknown): string | number => {
    if (type?.kind === 'enumFieldType') {
      const at = type.options?.findIndex(({ optionId }) => optionId === value);
      return at === undefined || at < 0 ? String(value) : at;
    }
    if (typeof value === 'number') return value;
    if (typeof value === 'boolean') return Number(value);
    if (typeof value === 'object' && value !== null)
      return String(
        'instant' in value
          ? value.instant
          : 'text' in value
            ? value.text
            : canonicalize(value),
      );
    const text = String(value);
    // An exact number of up to fifteen digits is compared as it stands.
    return type?.kind.match(
      /^(integer|exactDecimal|money|quantity)FieldType$/u,
    ) && /^-?\d+(\.\d+)?$/u.test(text)
      ? Number(text)
      : text;
  };
  const sign = direction === 'ascending' ? 1 : -1;
  return rows
    .map((row) => {
      const value = key(row);
      return { row, by: isEmpty(value) ? null : said(value) };
    })
    .sort((a, b) =>
      a.by === null || b.by === null
        ? Number(a.by === null) - Number(b.by === null)
        : sign *
          (typeof a.by === 'number' && typeof b.by === 'number'
            ? a.by - b.by
            : words.compare(String(a.by), String(b.by))),
    )
    .map(({ row }) => row);
}

/** An exact amount as this paper writes its numbers. */
export function formatDecimal(
  exact: string,
  format: DocumentTemplateRevision['format'],
): string {
  const fraction = exact.split('.')[1]?.length ?? 0;
  return new Intl.NumberFormat(format.locale, {
    useGrouping: format.numberGrouping,
    maximumFractionDigits: fraction,
    minimumFractionDigits: fraction,
  }).format(exact as `${number}`);
}

function issueIdentity(value: unknown) {
  if (
    (typeof value !== 'string' && !Number.isSafeInteger(value)) ||
    String(value).trim().length === 0 ||
    String(value).length > 100
  )
    throw unavailableBinding();
  return safeDocumentPdfText(String(value));
}

export function safeDocumentPdfText(value: string) {
  const text = value.normalize('NFC').replaceAll('\u202f', '\u00a0');
  // The built-in PDFKit fonts use WinAnsi. Refuse glyphs they cannot encode.
  if (text.length > 1024 || unprintableInPdf(text) !== null)
    throw new DocumentRequestError(
      422,
      'This template contains text the PDF font cannot render.',
    );
  return text;
}

export function isDocumentSqlCancellation(error: unknown): boolean {
  if (error instanceof ModuleRuntimeInterpreterError)
    return error.providerMetadata?.sqlstate === '57014';
  return error instanceof Error && 'code' in error && error.code === '57014';
}

export function unavailableBinding() {
  return new DocumentRequestError(
    404,
    'A required template value or source record is unavailable.',
  );
}
