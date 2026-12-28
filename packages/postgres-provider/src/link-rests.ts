/**
 * LINK-SET-LATER slice 3: does something really stand on this record? The
 * design says which kinds of thing rest on a link (`link-later.ts`); this asks
 * the record for them, in the write's transaction, once its row is held. What
 * is voided, cancelled by its own mark, archived or given back stands no more.
 *
 * Whoever issues, bills, ships, books or signs takes the record's row first, so
 * of two at once one waits: either it finds the link changed, or this finds
 * what it did.
 */
import type { PoolClient } from 'pg';

import { documentGenerationSchemas } from '../../canonical-model/src/document-generation.js';
import {
  exchangeAsksOf,
  exchangeOpens,
} from '../../canonical-model/src/exchange-asks.js';
import { decimalUnits } from '../../canonical-model/src/line-stock.js';
import type { OpenedRecordDefinition } from '../../canonical-model/src/opened-record-schema.js';
import type { LinkRest } from '../../canonical-model/src/link-later.js';
import {
  holdsMoney,
  isHeldMoney,
  isOpenItemTargetIssue,
  type OpenItemTypeBinding,
} from '../../canonical-model/src/open-item.js';
import { CanonicalIdSchema } from '../../canonical-model/src/schemas.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { registeredSemanticQueryFromPinnedView } from '../../runtime/src/semantic-query-gateway.js';
import { billingPlansIn } from './billing-quote.js';
import { overStates, standsSql } from './docgen-per-linked.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import { heldForLines, slipLinesOf } from './line-stock-hold.js';
import {
  frozenLineStockBindings,
  lineStockMachines,
  LineStockStorage,
  waitingSlipNames,
} from './line-stock-guard.js';

type Entity = StorageTargetPayloadV1['entities'][number];
type View = Pick<RequestRuntimeView, 'projections'>;

/**
 * Every kind, and what of it the reads below can find. A kind the design asks
 * for has a row here or this does not compile: none is ever taken as "nothing
 * stands" because nobody looked.
 */
const READS = {
  /** This record as what a button or a step made, writing this very link:
   * `docgen_raised_records`, or its filled link back. */
  from: ['from'],
  /** Made out of it (`docgen_raised_records`, records a step opened), drafts
   * of bills, and any live record that names it and the one it names now. */
  made: ['made', 'drafted', 'named'],
  /** `open_item_supplied_lines`, and bills that name it. */
  billed: ['billed'],
  /** Money held for it, issued or in draft. */
  paid: ['paid', 'paying'],
  /** `ledger_entries` without a reversal. */
  posted: ['posted'],
  /** Emails handed over, sent or unknown. */
  sent: ['sent'],
  /** Complete signatures, a customer's approval. */
  signed: ['signed'],
  /** `booking_commitments` and `record_holds`. */
  booked: ['booked', 'out', 'used', 'held'],
  /** Movements that are not back, slips, stock kept for a line, and what
   * another document counts of its lines (`progress_allocations`). */
  stock: ['taken', 'waiting', 'kept', 'counted'],
} as const satisfies Readonly<Record<LinkRest, readonly string[]>>;
type How = (typeof READS)[LinkRest][number];
const KIND_OF = new Map<How, LinkRest>(
  (Object.keys(READS) as LinkRest[]).flatMap((kind) =>
    READS[kind].map((how) => [how, kind] as const),
  ),
);

/** One thing that stands there. The record is named only by who may open it. */
export interface FoundRest {
  readonly how: How;
  readonly entityId?: string;
  readonly recordId?: string;
}
/** The link that is about to change, and what it names now. */
export interface ChangedLink {
  readonly relationId: string;
  readonly targetEntityId: string;
  readonly now: string | null;
}

const GenerationsSchema =
  documentGenerationSchemas(CanonicalIdSchema).documentGenerations.unwrap();
const generationsOf = (view: View) => {
  const { documentGenerations } = view.projections.surface.payload as {
    readonly documentGenerations?: unknown;
  };
  return documentGenerations === undefined
    ? []
    : GenerationsSchema.parse(documentGenerations);
};

