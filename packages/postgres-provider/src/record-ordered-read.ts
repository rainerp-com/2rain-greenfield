/**
 * SMALL-GAPS-271: what is ordered for one record and not billed yet, for the
 * page that shows its posted cost. Every figure is read through the signed-in
 * person's own queries; before that their right to every list the figure is
 * made of is asked, so the answer to somebody who lacks one is the same
 * whether or not anything is ordered. Whoever sees only their own orders or
 * bills is told nothing: a part would read as the whole. Anything refused,
 * withheld or incomplete answers `withheld`, never 0. It writes nothing.
 */
import { decimalUnits } from '../../canonical-model/src/line-stock.js';
import {
  type BoundOrderedCost,
  type BilledLine,
  type OrderedCostLine,
  orderedCostsFor,
  type RecordOrdered,
} from '../../canonical-model/src/ordered-cost.js';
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
import { cell, getOf, listOf, money } from './record-invoiced-read.js';

type Queries = Pick<
  SemanticQueryGateway,
  'invoke' | 'previewEligibility' | 'previewOwnRecordsOnly'
>;
interface RecordKey {
  readonly entityId: string;
  readonly recordId: string;
}
/** More ordered lines, or lines of the record, are said to be too many. */
export const MAXIMUM_ORDERED_LINES = 100;
const SCALE = 2;

const unavailable = (): never => {
  throw new Error('RECORD_ORDERED_UNAVAILABLE');
};
class TooMany extends Error {}

