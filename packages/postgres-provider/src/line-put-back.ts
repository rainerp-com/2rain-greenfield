/**
 * LINES-FOLLOW-1: what goes back to stock when a line is lowered below what is
 * out, or removed. `readLinePutBack` says which slip lines are out, in what order
 * they are offered, and refuses in words what cannot go back this way; it is
 * read for the page and again under the locks. `openLinePutBack` takes every
 * lock of the press before the first return is posted (ADR-0094 point 9): the
 * stock keys, then the line, the slips, the record and every record that waits,
 * in the one row order, then the journal entries of all the returns.
 *
 * Everything here reads under the module role of the caller's transaction.
 */
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { TrustedRequestContext } from '@north-star/runtime';

import {
  decimalUnits,
  LINE_STOCK_QUANTITIES,
  LINE_STOCK_RETURN_PLACE,
  LINE_STOCK_SEND_AGAIN,
  stillOutOf,
  unitsDecimal,
  type LineStockBinding,
} from '../../canonical-model/src/line-stock.js';
import { DOCGEN_CAPABILITY } from '../../canonical-model/src/document-generation.js';
import type {
  LinePutBackChoice,
  LinePutBackPlan,
  LinePutBackRow,
} from '../../runtime/src/line-put-back.js';
import {
  LINE_PUT_BACK_CHANGED,
  putBackOperations,
} from '../../runtime/src/line-put-back.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { standingOf } from './bill-rules-read.js';
import { invoiceNamed, type InvoiceReader } from './docgen-invoiced-guard.js';
import { planJournalEntries } from './entry-plan.js';
import { itemTrackingMode } from './inventory-write-invariants.js';
import { fulfillmentQuantity } from './fulfillment.js';
import { itemLaterOf } from './line-item-later.js';
import {
  frozenLineStockBindings,
  lineStockMachines,
  LineStockStorage,
  slipLineBackSql,
  waitingSlipNames,
} from './line-stock-guard.js';
import {
  heldForLines,
  lineStockHoldIdentities,
  readLinesOf,
  recordStandsAt,
  type FreedStock,
} from './line-stock-hold.js';
import { LINE_STOCK_PARTS_OUT } from './line-stock-out.js';
import { queryOf } from './line-stock-position-read.js';
import {
  asTrustedRuntimeLogin,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { acquireStockIdentityLocks } from './stock-serializer.js';
import { lockStepRecords, type StepLockRecord } from './step-locks.js';
import { waitingHosts } from './waiting-stock.js';
import { holdBusinessWriteFence } from './write-fence.js';

/** Said on the page as it is; nothing was written. */
export class LinePutBackRefused extends Error {
  override readonly name = 'ModuleRuntimeInterpreterError';
  readonly code = LINE_STOCK_PARTS_OUT;
}
const refuse = (sentence: string): never => {
  throw new LinePutBackRefused(`${sentence} Nothing was changed.`);
};
/** What was read is no longer so. */
export class LinePutBackChanged extends Error {
  override readonly name = 'LinePutBackChanged';
  readonly code = LINE_PUT_BACK_CHANGED;
}

const following = (catalog: unknown, entityId: string) =>
  frozenLineStockBindings(catalog).find(
    ({ binding: { host } }) =>
      host.lineEntity === entityId && host.linesFollow !== undefined,
  );

export interface LineWrite {
  readonly operationId: string;
  readonly effectKind: string;
  readonly entityId: string;
  readonly recordId: string;
  readonly patch: Readonly<Record<string, unknown>>;
  /** The link this write sets, when it sets one. */
  readonly link?: string | undefined;
}
const asksOf = (
  { host }: LineStockBinding,
  write: Pick<LineWrite, 'effectKind' | 'patch'>,
  now: string | null,
): string | null => {
  if (write.effectKind === 'archiveRecordEffect') return '0';
  const typed = write.patch[host.quantity];
  if (typed === undefined) return now;
  // An emptied quantity asks for nothing.
  if (typed === null || typed === '') return '0';
  return typeof typed === 'string' && /^-?\d+(?:\.\d+)?$/u.test(typed)
    ? typed
    : null;
};

/**
 * Where the company chose that stock follows its line, a line is not lowered
 * below what an issued invoice bills of it, whatever billed it and whether or
 * not its design locks billed lines: by what was taken, as much as is billed and
 * not credited; as ordered, the line as it stands. The sentence, or null.
 *
 * STAGE-BILLS-1: nor a line that the agreed total of its record stands for: it
 * is billed with that total, so it is held as billed work is.
 */
export async function lineBelowBilled(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  view: Pick<RequestRuntimeView, 'projections' | 'release'>,
  write: LineWrite,
  reader: InvoiceReader,
): Promise<string | null> {
  const catalog = view.projections.operation.payload;
  // The item of a line that is billed stays, whoever changes it.
  const item =
    write.effectKind === 'setRelationEffect' &&
    itemLaterOf(catalog, write.entityId)?.item === write.link;
  if (
    !item &&
    write.effectKind !== 'updateRecordEffect' &&
    write.effectKind !== 'archiveRecordEffect'
  )
    return null;
  const found = item
    ? frozenLineStockBindings(catalog).find(
        ({ binding: { host } }) => host.lineEntity === write.entityId,
      )
    : following(catalog, write.entityId);
  if (!found) return null;
  const { binding } = found;
  const company = await reader.company();
  const [line] = await readLinesOf(
    client,
    target,
    new LineStockStorage(target),
    binding,
    company,
    { lineIds: [write.recordId] },
  );
  const asks = asksOf(binding, write, line?.quantity ?? null);
  if (
    !line ||
    (!item &&
      (asks === null ||
        decimalUnits(asks) >= decimalUnits(line.quantity ?? '0')))
  )
    return null;
  const as = item
    ? 'given another item'
    : write.effectKind === 'archiveRecordEffect'
      ? 'removed'
      : `lowered to ${unitsDecimal(asks === null ? 0n : decimalUnits(asks))}`;
  const which = `Line ${line.number}${line.sku ? ` · ${line.sku}` : ''}`;
  const standing = await standingOf(
    { client, storage: target, view, company },
    { entityId: binding.host.entity, recordId: line.hostId },
  );
  if (standing.line(write.entityId, write.recordId)?.covered)
    return `${which}: the agreed total of its record stands for it, so it cannot be ${as}. Make it an extra on top, or take the agreed total off first.`;
  const { rows } = await client.query<{ id: string; issued: boolean }>(
    'SELECT line_id::text AS id, issued FROM north_star_internal.open_item_line_invoiced($1,$2)',
    [write.entityId, write.recordId],
  );
  const issued = rows.filter((row) => row.issued).map(({ id }) => id);
  if (!issued.length) return null;
  const { rows: claims } = await asTrustedRuntimeLogin(client, () =>
    client.query<{ id: string; quantity: string }>(
      `SELECT line_id::text AS id, trim_scale(quantity - coalesce(credited, 0))::text AS quantity
         FROM platform.open_item_supplied_by_key_prefix($1,$2,$3)
        WHERE issued AND NOT released AND quantity_line_id IS NOT NULL
          AND line_id = ANY($4::uuid[])`,
      [
        DOCGEN_CAPABILITY,
        company,
        `${JSON.stringify(['$taken', binding.host.entity, binding.host.lines, line.hostId]).slice(0, -1)},`,
        issued,
      ],
    ),
  );
  const taken = claims.reduce((sum, c) => sum + decimalUnits(c.quantity), 0n);
  const stays = item || asks === null ? 0n : decimalUnits(asks);
  if (claims.length === issued.length && taken <= stays) return null;
  const named = await invoiceNamed(
    client,
    target,
    {
      operation: view.projections.operation.payload,
      query: view.projections.query.payload,
    },
    issued,
    reader,
  );
  const unit = line.baseUnit ? ` ${line.baseUnit}` : '';
  return `${which}: ${
    claims.length === issued.length
      ? `${unitsDecimal(taken)}${unit} of it`
      : 'it'
  } ${claims.length === issued.length && taken !== decimalUnits('1') ? 'are' : 'is'} billed on ${
    named?.join(' and ') ?? 'an issued invoice'
  }, so it cannot be ${as}. Credit it first.`;
}

interface Asked {
  readonly context: Pick<TrustedRequestContext, 'tenantId' | 'environmentId'>;
  readonly write: LineWrite;
  readonly company: string;
  readonly reader: InvoiceReader;
  /** What the person chose; absent, what the page would fill in. */
  readonly chosen?: LinePutBackChoice | undefined;
}
interface Planned extends LinePutBackPlan {
  readonly records: readonly StepLockRecord[];
  readonly back: readonly FreedStock[];
  /** What is held for the line now and may be let go by its write. */
  readonly held: readonly FreedStock[];
}

/** Null where this is no such press: today's refusal answers then. */
export async function readLinePutBack(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  view: RequestRuntimeView,
  { context, write, company, reader, chosen }: Asked,
): Promise<Planned | null> {
  const catalog = view.projections.operation.payload;
  const found = following(catalog, write.entityId);
  const operations = putBackOperations(catalog, {
    effect: { kind: write.effectKind, entity: { targetId: write.entityId } },
  });
  if (!found?.binding.host.linesFollow?.putBack || !operations) return null;
  const { operationId: take, binding } = found;
  const storage = new LineStockStorage(target);
  const [line] = await readLinesOf(client, target, storage, binding, company, {
    lineIds: [write.recordId],
  });
  // Goods the supplier delivered to the customer never lay on a shelf.
  if (!line || line.archived || line.direct) return null;
  const asks = asksOf(binding, write, line.quantity);
  if (asks === null || decimalUnits(asks) < 0n) return null;
  const machines = lineStockMachines(catalog, take, binding);
  const { rows, open, today } = await outOnSlips(client, target, {
    context,
    catalog,
    binding,
    machines,
    company,
    lineId: line.id,
  });
  const out = rows.reduce((sum, row) => sum + decimalUnits(row.out), 0n);
  const back = out - decimalUnits(asks);
  if (back <= 0n || rows.some((row) => row.direct)) return null;
  const unit = line.baseUnit ?? '';
  const item = line.name ?? line.sku ?? 'its item';
  const billed = await lineBelowBilled(client, target, view, write, reader);
  if (billed) refuse(billed);
  const waiting = await waitingSlipNames(
    client,
    storage,
    machines,
    binding,
    line.hostId,
    company,
  );
  if (waiting.length)
    refuse(
      `Slip ${waiting[0]!} is waiting for this record. Confirm or discard it first.`,
    );
  const { takeIn } = binding.host;
  if (
    takeIn &&
    !(await recordStandsAt(
      client,
      target,
      catalog,
      binding,
      company,
      line.hostId,
      takeIn.states,
    ))
  )
    refuse(
      `Line ${line.number}: ${unitsDecimal(out)} ${unit} are out, and nothing is put back while the record is in this stage. Move it to a stage in which it is taken and put back first.`,
    );
  if (open !== null && today < open)
    refuse(
      `The books are closed for today, so nothing can be put back. The first open day is ${open}.`,
    );
  // The goods that left last go back first; the page may say otherwise.
  let left = back;
  const offered = rows.map((row): LinePutBackRow & { readonly day: string } => {
    const suggested =
      left < decimalUnits(row.out) ? left : decimalUnits(row.out);
    left -= suggested;
    return {
      slipLineId: row.slipLineId,
      slipId: row.slipId,
      slip: row.slip,
      item,
      unit,
      number: row.number,
      placeId: row.placeId,
      place: row.place,
      out: row.out,
      suggested: unitsDecimal(suggested),
      day: row.day,
    };
  });
  const told = createHash('sha256')
    .update(
      JSON.stringify([
        line.id,
        line.quantity,
        asks,
        write.effectKind,
        offered.map((row) => [
          row.slipLineId,
          row.out,
          row.placeId,
          row.number,
        ]),
      ]),
    )
    .digest('hex');
  if (chosen && chosen.told !== told)
    throw new LinePutBackChanged(
      'what is out changed since it was read; read it again',
    );
  const parts = (
    chosen?.rows ??
    offered.map(({ slipLineId, suggested }) => ({
      slipLineId,
      quantity: suggested,
      place: null,
    }))
  ).flatMap((part) => {
    const row = offered.find((one) => one.slipLineId === part.slipLineId);
    if (!row) throw new LinePutBackChanged('a row that was not offered');
    if (!/^\d+(?:\.\d+)?$/u.test(part.quantity))
      refuse(`Say how many go back of slip ${row.slip}, as a number.`);
    const quantity = decimalUnits(part.quantity);
    if (quantity === 0n) return [];
    if (quantity > decimalUnits(row.out))
      refuse(
        `Only ${row.out} ${unit} are out on slip ${row.slip}${row.number ? `, number ${row.number}` : ''}, not ${unitsDecimal(quantity)}.`,
      );
    // What left on a closed day has its cost in books nobody writes in again.
    if (open !== null && row.day < open)
      refuse(
        `What left on slip ${row.slip} left on ${row.day}, and that day is closed (the first open day is ${open}). Choose goods of another slip, or leave the line as it is.`,
      );
    return [{ row, quantity, place: part.place }];
  });
  if (parts.reduce((sum, { quantity }) => sum + quantity, 0n) !== back)
    refuse(
      `Put back exactly ${unitsDecimal(back)} ${unit}: ${unitsDecimal(out)} are out and the line then asks for ${unitsDecimal(decimalUnits(asks))}.`,
    );
  // One return for each slip and place: a return has one place of its own.
  const returns = Map.groupBy(
    parts,
    ({ row, place }) => `${row.slipId} ${place ?? ''}`,
  );
  const places = target.relations.find(
    (relation) => relation.relationId === machines.back.placeRelationId,
  );
  const held = (
    await heldForLines(client, target, context, company, [line.id])
  ).get(line.id);
  return {
    company,
    held:
      held && line.item && line.location
        ? [
            {
              item: line.item,
              location: line.location,
              quantity: held.reduce(
                (sum, h) => sum + fulfillmentQuantity(h.quantity),
                0n,
              ),
            },
          ]
        : [],
    ask: {
      lineNumber: line.number,
      item,
      unit,
      out: unitsDecimal(out),
      asks: unitsDecimal(decimalUnits(asks)),
      removed: write.effectKind === 'archiveRecordEffect',
      back: unitsDecimal(back),
      rows: offered.map(({ day: _day, ...row }) => {
        void _day;
        return row;
      }),
      placesQueryId: places ? queryOf(places.targetEntityId) : null,
      told,
    },
    steps: [...returns.values()].map((lines) => ({
      prepare: operations.prepare,
      input: {
        recordId: lines[0]!.row.slipId,
        [LINE_STOCK_QUANTITIES]: lines.map(({ row, quantity }) => ({
          lineId: row.slipLineId,
          quantity: unitsDecimal(quantity),
        })),
        // The line written right after ends the need; until then the goods are
        // the record's own, and nobody else gets them in between.
        ...(machines.back.sendAgain && { [LINE_STOCK_SEND_AGAIN]: true }),
        ...(lines[0]!.place && { [LINE_STOCK_RETURN_PLACE]: lines[0]!.place }),
      },
      post: operations.post,
    })),
    records: [
      { entityId: write.entityId, recordId: line.id },
      ...[...new Set(parts.map(({ row }) => row.slipId))].map((recordId) => ({
        entityId: machines.slip.entityId,
        recordId,
      })),
    ],
    back: parts.map(({ row, quantity, place }) => ({
      item: line.item!,
      location: place ?? row.placeId,
      quantity: fulfillmentQuantity(unitsDecimal(quantity)),
    })),
  };
}

/** Every slip line of this line with goods out, the last that left first, and
 * the first day still open in the stock and in the books. */
async function outOnSlips(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  at: {
    readonly context: Asked['context'];
    readonly catalog: unknown;
    readonly binding: LineStockBinding;
    readonly machines: ReturnType<typeof lineStockMachines>;
    readonly company: string;
    readonly lineId: string;
  },
) {
  const { context, catalog, binding, machines, company, lineId } = at;
  const storage = new LineStockStorage(target);
  const issue = (
    catalog as {
      operations: readonly {
        operationId: string;
        documentPosting?: {
          lines: { relation: string };
          roles: Record<string, string>;
        };
      }[];
    }
  ).operations.find(
    (o) => o.operationId === binding.slip.issueOperation,
  )!.documentPosting!;
  const slip = storage.entity(machines.slip.entityId);
  const slipLine = storage.entity(
    target.relations.find((r) => r.relationId === issue.lines.relation)!
      .sourceEntityId,
  );
  const place = target.entities.find(
    (e) =>
      e.entityId ===
      target.relations.find((r) => r.relationId === issue.roles.location)!
        .targetEntityId,
  )!;
  const label = (suffix: string) =>
    place.columns.find(
      (c) =>
        c.canonicalFieldId ===
        `${place.entityId.replace(':entity.', ':field.')}_${suffix}`,
    )?.physicalName;
  const placeName = label('name') ?? label('code');
  const numbers = itemTrackingMode(target) && issue.roles.trackingNumber;
  const direct = binding.host.orderedOn?.direct?.arrivalLine;
  const { rows } = await client.query<{
    slip_line: string;
    slip: string;
    name: string;
    day: string;
    number: string | null;
    place: string;
    place_name: string | null;
    quantity: string;
    returned: boolean;
    returned_quantity: string | null;
    direct: boolean;
  }>(
    `SELECT sl.${storage.id(slipLine)}::text AS slip_line,
            s.${storage.id(slip)}::text AS slip,
            s.${storage.column(slip, machines.slip.nameFieldId)}::text AS name,
            north_star_internal.inventory_business_period($4, s.${storage.column(slip, machines.slip.takenAtFieldId)})::text AS day,
            ${numbers ? `sl.${storage.column(slipLine, numbers)}::text` : 'NULL::text'} AS number,
            sl.${storage.relation(slipLine, issue.roles.location!)}::text AS place,
            ${placeName ? `(SELECT p."${placeName}"::text FROM north_star_module."${place.physicalTableName}" p WHERE p.tenant_id = s.tenant_id AND p.environment_id = s.environment_id AND p.record_id = sl.${storage.relation(slipLine, issue.roles.location!)})` : 'NULL::text'} AS place_name,
            trim_scale(sl.${storage.column(slipLine, issue.roles.quantity!)})::text AS quantity,
            ${direct ? `sl.${storage.relation(slipLine, direct)} IS NOT NULL` : 'false'} AS direct,
            ${slipLineBackSql(storage, machines, slip, slipLine, '$2')}
       FROM ${storage.table(slip)} s
       JOIN ${storage.table(slipLine)} sl
         ON sl.${storage.relation(slipLine, issue.lines.relation)} = s.${storage.id(slip)}
        AND sl.${storage.company(slipLine)} = s.${storage.company(slip)}
      WHERE sl.${storage.relation(slipLine, binding.slip.hostLine)} = $1
        AND s.${storage.company(slip)} = $5::uuid
        AND s.${storage.column(slip, machines.slip.stateFieldId)} = $3
      ORDER BY s.${storage.column(slip, machines.slip.takenAtFieldId)} DESC,
               s.${storage.id(slip)}, sl.${storage.id(slipLine)}`,
    [
      lineId,
      machines.back.returned,
      machines.slip.taken,
      context.tenantId,
      company,
    ],
  );
  const lock = target.entities.find((e) => e.periodLock);
  const closed = await client.query<{ open: string | null; today: string }>(
    `SELECT greatest(${
      lock
        ? `(SELECT max(north_star_internal.inventory_business_period($1, k."${lock.periodLock!.closedThroughColumn}" + interval '1 millisecond'))
             FROM north_star_module."${lock.physicalTableName}" k
            WHERE k.tenant_id = $1 AND k.environment_id = $2 AND k."${lock.legalEntity!.column}" = $3::uuid AND k.archived_at IS NULL)`
        : 'NULL::date'
    }, north_star_internal.stock_books_closed_through($3::uuid) + 1)::text AS open,
       north_star_internal.inventory_business_period($1, clock_timestamp())::text AS today
      WHERE $2::uuid IS NOT NULL`,
    [context.tenantId, context.environmentId, company],
  );
  return {
    ...closed.rows[0]!,
    rows: rows.flatMap((row) => {
      const out = stillOutOf({
        quantity: row.quantity,
        returned: row.returned,
        ...(row.returned_quantity !== null && {
          returnedQuantity: row.returned_quantity,
        }),
      });
      return decimalUnits(out) > 0n
        ? [
            {
              slipLineId: row.slip_line,
              slipId: row.slip,
              slip: row.name,
              number: row.number,
              placeId: row.place,
              place: row.place_name ?? 'where it came from',
              day: row.day,
              direct: row.direct,
              out,
            },
          ]
        : [];
    }),
  };
}

/**
 * All that the press locks, before its first return is posted, and the reading
 * again under those locks. `done`: this very press was carried out before.
 */
export async function openLinePutBack(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  view: RequestRuntimeView,
  asked: Asked & {
    readonly context: TrustedRequestContext;
    readonly chosen: LinePutBackChoice;
    readonly idempotencyKey: string;
  },
): Promise<LinePutBackPlan | 'done'> {
  const { context, company, write } = asked;
  // A refusal is brought out of the module's role before it is thrown, so that
  // the trusted login can still ask whether this press was carried out already.
  const attempt = () =>
    withModuleRuntimeRole(client, () =>
      readLinePutBack(client, target, view, asked).then(
        (plan) => ({ plan, error: null }),
        (error: unknown) => ({ plan: null, error }),
      ),
    );
  const planOf = ({ plan, error }: Awaited<ReturnType<typeof attempt>>) => {
    if (error) throw error;
    if (!plan) throw new LinePutBackChanged('nothing has to go back any more');
    return plan;
  };
  const answered = async () =>
    (
      await client.query(
        `SELECT 1 FROM platform.semantic_operation_receipts
          WHERE (tenant_id,environment_id,action_id,idempotency_key)=($1,$2,$3,$4)`,
        [
          context.tenantId,
          context.environmentId,
          write.operationId,
          asked.idempotencyKey,
        ],
      )
    ).rowCount !== 0;
  if (await answered()) return 'done';
  const first = await attempt();
  // The same press at the same moment may have been faster.
  if (!first.plan && (await answered())) return 'done';
  const found = planOf(first);
  const catalog = view.projections.operation.payload;
  // One sorted call: what goes back, what is held for the line, and its shelf.
  await acquireStockIdentityLocks(client, [
    ...found.back.map(({ item, location }) => ({
      tenantId: context.tenantId,
      environmentId: context.environmentId,
      legalEntityId: company,
      itemId: item,
      locationId: location,
    })),
    ...(await withModuleRuntimeRole(client, () =>
      lineStockHoldIdentities(
        client,
        target,
        catalog,
        [write],
        context,
        [],
        [],
        false,
      ),
    )),
  ]);
  if (await answered()) return 'done';
  if (
    !(await holdBusinessWriteFence(client, {
      ...view.pointer,
      releaseId: view.release.releaseId,
    }))
  )
    refuse(
      'The app changed while you read this. Open it again and confirm again.',
    );
  await withModuleRuntimeRole(client, async () => {
    // Every record that waits for these goods is locked with the others: the
    // returns and the line each give to them, and none may be waited for once
    // an item's row is held.
    const waiting = await waitingHosts(
      { client, target, view, scope: context, company },
      [...found.back, ...found.held],
    );
    await lockStepRecords(client, target, context, [
      ...found.records,
      ...waiting,
    ]);
  });
  const now = planOf(await attempt());
  const issue = (
    catalog as {
      operations: readonly {
        operationId: string;
        documentPosting?: { readonly costing?: string };
      }[];
    }
  ).operations.find(({ operationId }) => operationId === now.steps[0]!.post);
  if (
    now.steps.length > 1 &&
    issue?.documentPosting?.costing !== 'quantityOnly'
  )
    await planJournalEntries(client, view.release.releaseId, {
      companyId: company,
      slips: now.steps.length,
      series: [],
      items: now.back.map(({ item }) => item),
    });
  return now;
}