/** Every record a step of this design opens by itself, the one an exchange is
 * written down as included. */
const openingsOf = (view: View): readonly OpenedRecordDefinition[] =>
  parsePinnedOperationCatalog(view.projections.operation.payload).flatMap(
    (op) => {
      if (op.lifecycle !== 'active') return [];
      const written = exchangeAsksOf(op)?.record;
      return [
        ...(op.opens ? [op.opens] : []),
        ...(written ? [exchangeOpens(written)] : []),
      ];
    },
  );

/** Money documents, by the type their engine moves. */
interface Paper {
  readonly stateFieldId: string;
  readonly draft: string;
  readonly over: readonly string[];
  readonly held: boolean;
}
function papersOf(view: View): ReadonlyMap<string, Paper> {
  const papers = new Map<string, Paper>();
  for (const op of parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ))
    if (op.lifecycle === 'active' && 'openItem' in op && op.openItem) {
      const binding = op.openItem as unknown as {
        readonly item?: OpenItemTypeBinding;
        readonly issue?: { readonly item?: OpenItemTypeBinding };
      };
      const item = binding.issue?.item ?? binding.item;
      if (!item?.states) continue;
      papers.set(item.entityId, {
        stateFieldId: item.stateFieldId,
        draft: item.states.draft,
        // Held money is settled from its first day; given back, it is void.
        over: [item.states.void],
        held:
          isHeldMoney(item) ||
          // BILL-CONTROL-1: and money paid to a supplier before the bill.
          (isOpenItemTargetIssue(op.openItem) && holdsMoney(op.openItem)) ||
          papers.get(item.entityId)?.held === true,
      });
    }
  return papers;
}

/** The type a table belongs to: itself, or the record its lines are on. */
const headerOf = (storage: StorageTargetPayloadV1, entityId: string) =>
  storage.relations.find(
    (one) =>
      one.sourceEntityId === entityId && one.ownership === 'parentScopedChild',
  )?.targetEntityId ?? entityId;

/** Whether anything in this design bills records of these types: a button, a
 * collected bill, a rate plan, or an invoice typed by hand that names them.
 * What nothing bills was free. */
const billsRecordsOf = (
  view: View,
  storage: StorageTargetPayloadV1,
  types: ReadonlySet<string>,
): boolean =>
  generationsOf(view).some(
    ({ sourceEntityId, target }) =>
      (target.kind === 'bill' && types.has(sourceEntityId)) ||
      (target.kind === 'collect' &&
        target.sources.some((one) => types.has(one.entityId))),
  ) ||
  billingPlansIn(view.projections.surface.payload).some(
    ({ bindings }) =>
      !!bindings &&
      types.has(
        registeredSemanticQueryFromPinnedView(
          view as never,
          bindings.quoteQueryId,
        )?.sourceEntityId ?? '',
      ),
  ) ||
  storage.relations.some(
    (link) =>
      types.has(link.targetEntityId) &&
      link.ownership !== 'parentScopedChild' &&
      papersOf(view).get(headerOf(storage, link.sourceEntityId))?.held ===
        false,
  );

const HERE = (alias: string) =>
  `${alias}.tenant_id = north_star_internal.trusted_tenant_id()
     AND ${alias}.environment_id = north_star_internal.trusted_environment_id()`;

interface Row {
  readonly entityId: string;
  readonly recordId: string;
}

/** The record's own lines, at any depth. */
async function linesOf(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  record: Row,
): Promise<readonly Row[]> {
  const out: Row[] = [];
  let parents: readonly Row[] = [record];
  while (parents.length) {
    const next: Row[] = [];
    for (const link of storage.relations) {
      if (link.ownership !== 'parentScopedChild') continue;
      const ids = parents.flatMap((one) =>
        one.entityId === link.targetEntityId ? [one.recordId] : [],
      );
      const lines = storage.entities.find(
        (e) => e.entityId === link.sourceEntityId,
      );
      if (!ids.length || !lines) continue;
      const { rows } = await client.query<{ id: string }>(
        `SELECT l.record_id::text AS id FROM ${fulfillmentTable(lines)} l
          WHERE ${HERE('l')} AND l.${identifier(link.relationColumn.physicalName)} = ANY($1::uuid[])
          ORDER BY l.record_id`,
        [ids],
      );
      next.push(
        ...rows.map(({ id }) => ({ entityId: lines.entityId, recordId: id })),
      );
    }
    out.push(...next);
    parents = next;
  }
  return out;
}

