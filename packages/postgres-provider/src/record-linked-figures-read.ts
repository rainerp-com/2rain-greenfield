/**
 * COST-MANY-1: the figures of the records that link to one record, by record
 * type: a unit shows what its rentals were invoiced beside what its repairs
 * cost. Only types that collect cost, only over their own stored links.
 *
 * Nothing is posted, moved or stored. Every figure is read through the
 * signed-in person's own queries, the same ones the linked record's own page
 * uses, so a cost is never seen here by somebody who could not see it there.
 * A linked record counts once, also when two of its links name this record,
 * and only with its OWN cost: what links to it in turn is not added.
 */
import type { ledgerCostObjectCatalog } from '../../canonical-model/src/ledger-cost-object.js';
import { decimalUnits } from '../../canonical-model/src/line-stock.js';
import type {
  CurrencyAmount,
  LinkedTypeFigures,
} from '../../canonical-model/src/record-linked-figures.js';
import {
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
} from '../../runtime/src/list-behavior/index.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { inBatches } from './line-stock-position-read.js';
import { money, type recordInvoicedRead } from './record-invoiced-read.js';

/** More linked records of one type are said to be too many, never cut off. */
export const MAXIMUM_LINKED_RECORDS = 50;

type Queries = Pick<SemanticQueryGateway, 'invoke' | 'previewEligibility'>;
interface RecordKey {
  readonly entityId: string;
  readonly recordId: string;
}
interface LinkingType {
  readonly entityId: string;
  readonly getQueryId: string;
  readonly relationIds: readonly string[];
}

const unavailable = (): never => {
  throw new Error('LINKED_FIGURES_UNAVAILABLE');
};
const listOf = (entityId: string) =>
  `${entityId.replace(':entity.', ':query.')}_list`;

/** The other cost-collecting types whose records can link to this type. */
export function linkingCostTypes(
  view: RequestRuntimeView,
  entityId: string,
): readonly LinkingType[] {
  const types =
    (
      view.projections.query.payload as {
        ledgerCostObjects?: ReturnType<typeof ledgerCostObjectCatalog>;
      }
    ).ledgerCostObjects?.types ?? [];
  if (types.length < 2 || !types.some((type) => type.entityId === entityId))
    return [];
  const operations =
    (
      view.projections.operation.payload as {
        operations?: readonly {
          readonly effect?: {
            readonly kind?: string;
            readonly entity?: { readonly targetId?: string };
          };
          readonly inputContract?: {
            readonly relationInputs?: readonly {
              readonly relationId: string;
              readonly targetEntityId?: string;
            }[];
          };
        }[];
      }
    ).operations ?? [];
  return types.flatMap((type) => {
    // A type that links to itself is left out: a record could count itself.
    if (type.entityId === entityId || !type.read) return [];
    const relationIds = [
      ...new Set(
        operations.flatMap(({ effect, inputContract }) =>
          effect?.kind === 'createRecordEffect' &&
          effect.entity?.targetId === type.entityId
            ? (inputContract?.relationInputs ?? []).flatMap((relation) =>
                relation.targetEntityId === entityId
                  ? [relation.relationId]
                  : [],
              )
            : [],
        ),
      ),
    ].sort();
    return relationIds.length
      ? [
          {
            entityId: type.entityId,
            getQueryId: type.read.queryId,
            relationIds,
          },
        ]
      : [];
  });
}

const added = (parts: readonly CurrencyAmount[]): CurrencyAmount[] =>
  [...new Set(parts.map((part) => part.currency))].sort().map((currency) => {
    const own = parts.filter((part) => part.currency === currency);
    return {
      currency,
      amount: money(
        own.reduce((total, part) => total + decimalUnits(part.amount), 0n),
        Math.max(...own.map((part) => part.amount.split('.')[1]?.length ?? 0)),
      ),
    };
  });

