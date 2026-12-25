/**
 * PAPERS-LINKED-1: reads the two layout blocks that show what stands on linked
 * records (`linked-paper.ts`), with the rights of the person who makes the
 * paper. What that person may not see is left out whole and named; a part of a
 * table or of a sum is never printed as if it were all of it. The records
 * behind every printed table and figure are kept with the paper.
 */
import type { DocumentTemplateRevision } from '../../canonical-model/src/document-template-schema.js';
import {
  LINKED_PAPER_MAX_RECORDS,
  LINKED_PAPER_MAX_ROWS,
  leftOutKey,
  paperPathsOf,
  sumCurrencyField,
  workedCurrency,
  workedScale,
  type LinkedTableBlock,
  type PaperDefinition,
  type PaperPath,
} from '../../canonical-model/src/linked-paper.js';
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
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
  type SemanticQueryResultEnvelope,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import type { DocumentPdfInput } from './document-pdf.js';
import {
  documentQueryDigest,
  documentSourceField,
  documentSourceQuery,
  formatField,
  isDocumentSqlCancellation,
  safeDocumentPdfText,
  unavailableBinding,
  type DocumentQuerySource,
  type DocumentSourceContext,
} from './document-template-sources.js';

export type LinkedPaperBlock = Extract<
  DocumentTemplateRevision['layout'][number],
  { kind: 'worked' | 'linkedTable' }
>;
/** A part of the paper that its maker may not see. */
export interface LeftOutPart {
  readonly key: string;
  readonly name: string;
}

/** Said before the paper is made, and on its preview. */
export const leftOutSentence = (parts: readonly LeftOutPart[]): string =>
  `This paper leaves out what you may not see: ${parts.map(({ name }) => name).join(', ')}.`;

type PdfBlock = DocumentPdfInput['blocks'][number];
type Rows = NonNullable<LinkedTableBlock['lines']>;

const EMPTY = '-';

/** An amount as a page shows it: no long tail of zeros. */
function shortDecimal(text: string): string {
  const [whole = '', fraction = ''] = text.split('.');
  if (fraction.length <= 2) return text;
  const kept = fraction.replace(/0+$/u, '');
  return kept ? `${whole}.${kept}` : whole;
}

/** The exact sum of the stored amounts, empty ones apart. */
export function exactSum(values: readonly unknown[], scale: number): string {
  const amounts = values
    .filter((value) => value !== null)
    .map((value) => {
      const match = /^(-?)(\d{1,38})(?:\.(\d{1,20}))?$/u.exec(
        typeof value === 'number' && Number.isSafeInteger(value)
          ? String(value)
          : typeof value === 'string'
            ? value
            : '',
      );
      if (!match) throw unavailableBinding();
      return match;
    });
  const places = Math.max(
    scale,
    ...amounts.map(([, , , fraction]) => fraction?.length ?? 0),
  );
  const total = amounts.reduce(
    (sum, [, sign, whole, fraction = '']) =>
      sum + BigInt(`${sign}${whole}${fraction.padEnd(places, '0')}`),
    0n,
  );
  const digits = String(total < 0n ? -total : total).padStart(places + 1, '0');
  return (
    (total < 0n ? '-' : '') +
    (places ? `${digits.slice(0, -places)}.${digits.slice(-places)}` : digits)
  );
}