const stateColumnOf = (entity: Entity, fieldId: string): string => {
  const column =
    entity.columns.find((c) => c.canonicalFieldId === fieldId) ??
    entity.derivedStateFields.find((d) => d.fieldId === fieldId);
  if (!column) throw new Error(`link rests: storage is missing ${fieldId}`);
  return column.physicalName;
};

/**
 * Records that name this one, or a line of it, by a link of their own: money
 * documents of every kind (a bill, money held for it), what a step opened, and
 * any other that also names the one this record names now. One that is void,
 * called off or archived stands no more; held money given back is void.
 */
async function namedByOthers(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  view: View,
  own: readonly Row[],
  changed: ChangedLink,
): Promise<readonly FoundRest[]> {
  const papers = papersOf(view);
  const opened = new Set(
    openingsOf(view).flatMap(({ links }) =>
      links.map(({ relationId }) => relationId as string),
    ),
  );
  const found: FoundRest[] = [];
  const types = new Set(own.map((one) => one.entityId));
  const ids = own.map((one) => one.recordId);
  for (const link of storage.relations) {
    if (
      !types.has(link.targetEntityId) ||
      link.ownership === 'parentScopedChild'
    )
      continue;
    const from = storage.entities.find(
      (e) => e.entityId === link.sourceEntityId && e.lifecycle === 'active',
    );
    if (!from) continue;
    const up = storage.relations.find(
      (r) =>
        r.sourceEntityId === from.entityId &&
        r.ownership === 'parentScopedChild',
    );
    const paper: Entity | undefined = up
      ? storage.entities.find((e) => e.entityId === up.targetEntityId)
      : from;
    if (!paper) continue;
    const money = papers.get(paper.entityId);
    // Its own word for whom it is for: a link to the same type of record.
    const names = storage.relations
      .filter(
        (r) =>
          r.targetEntityId === changed.targetEntityId &&
          r.relationId !== link.relationId &&
          (r.sourceEntityId === paper.entityId ||
            r.sourceEntityId === from.entityId),
      )
      .map(
        (r) =>
          `${r.sourceEntityId === paper.entityId ? 'h' : 'l'}.${identifier(r.relationColumn.physicalName)} = $3::uuid`,
      );
    const certain = money !== undefined || opened.has(link.relationId);
    if (!certain && (!names.length || changed.now === null)) continue;
    const called = overStates(view, paper);
    const state = money && stateColumnOf(paper, money.stateFieldId);
    // Money documents are moved by their engine: their own stage field says it.
    const over = state ? { ...called, column: identifier(state) } : called;
    const { rows } = await client.query<{ id: string; state: string | null }>(
      `SELECT DISTINCT h.record_id::text AS id, ${state ? `h.${identifier(state)}::text` : 'NULL::text'} AS state
         FROM ${fulfillmentTable(from)} l
         ${up ? `JOIN ${fulfillmentTable(paper)} h ON (h.tenant_id, h.environment_id, h.record_id) = (l.tenant_id, l.environment_id, l.${identifier(up.relationColumn.physicalName)})` : 'CROSS JOIN LATERAL (SELECT l.*) h'}
        WHERE ${HERE('l')} AND l.archived_at IS NULL
          AND l.${identifier(link.relationColumn.physicalName)} = ANY($1::uuid[])
          AND h.record_id <> ALL($1::uuid[])
          AND ${standsSql(over, 'h', '$2')}
          ${certain ? '' : `AND (${names.join(' OR ')})`}
        ORDER BY 1`,
      [
        ids,
        [...over.stateIds, ...(money?.over ?? [])],
        ...(certain ? [] : [changed.now]),
      ],
    );
    for (const row of rows) {
      const draft = row.state === money?.draft;
      found.push({
        how: !money
          ? certain
            ? 'made'
            : 'named'
          : money.held
            ? draft
              ? 'paying'
              : 'paid'
            : draft
              ? 'drafted'
              : 'billed',
        entityId: paper.entityId,
        recordId: row.id,
      });
    }
  }
  return found;
}

