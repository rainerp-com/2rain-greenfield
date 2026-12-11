/**
 * PARTS-FROM-STOCK slice 1: "nothing waiting" (design §4.2 items 8-9, §5.2;
 * A4, W1). While a slip or return of a record waits (Draft or Ready), the
 * record's lines cannot be added, changed, removed or restored, and the
 * record cannot be moved back to its initial state. The kernel confirms the
 * slip and never reads the record, so the check sits on the record's side.
 *
 * It runs inside the write's own transaction, before anything is written,
 * after taking the record's row lock: FOR UPDATE for a move (as X3 does),
 * FOR SHARE for a line write (as the line's parent guard does). The draft
 * step holds the record FOR UPDATE while it makes and readies a slip, so the
 * two serialize: whichever commits second sees the other.
 */
import type { PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  lineStockBindings,
  lineStockPosition,
  type LineStockBinding,
} from '../../canonical-model/src/line-stock.js';

type StorageEntity = StorageTargetPayloadV1['entities'][number];
type Row = Record<string, unknown>;

export const LINE_STOCK_SLIP_WAITING = 'LINE_STOCK_SLIP_WAITING';
export const LINE_STOCK_NOT_SETTLED = 'LINE_STOCK_NOT_SETTLED';

const record = (v: unknown): v is Row =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const quote = (identifier: string) => {
  if (!/^[a-z_][a-z0-9_]*$/u.test(identifier))
    throw new Error(`line-stock storage identifier is invalid: ${identifier}`);
  return `"${identifier}"`;
};

/** Physical names for the record, its lines, the slip and the return. */
export class LineStockStorage {
  constructor(private readonly target: StorageTargetPayloadV1) {}

  entity(entityId: string): StorageEntity {
    const found = this.target.entities.filter((e) => e.entityId === entityId);
    if (found.length !== 1 || !found[0]!.legalEntity)
      throw new Error(`line-stock storage is missing ${entityId}`);
    return found[0]!;
  }

  table(entity: StorageEntity): string {
    return `north_star_module.${quote(entity.physicalTableName)}`;
  }

  column(entity: StorageEntity, fieldId: string): string {
    const found = entity.columns.filter((c) => c.canonicalFieldId === fieldId);
    if (found.length !== 1)
      throw new Error(`line-stock storage is missing ${fieldId}`);
    return quote(found[0]!.physicalName);
  }

  relation(entity: StorageEntity, relationId: string): string {
    const found = this.target.relations.find(
      (r) => r.relationId === relationId,
    );
    if (!found || found.sourceEntityId !== entity.entityId)
      throw new Error(`line-stock storage is missing ${relationId}`);
    return quote(found.relationColumn.physicalName);
  }

  id(entity: StorageEntity): string {
    return quote(entity.recordIdentity.column);
  }

  archived(entity: StorageEntity): string {
    return quote(entity.archive.archivedAtColumn);
  }

  company(entity: StorageEntity): string {
    return quote(entity.legalEntity!.column);
  }

  revision(entity: StorageEntity): string {
    return quote(entity.optimisticRevision.column);
  }
}

/** The slip's and return's lifecycles, resolved from the compiled catalog. */
export interface LineStockMachines {
  readonly slip: {
    readonly entityId: string;
    readonly stateFieldId: string;
    readonly draft: string;
    readonly ready: string;
    readonly taken: string;
    readonly discarded: string;
    readonly nameFieldId: string;
    readonly takenAtFieldId: string;
  };
  readonly back: {
    readonly entityId: string;
    readonly stateFieldId: string;
    readonly draft: string;
    readonly ready: string;
    readonly returned: string;
    readonly discarded: string;
    readonly slipRelationId: string;
  };
}

/**
 * Resolve the lifecycles from the issue and return blocks and the Take
 * draft's declared moves. Anything missing is a malformed catalog and
 * refuses, never reads as "nothing waiting".
 */
