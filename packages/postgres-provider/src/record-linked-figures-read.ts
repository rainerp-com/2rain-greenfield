/**
 * COST-MANY-1: the figures of the records that link to one record, by record
 * type: a unit shows what its rentals were invoiced beside what its repairs
 * cost. Only types that collect cost, only over their own stored links.
 *
 * Nothing is posted, moved or stored. Every figure is read through the
 * signed-in person's own queries, the same ones the linked record's own page
 * uses, so a cost is never seen here by somebody who could not see it there.
 * A linked record counts once, also when two of its links name this record,
 * and only with its OWN cost: what links to it in turn is not added, and what
 * its lines took for the record on this page is counted there and not here.
 */
import type { ledgerCostObjectCatalog } from '../../canonical-model/src/ledger-cost-object.js';
import { decimalUnits } from '../../canonical-model/src/line-stock.js';
import { BOOKING_USAGE_BINDING } from '../../canonical-model/src/booking.js';
import type {
  CurrencyAmount,
  LeftOutType,
  LinkedFigures,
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
  MAXIMUM_RELATION_TARGETS,
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { inBatches } from './line-stock-position-read.js';
import {
  billedTo,
  money,
  type recordInvoicedRead,
} from './record-invoiced-read.js';

/**
 * More linked records of one type are said to be too many, never cut off; and
 * the bookings of more records than this are said not to be known.
 */
export const MAXIMUM_LINKED_RECORDS = 50;

type Queries = Pick<SemanticQueryGateway, 'invoke' | 'previewEligibility'>;
interface RecordKey {
  readonly entityId: string;
  readonly recordId: string;
}
interface LinkingType {
  readonly entityId: string;
  /** Absent: the release has no read of the whole record. */
  readonly getQueryId: string | undefined;
  readonly relationIds: readonly string[];
}

const unavailable = (): never => {
  throw new Error('LINKED_FIGURES_UNAVAILABLE');
};
const listOf = (entityId: string) =>
  `${entityId.replace(':entity.', ':query.')}_list`;

interface Link {
  readonly from: string;
  readonly to: string;
  readonly relationId: string;
  /** What is posted for the linking record is posted to the one it names. */
  readonly posts: boolean;
}

/**
 * The links people make between records, read from the release, and the type
 * each line table belongs to.
 */
function linksOf(view: RequestRuntimeView): {
  readonly links: readonly Link[];
  readonly headerOf: ReadonlyMap<string, string>;
} {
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
              readonly archiveBehavior?: string;
            }[];
          };
        }[];
      }
    ).operations ?? [];
  const surfaces =
    (
      view.projections.surface.payload as {
        surfaces?: readonly {
          readonly composition?: {
            readonly children?: readonly {
              readonly parent?: {
                readonly ownership?: string;
                readonly relationId?: string;
              };
            }[];
          };
        }[];
      }
    ).surfaces ?? [];
  // A record's own lines are the record.
  const own = new Set(
    surfaces.flatMap(({ composition }) =>
      (composition?.children ?? []).flatMap(({ parent }) =>
        parent?.ownership === 'parentScopedChild' && parent.relationId
          ? [parent.relationId]
          : [],
      ),
    ),
  );
  const costs = new Set<string>();
  const posting = (value: unknown, cost = false): void => {
    if (typeof value === 'string') {
      if (cost) costs.add(value);
    } else if (typeof value === 'object' && value !== null)
      for (const [key, part] of Object.entries(value))
        posting(part, cost || key.startsWith('costObject'));
  };
  posting(operations);
  const links = new Map<string, Link>();
  const headerOf = new Map<string, string>();
  for (const { effect, inputContract } of operations) {
    const from = effect?.entity?.targetId;
    if (effect?.kind !== 'createRecordEffect' || !from) continue;
    for (const relation of inputContract?.relationInputs ?? [])
      if (relation.targetEntityId && own.has(relation.relationId))
        headerOf.set(from, relation.targetEntityId);
      else if (relation.targetEntityId)
        links.set(relation.relationId, {
          from,
          to: relation.targetEntityId,
          relationId: relation.relationId,
          posts:
            costs.has(relation.relationId) ||
            // A stock slip or its return.
            relation.archiveBehavior === 'retainReference',
        });
  }
  return { links: [...links.values()], headerOf };
}