/**
 * The record this one was made from by a button or a step that wrote this very
 * link: whoever signed or agreed there did it for the one it names. One of the
 * same type that a person typed has no such record, and may change.
 */
async function madeFrom(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  view: View,
  record: Row,
  changed: ChangedLink,
  raised: readonly Row[],
): Promise<readonly FoundRest[]> {
  const writes = (header: readonly { readonly to: string }[] | undefined) =>
    header?.some(({ to }) => to === changed.relationId) === true;
  const makers = generationsOf(view).flatMap(({ sourceEntityId, target }) =>
    target.kind === 'create' && target.entityId === record.entityId
      ? [{ sourceEntityId, target }]
      : [],
  );
  const found = raised.filter(({ entityId }) => {
    const own = makers.filter((one) => one.sourceEntityId === entityId);
    // The button may be gone since: then nobody can say that it did not.
    return !own.length || own.some(({ target }) => writes(target.header));
  });
  const back = new Set([
    ...makers.flatMap(({ target }) =>
      writes(target.header) && target.backLinkRelationId
        ? [target.backLinkRelationId]
        : [],
    ),
    ...openingsOf(view).flatMap((opens) => {
      if (opens.entityId !== record.entityId || !writes(opens.header))
        return [];
      const above = opens.links.filter(({ to }) => to === 'record');
      return (above.length ? above : opens.links).map(
        ({ relationId }) => relationId as string,
      );
    }),
  ]);
  const own = storage.entities.find((e) => e.entityId === record.entityId)!;
  for (const relationId of back) {
    const link = storage.relations.find((r) => r.relationId === relationId);
    if (!link) throw new Error(`link rests: storage is missing ${relationId}`);
    const { rows } = await client.query<{ id: string | null }>(
      `SELECT r.${identifier(link.relationColumn.physicalName)}::text AS id
         FROM ${fulfillmentTable(own)} r WHERE ${HERE('r')} AND r.record_id = $1`,
      [record.recordId],
    );
    if (rows[0]?.id)
      found.push({ entityId: link.targetEntityId, recordId: rows[0].id });
  }
  return found.map((one) => ({ ...one, how: 'from' as const }));
}

/** What a design's lines take from stock: slips that wait, goods that are out
 * and not back, and what is kept for them. */
async function stockOf(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  view: View,
  record: Row,
  company: string,
  scope: { readonly tenantId: string; readonly environmentId: string },
  lines: readonly Row[],
): Promise<{ readonly found: readonly FoundRest[]; readonly slips: Row[] }> {
  const catalog = view.projections.operation.payload;
  const found: FoundRest[] = [];
  const slips: Row[] = [];
  for (const { operationId, binding } of frozenLineStockBindings(catalog)) {
    if (binding.host.entity !== record.entityId) continue;
    const at = new LineStockStorage(storage);
    const machines = lineStockMachines(catalog, operationId, binding);
    const taken = await slipLinesOf(
      client,
      storage,
      at,
      catalog,
      operationId,
      binding,
      machines,
      record.recordId,
      company,
    );
    for (const one of taken) {
      slips.push({ entityId: machines.slip.entityId, recordId: one.slipId });
      if (one.slipState === 'waiting')
        found.push({
          how: 'waiting',
          entityId: machines.slip.entityId,
          recordId: one.slipId,
        });
      else if (
        !one.returned &&
        (one.returnedQuantity === undefined ||
          Number(one.returnedQuantity) !== Number(one.quantity))
      )
        found.push({
          how: 'taken',
          entityId: machines.slip.entityId,
          recordId: one.slipId,
        });
    }
    if (
      !found.length &&
      (
        await waitingSlipNames(
          client,
          at,
          machines,
          binding,
          record.recordId,
          company,
        )
      ).length
    )
      found.push({ how: 'waiting' });
    const ids = lines.flatMap((one) =>
      one.entityId === binding.host.lineEntity ? [one.recordId] : [],
    );
    if (
      ids.length &&
      (binding.host.hold || binding.host.orderedOn) &&
      (await heldForLines(client, storage, scope, company, ids)).size
    )
      found.push({ how: 'kept' });
  }
  return { found, slips };
}

