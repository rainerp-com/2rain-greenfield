import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import {
  canonicalize,
  SavedDateTimeSchema,
  formatRecordZone,
} from '@north-star/canonical-model';
import {
  DOCUMENT_TEMPLATE_MAX_ROWS,
  type DOCUMENT_TEMPLATE_RENDERER,
} from '../../canonical-model/src/documents.js';
import { docgenLineNumberFieldId } from '../../canonical-model/src/document-generation.js';
import type { DocumentTemplateRevision } from '../../canonical-model/src/document-template-schema.js';
import {
  DocumentRequestError,
  type DocumentTarget,
} from '../../runtime/src/document-gateway.js';
import { SHARED_LIST_QUERY_VERSION } from '../../runtime/src/list-behavior/index.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type RegisteredQueryDefinition,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { readCivilDate } from '../../runtime/src/civil-date.js';
import { documentDigest } from './document-content.js';
import { ModuleRuntimeInterpreterError } from './module-runtime-interpreter.js';
import type { DocumentPdfInput } from './document-pdf.js';

type StorageEntity = StorageTargetPayloadV1['entities'][number];
type StorageRelation = StorageTargetPayloadV1['relations'][number];

export interface DocumentFieldAuthority {
  readonly classification:
    'public' | 'internal' | 'confidential' | 'restricted';
  readonly fieldKind: string;
  readonly currencyCode?: string;
  /** A choice field's option labels by stored option ID; never kept as evidence. */
  readonly options?: ReadonlyMap<string, string>;
}

interface FieldSource extends DocumentFieldAuthority {
  readonly fieldId: string;
  readonly absentText?: string;
  readonly negativeLabel?: string;
}

export interface DocumentQuerySource {
  readonly queryId: string;
  readonly queryDigest: string;
  readonly entityId: string;
  readonly companyId: string | null;
  readonly parentRelationId: string | null;
  readonly fields: readonly FieldSource[];
  readonly rows: ReadonlyArray<{
    readonly recordId: string;
    readonly revision: number;
  }>;
}

export interface GeneratedDocumentSource {
  readonly templateId: string;
  readonly revisionId: string;
  readonly issuedIdentity: string;
  readonly inputDigest: string;
  readonly releaseRoot: string;
  readonly brandRevision: string;
  readonly companyBrandSource: DocumentQuerySource | null;
  readonly renderer: typeof DOCUMENT_TEMPLATE_RENDERER;
  readonly recordId: string;
  readonly queries: readonly DocumentQuerySource[];
  readonly logo: null;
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
    'queryId' | 'companyId' | 'parentRelationId'
  >,
  governingEntityId: string,
): {
  query: RegisteredQueryDefinition;
  entity: StorageEntity;
  relation: StorageRelation | null;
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
        relation.targetEntityId !== governingEntityId ||
        relation.ownership !== 'parentScopedChild'
      : query.queryType !== 'get' || query.sourceEntityId !== governingEntityId)
  )
    throw unavailableBinding();
  return { query, entity, relation: relation ?? null };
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
    field.fieldKind !== column?.fieldContract.fieldKind ||
    !query.selections.some((selection) => selection.fieldId === fieldId)
  )
    throw unavailableBinding();
  // The option labels are read from the release, not saved with the source.
  const { classification, fieldKind, currencyCode } = field;
  return {
    classification,
    fieldKind,
    ...(currencyCode !== undefined && { currencyCode }),
    fieldId,
  };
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