interface BookingSlot {
  readonly slotId: string;
  readonly owner: string;
  /** The type a booking names, or the type of a unit it takes from a class. */
  readonly resource: string;
  readonly member: string | undefined;
}
function bookingSlots(view: RequestRuntimeView): readonly BookingSlot[] {
  const slots = new Map<string, BookingSlot>();
  for (const { booking } of (
    view.projections.operation.payload as {
      operations?: readonly {
        readonly booking?: {
          readonly slotId?: string;
          readonly ownerEntity?: string;
          readonly resourceEntity?: string;
          readonly memberEntity?: string;
        };
      }[];
    }
  ).operations ?? [])
    if (booking?.slotId && booking.ownerEntity && booking.resourceEntity)
      slots.set(booking.slotId, {
        slotId: booking.slotId,
        owner: booking.ownerEntity,
        resource: booking.resourceEntity,
        member: booking.memberEntity ?? slots.get(booking.slotId)?.member,
      });
  return [...slots.values()];
}
const books = (slot: BookingSlot, entityId: string) =>
  slot.resource === entityId || slot.member === entityId;

/**
 * The other cost-collecting types whose records can link to this type, and
 * every type that belongs here in some way and is not counted, with why.
 */
export function linkingCostTypes(
  view: RequestRuntimeView,
  entityId: string,
): {
  readonly types: readonly LinkingType[];
  readonly leftOut: readonly LeftOutType[];
} {
  const collecting = new Map<string, string | undefined>(
    (
      (
        view.projections.query.payload as {
          ledgerCostObjects?: ReturnType<typeof ledgerCostObjectCatalog>;
        }
      ).ledgerCostObjects?.types ?? []
    ).map((type) => [type.entityId, type.read?.queryId]),
  );
  if (collecting.size < 2 || !collecting.has(entityId))
    return { types: [], leftOut: [] };
  const { links, headerOf } = linksOf(view);
  const direct = links.filter((link) => link.to === entityId);
  const types = [...collecting].flatMap(([from, getQueryId]) => {
    const relationIds = direct
      .filter((link) => link.from === from)
      .map((link) => link.relationId)
      .sort();
    // A type that links to itself is left out: a record could count itself.
    return relationIds.length && from !== entityId
      ? [{ entityId: from, getQueryId, relationIds }]
      : [];
  });
  if (!types.length) return { types, leftOut: [] };
  const leftOut = new Map<string, LeftOutType['reason']>();
  for (const { from, posts } of direct)
    if (from === entityId) leftOut.set(from, 'itself');
    else if (!collecting.has(from) && !posts) leftOut.set(from, 'noCost');
  // Lines that name a record belong to their own record, and that is the type
  // people know. What is only posted for a record (an invoice line, a slip)
  // does not make its document a linked record.
  const typeOf = ({ from, posts }: Link) =>
    posts ? from : (headerOf.get(from) ?? from);
  const reached = new Set([
    entityId,
    ...direct.flatMap((link) => [link.from, typeOf(link)]),
  ]);
  for (const slot of bookingSlots(view))
    if (books(slot, entityId) && !reached.has(slot.owner))
      leftOut.set(slot.owner, 'booksOnly');
  for (const at of reached)
    for (const link of links) {
      const from = typeOf(link);
      if (link.to !== at || reached.has(from)) continue;
      reached.add(from);
      // A type that neither collects cost nor is billed holds no figure.
      if (
        (collecting.has(from) || billedTo(view, from).size) &&
        !leftOut.has(from)
      )
        leftOut.set(from, 'chain');
    }
  return {
    types,
    leftOut: [...leftOut]
      .map(([from, reason]) => ({ entityId: from, reason }))
      .sort((a, b) => (a.entityId < b.entityId ? -1 : 1)),
  };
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

interface BookingAnswer {
  readonly bookingId: string;
  readonly slotId: string;
  readonly state: string;
  readonly resourceId?: string | null;
}
const EVER = { from: '0001-01-01T00:00:00Z', until: '9999-12-30T00:00:00Z' };
/** The read of one record's own bookings, where the release has one. */
function usageQueryOf(view: RequestRuntimeView, entityId: string) {
  const found = (
    view.projections.query.payload as {
      queries?: readonly {
        readonly queryId: string;
        readonly sourceEntityId?: string;
        readonly lifecycle?: string;
        readonly readModel?: {
          readonly binding?: string;
          readonly resultFields?: { readonly usage?: string };
        } | null;
      }[];
    }
  ).queries?.find(
    (query) =>
      query.sourceEntityId === entityId &&
      query.lifecycle === 'active' &&
      query.readModel?.binding === BOOKING_USAGE_BINDING &&
      query.readModel.resultFields?.usage,
  );
  return (
    found && {
      queryId: found.queryId,
      fieldId: found.readModel!.resultFields!.usage!,
      scope: registeredSemanticQueryFromPinnedView(view, found.queryId)
        ?.legalEntityScope,
    }
  );
}

export function recordLinkedFiguresRead(
  queries: Queries,
  invoicedOf: ReturnType<typeof recordInvoicedRead>,
) {
  /**
   * The records of one type, or null when there are too many: those that link
   * here by any of `scopes`, or every one when there is no scope.
   */
  const recordIds = async (
    view: RequestRuntimeView,
    company: string,
    entityId: string,
    scopes: readonly (
      { readonly relationId: string; readonly recordId: string } | undefined
    )[],
    left: readonly string[] = [],
  ): Promise<readonly string[] | null> => {
    const queryId = listOf(entityId);
    const definition = registeredSemanticQueryFromPinnedView(view, queryId);
    if (
      definition?.queryType !== 'list' ||
      definition.sourceEntityId !== entityId ||
      definition.legalEntityScope?.cardinality !== 'exactlyOne'
    )
      return unavailable();
    const ids: string[] = [];
    for (const scope of scopes) {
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
                ...(scope && { referenceScope: scope }),
              } as unknown as ImmutableJsonValue,
            },
          }),
        );
        const applied = read.listCoverage.referenceScope;
        if (
          applied?.relationId !== scope?.relationId ||
          applied?.recordId !== scope?.recordId ||
          read.records.some((row) => row.entityId !== entityId)
        )
          return unavailable();
        // Two links of one record to this one are still one record.
        for (const { recordId } of read.records)
          if (!ids.includes(recordId) && !left.includes(recordId))
            ids.push(recordId);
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

  /**
   * Bookings of this record by records of one type that do not link to it,
   * through the bookings read the person may use on those records' own pages.
   * A live booking says what it booked. An ended one does not, so it is never
   * guessed: the answer is then not certain, unless its record names another
   * record of this type, where it is counted by the rule the page states.
   */
  const unlinkedBookings = async (
    view: RequestRuntimeView,
    company: string,
    type: LinkingType,
    record: RecordKey,
    linked: readonly string[],
  ): Promise<NonNullable<LinkedTypeFigures['unlinkedBookings']>> => {
    const unknown = { known: 0, certain: false };
    const slots = new Map(
      bookingSlots(view)
        .filter((slot) => slot.owner === type.entityId)
        .map((slot) => [slot.slotId, slot]),
    );
    const usage = usageQueryOf(view, type.entityId);
    if (!usage) return unknown;
    try {
      if (
        (await queries.previewEligibility(view, usage.queryId, company)) !==
        'eligible'
      )
        return unknown;
      const ids = await recordIds(
        view,
        company,
        type.entityId,
        [undefined],
        linked,
      );
      if (!ids) return unknown;
      const read = async (recordId: string, ask: ImmutableJsonValue) => {
        const result = await queries.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: usage.queryId,
          arguments: {
            recordId,
            ...(usage.scope && {
              [usage.scope.operand.parameterId]:
                usage.scope.cardinality === 'exactlyOne' ? company : [company],
            }),
            usage: ask,
          },
        });
        const row = result.records[0];
        const answer = row?.values[usage.fieldId] as
          { readonly bookings?: readonly BookingAnswer[] } | undefined;
        if (
          result.outcome !== 'exact' ||
          row?.recordId !== recordId ||
          !Array.isArray(answer?.bookings)
        )
          return unavailable();
        return answer.bookings;
      };
      const namesAnother = async (recordId: string) => {
        if (!type.getQueryId) return false;
        const scope = registeredSemanticQueryFromPinnedView(
          view,
          type.getQueryId,
        )?.legalEntityScope;
        const relations = type.relationIds.slice(0, MAXIMUM_RELATION_TARGETS);
        const [row] = (
          await queries.invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: type.getQueryId,
            arguments: {
              recordId,
              includeArchived: true,
              relationTargets: relations,
              ...(scope && { [scope.operand.parameterId]: company }),
            },
          })
        ).records;
        if (row?.recordId !== recordId) return unavailable();
        const named = relations.map(
          (relationId) => row.relationLabels?.[relationId]?.recordId,
        );
        return (
          !named.includes(record.recordId) && named.some((id) => id != null)
        );
      };
      const found = await inBatches(ids, async (recordId) => {
        try {
          const could = (await read(recordId, EVER)).filter(
            ({ state, slotId }) => {
              const slot = slots.get(slotId);
              // A role this release no longer has could have booked anything.
              return (
                state !== 'cancelled' && (!slot || books(slot, record.entityId))
              );
            },
          );
          if (!could.length) return { known: 0, certain: true };
          const live = new Map(
            (await read(recordId, { live: true })).map((booking) => [
              booking.bookingId,
              booking,
            ]),
          );
          const said = could.map(({ bookingId, slotId }) =>
            slots.get(slotId)?.resource === record.entityId
              ? live.get(bookingId)?.resourceId
              : undefined,
          );
          const known = said.filter((id) => id === record.recordId).length;
          const ended = could.filter(({ bookingId }) => !live.has(bookingId));
          const unsaid = said.filter((id) => !id).length;
          return {
            known,
            certain:
              !unsaid ||
              (unsaid === ended.length && (await namesAnother(recordId))),
          };
        } catch {
          return unknown;
        }
      });
      return {
        known: found.reduce((total, one) => total + one.known, 0),
        certain: found.every((one) => one.certain),
      };
    } catch {
      return unknown;
    }
  };

  const figuresOf = async (
    view: RequestRuntimeView,
    company: string,
    type: LinkingType,
    record: RecordKey,
  ): Promise<LinkedTypeFigures> => {
    const { getQueryId, relationIds } = type;
    const booking = bookingSlots(view).some(
      (slot) => slot.owner === type.entityId && books(slot, record.entityId),
    );
    const said = (status: 'withheld' | 'tooMany'): LinkedTypeFigures => ({
      entityId: type.entityId,
      relationIds,
      ...(booking && { unlinkedBookings: { known: 0, certain: false } }),
      status,
      records: 0,
      invoiced: null,
      cost: null,
      partsNotIncluded: 0,
      putBacksWaiting: 0,
    });
    if (!getQueryId) return said('withheld');
    try {
      // Asked before anything is looked for: the answer to somebody who may
      // not open these records is the same whether or not there are any.
      for (const queryId of [getQueryId, listOf(type.entityId)])
        if (
          (await queries.previewEligibility(view, queryId, company)) !==
          'eligible'
        )
          return said('withheld');
      const ids = await recordIds(
        view,
        company,
        type.entityId,
        relationIds.map((relationId) => ({
          relationId,
          recordId: record.recordId,
        })),
      );
      if (!ids) return said('tooMany');
      const scope = registeredSemanticQueryFromPinnedView(
        view,
        getQueryId,
      )?.legalEntityScope;
      if (scope?.cardinality === 'nonEmptySet') return said('withheld');
      const read = await inBatches(ids, async (linkedId) => {
        const result = await queries.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: getQueryId,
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
        // PARTS-BY-SECTION-1: what its lines took for the very record this
        // table stands on is that record's own cost already.
        const { partsFor } = row;
        const here = (currency: string) =>
          partsFor?.status === 'available' && !partsFor.own
            ? partsFor.parts
                .filter(
                  (one) =>
                    one.record === record.recordId && one.currency === currency,
                )
                .reduce((total, one) => total + decimalUnits(one.amount), 0n)
            : 0n;
        return {
          cost:
            posted?.status === 'available' &&
            posted.totals &&
            partsFor?.status !== 'withheld'
              ? posted.totals.map(({ currency, cost }) => ({
                  currency,
                  amount: money(
                    decimalUnits(cost) - here(currency),
                    cost.split('.')[1]?.length ?? 0,
                  ),
                }))
              : null,
          partsNotIncluded:
            posted?.status === 'available' ? (posted.partsNotIncluded ?? 0) : 0,
          putBacksWaiting:
            posted?.status === 'available' ? (posted.putBacksWaiting ?? 0) : 0,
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
      const count = (key: 'partsNotIncluded' | 'putBacksWaiting') =>
        read.reduce((total, one) => total + one[key], 0);
      return {
        entityId: type.entityId,
        relationIds,
        ...(booking && {
          unlinkedBookings: await unlinkedBookings(
            view,
            company,
            type,
            record,
            ids,
          ),
        }),
        status: 'ready',
        records: ids.length,
        invoiced: whole('invoiced'),
        cost: whole('cost'),
        partsNotIncluded: count('partsNotIncluded'),
        putBacksWaiting: count('putBacksWaiting'),
      };
    } catch {
      return said('withheld');
    }
  };

  return async (
    view: RequestRuntimeView,
    company: string,
    record: RecordKey,
  ): Promise<LinkedFigures> => {
    const { types, leftOut } = linkingCostTypes(view, record.entityId);
    const figures: LinkedTypeFigures[] = [];
    for (const type of types)
      figures.push(await figuresOf(view, company, type, record));
    return { types: figures, leftOut };
  };
}