/** What one document counts of one line of this record, one way of counting:
 * above zero what it counts, below zero what it gives back (0149). */
interface Counted {
  readonly link: string;
  readonly measure: string;
  readonly line: string;
  readonly on: string;
  readonly amount: string;
}
/**
 * Of what other documents count, what is not back: 12 delivered and 5 back by
 * a document that gives back leaves 7. Summed line by line and measure by
 * measure; named by the documents that count, never by those that give back.
 */
export function countedFor(
  catalog: ReturnType<typeof parsePinnedOperationCatalog>,
  rows: readonly Counted[],
): readonly FoundRest[] {
  // A way of counting the design has no more still counts, without a name.
  const types = new Map(
    catalog.flatMap(({ progress }) =>
      progress && progress.action !== 'floor'
        ? progress.links.map(
            ({ link }) => [link.id, link.targetHeaderType] as const,
          )
        : [],
    ),
  );
  const net = new Map<string, { left: bigint; on: FoundRest[] }>();
  for (const { link, measure, line, on, amount } of rows) {
    const key = `${measure} ${line}`;
    const one = net.get(key) ?? { left: 0n, on: [] };
    net.set(key, one);
    const units = decimalUnits(
      amount.includes('.') ? amount.replace(/\.?0+$/u, '') : amount,
    );
    one.left += units;
    const entityId = types.get(link);
    if (units > 0n)
      one.on.push({
        how: 'counted',
        ...(entityId && { entityId, recordId: on }),
      });
  }
  return [...net.values()].flatMap(({ left, on }) => (left > 0n ? on : []));
}

/** What `link_rests` answers with, in the words of here. */
const TOLD: Readonly<Record<string, How>> = {
  made: 'made',
  posted: 'posted',
  sent: 'sent',
  signed: 'signed',
  booked: 'booked',
  out: 'out',
  used: 'used',
  held: 'held',
  stock: 'taken',
};

/** Everything of the asked kinds that stands on the record now, how many
 * approvals wait, and whether one was used. Asked with its row held. */