export function lineStockMachines(
  catalog: unknown,
  take: string,
  binding: LineStockBinding,
): LineStockMachines {
  const operations =
    record(catalog) && Array.isArray(catalog.operations)
      ? catalog.operations.filter(record)
      : [];
  const op = (operationId: string) => {
    const found = operations.find((o) => o.operationId === operationId);
    if (!found) throw new Error(`line-stock catalog is missing ${operationId}`);
    return found;
  };
  const block = (operationId: string) => {
    const b = op(operationId).documentPosting;
    if (!record(b) || !record(b.header) || !record(b.state) || !record(b.roles))
      throw new Error(`line-stock catalog has no posting on ${operationId}`);
    return b as Row & { header: Row; state: Row; roles: Row };
  };
  const issue = block(binding.slip.issueOperation);
  const back = block(binding.return.returnOperation);
  // Every move the draft capability declares, on any of its operations.
  const moves = operations.flatMap((o) =>
    record(o.effect) &&
    Array.isArray(o.effect.moves) &&
    o.operationId !== undefined
      ? o.effect.moves
          .filter(record)
          .map((m): Row => ({ ...m, operationId: o.operationId }))
      : [],
  );
  const move = (
    operationId: string | undefined,
    entityId: unknown,
    from: unknown,
    to?: unknown,
  ) => {
    const found = moves.find(
      (m) =>
        (operationId === undefined || m.operationId === operationId) &&
        m.entityId === entityId &&
        (from === undefined || m.fromStateId === from) &&
        (to === undefined || m.toStateId === to),
    );
    if (!found)
      throw new Error(
        `line-stock catalog is missing a move of ${String(entityId)}`,
      );
    return found;
  };
  const slipEntity = String(issue.header.entity);
  const backEntity = String(back.header.entity);
  const slipReady = move(take, slipEntity, undefined, issue.state.from);
  const slipDiscard = move(take, slipEntity, issue.state.from, undefined);
  const backReady = move(undefined, backEntity, undefined, back.state.from);
  const backDiscard = move(take, backEntity, back.state.from, undefined);
  const name = (entityId: string) =>
    `${entityId.replace(':entity.', ':field.')}_name`;
  return {
    slip: {
      entityId: slipEntity,
      stateFieldId: String(issue.state.field),
      draft: String(slipReady.fromStateId),
      ready: String(issue.state.from),
      taken: String(issue.state.to),
      discarded: String(slipDiscard.toStateId),
      nameFieldId: name(slipEntity),
      takenAtFieldId: String(issue.roles.effectiveAt),
    },
    back: {
      entityId: backEntity,
      stateFieldId: String(back.state.field),
      draft: String(backReady.fromStateId),
      ready: String(back.state.from),
      returned: String(back.state.to),
      discarded: String(backDiscard.toStateId),
      slipRelationId: String(back.roles.originalIssue),
    },
  };
}

/** The waiting slips and returns of one record, by name, in its company. */
export async function waitingSlipNames(
  client: PoolClient,
  storage: LineStockStorage,
  machines: LineStockMachines,
  binding: LineStockBinding,
  hostId: string,
  company: string,
): Promise<readonly string[]> {
  const slip = storage.entity(machines.slip.entityId);
  const back = storage.entity(machines.back.entityId);
  const result = await client.query<{ name: string }>(
    `SELECT s.${storage.column(slip, machines.slip.nameFieldId)}::text AS name
       FROM ${storage.table(slip)} s
      WHERE s.${storage.relation(slip, binding.slip.host)} = $1
        AND s.${storage.company(slip)} = $4::uuid
        AND s.${storage.column(slip, machines.slip.stateFieldId)} = ANY($2::text[])
      UNION ALL
     SELECT r.${storage.column(back, `${machines.back.entityId.replace(':entity.', ':field.')}_name`)}::text
       FROM ${storage.table(back)} r
      WHERE r.${storage.relation(back, binding.return.host)} = $1
        AND r.${storage.company(back)} = $4::uuid
        AND r.${storage.column(back, machines.back.stateFieldId)} = ANY($3::text[])
      ORDER BY 1`,
    // Only Ready waits: the draft step never commits a Draft slip, and a
    // Draft slip made by hand can never be readied or posted.
    [hostId, [machines.slip.ready], [machines.back.ready], company],
  );
  return result.rows.map((row) => row.name);
}

export interface LineStockWrite {
  readonly operationId: string;
  readonly effectKind: string;
  readonly entityId: string;
  readonly recordId: string;
  /** A create's relation inputs (the line's parent link). */
  readonly relations: Readonly<Record<string, unknown>>;
  /**
   * The write's STORED company (editCompany, or the create's company), read
   * only when the write is one the guard looks at: a company-owned table's key
   * includes the company, so a record ID alone can name another company's row.
   */
  readonly company: () => Promise<string | null>;
}

/**
 * Refuse the write while a slip waits, with the design's sentence (§7.1).
 * `refuse` builds the interpreter's typed error.
 */
