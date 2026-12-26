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

import type { LinkRest } from '../../canonical-model/src/link-later.js';
import { HELD_MONEY_ROLE } from '../../canonical-model/src/open-item.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { sourceStateFieldId } from './docgen-bill.js';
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

/** One thing that stands there. The record is named only by who may open it. */
export interface FoundRest {
  readonly kind: LinkRest;
  /** What of that kind, for the way out. */
  readonly how:
    | 'made'
    | 'drafted'
    | 'billed'
    | 'paid'
    | 'posted'
    | 'sent'
    | 'signed'
    | 'agreed'
    | 'booked'
    | 'out'
    | 'returned'
    | 'held'
    | 'taken'
    | 'waiting'
    | 'kept';
  readonly entityId?: string;
  readonly recordId?: string;
}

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

/** Money documents and records a step opened that name this record by a link
 * of the design; a voided, cancelled or archived one stands no more. */
async function namedByPapers(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  view: View,
  own: readonly Row[],
): Promise<readonly FoundRest[]> {
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const papers = new Map<
    string,
    { draft: string; void: string; held: boolean }
  >();
  for (const op of catalog)
    if (op.lifecycle === 'active' && 'openItem' in op && op.openItem) {
      const { item } = op.openItem as unknown as {
        readonly item?: {
          readonly entityId: string;
          readonly states?: { readonly draft: string; readonly void: string };
        };
      };
      if (item?.states)
        papers.set(item.entityId, {
          draft: item.states.draft,
          void: item.states.void,
          held: JSON.stringify(op.openItem).includes(`"${HELD_MONEY_ROLE}"`),
        });
    }
  const opened = new Set(
    catalog.flatMap((op) =>
      op.lifecycle === 'active' && op.opens
        ? op.opens.links.map((link) => link.relationId as string)
        : [],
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
    const money = paper && papers.get(paper.entityId);
    if (!paper || (!money && !opened.has(link.relationId))) continue;
    const over = overStates(view, paper);
    const field = sourceStateFieldId(
      view.projections.operation.payload,
      paper.entityId,
    );
    const state =
      paper.columns.find((c) => c.canonicalFieldId === field)?.physicalName ??
      paper.derivedStateFields.find((d) => d.fieldId === field)?.physicalName;
    const { rows } = await client.query<{ id: string; state: string | null }>(
      `SELECT DISTINCT h.record_id::text AS id, ${state ? `h.${identifier(state)}::text` : 'NULL::text'} AS state
         FROM ${fulfillmentTable(from)} l
         ${up ? `JOIN ${fulfillmentTable(paper)} h ON (h.tenant_id, h.environment_id, h.record_id) = (l.tenant_id, l.environment_id, l.${identifier(up.relationColumn.physicalName)})` : 'CROSS JOIN LATERAL (SELECT l.*) h'}
        WHERE ${HERE('l')} AND l.archived_at IS NULL
          AND l.${identifier(link.relationColumn.physicalName)} = ANY($1::uuid[])
          AND ${standsSql(over, 'h', '$2')}
        ORDER BY 1`,
      [ids, [...over.stateIds, ...(money ? [money.void] : [])]],
    );
    for (const row of rows) {
      const how = !money
        ? 'made'
        : row.state === money.draft
          ? 'drafted'
          : money.held
            ? 'paid'
            : 'billed';
      found.push({
        kind: how === 'drafted' ? 'made' : how,
        how,
        entityId: paper.entityId,
        recordId: row.id,
      });
    }
  }
  return found;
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
          kind: 'stock',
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
          kind: 'stock',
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
      found.push({ kind: 'stock', how: 'waiting' });
    const ids = lines.flatMap((one) =>
      one.entityId === binding.host.lineEntity ? [one.recordId] : [],
    );
    if (
      ids.length &&
      (binding.host.hold || binding.host.orderedOn) &&
      (await heldForLines(client, storage, scope, company, ids)).size
    )
      found.push({ kind: 'stock', how: 'kept' });
  }
  return { found, slips };
}

const HOW: Readonly<Record<string, Pick<FoundRest, 'kind' | 'how'>>> = {
  made: { kind: 'made', how: 'made' },
  posted: { kind: 'posted', how: 'posted' },
  sent: { kind: 'sent', how: 'sent' },
  signed: { kind: 'signed', how: 'signed' },
  booked: { kind: 'booked', how: 'booked' },
  out: { kind: 'booked', how: 'out' },
  returned: { kind: 'booked', how: 'returned' },
  held: { kind: 'booked', how: 'held' },
  stock: { kind: 'stock', how: 'taken' },
};

/** Everything of the asked kinds that stands on the record now, and how many
 * approvals wait. Asked with the record's row held. */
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
): Promise<{ readonly rests: readonly FoundRest[]; readonly waits: number }> {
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
  }>(
    'SELECT what, entity, record FROM north_star_internal.link_rests($1::uuid,$2::text[],$3::uuid[])',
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
  let waits = 0;
  for (const row of rows) {
    if (row.what === 'waits') {
      waits += 1;
      continue;
    }
    if (row.what === 'agreed') {
      // The approval that brought it to the stage it is in.
      if (
        catalog.some(
          ({ effect }) =>
            effect.kind === 'transitionStateEffect' &&
            effect.transition.targetId === row.entity &&
            effect.toStateId === record.values[effect.stateFieldId],
        )
      )
        found.push({ kind: 'agreed', how: 'agreed' });
      continue;
    }
    if (row.what === 'drafted' || row.what === 'billed') {
      if (bills.get(row.record) !== 'billed') bills.set(row.record, row.what);
      continue;
    }
    // A slip's own movements were told above, with what came back.
    if (row.what === 'stock' && slip.has(row.record)) continue;
    const how = HOW[row.what];
    if (!how) throw new Error(`link rests: ${row.what} is not known`);
    found.push({
      ...how,
      ...(row.entity && !itself.has(row.record)
        ? { entityId: row.entity, recordId: row.record }
        : {}),
    });
  }
  if (bills.size) found.push(...(await billsOf(client, storage, view, bills)));
  if (asked.has('billed') || asked.has('made') || asked.has('paid'))
    found.push(...(await namedByPapers(client, storage, view, own)));
  // Who is out for a record is held for it too: the booking says it.
  const booked = found.some(({ how }) => how === 'booked' || how === 'out');
  const once = new Map<string, FoundRest>();
  for (const one of found)
    if (asked.has(one.kind) && !(booked && one.how === 'held')) once.set(`${one.how}/${one.recordId ?? ''}`, one);
  return { rests: [...once.values()], waits };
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
          kind: how === 'billed' ? 'billed' : 'made',
          how,
          entityId: entity.entityId,
          recordId: id,
        });
    }
  }
  // A bill whose type cannot be read still stands; it is told without a name.
  return [
    ...found,
    ...[...left.values()].map((how): FoundRest => ({
      kind: how === 'billed' ? 'billed' : 'made',
      how,
    })),
  ];
}