export async function linkRestsNow(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  view: View,
  scope: { readonly tenantId: string; readonly environmentId: string },
  record: Row & {
    readonly company: string | null;
    readonly values: Readonly<Record<string, unknown>>;
  },
  asks: readonly LinkRest[],
  changed: ChangedLink,
): Promise<{
  readonly rests: readonly FoundRest[];
  readonly waits: number;
  /** An approval brought it to the stage it is in; that one stays. */
  readonly agreed: boolean;
}> {
  const asked = new Set(asks);
  const lines = asks.length ? await linesOf(client, storage, record) : [];
  const stock =
    asks.length && record.company
      ? await stockOf(
          client,
          storage,
          view,
          record,
          record.company,
          scope,
          lines,
        )
      : { found: [], slips: [] };
  const slipLines: Row[] = [];
  for (const slip of new Map(stock.slips.map((s) => [s.recordId, s])).values())
    slipLines.push(slip, ...(await linesOf(client, storage, slip)));
  const own: readonly Row[] = [
    { entityId: record.entityId, recordId: record.recordId },
    ...lines,
  ];
  const all = [...own, ...slipLines];
  const { rows } = await client.query<{
    what: string;
    entity: string | null;
    record: string;
    amount: string | null;
  }>(
    'SELECT what, entity, record, amount FROM north_star_internal.link_rests($1::uuid,$2::text[],$3::uuid[])',
    [
      record.company,
      all.map((one) => one.entityId),
      all.map((one) => one.recordId),
    ],
  );
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const slip = new Set(slipLines.map((one) => one.recordId));
  const itself = new Set(own.map((one) => one.recordId));
  const found: FoundRest[] = [...stock.found];
  const bills = new Map<string, 'drafted' | 'billed'>();
  const raised: Row[] = [];
  const counted: Counted[] = [];
  let waits = 0;
  let agreed = false;
  for (const row of rows) {
    if (row.what === 'waits') {
      waits += 1;
      continue;
    }
    if (row.what === 'agreed') {
      agreed ||= catalog.some(
        ({ effect }) =>
          effect.kind === 'transitionStateEffect' &&
          effect.transition.targetId === row.entity &&
          effect.toStateId === record.values[effect.stateFieldId],
      );
      continue;
    }
    if (row.what === 'counted') {
      const [link = '', measure = '', line = ''] = row.entity!.split(' ');
      counted.push({
        link,
        measure,
        line,
        on: row.record,
        amount: row.amount!,
      });
      continue;
    }
    if (row.what === 'from') {
      if (row.record !== record.recordId && row.entity)
        raised.push({ entityId: row.entity, recordId: row.record });
      continue;
    }
    if (row.what === 'drafted' || row.what === 'billed') {
      if (bills.get(row.record) !== 'billed') bills.set(row.record, row.what);
      continue;
    }
    // A slip's own movements were told above, with what came back.
    if (row.what === 'stock' && slip.has(row.record)) continue;
    const how = TOLD[row.what];
    if (!how) throw new Error(`link rests: ${row.what} is not known`);
    found.push({
      how,
      ...(row.entity && !itself.has(row.record)
        ? { entityId: row.entity, recordId: row.record }
        : {}),
    });
  }
  found.push(...countedFor(catalog, counted));
  if (bills.size) found.push(...(await billsOf(client, storage, view, bills)));
  if (asked.has('billed') || asked.has('made') || asked.has('paid'))
    found.push(...(await namedByOthers(client, storage, view, own, changed)));
  if (asked.has('from'))
    found.push(
      ...(await madeFrom(client, storage, view, record, changed, raised)),
    );
  const has = (...hows: readonly How[]) =>
    found.some(({ how }) => hows.includes(how));
  // Who is out for a record is held for it too: the booking says it. What was
  // used is owed by whoever had it; a bill of it says so, and what nothing in
  // the design bills was free.
  const [booked, billed] = [has('booked', 'out'), has('billed', 'drafted')];
  const free = !billsRecordsOf(
    view,
    storage,
    new Set(own.map((one) => one.entityId)),
  );
  const once = new Map<string, FoundRest>();
  for (const one of found) {
    const key = one.recordId ?? one.how;
    if (
      asked.has(KIND_OF.get(one.how)!) &&
      !(booked && one.how === 'held') &&
      !((billed || free) && one.how === 'used') &&
      !once.has(key)
    )
      once.set(key, one);
  }
  return { rests: [...once.values()], waits, agreed };
}

/** The bills these lines stand on, by their own type. A draft that was
 * archived by hand holds nothing. */
async function billsOf(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  view: View,
  bills: ReadonlyMap<string, 'drafted' | 'billed'>,
): Promise<readonly FoundRest[]> {
  const types = new Set(
    parsePinnedOperationCatalog(view.projections.operation.payload).flatMap(
      (op) =>
        'openItem' in op && op.openItem && 'item' in op.openItem
          ? [String((op.openItem.item as { entityId: string }).entityId)]
          : [],
    ),
  );
  const found: FoundRest[] = [];
  const left = new Map(bills);
  for (const entity of storage.entities) {
    if (!types.has(entity.entityId)) continue;
    const { rows } = await client.query<{ id: string; archived: boolean }>(
      `SELECT h.record_id::text AS id, h.archived_at IS NOT NULL AS archived
         FROM ${fulfillmentTable(entity)} h WHERE ${HERE('h')} AND h.record_id = ANY($1::uuid[])`,
      [[...left.keys()]],
    );
    for (const { id, archived } of rows) {
      const how = left.get(id)!;
      left.delete(id);
      if (!archived || how === 'billed')
        found.push({
          how,
          entityId: entity.entityId,
          recordId: id,
        });
    }
  }
  // A bill whose type cannot be read still stands; it is told without a name.
  return [...found, ...[...left.values()].map((how): FoundRest => ({ how }))];
}