export async function requireNothingWaiting(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  write: LineStockWrite,
  refuse: (code: string, message: string) => Error,
): Promise<void> {
  const bindings = lineStockBindings(catalog);
  if (bindings.length === 0) return;
  // The check below reads the committed state under a row lock; a snapshot
  // taken earlier (repeatable read) would not see a concurrent Take.
  const level = await client.query<{ level: string }>(
    "SELECT current_setting('transaction_isolation') AS level",
  );
  if (level.rows[0]?.level !== 'read committed')
    throw new Error('line-stock guard requires a read committed transaction');
  const storage = new LineStockStorage(target);
  for (const { operationId: take, binding } of bindings) {
    const reopen =
      write.effectKind === 'transitionStateEffect' &&
      write.entityId === binding.host.entity &&
      binding.host.reopenMoves.includes(write.operationId);
    // S2 (design §4.4): a take move commits only after its stock did.
    const takeMove =
      write.effectKind === 'transitionStateEffect' &&
      write.entityId === binding.host.entity &&
      (binding.host.takeMoves ?? []).includes(write.operationId);
    const lineWrite =
      write.entityId === binding.host.lineEntity &&
      [
        'createRecordEffect',
        'updateRecordEffect',
        'archiveRecordEffect',
        'restoreRecordEffect',
      ].includes(write.effectKind);
    if (!reopen && !takeMove && !lineWrite) continue;
    const company = await write.company();
    if (company === null)
      throw new Error('line-stock guard could not resolve the write company');
    const host = storage.entity(binding.host.entity);
    const move = reopen || takeMove;
    let hostId: string | null = move ? write.recordId : null;
    if (lineWrite) {
      const line = storage.entity(binding.host.lineEntity);
      if (write.effectKind === 'createRecordEffect') {
        const parent = write.relations[binding.host.lines];
        hostId = typeof parent === 'string' ? parent : null;
      } else {
        const found = await client.query<{ parent: string }>(
          `SELECT ${storage.relation(line, binding.host.lines)}::text AS parent
             FROM ${storage.table(line)}
            WHERE ${storage.id(line)} = $1
              AND ${storage.company(line)} = $2::uuid`,
          [write.recordId, company],
        );
        // Company and ID are the key: at most one row.
        hostId = found.rows[0]?.parent ?? null;
      }
    }
    // No parent yet: the line's own parent check refuses it later.
    if (hostId === null) continue;
    const locked = await client.query(
      `SELECT 1 FROM ${storage.table(host)}
        WHERE ${storage.id(host)} = $1
          AND ${storage.company(host)} = $2::uuid
        ${move ? 'FOR UPDATE' : 'FOR SHARE'}`,
      [hostId, company],
    );
    if (locked.rowCount === 0) continue;
    const machines = lineStockMachines(catalog, take, binding);
    const waiting = await waitingSlipNames(
      client,
      storage,
      machines,
      binding,
      hostId,
      company,
    );
    const noun = binding.noun.charAt(0).toUpperCase() + binding.noun.slice(1);
    // A forward take move refused for a waiting slip says what lets it
    // through (confirm the slip), not the reopen and line-edit sentence.
    if (waiting.length > 0)
      throw refuse(
        takeMove ? LINE_STOCK_NOT_SETTLED : LINE_STOCK_SLIP_WAITING,
        takeMove
          ? `${noun} slip ${waiting[0]!} is waiting. Take it from stock first.`
          : reopen
            ? `${noun} slip ${waiting[0]!} is waiting. Take or discard it before reopening.`
            : `${noun} slip ${waiting[0]!} is waiting. Take or discard it before changing the lines.`,
      );
    if (!takeMove) continue;
    const short = await shortLines(
      client,
      storage,
      target,
      catalog,
      machines,
      binding,
      hostId,
      company,
    );
    if (short.length > 0)
      throw refuse(
        LINE_STOCK_NOT_SETTLED,
        `Take the ${binding.noun} from stock first: ${short
          .map((s) => `line ${s.number} needs ${s.quantity} more`)
          .join(', ')}.`,
      );
  }
}

/**
 * S2 (fix round): the current lines with LESS taken than their quantity, by
 * line number, read in the record's stored company under the record's row
 * lock the caller holds. The same reads as the draft step's step 4; a slip
 * line counts only on a Taken slip without a Returned return.
 *
 * A line taken at or above its quantity (cut after the take) and a slip line
 * whose line was removed (a stray) do NOT hold the move: put back is not
 * built, so holding them would leave the record stuck with no way out. The
 * Take button lists them as to put back (`line-stock-draft.ts`).
 */
