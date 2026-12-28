/**
 * SMALL-GAPS-271: what is ordered for one record and not billed yet, for the
 * page that shows its posted cost. Every figure is read through the signed-in
 * person's own queries; before that their right to every list the figure is
 * made of is asked, so the answer to somebody who lacks one is the same
 * whether or not anything is ordered. Whoever sees only their own orders or
 * bills is told nothing: a part would read as the whole. Anything refused,
 * withheld or incomplete answers `withheld`, never 0. It writes nothing.
 */
import {
  decimalUnits,
  unitsDecimal,
} from '../../canonical-model/src/line-stock.js';
import {
  type BilledLine,
  type BilledPart,
  type BoundOrderedCost,
  type CountedIn,
  type OrderedCostLine,
  orderedCostsFor,
  type RecordOrdered,
  stillOrdered,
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
  MAXIMUM_RELATION_TARGETS,
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { inBatches } from './line-stock-position-read.js';
import { cell, getOf, listOf, money } from './record-invoiced-read.js';
import { unitCode } from './unit-factors-read.js';

type Queries = Pick<
  SemanticQueryGateway,
  'invoke' | 'previewEligibility' | 'previewOwnRecordsOnly'
>;
interface RecordKey {
  readonly entityId: string;
  readonly recordId: string;
}
type Once = (key: RecordKey) => Promise<SemanticRecordDto>;
type Credit = NonNullable<BoundOrderedCost['credits']>[number];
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
  /** One record with the records at most so many links of it name. */
  const readSome = async (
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
  /** ORDERED-PARTS-1: the same for any number of links, asked in groups. */
  const read = async (
    view: RequestRuntimeView,
    company: string,
    key: RecordKey,
    links: readonly string[] = [],
  ): Promise<SemanticRecordDto> => {
    const first = await readSome(
      view,
      company,
      key,
      links.slice(0, MAXIMUM_RELATION_TARGETS),
    );
    let { relationLabels } = first;
    for (
      let at = MAXIMUM_RELATION_TARGETS;
      at < links.length;
      at += MAXIMUM_RELATION_TARGETS
    )
      relationLabels = {
        ...relationLabels,
        ...(
          await readSome(
            view,
            company,
            key,
            links.slice(at, at + MAXIMUM_RELATION_TARGETS),
          )
        ).relationLabels,
      };
    return relationLabels ? { ...first, relationLabels } : first;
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
        ...[...bound.bills, ...(bound.credits ?? [])].flatMap((paper) => [
          paper.entityId,
          paper.lineEntityId,
        ]),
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

  /** The quantity of a line in this unit; null: it says none in it. */
  const quantityIn = (
    row: SemanticRecordDto,
    counted: CountedIn | undefined,
    unit: string | null,
  ): bigint | null => {
    const value = counted && cell(row, counted.fieldId);
    const own = counted && unitCode(cell(row, counted.unitFieldId));
    // LAST-RULES-1: “Pcs” and “pcs” are one unit, as in every unit block.
    return value && own && own === unitCode(unit) ? decimalUnits(value) : null;
  };

  /** One line of a paper with the paper; null: that is not issued, or void. */
  const standing = async (
    view: RequestRuntimeView,
    company: string,
    paper: BoundOrderedCost['bills'][number] | Credit,
    recordId: string,
    links: readonly string[],
    /** Lines share their paper: it is read once for the page. */
    once: Once,
  ) => {
    const line = await read(
      view,
      company,
      { entityId: paper.lineEntityId, recordId },
      [paper.parentRelationId, paper.costRelationId, ...links],
    );
    const header = await once({
      entityId: paper.entityId,
      recordId: target(line, paper.parentRelationId) ?? unavailable(),
    });
    return paper.notStanding.includes(
      cell(header, paper.stateFieldId) ?? unavailable(),
    )
      ? null
      : {
          line,
          currency: cell(header, paper.currencyFieldId) ?? unavailable(),
          amount: decimalUnits(
            cell(line, paper.amountFieldId) ?? unavailable(),
          ),
          /** The first of these links that is set: a line stands for one. */
          names: links.map((link) => target(line, link)).find(Boolean) ?? null,
          forRecord: target(line, paper.costRelationId),
        };
  };

  /** What standing bills, less their credits, say of one ordered line. */
  const billsFor = async (
    view: RequestRuntimeView,
    company: string,
    bound: BoundOrderedCost,
    lineId: string,
    record: RecordKey,
    currency: string,
    unit: string | null,
    /** Credit lines that give nothing back, over the whole page. */
    aside: Set<string>,
    once: Once,
  ) => {
    const parts: BilledPart[] = [];
    let credited = 0n;
    let elsewhere = false;
    let otherCurrency = false;
    let priceOnly = false;
    for (const bill of bound.bills) {
      const seen = new Set<string>();
      for (const relationId of bill.orderRelationIds)
        for (const { recordId } of await naming(
          view,
          company,
          bill.lineEntityId,
          'referenceScope',
          relationId,
          lineId,
        )) {
          if (seen.has(recordId)) continue;
          seen.add(recordId);
          const billed = await standing(
            view,
            company,
            bill,
            recordId,
            bill.orderRelationIds,
            once,
          );
          if (!billed || billed.names !== lineId) continue;
          if (billed.forRecord !== record.recordId) {
            elsewhere = true;
            continue;
          }
          let { amount } = billed;
          let quantity = quantityIn(billed.line, bill.quantity, unit);
          const back = new Set<string>();
          for (const credit of bound.credits ?? []) {
            const links = credit.billRelations
              .filter((link) => link.lineEntityId === bill.lineEntityId)
              .map((link) => link.relationId);
            for (const link of links)
              for (const row of await naming(
                view,
                company,
                credit.lineEntityId,
                'referenceScope',
                link,
                recordId,
              )) {
                if (back.has(row.recordId)) continue;
                back.add(row.recordId);
                const given = await standing(
                  view,
                  company,
                  credit,
                  row.recordId,
                  credit.billRelations.map((one) => one.relationId),
                  once,
                );
                if (!given || given.names !== recordId) continue;
                if (
                  given.forRecord !== record.recordId ||
                  given.currency !== billed.currency
                ) {
                  aside.add(row.recordId);
                  continue;
                }
                amount -= given.amount;
                if (billed.currency === currency) credited += given.amount;
                // A credit that says no quantity in this unit is for the
                // price: nothing came back, so nothing is ordered again.
                const less = quantityIn(given.line, credit.quantity, unit);
                if (less === null) priceOnly = true;
                else if (quantity !== null) quantity -= less;
              }
          }
          // Another currency takes its place too, while anything of it stands;
          // the two are not compared.
          if (billed.currency === currency) parts.push({ amount, quantity });
          else if (amount !== 0n) otherCurrency = true;
        }
    }
    return { parts, credited, elsewhere, otherCurrency, priceOnly };
  };

  /** Standing credit lines for the record that name no line of a bill. */
  const looseCredits = async (
    view: RequestRuntimeView,
    company: string,
    credits: readonly Credit[],
    record: RecordKey,
    aside: Set<string>,
    once: Once,
  ) => {
    for (const credit of credits) {
      const rows = await naming(
        view,
        company,
        credit.lineEntityId,
        'referenceScope',
        credit.costRelationId,
        record.recordId,
      );
      await inBatches(rows, async ({ recordId }) => {
        const given = await standing(
          view,
          company,
          credit,
          recordId,
          credit.billRelations.map((one) => one.relationId),
          once,
        );
        if (given?.names === null) aside.add(recordId);
      });
    }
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
      const aside = new Set<string>();
      const stages = new Map<string, Set<string>>();
      // One line may name the record by two links: it is ordered once.
      const counted = new Set<string>();
      // Lines share their order, their item and their bill: each is read once.
      const reads = new Map<string, Promise<SemanticRecordDto>>();
      const once: Once = (key) => {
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
          const unit =
            (bound.quantity &&
              cell(line, bound.quantity.unitFieldId)?.trim()) ||
            null;
          const bills = await billsFor(
            view,
            company,
            bound,
            row.recordId,
            record,
            currency,
            unit,
            aside,
            once,
          );
          const whole = decimalUnits(amount);
          return {
            ...bills,
            ...stillOrdered(
              whole,
              quantityIn(line, bound.quantity, unit),
              bills.parts,
            ),
            unit,
            line: {
              orderEntityId: bound.orderEntityId,
              orderId: order.recordId,
              order: name(order, bound.orderNameFieldId) ?? 'Order',
              line: name(line, bound.lineNameFieldId),
              currency,
              amount: money(whole, SCALE),
            },
          };
        });
        for (const fact of facts) {
          if (fact === null) continue;
          if (fact === 'stocked') stocked += 1;
          else if (fact === 'withoutAmount') withoutAmount += 1;
          else {
            // A bill in another currency takes the whole line's place.
            const rest = fact.otherCurrency ? 0n : fact.rest;
            const named = fact.otherCurrency || fact.parts.length > 0;
            if (named)
              billed.push({
                ...fact.line,
                billed: money(fact.billed, SCALE),
                rest: money(rest, SCALE),
                ...(fact.credited && {
                  credited: money(fact.credited, SCALE),
                }),
                ...(fact.counted && {
                  counted: {
                    ordered: unitsDecimal(fact.counted.ordered),
                    billed: unitsDecimal(fact.counted.billed),
                    unit: fact.unit!,
                    ...(fact.priceOnly && { priceOnly: true as const }),
                  },
                }),
                ...(fact.otherCurrency && { otherCurrency: true as const }),
              });
            if (named && rest === 0n) continue;
            if (fact.elsewhere) billedElsewhere += 1;
            lines.push({ ...fact.line, amount: money(rest, SCALE) });
            const { orderEntityId, currency } = fact.line;
            totals.set(currency, (totals.get(currency) ?? 0n) + rest);
            stages.set(
              orderEntityId,
              new Set([
                ...(stages.get(orderEntityId) ?? []),
                ...bound.stateIds,
              ]),
            );
          }
        }
      }
      const credits = new Map(
        bounds.flatMap((bound) =>
          (bound.credits ?? []).map((credit) => [credit.entityId, credit]),
        ),
      );
      if (lines.length || billed.length)
        await looseCredits(
          view,
          company,
          [...credits.values()],
          record,
          aside,
          once,
        );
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
        creditsAside: aside.size,
        stages: [...stages].map(([orderEntityId, ids]) => ({
          orderEntityId,
          stateIds: [...ids],
        })),
      };
    } catch (error) {
      return { status: error instanceof TooMany ? 'tooMany' : 'withheld' };
    }
  };
}