export function recordOrderedRead(queries: Queries) {
  /** Live records of a type whose link names this one, whole or not at all. */
  const naming = async (
    view: RequestRuntimeView,
    company: string,
    entityId: string,
    kind: 'referenceScope' | 'parentScope',
    relationId: string,
    recordId: string,
  ): Promise<readonly SemanticRecordDto[]> => {
    const queryId = listOf(entityId);
    const definition = registeredSemanticQueryFromPinnedView(view, queryId);
    if (
      definition?.queryType !== 'list' ||
      definition.sourceEntityId !== entityId ||
      definition.legalEntityScope?.cardinality !== 'exactlyOne'
    )
      return unavailable();
    const read = requireSharedListResult<SemanticRecordDto>(
      await queries.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId,
        arguments: {
          [definition.legalEntityScope.operand.parameterId]: company,
          includeArchived: false,
          list: {
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            cursor: null,
            matchMode: 'substring',
            pageSize: Math.min(
              definition.maximumResultCount,
              MAXIMUM_ORDERED_LINES,
            ),
            search: '',
            sort: [],
            relationLabels: [],
            [kind]: { relationId, recordId },
          } as unknown as ImmutableJsonValue,
        },
      }),
    );
    if (read.listCoverage.hasMore) throw new TooMany();
    return read.records;
  };
  /** One record with the records these links of it name. */
  const read = async (
    view: RequestRuntimeView,
    company: string,
    { entityId, recordId }: RecordKey,
    relationTargets: readonly string[] = [],
  ): Promise<SemanticRecordDto> => {
    const queryId = getOf(entityId);
    const definition = registeredSemanticQueryFromPinnedView(view, queryId);
    if (
      definition?.queryType !== 'get' ||
      definition.sourceEntityId !== entityId ||
      definition.legalEntityScope?.cardinality === 'nonEmptySet'
    )
      return unavailable();
    const result = await queries.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId,
      arguments: {
        recordId,
        includeArchived: true,
        ...(definition.legalEntityScope && {
          [definition.legalEntityScope.operand.parameterId]: company,
        }),
        ...(relationTargets.length && {
          relationTargets: [...relationTargets],
        }),
      },
    });
    const [row] = result.records;
    return result.outcome === 'exact' && row?.recordId === recordId
      ? row
      : unavailable();
  };
  const target = (row: SemanticRecordDto, relationId: string) =>
    row.relationLabels?.[relationId]?.recordId ?? null;
  const name = (row: SemanticRecordDto, fieldId: string | undefined) =>
    fieldId !== undefined && !row.withheldFieldIds?.includes(fieldId)
      ? ((row.values[fieldId] as string | null | undefined) ?? null)
      : null;

  /** Every list one figure is made of; all of them, and each one whole. */
  const mayKnow = async (
    view: RequestRuntimeView,
    company: string,
    bounds: readonly BoundOrderedCost[],
  ): Promise<boolean> => {
    const types = new Set(
      bounds.flatMap((bound) => [
        ...(bound.recordLine ? [bound.recordLine.entityId] : []),
        bound.orderEntityId,
        bound.lineEntityId,
        ...bound.bills.flatMap((bill) => [bill.entityId, bill.lineEntityId]),
      ]),
    );
    for (const entityId of types)
      for (const queryId of [getOf(entityId), listOf(entityId)])
        if (
          (await queries.previewEligibility(view, queryId, company)) !==
            'eligible' ||
          (await queries.previewOwnRecordsOnly(view, queryId, [company]))
        )
          return false;
    for (const { item } of bounds)
      if (
        item &&
        (await queries.previewEligibility(
          view,
          getOf(item.entityId),
          company,
        )) !== 'eligible'
      )
        return false;
    return true;
  };

  /** What standing bills say of one ordered line. */
  const billsFor = async (
    view: RequestRuntimeView,
    company: string,
    bound: BoundOrderedCost,
    lineId: string,
    record: RecordKey,
    currency: string,
  ) => {
    let units = 0n;
    let here = false;
    let elsewhere = false;
    let otherCurrency = false;
    for (const bill of bound.bills) {
      const seen = new Set<string>();
      for (const relationId of bill.orderRelationIds)
        for (const row of await naming(
          view,
          company,
          bill.lineEntityId,
          'referenceScope',
          relationId,
          lineId,
        )) {
          if (seen.has(row.recordId)) continue;
          seen.add(row.recordId);
          const line = await read(
            view,
            company,
            { entityId: bill.lineEntityId, recordId: row.recordId },
            [bill.parentRelationId, bill.costRelationId],
          );
          const header = await read(view, company, {
            entityId: bill.entityId,
            recordId: target(line, bill.parentRelationId) ?? unavailable(),
          });
          if (
            bill.notStanding.includes(
              cell(header, bill.stateFieldId) ?? unavailable(),
            )
          )
            continue;
          if (target(line, bill.costRelationId) !== record.recordId) {
            elsewhere = true;
            continue;
          }
          here = true;
          // Another currency takes its place too; it is not compared.
          if (cell(header, bill.currencyFieldId) !== currency)
            otherCurrency = true;
          else
            units += decimalUnits(
              cell(line, bill.amountFieldId) ?? unavailable(),
            );
        }
    }
    return { here, elsewhere, otherCurrency, units };
  };

  return async (
    view: RequestRuntimeView,
    company: string,
    record: RecordKey,
  ): Promise<RecordOrdered | null> => {
    const bounds = orderedCostsFor(
      view.projections.surface.payload,
      record.entityId,
    );
    if (!bounds.length) return null;
    try {
      if (!(await mayKnow(view, company, bounds))) return unavailable();
      const totals = new Map<string, bigint>();
      const lines: OrderedCostLine[] = [];
      const billed: BilledLine[] = [];
      let stocked = 0;
      let withoutAmount = 0;
      let billedElsewhere = 0;
      // One line may name the record by two links: it is ordered once.
      const counted = new Set<string>();
      // Lines share their order and their item: each is read once.
      const reads = new Map<string, Promise<SemanticRecordDto>>();
      const once = (key: RecordKey) => {
        const known = reads.get(key.recordId) ?? read(view, company, key);
        reads.set(key.recordId, known);
        return known;
      };
      for (const bound of bounds) {
        const named = bound.recordLine
          ? (
              await naming(
                view,
                company,
                bound.recordLine.entityId,
                'parentScope',
                bound.recordLine.parentRelationId,
                record.recordId,
              )
            ).map((line) => line.recordId)
          : [record.recordId];
        const ordered = (
          await inBatches(named, (recordId) =>
            naming(
              view,
              company,
              bound.lineEntityId,
              'referenceScope',
              bound.relationId,
              recordId,
            ),
          )
        )
          .flat()
          .filter(({ recordId }) => !counted.has(recordId));
        if (counted.size + ordered.length > MAXIMUM_ORDERED_LINES)
          throw new TooMany();
        for (const { recordId } of ordered) counted.add(recordId);
        const facts = await inBatches(ordered, async (row) => {
          const line = await read(
            view,
            company,
            { entityId: bound.lineEntityId, recordId: row.recordId },
            [
              bound.parentRelationId,
              ...(bound.item ? [bound.item.relationId] : []),
            ],
          );
          const order = await once({
            entityId: bound.orderEntityId,
            recordId: target(line, bound.parentRelationId) ?? unavailable(),
          });
          if (
            order.archived ||
            !bound.stateIds.includes(
              cell(order, bound.stateFieldId) ?? unavailable(),
            )
          )
            return null;
          const itemId = bound.item && target(line, bound.item.relationId);
          if (
            bound.item &&
            itemId &&
            cell(
              await once({ entityId: bound.item.entityId, recordId: itemId }),
              bound.item.policyFieldId,
            ) === bound.item.stockedOptionId
          )
            return 'stocked' as const;
          const amount = cell(line, bound.amountFieldId);
          if (amount === null) return 'withoutAmount' as const;
          const currency = cell(order, bound.currencyFieldId) ?? unavailable();
          const bills = await billsFor(
            view,
            company,
            bound,
            row.recordId,
            record,
            currency,
          );
          return {
            ...bills,
            line: {
              orderEntityId: bound.orderEntityId,
              orderId: order.recordId,
              order: name(order, bound.orderNameFieldId) ?? 'Order',
              line: name(line, bound.lineNameFieldId),
              currency,
              amount: money(decimalUnits(amount), SCALE),
            },
          };
        });
        for (const fact of facts) {
          if (fact === null) continue;
          if (fact === 'stocked') stocked += 1;
          else if (fact === 'withoutAmount') withoutAmount += 1;
          else if (fact.here)
            billed.push({
              ...fact.line,
              billed: money(fact.units, SCALE),
              ...(fact.otherCurrency && { otherCurrency: true as const }),
            });
          else {
            if (fact.elsewhere) billedElsewhere += 1;
            lines.push(fact.line);
            totals.set(
              fact.line.currency,
              (totals.get(fact.line.currency) ?? 0n) +
                decimalUnits(fact.line.amount),
            );
          }
        }
      }
      return {
        status: 'ready',
        totals: [...totals]
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([currency, units]) => ({
            currency,
            amount: money(units, SCALE),
          })),
        lines,
        billed,
        stocked,
        withoutAmount,
        billedElsewhere,
      };
    } catch (error) {
      return { status: error instanceof TooMany ? 'tooMany' : 'withheld' };
    }
  };
}