export async function readDocumentTemplateSources(
  view: RequestRuntimeView,
  target: DocumentTarget,
  template: DocumentTemplateRevision,
  context: DocumentSourceContext,
  gateway: SemanticQueryGateway,
  preview: boolean,
  signal: AbortSignal,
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
    const argumentsForQuery = {
      ...(parentRelationId
        ? {
            list: {
              schemaVersion: SHARED_LIST_QUERY_VERSION,
              cursor: null,
              pageSize: DOCUMENT_TEMPLATE_MAX_ROWS,
              search: '',
              matchMode: 'prefix',
              // The lines print in the order the record shows them.
              sort: query.selections.some(
                ({ fieldId }) =>
                  fieldId === docgenLineNumberFieldId(entity.entityId),
              )
                ? [
                    {
                      direction: 'ascending',
                      fieldId: docgenLineNumberFieldId(entity.entityId),
                    },
                  ]
                : [],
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
    };
    const result = await gateway
      .invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId,
        arguments: argumentsForQuery,
      })
      .catch((error: unknown) => {
        signal.throwIfAborted();
        if (isDocumentSqlCancellation(error))
          throw new DocumentRequestError(408, 'The file response expired.');
        throw unavailableBinding();
      });
    signal.throwIfAborted();
    if (
      result.outcome !== 'exact' ||
      (parentRelationId
        ? !result.listCoverage ||
          result.listCoverage.hasMore ||
          result.listCoverage.totalCount !== result.records.length ||
          result.records.length > DOCUMENT_TEMPLATE_MAX_ROWS
        : result.records.length !== 1 ||
          result.records[0]?.recordId !== target.recordId) ||
      result.records.some(
        (row) => row.archived || row.entityId !== entity.entityId,
      )
    )
      throw unavailableBinding();
    used.push({
      queryId,
      parentRelationId,
      companyId: target.companyId,
      entityId: entity.entityId,
      queryDigest: documentQueryDigest(query),
      fields,
      rows: result.records.map(({ recordId, revision }) => ({
        recordId,
        revision,
      })),
    });
    return {
      rows: result.records,
      // OWNER-PRINT-1: an empty optional value (null) prints as a dash and a
      // choice by its label. A value withheld from the reader is absent, not
      // null, and still refuses the whole document.
      fields: new Map(
        fields.map((field) => {
          const options = context.fields.get(field.fieldId)?.options;
          return [
            field.fieldId,
            { ...field, absentText: '\u2014', ...(options && { options }) },
          ];
        }),
      ),
    };
  };

  const output = await materializeDocumentTemplate(template, preview, read);
  return { ...output, queries: used };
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
) {
  const header = await read(template.headerQueryId, null, [
    ...(!preview ? [template.identityFieldId] : []),
    ...template.layout.flatMap((block) =>
      block.kind === 'field' ? [block.fieldId] : [],
    ),
    ...(template.currencyFieldId ? [template.currencyFieldId] : []),
  ]);
  const record = header.rows[0]!;
  const identity = preview
    ? null
    : issueIdentity(record.values[template.identityFieldId]);
  const blocks: DocumentPdfInput['blocks'][number][] = [];
  for (const block of template.layout) {
    if (block.kind === 'field') {
      const value = formatField(
        record,
        header.fields.get(block.fieldId)!,
        template,
      );
      blocks.push({
        kind: 'text',
        text: safeDocumentPdfText(block.label + ': ' + value),
      });
    } else if (block.kind === 'table') {
      const table = await read(block.queryId, block.parentRelationId, [
        ...block.columns.map(({ fieldId }) => fieldId),
        ...(block.currencyFieldId ? [block.currencyFieldId] : []),
      ]);
      blocks.push({
        kind: 'table',
        title: safeDocumentPdfText(block.label),
        columns: block.columns.map(({ label }) => safeDocumentPdfText(label)),
        rows: table.rows.map((row) =>
          block.columns.map(({ fieldId }) =>
            safeDocumentPdfText(
              formatField(row, table.fields.get(fieldId)!, template),
            ),
          ),
        ),
        ...(block.totals && {
          totals: totalsRow(block, table.rows, table.fields, template),
        }),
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

/**
 * OWNER-PRINT-1: the last row. Each total is the exact decimal sum of the
 * very rows printed above it (the read refuses a list it could not read
 * whole), so the paper never rounds or adds up something else.
 */
function totalsRow(
  block: Extract<DocumentTemplateRevision['layout'][number], { kind: 'table' }>,
  rows: readonly Pick<SemanticRecordDto, 'values'>[],
  fields: ReadonlyMap<string, FieldSource>,
  template: DocumentTemplateRevision,
): string[] {
  let named = false;
  return block.columns.map(({ fieldId }) => {
    if (block.totals!.includes(fieldId)) {
      const sum = exactDecimalSum(rows.map((row) => row.values[fieldId]));
      return safeDocumentPdfText(
        formatField(
          { values: { [fieldId]: sum } },
          fields.get(fieldId)!,
          template,
        ),
      );
    }
    if (named) return '';
    named = true;
    return 'Total';
  });
}

/** The exact sum of stored decimals; an empty value adds nothing. */
export function exactDecimalSum(values: readonly unknown[]): string {
  let scale = 0;
  const parts = values.flatMap((value) => {
    if (value === null) return [];
    const exact =
      typeof value === 'number' && Number.isSafeInteger(value)
        ? String(value)
        : value;
    const match =
      typeof exact === 'string'
        ? /^(-?)(\d{1,38})(?:\.(\d{1,20}))?$/u.exec(exact)
        : null;
    if (!match) throw unavailableBinding();
    const fraction = match[3] ?? '';
    scale = Math.max(scale, fraction.length);
    return [{ negative: match[1] === '-', whole: match[2]!, fraction }];
  });
  const sum = parts.reduce((total, { negative, whole, fraction }) => {
    const units = BigInt(whole + fraction.padEnd(scale, '0'));
    return negative ? total - units : total + units;
  }, 0n);
  const digits = (sum < 0n ? -sum : sum).toString().padStart(scale + 1, '0');
  return (
    (sum < 0n ? '-' : '') +
    digits.slice(0, digits.length - scale) +
    (scale ? '.' + digits.slice(-scale) : '')
  );
}

function formatField(
  record: Pick<SemanticRecordDto, 'values'>,
  field: FieldSource,
  template: DocumentTemplateRevision,
): string {
  const value = record.values[field.fieldId];
  if (value === null && field.absentText) return field.absentText;
  const { locale, currency, numberGrouping, dateStyle, timeZone } =
    template.format;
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
      const saved =
        typeof value === 'number' && Number.isSafeInteger(value)
          ? String(value)
          : value;
      if (
        typeof saved !== 'string' ||
        !/^-?\d{1,38}(?:\.\d{1,20})?$/u.test(saved)
      )
        throw unavailableBinding();
      const money = field.fieldKind === 'moneyFieldType';
      // A number stored to more than two places drops its trailing zeros, as
      // the record page does; two places read as an amount and stay.
      const exact =
        !money && /\.\d{3,}$/u.test(saved)
          ? saved.replace(/(\.\d*?[1-9])0+$|\.0+$/u, '$1')
          : saved;
      if (money && field.currencyCode !== currency) throw unavailableBinding();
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
    default: {
      if (typeof value !== 'string') throw unavailableBinding();
      if (!field.options) return value;
      const label = field.options.get(value);
      if (label === undefined) throw unavailableBinding();
      return label;
    }
  }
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
  if (
    text.length > 1024 ||
    /[^\n\x20-\x7e\xa0-\xff\u0152\u0153\u0160\u0161\u0178\u017d\u017e\u2013\u2014\u2018\u2019\u201a\u201c\u201d\u201e\u2020\u2021\u2022\u2026\u2030\u2039\u203a\u20ac\u2122]/u.test(
      text,
    )
  )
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
