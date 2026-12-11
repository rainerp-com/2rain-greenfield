/**
 * PARTS-FROM-STOCK slice 1: the draft step (`line_stock_draft`, design §5.1).
 * "Take {noun} from stock" prepares a slip from a record's lines: it never
 * moves stock. A person then confirms the slip through the kernel's own
 * review (documentStock/v3), which checks everything again under its locks.
 *
 * One transaction, under the trust service's receipt:
 *  1. the record is resolved in its STORED company and locked FOR UPDATE
 *     (a move, a line write, another draft and a reopen serialize on it);
 *  2. stale slips and returns (prepared before the tenant's business day,
 *     A5) are discarded, each locked and moved only from Ready (N8): a slip
 *     a confirmation took first is left alone and counted;
 *  3. a slip or return still waiting refuses ("one slip waiting at a time");
 *  4. outstanding is computed per line (`lineStockPosition`, §4.3);
 *  5. the slip and its lines are written in Draft and moved to Ready by the
 *     declared capability move, at the server's instant (never a sent time).
 *
 * The input is exactly `{recordId}`; any other key, a time included, refuses
 * (A2). Put back is slice 2: its operation refuses here.
 */
import { randomUUID } from 'node:crypto';

import type { PoolClient } from 'pg';
import type { TrustedRequestContext } from '@north-star/runtime';
import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '@north-star/compiler';
import {
  LINE_STOCK_DRAFT_CAPABILITY,
  lineStockPosition,
  type LineStockBinding,
  type LineStockHostLine,
  type LineStockSlipLine,
} from '../../canonical-model/src/line-stock.js';
import { POLICY_DECISION_EVIDENCE_VERSION } from '../../platform-runtime/src/trust/contracts.js';
import {
  type RegisteredCapabilityOperationExecutor,
  type RegisteredOperationDefinition,
  SEMANTIC_OPERATION_RESULT_VERSION,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  SemanticQueryPolicyDeniedError,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../runtime/src/semantic-query-gateway.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type {
  PostgresCapabilityOperationExecutorContext,
  PostgresCapabilityOperationExecutorFactory,
} from './capability-operation-executor-factory.js';
import {
  LineStockStorage,
  lineStockMachines,
  type LineStockMachines,
} from './line-stock-guard.js';
import {
  auditFieldId,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import {
  recordCreations,
  recordTransitions,
} from './record-creation-occurrences.js';
import { assertRecordStateMove } from './record-state-move.js';
import { anyHeldTask, withRecordWrite } from './record-writer-transaction.js';
import { uuidV5 } from './linked-step-runner.js';
import { PostgresTrustService } from './trust/postgres-trust-service.js';
import { holdBusinessWriteFence } from './write-fence.js';

type Entity = StorageTargetPayloadV1['entities'][number];

export const LINE_STOCK_DRAFT_REFUSED = 'LINE_STOCK_DRAFT_REFUSED';

/** A plain refusal the page shows as it is (design §7.1). */
export class LineStockDraftRefusal extends Error {
  readonly code = LINE_STOCK_DRAFT_REFUSED;
  constructor(message: string) {
    super(message);
    this.name = 'LineStockDraftRefusal';
  }
}
const refuse = (message: string): never => {
  throw new LineStockDraftRefusal(message);
};
const malformed = (): never =>
  refuse('This action is not set up for these lines.');

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const quote = (identifier: string) => `"${identifier}"`;

/** The record's label field, line number field and the item's two fields. */
interface Names {
  readonly hostLabel: string;
  readonly lineNumber: string;
  readonly itemPolicy: string;
  readonly itemBaseUnit: string;
  readonly itemLabel: string;
  readonly stocked: string;
}
function namesOf(binding: LineStockBinding): Names {
  const ns = binding.host.entity.split(':')[0]!;
  const field = (entityId: string, suffix: string) =>
    `${entityId.replace(':entity.', ':field.')}_${suffix}`;
  return {
    hostLabel: field(binding.host.entity, 'name'),
    lineNumber: field(binding.host.lineEntity, 'line_number'),
    itemPolicy: `${ns}:field.item_inventory_policy`,
    itemBaseUnit: `${ns}:field.item_base_unit`,
    itemLabel: `${ns}:field.item_sku`,
    stocked: `${ns}:option.item_inventory_policy_stocked`,
  };
}

/** The tenant's business day of an instant, as the kernel compares days. */
async function businessDay(
  client: PoolClient,
  tenantId: string,
  instant: string,
): Promise<string> {
  const result = await client.query<{ day: string }>(
    'SELECT north_star_internal.inventory_business_period($1, $2)::text AS day',
    [tenantId, instant],
  );
  const day = result.rows[0]?.day;
  if (!day) return malformed();
  return day;
}

interface StateMove {
  readonly entity: Entity;
  readonly stateFieldId: string;
  readonly from: string;
  readonly to: string;
}

/**
 * The one state writer here: a declared capability move, applied only from
 * its from-state at the locked revision (the same guarded change a person's
 * move makes). It reports whether it moved; it never moves anything else.
 */
async function moveState(
  client: PoolClient,
  view: RequestRuntimeView,
  writer: RegisteredOperationDefinition,
  storage: LineStockStorage,
  company: string,
  recordId: string,
  move: StateMove,
): Promise<boolean> {
  await assertRecordStateMove(client, view, writer, {
    entityId: move.entity.entityId,
    stateFieldId: move.stateFieldId,
    fromStateId: move.from,
    toStateId: move.to,
    recordId,
    legalEntityId: company,
  });
  const state = storage.column(move.entity, move.stateFieldId);
  const { rowCount } = await client.query(
    `UPDATE ${storage.table(move.entity)}
        SET ${state} = $3, ${storage.revision(move.entity)} = ${storage.revision(move.entity)} + 1
      WHERE ${storage.id(move.entity)} = $1 AND ${storage.company(move.entity)} = $2
        AND ${state} = $4 AND ${storage.archived(move.entity)} IS NULL`,
    [recordId, company, move.to, move.from],
  );
  if (rowCount !== 1) return false;
  await recordTransitions(
    client,
    move.entity,
    state.slice(1, -1),
    company,
    recordId,
    move.from,
    move.to,
  );
  return true;
}

interface Drafted {
  readonly slipId: string;
  readonly slipName: string;
  readonly discarded: readonly string[];
}

/** ATOMIC-TASK (note §5.1): what a take on the move will do, read only. */
export interface PlannedTake {
  readonly plan: 'take' | 'adopt' | 'nothing';
  readonly lines: readonly {
    readonly hostLineId: string | null;
    readonly itemId: string;
    readonly locationId: string;
    readonly quantity: string;
  }[];
}
class Planned {
  constructor(readonly value: PlannedTake) {}
}

/** Ids of a slip and its lines derive from the step's request key, so every
 * attempt of one Task drafts the same identities (read item 1). */
const slipIdFor = (key: string) => uuidV5(key, 'northstar.line-stock-slip/v1');
const slipLineIdFor = (key: string, hostLineId: string) =>
  uuidV5(key, `northstar.line-stock-slip-line/v1\u0000${hostLineId}`);
const canonicalQuantity = (value: string) =>
  value.includes('.') ? value.replace(/\.?0+$/u, '') : value;

/** Steps 1-5 inside the receipt's transaction. */
async function draftTake(
  client: PoolClient,
  input: {
    readonly view: RequestRuntimeView;
    readonly writer: RegisteredOperationDefinition;
    readonly storage: LineStockStorage;
    readonly target: StorageTargetPayloadV1;
    readonly binding: LineStockBinding;
    readonly machines: LineStockMachines;
    readonly company: string;
    readonly hostId: string;
    readonly now: string;
    readonly today: string;
    readonly tenantId: string;
    readonly environmentId: string;
    /** The step's request key: slip and line ids derive from it. */
    readonly idKey: string;
    /** Read only: say what a take would do, write nothing (§5.1). */
    readonly plan?: true;
    /** Inside a held Task: a waiting Ready slip is adopted, not refused. */
    readonly inTask?: boolean;
  },
): Promise<Drafted> {
  const { storage, binding, machines, company, hostId } = input;
  const names = namesOf(binding);
  const noun = binding.noun;
  const host = storage.entity(binding.host.entity);
  const line = storage.entity(binding.host.lineEntity);
  const slip = storage.entity(machines.slip.entityId);
  const back = storage.entity(machines.back.entityId);
  const issue = (
    (
      input.view.projections.operation.payload as {
        operations?: readonly Record<string, unknown>[];
      }
    ).operations ?? []
  ).find((o) => o.operationId === binding.slip.issueOperation)
    ?.documentPosting as
    | {
        lines: { relation: string };
        roles: Record<string, string>;
      }
    | undefined;
  if (!issue) return malformed();
  const slipLineEntityId = input.target.relations.find(
    (r) => r.relationId === issue.lines.relation,
  )?.sourceEntityId;
  if (!slipLineEntityId) return malformed();
  const slipLine = storage.entity(slipLineEntityId);
  const slipLineField = (suffix: string) =>
    `${slipLineEntityId.replace(':entity.', ':field.')}_${suffix}`;

  // 1. The record, in its stored company, locked.
  const hostLocation =
    binding.host.location.on === 'header'
      ? `, ${storage.relation(host, binding.host.location.relation)}::text AS location`
      : ', NULL::text AS location';
  const held = await client.query<{
    company: string;
    label: string | null;
    location: string | null;
  }>(
    `SELECT ${storage.company(host)}::text AS company,
            ${storage.column(host, names.hostLabel)}::text AS label${hostLocation}
       FROM ${storage.table(host)}
      WHERE ${storage.id(host)} = $1 AND ${storage.company(host)} = $2::uuid
        AND ${storage.archived(host)} IS NULL
      FOR UPDATE`,
    [hostId, company],
  );
  // Company and ID are the key: at most one row.
  const record = held.rows[0];
  if (!record) return refuse('Unavailable');

  // 2. Stale slips and returns: discarded only from Ready (N8).
  const discarded: string[] = [];
  const staleReady = new Set<string>();
  for (const [entity, m, at, hostLink, ready, draft, toDiscarded] of [
    [
      slip,
      machines.slip.stateFieldId,
      machines.slip.takenAtFieldId,
      binding.slip.host,
      machines.slip.ready,
      machines.slip.draft,
      machines.slip.discarded,
    ],
    [
      back,
      machines.back.stateFieldId,
      `${machines.back.entityId.replace(':entity.', ':field.')}_returned_at`,
      binding.return.host,
      machines.back.ready,
      machines.back.draft,
      machines.back.discarded,
    ],
  ] as const) {
    const waiting = await client.query<{
      id: string;
      name: string;
      at: string;
      state: string;
    }>(
      `SELECT ${storage.id(entity)}::text AS id,
              ${storage.column(entity, `${entity.entityId.replace(':entity.', ':field.')}_name`)}::text AS name,
              to_char(${storage.column(entity, at)} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS at,
              ${storage.column(entity, m)}::text AS state
         FROM ${storage.table(entity)}
        WHERE ${storage.relation(entity, hostLink)} = $1
          AND ${storage.company(entity)} = $3::uuid
          AND ${storage.column(entity, m)} = ANY($2::text[])
          AND ${storage.archived(entity)} IS NULL
        ORDER BY 2`,
      [hostId, [draft, ready], company],
    );
    // The discard is the guarded change itself (N8): it takes the slip's
    // row lock and writes only from Ready. A confirmation that took the
    // slip first leaves no Ready row, so nothing is discarded.
    for (const row of waiting.rows) {
      if (row.state !== ready) continue;
      const day = await businessDay(client, input.tenantId, row.at);
      if (day >= input.today) continue;
      if (input.plan) {
        staleReady.add(row.id);
        continue;
      }
      const moved = await moveState(
        client,
        input.view,
        input.writer,
        storage,
        company,
        row.id,
        { entity, stateFieldId: m, from: ready, to: toDiscarded },
      );
      if (moved) discarded.push(row.name);
    }
  }

  // 3. One slip waiting at a time.
  const stillWaiting = await client.query<{
    id: string;
    name: string;
    kind: 'slip' | 'back';
  }>(
    `SELECT ${storage.id(slip)}::text AS id,
            ${storage.column(slip, machines.slip.nameFieldId)}::text AS name,
            'slip' AS kind
       FROM ${storage.table(slip)}
      WHERE ${storage.relation(slip, binding.slip.host)} = $1
        AND ${storage.company(slip)} = $4::uuid
        AND ${storage.column(slip, machines.slip.stateFieldId)} = ANY($2::text[])
        AND ${storage.archived(slip)} IS NULL
      UNION ALL
     SELECT ${storage.id(back)}::text,
            ${storage.column(back, `${machines.back.entityId.replace(':entity.', ':field.')}_name`)}::text,
            'back'
       FROM ${storage.table(back)}
      WHERE ${storage.relation(back, binding.return.host)} = $1
        AND ${storage.company(back)} = $4::uuid
        AND ${storage.column(back, machines.back.stateFieldId)} = ANY($3::text[])
        AND ${storage.archived(back)} IS NULL
      ORDER BY 2`,
    // Only Ready waits (a hand-made Draft slip is inert).
    [hostId, [machines.slip.ready], [machines.back.ready], company],
  );
  const waitingRows = stillWaiting.rows.filter(
    (row) => !staleReady.has(row.id),
  );
  const waitingSlip = waitingRows[0];
  // ATOMIC-TASK (note §5.1, `adopt`): inside a Task, a slip already waiting
  // from before is confirmed by the Task, then the move; never a second slip.
  if (
    waitingSlip &&
    waitingRows.length === 1 &&
    waitingSlip.kind === 'slip' &&
    (input.plan || input.inTask)
  ) {
    if (!input.plan)
      return { slipId: waitingSlip.id, slipName: waitingSlip.name, discarded };
    const adopted = await client.query<{
      host_line: string | null;
      item: string;
      location: string;
      quantity: string;
    }>(
      `SELECT sl.${storage.relation(slipLine, binding.slip.hostLine)}::text AS host_line,
              sl.${storage.relation(slipLine, issue.roles.item!)}::text AS item,
              sl.${storage.relation(slipLine, issue.roles.location!)}::text AS location,
              trim_scale(sl.${storage.column(slipLine, issue.roles.quantity!)})::text AS quantity
         FROM ${storage.table(slipLine)} sl
        WHERE sl.${storage.relation(slipLine, issue.lines.relation)} = $1
          AND sl.${storage.company(slipLine)} = $2::uuid
          AND sl.${storage.archived(slipLine)} IS NULL`,
      [waitingSlip.id, company],
    );
    throw new Planned({
      plan: 'adopt',
      lines: adopted.rows.map((row) => ({
        hostLineId: row.host_line,
        itemId: row.item,
        locationId: row.location,
        quantity: canonicalQuantity(row.quantity),
      })),
    });
  }
  if (waitingSlip)
    refuse(
      `${sentence(noun)} slip ${waitingSlip.name} is waiting. Take or discard it first.`,
    );

  // 4. The lines and what Taken slips hold (§4.3).
  const item = input.target.entities.find(
    (e) => e.entityId === `${binding.host.entity.split(':')[0]}:entity.item`,
  );
  if (!item) return malformed();
  const itemColumn = (fieldId: string) => {
    const found = item.columns.find((c) => c.canonicalFieldId === fieldId);
    if (!found) return malformed();
    return quote(found.physicalName);
  };
  const lineLocation =
    binding.host.location.on === 'line'
      ? `l.${storage.relation(line, binding.host.location.relation)}::text`
      : 'NULL::text';
  const unit = binding.host.unit
    ? `l.${storage.column(line, binding.host.unit)}::text`
    : 'NULL::text';
  const lines = await client.query<{
    id: string;
    number: string;
    item: string | null;
    stocked: boolean;
    quantity: string | null;
    location: string | null;
    unit: string | null;
    base_unit: string | null;
    sku: string | null;
  }>(
    `SELECT l.${storage.id(line)}::text AS id,
            l.${storage.column(line, names.lineNumber)}::text AS number,
            l.${storage.relation(line, binding.host.item)}::text AS item,
            COALESCE(i.${itemColumn(names.itemPolicy)} = $2, false) AS stocked,
            trim_scale(l.${storage.column(line, binding.host.quantity)})::text AS quantity,
            ${lineLocation} AS location,
            ${unit} AS unit,
            i.${itemColumn(names.itemBaseUnit)}::text AS base_unit,
            i.${itemColumn(names.itemLabel)}::text AS sku
       FROM ${storage.table(line)} l
       LEFT JOIN north_star_module.${quote(item.physicalTableName)} i
         ON i.${quote(item.recordIdentity.column)} = l.${storage.relation(line, binding.host.item)}
      WHERE l.${storage.relation(line, binding.host.lines)} = $1
        AND l.${storage.company(line)} = $3::uuid
        AND l.${storage.archived(line)} IS NULL
      ORDER BY l.${storage.column(line, names.lineNumber)}`,
    [hostId, names.stocked, company],
  );
  const taken = await client.query<{
    slip: string;
    name: string;
    state: string;
    returned: boolean;
    host_line: string;
    item: string;
    quantity: string;
  }>(
    `SELECT s.${storage.id(slip)}::text AS slip,
            s.${storage.column(slip, machines.slip.nameFieldId)}::text AS name,
            s.${storage.column(slip, machines.slip.stateFieldId)}::text AS state,
            EXISTS (
              SELECT 1 FROM ${storage.table(back)} r
               WHERE r.${storage.relation(back, machines.back.slipRelationId)} = s.${storage.id(slip)}
                 AND r.${storage.company(back)} = s.${storage.company(slip)}
                 AND r.${storage.column(back, machines.back.stateFieldId)} = $2
            ) AS returned,
            sl.${storage.relation(slipLine, binding.slip.hostLine)}::text AS host_line,
            sl.${storage.relation(slipLine, issue.roles.item!)}::text AS item,
            trim_scale(sl.${storage.column(slipLine, issue.roles.quantity!)})::text AS quantity
       FROM ${storage.table(slip)} s
       JOIN ${storage.table(slipLine)} sl
         ON sl.${storage.relation(slipLine, issue.lines.relation)} = s.${storage.id(slip)}
        AND sl.${storage.company(slipLine)} = s.${storage.company(slip)}
      WHERE s.${storage.relation(slip, binding.slip.host)} = $1
        AND s.${storage.company(slip)} = $4::uuid
        AND s.${storage.column(slip, machines.slip.stateFieldId)} = $3`,
    [hostId, machines.back.returned, machines.slip.taken, company],
  );
  const hostLines: LineStockHostLine[] = lines.rows.map((row) => ({
    lineId: row.id,
    lineNumber: Number(row.number),
    itemId: row.item,
    stocked: row.stocked,
    quantity: row.quantity,
  }));
  const slipLines: LineStockSlipLine[] = taken.rows.map((row) => ({
    slipId: row.slip,
    slipName: row.name,
    slipState: 'taken',
    returned: row.returned,
    hostLineId: row.host_line,
    itemId: row.item,
    quantity: row.quantity,
  }));
  const position = lineStockPosition(hostLines, slipLines);
  const toTake = position.lines.flatMap((p) => {
    if (p.status.kind !== 'toTake') return [];
    const row = lines.rows.find((r) => r.id === p.lineId)!;
    return [{ ...row, outstanding: p.status.quantity }];
  });
  if (toTake.length === 0 && input.plan)
    throw new Planned({ plan: 'nothing', lines: [] });
  if (toTake.length === 0) {
    // S2 fix round: more out than the lines now need (a cut quantity or a
    // removed line) never holds a move, so the record lists it here as to
    // put back; Put back itself is design slice 2.
    const toPutBack = [
      ...position.lines.flatMap((p) => {
        if (p.status.kind !== 'toPutBack') return [];
        const row = lines.rows.find((r) => r.id === p.lineId)!;
        return [`line ${row.number}, ${p.status.quantity}`];
      }),
      ...position.strays.map(
        (s) => `${s.quantity} from a removed or changed line`,
      ),
    ];
    refuse(
      toPutBack.length === 0
        ? `Nothing on this record is left to take from stock.`
        : `Nothing on this record is left to take from stock. To put back (coming soon): ${toPutBack.join('; ')}.`,
    );
  }
  for (const row of toTake) {
    const location = row.location ?? record.location;
    if (!location)
      refuse(
        `Line ${row.number} needs a location to take ${row.sku ?? 'its item'} from.`,
      );
    if (!row.base_unit) return malformed();
    if (binding.host.unit && row.unit !== null && row.unit !== row.base_unit)
      refuse(
        `Line ${row.number} is in ${row.unit}, but ${row.sku ?? 'its item'} is counted in ${row.base_unit}. Change the line to ${row.base_unit}.`,
      );
  }

  if (input.plan)
    throw new Planned({
      plan: 'take',
      lines: toTake.map((row) => ({
        hostLineId: row.id,
        itemId: row.item!,
        locationId: (row.location ?? record.location)!,
        quantity: canonicalQuantity(row.outstanding),
      })),
    });

  // 5. The slip, in Draft, then Ready.
  const count = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM ${storage.table(slip)}
      WHERE ${storage.relation(slip, binding.slip.host)} = $1
        AND ${storage.company(slip)} = $2::uuid`,
    [hostId, company],
  );
  const slipId = slipIdFor(input.idKey);
  const slipName = `${record.label ?? 'Slip'}/${String(Number(count.rows[0]?.n ?? 0) + 1)}`;
  const scope = [input.tenantId, input.environmentId];
  await client.query(
    `INSERT INTO ${storage.table(slip)}
       (tenant_id, environment_id, ${storage.company(slip)}, ${storage.id(slip)},
        ${storage.revision(slip)}, ${storage.archived(slip)},
        ${storage.column(slip, machines.slip.nameFieldId)},
        ${storage.column(slip, machines.slip.takenAtFieldId)},
        ${storage.relation(slip, binding.slip.host)},
        ${storage.column(slip, machines.slip.stateFieldId)})
     VALUES ($1, $2, $3, $4, 1, NULL, $5, $6::timestamptz, $7, $8)`,
    [
      ...scope,
      company,
      slipId,
      slipName,
      input.now,
      hostId,
      machines.slip.draft,
    ],
  );
  await recordCreations(client, slip, company, [slipId]);
  const slipLineIds: string[] = [];
  for (const [index, row] of toTake.entries()) {
    const lineId = slipLineIdFor(input.idKey, row.id);
    slipLineIds.push(lineId);
    await client.query(
      `INSERT INTO ${storage.table(slipLine)}
         (tenant_id, environment_id, ${storage.company(slipLine)}, ${storage.id(slipLine)},
          ${storage.revision(slipLine)}, ${storage.archived(slipLine)},
          ${storage.relation(slipLine, issue.lines.relation)},
          ${storage.column(slipLine, slipLineField('line_number'))},
          ${storage.column(slipLine, issue.roles.quantity!)},
          ${storage.column(slipLine, issue.roles.unit!)},
          ${storage.relation(slipLine, issue.roles.item!)},
          ${storage.relation(slipLine, issue.roles.location!)},
          ${storage.relation(slipLine, binding.slip.hostLine)})
       VALUES ($1, $2, $3, $4, 1, NULL, $5, $6, $7::numeric, $8, $9, $10, $11)`,
      [
        ...scope,
        company,
        lineId,
        slipId,
        String(index + 1),
        row.outstanding,
        row.base_unit,
        row.item,
        row.location ?? record.location,
        row.id,
      ],
    );
  }
  await recordCreations(client, slipLine, company, slipLineIds);
  const readied = await moveState(
    client,
    input.view,
    input.writer,
    storage,
    company,
    slipId,
    {
      entity: slip,
      stateFieldId: machines.slip.stateFieldId,
      from: machines.slip.draft,
      to: machines.slip.ready,
    },
  );
  if (!readied) return malformed();
  return { slipId, slipName, discarded };
}

function draftExecutor(
  ctx: PostgresCapabilityOperationExecutorContext,
): RegisteredCapabilityOperationExecutor {
  const target = ctx.projection(PROJECTION_FAMILY_IDS.storageTarget)
    .payload as StorageTargetPayloadV1;
  const storage = new LineStockStorage(target);
  const bindingOf = (definition: { lineStock?: LineStockBinding }) => {
    // Put back drafts from slice 2.
    if (!definition.lineStock)
      return refuse('Putting things back in stock is coming soon.');
    return definition.lineStock;
  };
  // ATOMIC-TASK (note §5.1, owner answer A): on a record whose lines are
  // taken on a move, Take and confirm are done only by that move's Task.
  const refuseOutsideTask = (
    view: RequestRuntimeView,
    binding: LineStockBinding,
  ) => {
    const moves = binding.host.takeMoves ?? [];
    if (!moves.length || anyHeldTask() || lineStockTaskHooks.standaloneOnMove)
      return;
    refuse(takeOnMoveSentence(view, binding));
  };
  const hostIdOf = (input: unknown): string => {
    if (
      !input ||
      typeof input !== 'object' ||
      Array.isArray(input) ||
      Object.keys(input).length !== 1 ||
      typeof (input as { recordId?: unknown }).recordId !== 'string'
    )
      return refuse('Take from stock needs the record and nothing else.');
    return (input as { recordId: string }).recordId;
  };
  /** The record's stored company, as `prepareAuthorization` resolves it. */
  const companyFor = async (
    r: {
      readonly context: TrustedRequestContext;
      readonly definition: { operationId: string };
      readonly idempotencyKey?: string;
      readonly inputDigest?: string;
      readonly recordCompanyId?: string;
      readonly mayPrepareInCompany: (company: string) => Promise<boolean>;
    },
    binding: LineStockBinding,
    hostId: string,
  ): Promise<string> => {
    const host = storage.entity(binding.host.entity);
    const pick = async (owners: string[]): Promise<string | undefined> => {
      if (r.recordCompanyId !== undefined)
        return owners.includes(r.recordCompanyId)
          ? r.recordCompanyId
          : undefined;
      const allowed: string[] = [];
      for (const owner of owners)
        if (await r.mayPrepareInCompany(owner)) allowed.push(owner);
      return allowed.length === 1 ? allowed[0] : undefined;
    };
    const found = await withRecordWrite(
      ctx.pool,
      r.context,
      async (client): Promise<{ replayed?: string; owners: string[] }> => {
        if (r.idempotencyKey !== undefined && r.inputDigest !== undefined) {
          const receipt = await client.query<{ company: string }>(
            `SELECT i.metadata->'companyId'->>'value' AS company
               FROM platform.semantic_operation_receipts r
               JOIN platform.trust_action_invocations i USING (tenant_id, environment_id, invocation_id)
              WHERE (r.tenant_id, r.environment_id, r.action_id, r.idempotency_key, r.principal_id, r.input_digest)
                  = ($1, $2, $3, $4, $5, $6)`,
            [
              r.context.tenantId,
              r.context.environmentId,
              r.definition.operationId,
              r.idempotencyKey,
              r.context.principalId,
              r.inputDigest,
            ],
          );
          if (receipt.rows[0])
            return { replayed: receipt.rows[0].company, owners: [] };
        }
        const stored = await withModuleRuntimeRole(client, () =>
          client.query<{ company: string }>(
            `SELECT ${storage.company(host)}::text AS company
               FROM ${storage.table(host)}
              WHERE ${storage.id(host)} = $1 AND ${storage.archived(host)} IS NULL`,
            [hostId],
          ),
        );
        return { owners: stored.rows.map((row) => row.company) };
      },
    );
    const company = found.replayed ?? (await pick(found.owners));
    if (!company) return refuse('Unavailable');
    return company;
  };
  return {
    capabilityId: LINE_STOCK_DRAFT_CAPABILITY,
    joinsTask: true,
    /** ATOMIC-TASK (note §5.1): what the take will do, read only. */
    async reviewTaskStep(r) {
      const binding = bindingOf(r.definition);
      const hostId = hostIdOf(r.input);
      const company = await companyFor(r, binding, hostId);
      const machines = lineStockMachines(
        r.view.projections.operation.payload,
        r.definition.operationId,
        binding,
      );
      const now = ctx.currentInstant();
      const planned = await withRecordWrite(ctx.pool, r.context, (client) =>
        withModuleRuntimeRole(client, async () => {
          const today = await businessDay(client, r.context.tenantId, now);
          try {
            await draftTake(client, {
              view: r.view,
              writer: r.definition,
              storage,
              target,
              binding,
              machines,
              company,
              hostId,
              now,
              today,
              tenantId: r.context.tenantId,
              environmentId: r.context.environmentId,
              idKey: hostId,
              plan: true,
            });
          } catch (error) {
            if (error instanceof Planned) return error.value;
            throw error;
          }
          return malformed();
        }),
      );
      return {
        plan: planned.plan,
        reviewed: planned.lines.map((line) => ({ ...line })),
        identities: planned.lines.map((line) => ({
          legalEntityId: company,
          itemId: line.itemId,
          locationId: line.locationId,
        })),
      };
    },
    async prepareAuthorization(r) {
      const binding = bindingOf(r.definition);
      refuseOutsideTask(r.view, binding);
      const hostId = hostIdOf(r.input);
      const query = r.readBackDefinition;
      if (
        query.queryType !== 'get' ||
        query.legalEntityScope?.cardinality !== 'exactlyOne'
      )
        return malformed();
      // A record ID may be reused in another company: never take the first
      // row (the stored company, never an input; a replay reads its receipt).
      const company = await companyFor(r, binding, hostId);
      return {
        decisionInput: { legalEntityId: company },
        legalEntityReadScopeIds: [company],
        readBackArguments: {
          recordId: hostId,
          [query.legalEntityScope.operand.parameterId]: company,
        },
      };
    },
    async execute(r) {
      const binding = bindingOf(r.definition);
      refuseOutsideTask(r.view, binding);
      const hostId = hostIdOf(r.input);
      const company = r.authorization.legalEntityReadScopeIds[0];
      if (!company) return malformed();
      const machines = lineStockMachines(
        r.view.projections.operation.payload,
        r.definition.operationId,
        binding,
      );
      // The person must be able to read the record itself (§4.2 item 6).
      const hostGet = `${binding.host.entity.replace(':entity.', ':query.')}_get`;
      try {
        const read = await ctx.queryGateway.invoke(r.view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: hostGet,
          arguments: {
            recordId: hostId,
            [`${hostGet.replace(':query.', ':parameter.')}_legal_entity_scope`]:
              company,
          },
        });
        if (!read.records.some((row) => row.recordId === hostId))
          refuse('Unavailable');
      } catch (error) {
        if (error instanceof SemanticQueryPolicyDeniedError)
          refuse('Unavailable');
        throw error;
      }
      const now = ctx.currentInstant();
      let drafted: Drafted | undefined;
      const trust = await new PostgresTrustService(
        ctx.pool,
      ).executeIdempotentAcceptedMutation(
        r.context,
        await ctx.actorIssuer.issue(r.context),
        {
          actionId: r.definition.operationId,
          idempotencyKey: r.idempotencyKey,
          inputDigest: r.inputDigest,
          releaseContentHash: r.view.release.contentHash,
          releaseId: r.view.release.releaseId,
          pointerId: r.view.pointer.pointerId,
          fence: r.view.pointer.fence,
        },
        async (client) => {
          if (
            !(await holdBusinessWriteFence(client, {
              ...r.view.pointer,
              releaseId: r.view.release.releaseId,
            }))
          )
            return malformed();
          const today = await businessDay(client, r.context.tenantId, now);
          drafted = await withModuleRuntimeRole(client, () =>
            draftTake(client, {
              view: r.view,
              writer: r.definition,
              storage,
              target,
              binding,
              machines,
              company,
              hostId,
              now,
              today,
              tenantId: r.context.tenantId,
              environmentId: r.context.environmentId,
              idKey: r.idempotencyKey,
              inTask: anyHeldTask() !== undefined,
            }),
          );
          const metadata = {
            companyId: { classification: 'INTERNAL' as const, value: company },
            slipId: {
              classification: 'INTERNAL' as const,
              value: drafted.slipId,
            },
          };
          return {
            mutationResult: {
              recordId: hostId,
              slipId: drafted.slipId,
              slipName: drafted.slipName,
              discarded: drafted.discarded,
            },
            command: {
              actionId: r.definition.operationId,
              causationId: null,
              channel: r.channel,
              correlationId: randomUUID(),
              invocationId: randomUUID(),
              metadata,
              releaseContentHash: r.view.release.contentHash,
              releaseId: r.view.release.releaseId,
              policy: {
                decision: 'ALLOW' as const,
                evaluatorVersion: r.policyEvaluatorVersion,
                policyVersion: r.policyVersion,
                relevantInputs: metadata,
                schemaVersion: POLICY_DECISION_EVIDENCE_VERSION,
              },
              change: {
                changeDocumentId: randomUUID(),
                recordId: drafted.slipId,
                recordType: machines.slip.entityId,
                revision: 2,
                changes: [
                  {
                    classification: 'INTERNAL' as const,
                    fieldId: auditFieldId('line_stock_slip'),
                    oldState: { state: 'ABSENT' as const },
                    newState: {
                      state: 'VALUE' as const,
                      value: drafted.slipName,
                    },
                  },
                ],
              },
              event: {
                eventId: randomUUID(),
                eventSchemaVersion: 'northstar.line-stock-slip-event/v1',
                eventType: `${LINE_STOCK_DRAFT_CAPABILITY.split(':')[0]!}:event.line_stock_slip_drafted`,
                payload: metadata,
              },
              outbox: {
                outboxId: randomUUID(),
                deduplicationKey:
                  r.definition.operationId +
                  ':' +
                  r.context.principalId +
                  ':' +
                  r.idempotencyKey,
              },
            },
          };
        },
      );
      // A replay returns the slip its receipt recorded.
      const slipId =
        drafted?.slipId ??
        (trust.mutationResult as { slipId?: string } | undefined)?.slipId;
      let readBack = null;
      if (slipId) {
        const slipGet = r.readBackDefinition;
        try {
          const current = await ctx.queryGateway.invoke(r.view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: slipGet.queryId,
            arguments: {
              recordId: slipId,
              [slipGet.legalEntityScope!.operand.parameterId]: company,
            },
          });
          readBack =
            current.records.find((row) => row.recordId === slipId) ?? null;
        } catch (error) {
          if (!(error instanceof SemanticQueryPolicyDeniedError)) throw error;
        }
      }
      return {
        kind: 'semanticOperationResult',
        schemaVersion: SEMANTIC_OPERATION_RESULT_VERSION,
        operationId: r.definition.operationId,
        outcome: 'succeeded',
        readBack,
        trust: {
          changeDocumentId: trust.changeDocumentId,
          domainEventId: trust.domainEventId,
          invocationId: trust.invocationId,
          outboxId: trust.outboxId,
        },
        unsupportedReason: null,
      };
    },
  };
}

/**
 * Test seam: PARTS-FROM-STOCK-S2's own suite drives the line guard with a
 * Take and a confirmation made on their own, as a record from before
 * ATOMIC-TASK has them. Product code never sets it.
 */
export const lineStockTaskHooks: { standaloneOnMove: boolean } = {
  standaloneOnMove: false,
};

/** The refusal of a standalone Take or confirm on a take-on-move record. */
export function takeOnMoveSentence(
  view: RequestRuntimeView,
  binding: LineStockBinding,
): string {
  const operations =
    (
      view.projections.operation.payload as {
        operations?: readonly { operationId?: string; label?: string }[];
      }
    ).operations ?? [];
  const label =
    operations.find((op) => op.operationId === binding.host.takeMoves?.[0])
      ?.label ?? 'the move';
  return `Use ${label}; it takes the ${binding.noun} and moves the record together.`;
}

/** Registered at product assembly (apps/api), never by import. */
export const LINE_STOCK_DRAFT_FACTORY: PostgresCapabilityOperationExecutorFactory =
  Object.freeze({
    capabilityId: LINE_STOCK_DRAFT_CAPABILITY,
    verificationRefusal: {
      code: LINE_STOCK_DRAFT_REFUSED,
      reason: 'This action is not set up for these lines.',
    },
    create: draftExecutor,
  });