async function shortLines(
  client: PoolClient,
  storage: LineStockStorage,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  machines: LineStockMachines,
  binding: LineStockBinding,
  hostId: string,
  company: string,
): Promise<{ number: string; quantity: string }[]> {
  const ns = binding.host.entity.split(':')[0]!;
  const line = storage.entity(binding.host.lineEntity);
  const slip = storage.entity(machines.slip.entityId);
  const back = storage.entity(machines.back.entityId);
  const issue = (
    record(catalog) && Array.isArray(catalog.operations)
      ? catalog.operations.filter(record)
      : []
  ).find((o) => o.operationId === binding.slip.issueOperation)
    ?.documentPosting as
    { lines: { relation: string }; roles: Record<string, string> } | undefined;
  const slipLineEntityId = target.relations.find(
    (r) => r.relationId === issue?.lines.relation,
  )?.sourceEntityId;
  const item = target.entities.find((e) => e.entityId === `${ns}:entity.item`);
  const policy = item?.columns.find(
    (c) => c.canonicalFieldId === `${ns}:field.item_inventory_policy`,
  );
  if (!issue || !slipLineEntityId || !item || !policy)
    throw new Error('line-stock catalog cannot read the lines');
  const slipLine = storage.entity(slipLineEntityId);
  const lineNumber = `${binding.host.lineEntity.replace(':entity.', ':field.')}_line_number`;
  const lines = await client.query<{
    id: string;
    number: string | null;
    item: string | null;
    stocked: boolean;
    quantity: string | null;
  }>(
    `SELECT l.${storage.id(line)}::text AS id,
            l.${storage.column(line, lineNumber)}::text AS number,
            l.${storage.relation(line, binding.host.item)}::text AS item,
            COALESCE(i.${quote(policy.physicalName)} = $2, false) AS stocked,
            trim_scale(l.${storage.column(line, binding.host.quantity)})::text AS quantity
       FROM ${storage.table(line)} l
       LEFT JOIN north_star_module.${quote(item.physicalTableName)} i
         ON i.${quote(item.recordIdentity.column)} = l.${storage.relation(line, binding.host.item)}
      WHERE l.${storage.relation(line, binding.host.lines)} = $1
        AND l.${storage.company(line)} = $3::uuid
        AND l.${storage.archived(line)} IS NULL
      ORDER BY l.${storage.column(line, lineNumber)}`,
    [hostId, `${ns}:option.item_inventory_policy_stocked`, company],
  );
  const taken = await client.query<{
    slip: string;
    returned: boolean;
    host_line: string;
    item: string;
    quantity: string;
  }>(
    `SELECT s.${storage.id(slip)}::text AS slip,
            EXISTS (
              SELECT 1 FROM ${storage.table(back)} r
               WHERE r.${storage.relation(back, machines.back.slipRelationId)} = s.${storage.id(slip)}
                 AND r.${storage.company(back)} = s.${storage.company(slip)}
                 AND r.${storage.column(back, machines.back.stateFieldId)} = $4
            ) AS returned,
            sl.${storage.relation(slipLine, binding.slip.hostLine)}::text AS host_line,
            sl.${storage.relation(slipLine, issue.roles.item!)}::text AS item,
            trim_scale(sl.${storage.column(slipLine, issue.roles.quantity!)})::text AS quantity
       FROM ${storage.table(slip)} s
       JOIN ${storage.table(slipLine)} sl
         ON sl.${storage.relation(slipLine, issue.lines.relation)} = s.${storage.id(slip)}
        AND sl.${storage.company(slipLine)} = s.${storage.company(slip)}
      WHERE s.${storage.relation(slip, binding.slip.host)} = $1
        AND s.${storage.company(slip)} = $2::uuid
        AND s.${storage.column(slip, machines.slip.stateFieldId)} = $3`,
    [hostId, company, machines.slip.taken, machines.back.returned],
  );
  const position = lineStockPosition(
    lines.rows.map((row, index) => ({
      lineId: row.id,
      lineNumber: index + 1,
      itemId: row.item,
      stocked: row.stocked,
      quantity: row.quantity,
    })),
    taken.rows.map((row) => ({
      slipId: row.slip,
      slipName: '',
      slipState: 'taken' as const,
      returned: row.returned,
      hostLineId: row.host_line,
      itemId: row.item,
      quantity: row.quantity,
    })),
  );
  return position.lines.flatMap((p, index) =>
    p.status.kind === 'toTake'
      ? [
          {
            number: lines.rows[index]!.number ?? String(index + 1),
            quantity: p.status.quantity,
          },
        ]
      : [],
  );
}