export function recordLinkedFiguresRead(
  queries: Queries,
  invoicedOf: ReturnType<typeof recordInvoicedRead>,
) {
  /** The records of one type that link here, or null when there are too many. */
  const linkedIds = async (
    view: RequestRuntimeView,
    company: string,
    type: LinkingType,
    recordId: string,
  ): Promise<readonly string[] | null> => {
    const queryId = listOf(type.entityId);
    const definition = registeredSemanticQueryFromPinnedView(view, queryId);
    if (
      definition?.queryType !== 'list' ||
      definition.sourceEntityId !== type.entityId ||
      definition.legalEntityScope?.cardinality !== 'exactlyOne'
    )
      return unavailable();
    const ids: string[] = [];
    for (const relationId of type.relationIds) {
      let cursor: string | null = null;
      do {
        const read: ReturnType<
          typeof requireSharedListResult<SemanticRecordDto>
        > = requireSharedListResult(
          await queries.invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId,
            arguments: {
              [definition.legalEntityScope.operand.parameterId]: company,
              // An archived record keeps what was posted to it.
              includeArchived: true,
              list: {
                schemaVersion: SHARED_LIST_QUERY_VERSION,
                cursor,
                matchMode: 'substring',
                pageSize: definition.maximumResultCount,
                search: '',
                sort: [],
                relationLabels: [],
                referenceScope: { relationId, recordId },
              } as unknown as ImmutableJsonValue,
            },
          }),
        );
        const applied = read.listCoverage.referenceScope;
        if (
          applied?.relationId !== relationId ||
          applied.recordId !== recordId ||
          read.records.some((row) => row.entityId !== type.entityId)
        )
          return unavailable();
        // Two links of one record to this one are still one record.
        for (const { recordId: linkedId } of read.records)
          if (!ids.includes(linkedId)) ids.push(linkedId);
        if (ids.length > MAXIMUM_LINKED_RECORDS) return null;
        const next = read.listCoverage.nextCursor;
        if (
          read.listCoverage.hasMore &&
          (!read.records.length || next === null || next === cursor)
        )
          return unavailable();
        cursor = next;
      } while (cursor !== null);
    }
    return ids;
  };

  const figuresOf = async (
    view: RequestRuntimeView,
    company: string,
    type: LinkingType,
    recordId: string,
  ): Promise<LinkedTypeFigures> => {
    const said = (status: 'withheld' | 'tooMany'): LinkedTypeFigures => ({
      entityId: type.entityId,
      status,
      records: 0,
      invoiced: null,
      cost: null,
      partsNotIncluded: 0,
    });
    try {
      // Asked before anything is looked for: the answer to somebody who may
      // not open these records is the same whether or not there are any.
      for (const queryId of [type.getQueryId, listOf(type.entityId)])
        if (
          (await queries.previewEligibility(view, queryId, company)) !==
          'eligible'
        )
          return said('withheld');
      const ids = await linkedIds(view, company, type, recordId);
      if (!ids) return said('tooMany');
      const scope = registeredSemanticQueryFromPinnedView(
        view,
        type.getQueryId,
      )?.legalEntityScope;
      if (scope?.cardinality === 'nonEmptySet') return said('withheld');
      const read = await inBatches(ids, async (linkedId) => {
        const result = await queries.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: type.getQueryId,
          arguments: {
            recordId: linkedId,
            includeArchived: true,
            ...(scope && { [scope.operand.parameterId]: company }),
          },
        });
        const row = result.records[0];
        if (result.outcome !== 'exact' || row?.recordId !== linkedId)
          return unavailable();
        const posted = row.costObjectProfitAndLoss;
        const invoiced = await invoicedOf(view, company, row);
        return {
          cost:
            posted?.status === 'available' && posted.totals
              ? posted.totals.map(({ currency, cost }) => ({
                  currency,
                  amount: cost,
                }))
              : null,
          partsNotIncluded:
            posted?.status === 'available' ? (posted.partsNotIncluded ?? 0) : 0,
          // Null: nothing bills this type, and nothing was found billed.
          invoiced:
            invoiced === null
              ? []
              : invoiced.status === 'ready'
                ? invoiced.totals.map((total) => ({
                    currency: total.currency,
                    amount: total.invoiced,
                  }))
                : null,
        };
      });
      // One record nobody may read leaves the whole figure out.
      const whole = (key: 'cost' | 'invoiced') => {
        const parts: CurrencyAmount[] = [];
        for (const one of read) {
          const amounts = one[key];
          if (!amounts) return null;
          parts.push(...amounts);
        }
        return added(parts);
      };
      return {
        entityId: type.entityId,
        status: 'ready',
        records: ids.length,
        invoiced: whole('invoiced'),
        cost: whole('cost'),
        partsNotIncluded: read.reduce(
          (total, one) => total + one.partsNotIncluded,
          0,
        ),
      };
    } catch {
      return said('withheld');
    }
  };

  return async (
    view: RequestRuntimeView,
    company: string,
    record: RecordKey,
  ): Promise<readonly LinkedTypeFigures[]> => {
    const figures: LinkedTypeFigures[] = [];
    for (const type of linkingCostTypes(view, record.entityId))
      figures.push(await figuresOf(view, company, type, record.recordId));
    return figures;
  };
}