export function linkedPaperReader({
  view,
  target,
  template,
  context,
  gateway,
  signal,
  definition,
  used,
}: {
  readonly view: RequestRuntimeView;
  readonly target: DocumentTarget;
  readonly template: DocumentTemplateRevision;
  readonly context: DocumentSourceContext;
  readonly gateway: SemanticQueryGateway;
  readonly signal: AbortSignal;
  readonly definition: PaperDefinition;
  /** The sources of this paper so far; the header is always the first. */
  readonly used: DocumentQuerySource[];
}) {
  const leftOut: LeftOutPart[] = [];
  const printed: { readonly fieldId: string; readonly label: string }[] = [];
  const companies = target.companyId ? [target.companyId] : [];
  const fieldsById = new Map(
    definition.fields.map((field) => [String(field.fieldId), field]),
  );
  const header = registeredQueryFromPinnedView(view, template.headerQueryId);
  if (!header) throw unavailableBinding();

  /** The person sees some of these records only, or none. */
  const partial = (queryId: string) =>
    gateway.previewOwnRecordsOnly(view, queryId, companies);

  /** Every live record of one link; null when the person may not read them. */
  const read = async (
    queryId: string,
    relationId: string,
    recordId: string,
    order: Rows['order'],
    most: number,
    label: string,
  ): Promise<readonly SemanticRecordDto[] | null> => {
    const relation = context.storage.relations.find(
      (one) => one.relationId === relationId,
    );
    const query = registeredQueryFromPinnedView(view, queryId);
    if (!relation || !query) throw unavailableBinding();
    const scope = query.legalEntityScope;
    const rows: SemanticRecordDto[] = [];
    let cursor: string | null = null;
    do {
      signal.throwIfAborted();
      const result: SemanticQueryResultEnvelope | null = await gateway
        .invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId,
          arguments: {
            list: {
              schemaVersion: SHARED_LIST_QUERY_VERSION,
              cursor,
              pageSize: 100,
              search: '',
              matchMode: 'prefix',
              sort: order
                ? [{ fieldId: order.fieldId, direction: order.direction }]
                : [],
              relationLabels: [],
              [relation.ownership === 'reference'
                ? 'referenceScope'
                : 'parentScope']: { relationId, recordId },
            },
            ...(scope && target.companyId
              ? {
                  [scope.operand.parameterId]:
                    scope.cardinality === 'exactlyOne'
                      ? target.companyId
                      : [target.companyId],
                }
              : {}),
          },
        })
        .catch((error: unknown) => {
          signal.throwIfAborted();
          if (error instanceof SemanticQueryPolicyDeniedError) return null;
          if (isDocumentSqlCancellation(error))
            throw new DocumentRequestError(408, 'The file response expired.');
          throw unavailableBinding();
        });
      if (!result) return null;
      const coverage: SharedListCoverage | undefined = result.listCoverage;
      if (
        result.outcome !== 'exact' ||
        !coverage ||
        result.records.some(
          (row) => row.archived || row.entityId !== query.sourceEntityId,
        )
      )
        throw unavailableBinding();
      if (coverage.totalCount > most)
        throw new DocumentRequestError(
          422,
          `“${label}” takes in ${String(coverage.totalCount)} records and a paper shows or adds up at most ${String(most)}, so this paper was not made.`,
        );
      rows.push(...result.records);
      cursor = coverage.hasMore ? coverage.nextCursor : null;
      if (coverage.hasMore && !cursor) throw unavailableBinding();
      if (!cursor && rows.length !== coverage.totalCount)
        throw unavailableBinding();
    } while (cursor);
    return rows;
  };

  const keep = (
    queryId: string,
    path: readonly string[],
    fieldIds: readonly string[],
    rows: readonly SemanticRecordDto[],
  ) => {
    const { query, entity } = documentSourceQuery(
      view,
      context,
      {
        queryId,
        companyId: target.companyId,
        parentRelationId: path[0]!,
        path,
      },
      template.entityId,
    );
    const fields = fieldIds.map((fieldId) =>
      documentSourceField(context, query, entity, fieldId),
    );
    used.push({
      queryId,
      parentRelationId: path[0]!,
      path,
      companyId: target.companyId,
      entityId: entity.entityId,
      queryDigest: documentQueryDigest(query),
      fields,
      rows: rows.map(({ recordId, revision }) => ({ recordId, revision })),
    });
    return new Map(fields.map((field) => [field.fieldId, field]));
  };

  const cell = (
    row: Pick<SemanticRecordDto, 'values'>,
    field: Parameters<typeof formatField>[1],
  ): string => {
    const value = row.values[field.fieldId];
    if (value === undefined) throw unavailableBinding();
    if (value === null) return EMPTY;
    const type = fieldsById.get(field.fieldId)?.fieldType;
    if (type?.kind === 'enumFieldType')
      return safeDocumentPdfText(
        type.options.find(({ optionId }) => optionId === value)?.label ??
          String(value),
      );
    const text =
      typeof value === 'string' &&
      /^-?\d+\.\d{3,}$/u.test(value) &&
      field.fieldKind !== 'textFieldType'
        ? shortDecimal(value)
        : value;
    return safeDocumentPdfText(
      formatField({ values: { [field.fieldId]: text } }, field, template),
    );
  };

  /** What of these rows the person sees: the columns, or null for none. */
  const visible = async (rows: Rows, sum?: string) => {
    if (await partial(rows.queryId)) return null;
    const hidden = await gateway.previewWithheldFields(
      view,
      rows.queryId,
      companies,
    );
    const currency = sum === undefined ? null : sum;
    // An order nobody sees the reason of would tell something of it.
    if (
      (rows.order && hidden.has(rows.order.fieldId)) ||
      (currency !== null && hidden.has(currency))
    )
      return null;
    const columns = rows.columns.filter(({ fieldId }) => !hidden.has(fieldId));
    return columns.length
      ? {
          columns,
          without: rows.columns.filter(({ fieldId }) => hidden.has(fieldId)),
        }
      : null;
  };

  const linkedTable = async (
    block: LinkedTableBlock,
    index: number,
  ): Promise<readonly PdfBlock[]> => {
    const name = `“${block.label}”`;
    const whole = () => {
      leftOut.push({ key: leftOutKey(index), name });
      return [];
    };
    const currencyField = block.sum && sumCurrencyField(definition, block);
    if (currencyField === undefined && block.sum) throw unavailableBinding();
    const seen = await visible(block, currencyField ?? undefined);
    if (!seen) return whole();
    const rows = await read(
      block.queryId,
      block.relationId,
      target.recordId,
      block.order,
      LINKED_PAPER_MAX_RECORDS,
      block.label,
    );
    if (!rows) return whole();
    const fields = keep(
      block.queryId,
      [block.relationId],
      seen.columns.map(({ fieldId }) => fieldId),
      rows,
    );
    for (const { fieldId, label } of seen.without)
      leftOut.push({
        key: leftOutKey(index, 'whole', fieldId),
        name: `“${label}” in ${name}`,
      });

    let under: Extract<PdfBlock, { kind: 'table' }>['under'];
    if (block.lines) {
      const { lines } = block;
      const inner = await visible(lines);
      const groups: SemanticRecordDto[][] = [];
      let refused = !inner;
      let room = LINKED_PAPER_MAX_ROWS;
      for (const row of refused ? [] : rows) {
        const found = await read(
          lines.queryId,
          lines.relationId,
          row.recordId,
          lines.order,
          room,
          block.label,
        );
        if (!found) {
          refused = true;
          break;
        }
        room -= found.length;
        groups.push([...found]);
      }
      if (refused || !inner)
        leftOut.push({
          key: leftOutKey(index, 'lines'),
          name: `the lines under ${name}`,
        });
      else {
        const lineFields = keep(
          lines.queryId,
          [lines.relationId, block.relationId],
          inner.columns.map(({ fieldId }) => fieldId),
          groups.flat(),
        );
        for (const { fieldId, label } of inner.without)
          leftOut.push({
            key: leftOutKey(index, 'lines', fieldId),
            name: `“${label}” in the lines under ${name}`,
          });
        under = {
          columns: inner.columns.map(({ label }) => safeDocumentPdfText(label)),
          rows: groups.map((group) =>
            group.map((row) =>
              inner.columns.map(({ fieldId }) =>
                cell(row, lineFields.get(fieldId)!),
              ),
            ),
          ),
        };
      }
    }

    let total: string[] | undefined;
    const { sum } = block;
    if (sum && fields.has(sum.fieldId)) {
      if (
        currencyField &&
        new Set(rows.map((row) => row.values[currencyField])).size > 1
      )
        throw new DocumentRequestError(
          422,
          `The records under ${name} are in more than one currency, so they cannot be added up and this paper was not made.`,
        );
      const type = fieldsById.get(sum.fieldId)?.fieldType;
      const amount = cell(
        {
          values: {
            [sum.fieldId]: exactSum(
              rows.map((row) => row.values[sum.fieldId]),
              type && 'scale' in type ? Math.min(Number(type.scale), 2) : 0,
            ),
          },
        },
        fields.get(sum.fieldId)!,
      );
      const at = seen.columns.findIndex(
        ({ fieldId }) => fieldId === sum.fieldId,
      );
      total = seen.columns.map((_, column) =>
        column === at
          ? at === 0
            ? safeDocumentPdfText(`${sum.label}: ${amount}`)
            : amount
          : column === 0
            ? safeDocumentPdfText(sum.label)
            : '',
      );
    }
    return [
      {
        kind: 'table',
        title: safeDocumentPdfText(block.label),
        columns: seen.columns.map(({ label }) => safeDocumentPdfText(label)),
        rows: rows.map((row) =>
          seen.columns.map(({ fieldId }) => cell(row, fields.get(fieldId)!)),
        ),
        ...(total ? { total } : {}),
        ...(under ? { under } : {}),
      },
    ];
  };

  const worked = (
    block: Extract<LinkedPaperBlock, { kind: 'worked' }>,
    index: number,
    record: SemanticRecordDto,
  ): readonly PdfBlock[] => {
    if (record.withheldFieldIds?.includes(block.fieldId)) {
      leftOut.push({ key: leftOutKey(index), name: `“${block.label}”` });
      return [];
    }
    const value = record.values[block.fieldId];
    if (value === undefined) throw unavailableBinding();
    printed.push(block);
    let text = EMPTY;
    if (value !== null) {
      const scale =
        workedScale(header, block.fieldId) ??
        definition.calculatedDisplayFields?.find(
          ({ fieldId }) => fieldId === block.fieldId,
        )?.resultType.scale ??
        0;
      const currency = workedCurrency(definition, block.fieldId);
      text = formatField(
        {
          values: {
            [block.fieldId]: shortDecimal(
              exactSum([value], Math.min(scale, 2)),
            ),
          },
        },
        {
          fieldId: block.fieldId,
          classification: 'internal',
          ...(currency === null
            ? { fieldKind: 'exactDecimalFieldType' }
            : { fieldKind: 'moneyFieldType', currencyCode: currency }),
        },
        template,
      );
    }
    return [
      { kind: 'text', text: safeDocumentPdfText(`${block.label}: ${text}`) },
    ];
  };

  /** One set of records behind a figure, whole; null when not readable. */
  const behind = async (
    { queryId, path }: PaperPath,
    label: string,
  ): Promise<readonly SemanticRecordDto[] | null> => {
    const [nearest, outer] = path;
    if (await partial(queryId)) return null;
    if (outer === undefined)
      return read(
        queryId,
        nearest,
        target.recordId,
        undefined,
        LINKED_PAPER_MAX_ROWS,
        label,
      );
    const parents = used.find(
      (source) =>
        source.parentRelationId === outer && (source.path?.length ?? 1) === 1,
    );
    if (!parents) throw unavailableBinding();
    const found: SemanticRecordDto[] = [];
    for (const { recordId } of parents.rows) {
      const rows = await read(
        queryId,
        nearest,
        recordId,
        undefined,
        LINKED_PAPER_MAX_ROWS - found.length,
        label,
      );
      if (!rows) return null;
      found.push(...rows);
    }
    return found;
  };

  return {
    leftOut: leftOut as readonly LeftOutPart[],
    block: (
      block: LinkedPaperBlock,
      index: number,
      record: Pick<SemanticRecordDto, 'values'>,
    ): Promise<readonly PdfBlock[]> =>
      block.kind === 'linkedTable'
        ? linkedTable(block, index)
        : Promise.resolve(worked(block, index, record as SemanticRecordDto)),
    /**
     * Keeps the records every printed figure was added up from, so that a
     * change of one of them is seen where a changed line is.
     */
    recordsBehindFigures: async (): Promise<void> => {
      for (const { fieldId, label } of printed)
        for (const one of paperPathsOf(header, fieldId)) {
          const key = one.path.join(' ');
          if (
            used.some(
              (source) =>
                source.queryId === one.queryId &&
                (source.path ?? [source.parentRelationId]).join(' ') === key,
            )
          )
            continue;
          const rows = await behind(one, label);
          // The figure was read a moment ago in this same snapshot.
          if (!rows) throw unavailableBinding();
          keep(one.queryId, one.path, [], rows);
        }
      if (printed.length)
        used[0] = {
          ...used[0]!,
          worked: [...new Set(printed.map(({ fieldId }) => fieldId))],
        };
    },
  };
}
