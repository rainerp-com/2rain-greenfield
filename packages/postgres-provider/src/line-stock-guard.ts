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
import type { stockSettlementRead } from '../../canonical-model/src/item-flow.js';
import type { PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  termHeaderReads,
  termOperandKeys,
  type CompiledDerivedField,
} from '../../canonical-model/src/line-totals.js';
import {
  lineStockBindings,
  type LineStockBinding,
} from '../../canonical-model/src/line-stock.js';

type StorageEntity = StorageTargetPayloadV1['entities'][number];
type Row = Record<string, unknown>;

export const LINE_STOCK_SLIP_WAITING = 'LINE_STOCK_SLIP_WAITING';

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

  relation(
    entity: StorageEntity,
    relationId: string,
    targetEntityId?: string,
  ): string {
    const [found, more] = this.target.relations.filter(
      (r) =>
        r.relationId === relationId &&
        r.sourceEntityId === entity.entityId &&
        (targetEntityId === undefined || r.targetEntityId === targetEntityId),
    );
    if (!found || more)
      throw new Error(`line-stock storage is missing ${relationId}`);
    return quote(found.relationColumn.physicalName);
  }

  /** The entity a relation points to; undefined when it is not stored. */
  relationTarget(relationId: string | undefined): string | undefined {
    return this.target.relations.find((r) => r.relationId === relationId)
      ?.targetEntityId;
  }

  /**
   * SETS-1: the tables whose lines are, or were made as, parts of lines of this
   * type, each with the link that says of which (`chooseSets`). Read from what
   * is stored and not from the choice: taken off again, the parts stay.
   */
  partTables(
    lineEntityId: string,
  ): readonly { readonly entity: StorageEntity; readonly of: string }[] {
    return this.target.relations.flatMap(({ relationId, ...link }) => {
      const own = link.sourceEntityId;
      const entity = this.target.entities.find((e) => e.entityId === own);
      return link.targetEntityId === lineEntityId &&
        relationId === `${own.replace(':entity.', ':relation.')}_part_of` &&
        entity?.legalEntity &&
        entity.columns.some(
          (c) =>
            c.canonicalFieldId ===
            `${own.replace(':entity.', ':field.')}_for_one`,
        )
        ? [{ entity, of: relationId }]
        : [];
    });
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
    /** RETURN-PART-1: the return's own lines, when it can put back a part. */
    readonly lines?: {
      readonly entityId: string;
      readonly relationId: string;
      readonly originalLineId: string;
      readonly quantityFieldId: string;
    };
    /** RETURN-PART-2: the return's answer to "Send them again?". */
    readonly sendAgain?: {
      readonly field: string;
      readonly yes: string;
      readonly no: string;
      /** What "no" closed, on the return's own line. */
      readonly closed: string;
    };
    /** RETURN-PART-2: a line's place for goods that are not offered again. */
    readonly placeRelationId?: string;
  };
}

/**
 * RETURN-PART-1: whether everything on a slip line is back, and how much its
 * part returns put back, and how much of that closed what the order owed
 * (RETURN-PART-2: "not sent again"), as three selected columns over aliases `s` (the slip) and
 * `sl` (its line). `returned` is a bound parameter: the Returned state. A
 * return without lines of its own put back everything still out.
 */
export function slipLineBackSql(
  storage: LineStockStorage,
  machines: LineStockMachines,
  slip: StorageEntity,
  slipLine: StorageEntity,
  returned: string,
): string {
  const back = storage.entity(machines.back.entityId);
  const returns = `FROM ${storage.table(back)} r
               WHERE r.${storage.relation(back, machines.back.slipRelationId)} = s.${storage.id(slip)}
                 AND r.${storage.company(back)} = s.${storage.company(slip)}
                 AND r.${storage.column(back, machines.back.stateFieldId)} = ${returned}`;
  const own = machines.back.lines;
  if (!own)
    return `EXISTS (
              SELECT 1 ${returns}
            ) AS returned,
            NULL::text AS returned_quantity,
            NULL::text AS not_again`;
  const line = storage.entity(own.entityId);
  const lines = `FROM ${storage.table(line)} rl
                  WHERE rl.${storage.relation(line, own.relationId)} = r.${storage.id(back)}
                    AND rl.${storage.company(line)} = r.${storage.company(back)}
                    AND rl.${storage.archived(line)} IS NULL`;
  const total = (fieldId: string) => `(SELECT trim_scale(coalesce(sum((
                SELECT coalesce(sum(rl.${storage.column(line, fieldId)}), 0) ${lines}
                    AND rl.${storage.relation(line, own.originalLineId)} = sl.${storage.id(slipLine)})), 0))
              ${returns})::text`;
  const again = machines.back.sendAgain;
  return `EXISTS (
              SELECT 1 ${returns}
                 AND NOT EXISTS (SELECT 1 ${lines})
            ) AS returned,
            ${total(own.quantityFieldId)} AS returned_quantity,
            ${again ? total(again.closed) : 'NULL::text'} AS not_again`;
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
      ...(record(back.lines)
        ? {
            lines: {
              entityId: String(back.lines.entity),
              relationId: String(back.lines.relation),
              originalLineId: String(back.lines.originalLine),
              quantityFieldId: String(back.lines.quantity),
            },
          }
        : {}),
      ...(binding.return.sendAgain && { sendAgain: binding.return.sendAgain }),
      ...(record(back.lines) &&
        typeof back.lines.place === 'string' && {
          placeRelationId: back.lines.place,
        }),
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

export async function requireLineStockIsolation(
  client: PoolClient,
): Promise<void> {
  // The check below reads the committed state under a row lock; a snapshot
  // taken earlier (repeatable read) would not see a concurrent draft.
  const level = await client.query<{ level: string }>(
    "SELECT current_setting('transaction_isolation') AS level",
  );
  if (level.rows[0]?.level !== 'read committed')
    throw new Error('line-stock guard requires a read committed transaction');
}

// PUBLISH-SPEED-1: a frozen catalog payload has one answer; every write used
// to parse every operation's line-stock declaration again.
const lineStockBindingsByCatalog = new WeakMap<
  object,
  ReturnType<typeof lineStockBindings>
>();
export function frozenLineStockBindings(
  catalog: unknown,
): ReturnType<typeof lineStockBindings> {
  if (
    typeof catalog !== 'object' ||
    catalog === null ||
    !Object.isFrozen(catalog)
  )
    return lineStockBindings(catalog);
  const known = lineStockBindingsByCatalog.get(catalog);
  if (known) return known;
  const bindings = Object.freeze(lineStockBindings(catalog));
  lineStockBindingsByCatalog.set(catalog, bindings);
  return bindings;
}

/** DROP-SHIP-1: whether the supplier delivers this line to the customer. */
export function lineDeliveredSql(
  storage: LineStockStorage,
  binding: LineStockBinding,
  alias: string,
): string {
  const mark = binding.host.orderedOn?.direct?.field;
  return mark === undefined
    ? 'false'
    : `COALESCE(${alias}.${storage.column(storage.entity(binding.host.lineEntity), mark)}, false)`;
}

/**
 * SETS-1: whether parts stand for this line now. THE one answer to "goods of
 * its own, or parts": while a line has live parts it is no stock line itself,
 * whatever its item says by then. Hold, Take, what is owed, what is needed and
 * what is billed by what was taken all ask it here. The other half is in
 * `set-parts.ts`: no parts are written while goods of the line are held or out.
 */
export function linePartsSql(
  storage: LineStockStorage,
  lineEntityId: string,
  alias: string,
): string {
  const line = storage.entity(lineEntityId);
  const found = storage.partTables(lineEntityId).map(
    ({ entity, of }) => `EXISTS (
              SELECT 1 FROM ${storage.table(entity)} set_part
               WHERE set_part.tenant_id = ${alias}.tenant_id
                 AND set_part.environment_id = ${alias}.environment_id
                 AND set_part.${storage.company(entity)} = ${alias}.${storage.company(line)}
                 AND set_part.${storage.relation(entity, of)} = ${alias}.${storage.id(line)}
                 AND set_part.${storage.archived(entity)} IS NULL)`,
  );
  return found.length ? `(${found.join(' OR ')})` : 'false';
}

/**
 * HOLD-WRITERS-1 (review M3): does this write on a line table change what a
 * "Lines take stock" binding holds or slips by (its quantity, unit or
 * per-slip limit)? A line's own move writes its arguments, a calculation's
 * values and every formula reading them, so such a move is checked as the
 * line edit it is: a live hold and a waiting slip each refuse it.
 */
export function lineStockLineFieldsWritten(
  catalog: unknown,
  lineEntityId: string,
  patch: Readonly<Record<string, unknown>>,
): boolean {
  return frozenLineStockBindings(catalog).some(
    ({ binding }) =>
      binding.host.lineEntity === lineEntityId &&
      [
        binding.host.quantity,
        binding.host.unit,
        binding.host.limitPerSlip,
      ].some(
        (fieldId) => fieldId !== undefined && Object.hasOwn(patch, fieldId),
      ),
  );
}

/**
 * HOLD-WRITERS-1 (review M2, owner ruling 2): a move that places a hold (or
 * holds again after an approval) reads the lines as stored before the move;
 * the lines whose stored quantity, unit or per-slip limit reads a header
 * value the move sets (its arguments or a calculation's values) are
 * re-derived only afterwards. So the hold would be the old amount, or the
 * re-derive would meet the hold just placed. Such a move is refused by name,
 * before anything commits. Decided from the line edit's compiled formulas,
 * so it is known before the lines are touched.
 */
export function lineStockHoldMoveFeedsLines(
  catalog: unknown,
  write: { readonly operationId: string; readonly entityId: string },
  patch: Readonly<Record<string, unknown>>,
  /** The stored values the move replaces: the same value again is no change. */
  prior: Readonly<Record<string, unknown>>,
): boolean {
  const decimal = /^-?\d+(?:\.\d+)?$/u;
  const canonical = (value: unknown) =>
    typeof value === 'string' && decimal.test(value)
      ? value.includes('.')
        ? value.replace(/\.?0+$/u, '')
        : value
      : (value ?? null);
  const changed = (fieldId: string) =>
    Object.hasOwn(patch, fieldId) &&
    canonical(patch[fieldId]) !== canonical(prior[fieldId]);
  if (!Object.keys(patch).length) return false;
  const operations =
    typeof catalog === 'object' &&
    catalog !== null &&
    Array.isArray((catalog as { operations?: unknown }).operations)
      ? ((catalog as { operations: unknown[] }).operations as {
          lifecycle?: string;
          effect?: { kind?: string; entity?: { targetId?: string } };
          inputContract?: { derivedFields?: readonly CompiledDerivedField[] };
        }[])
      : [];
  return frozenLineStockBindings(catalog).some(({ binding }) => {
    const hold = binding.host.hold;
    if (
      binding.host.entity !== write.entityId ||
      !hold ||
      !(
        hold.placeMoves.includes(write.operationId) ||
        (hold.approvedMoves ?? []).includes(write.operationId)
      )
    )
      return false;
    const held = new Set(
      [
        binding.host.quantity,
        binding.host.unit,
        binding.host.limitPerSlip,
      ].filter((id): id is string => id !== undefined),
    );
    return operations.some((op) => {
      if (
        op.lifecycle !== 'active' ||
        op.effect?.kind !== 'updateRecordEffect' ||
        op.effect.entity?.targetId !== binding.host.lineEntity
      )
        return false;
      // Review B2: a stored value of the line reading another one (Needed =
      // Factor, Factor = Per unit x the order's Units) is fed through it. The
      // derived fields are pinned in evaluation order, so one pass sees the
      // chain: a field feeds when it reads a changed header value or a field
      // already feeding.
      const feeding = new Set<string>();
      for (const field of op.inputContract?.derivedFields ?? []) {
        if (
          termHeaderReads(field.expression).some(
            (read) =>
              read.relationId === binding.host.lines && changed(read.fieldId),
          ) ||
          [...termOperandKeys(field.expression)].some((key) => feeding.has(key))
        )
          feeding.add(field.fieldId);
      }
      return [...held].some((fieldId) => feeding.has(fieldId));
    });
  });
}
export const LINE_STOCK_HOLD_MOVE_FEEDS_LINES =
  "This move sets a value the lines' quantities read, so stock cannot be held on it; set the value before this move.";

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
  const bindings = frozenLineStockBindings(catalog);
  if (bindings.length === 0) return;
  await requireLineStockIsolation(client);
  const storage = new LineStockStorage(target);
  for (const { operationId: take, binding } of bindings) {
    // APPROVAL-COMPOSES-1: a move out of the take states is held like a
    // reopen while a slip waits.
    const leave =
      write.effectKind === 'transitionStateEffect' &&
      write.entityId === binding.host.entity &&
      (binding.host.takeIn?.leaveMoves.includes(write.operationId) ?? false);
    const reopen =
      leave ||
      (write.effectKind === 'transitionStateEffect' &&
        write.entityId === binding.host.entity &&
        binding.host.reopenMoves.includes(write.operationId));
    const lineWrite =
      write.entityId === binding.host.lineEntity &&
      [
        'createRecordEffect',
        'updateRecordEffect',
        'archiveRecordEffect',
        'restoreRecordEffect',
      ].includes(write.effectKind);
    if (!reopen && !lineWrite) continue;
    const company = await write.company();
    if (company === null)
      throw new Error('line-stock guard could not resolve the write company');
    const host = storage.entity(binding.host.entity);
    let hostId: string | null = reopen ? write.recordId : null;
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
        ${reopen ? 'FOR UPDATE' : 'FOR SHARE'}`,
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
    if (waiting.length === 0) continue;
    const noun = binding.noun.charAt(0).toUpperCase() + binding.noun.slice(1);
    throw refuse(
      LINE_STOCK_SLIP_WAITING,
      leave
        ? `${noun} slip ${waiting[0]!} is waiting. Take or discard it before this move.`
        : reopen
          ? `${noun} slip ${waiting[0]!} is waiting. Take or discard it before reopening.`
          : `${noun} slip ${waiting[0]!} is waiting. Take or discard it before changing the lines.`,
    );
  }
}

/** One decided move that a waiting slip could hold back (no database read). */
export interface CustomerDecisionCandidate {
  readonly label: string;
  readonly choice: 'approve' | 'decline';
  readonly take: string;
  readonly binding: LineStockBinding;
  /** The step the move leaves, and the record's state field. */
  readonly fromStateId: string;
  readonly stateFieldId: string;
}

/**
 * BATCH-249A (HOLD-EDIT-1 review M2): which decided moves of this record
 * type's customer links the release lists as leaving the take steps, read
 * from the release alone. Nearly every record page has none, and then no
 * role switch and no read happen.
 */
export function customerDecisionCandidates(
  catalog: unknown,
  links: readonly {
    readonly entityId: string;
    readonly label: string;
    readonly purpose: {
      readonly kind: string;
      readonly approveOperationId?: string;
      readonly declineOperationId?: string;
    };
  }[],
  entityId: string,
): readonly CustomerDecisionCandidate[] {
  const decide = links.filter(
    (l) => l.entityId === entityId && l.purpose.kind === 'decide',
  );
  if (!decide.length) return [];
  const bindings = frozenLineStockBindings(catalog).filter(
    ({ binding }) => binding.host.entity === entityId,
  );
  if (!bindings.length) return [];
  const operations =
    record(catalog) && Array.isArray(catalog.operations)
      ? catalog.operations.filter(record)
      : [];
  const candidates: CustomerDecisionCandidate[] = [];
  for (const link of decide)
    for (const [choice, operationId] of [
      ['approve', link.purpose.approveOperationId],
      ['decline', link.purpose.declineOperationId],
    ] as const) {
      if (operationId === undefined) continue;
      const effect = operations.find((o) => o.operationId === operationId)
        ?.effect as Row | undefined;
      // A move whose step cannot be read is never noticed: the door's own
      // refusal stays strict either way.
      if (
        effect?.kind !== 'transitionStateEffect' ||
        typeof effect.fromStateId !== 'string' ||
        typeof effect.stateFieldId !== 'string'
      )
        continue;
      for (const { operationId: take, binding } of bindings)
        if (binding.host.takeIn?.leaveMoves.includes(operationId) ?? false)
          candidates.push({
            label: link.label,
            choice,
            take,
            binding,
            fromStateId: effect.fromStateId,
            stateFieldId: effect.stateFieldId,
          });
    }
  return candidates;
}

/**
 * HOLD-EDIT-1 (orchestrator ruling 3b): what staff read on the record when a
 * customer's decision on a link is refused because a slip waits. The door
 * (platform.contact_decide, migration 0203) refuses a move out of the take
 * steps while a slip or return of the record is Ready, as a staff press is
 * refused, and records only "Access refused"; this is the plain reason, for
 * each decided move the release lists as leaving the take steps while one
 * waits. BATCH-249A (review M1): only while the record stands at the step
 * the move leaves, so a record the customer already decided on (or one at
 * a step the move does not start from) reads no notice. Read without a
 * write; `candidates` come from `customerDecisionCandidates`.
 */
export async function customerDecisionsHeldBySlip(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  candidates: readonly CustomerDecisionCandidate[],
  entityId: string,
  recordId: string,
  company: string,
): Promise<readonly string[]> {
  const notices: string[] = [];
  if (!candidates.length) return notices;
  const storage = new LineStockStorage(target);
  const host = storage.entity(entityId);
  const stateColumn = (fieldId: string) => {
    const derived = host.derivedStateFields.find((d) => d.fieldId === fieldId);
    return derived
      ? quote(derived.physicalName)
      : storage.column(host, fieldId);
  };
  const fields = [...new Set(candidates.map((c) => c.stateFieldId))];
  const stored = await client.query<Record<string, string | null>>(
    `SELECT ${fields.map((f, i) => `${stateColumn(f)}::text AS s${String(i)}`).join(', ')}
       FROM ${storage.table(host)}
      WHERE ${storage.id(host)} = $1
        AND ${storage.company(host)} = $2::uuid`,
    [recordId, company],
  );
  const row = stored.rows[0];
  if (!row) return notices;
  const stateOf = (fieldId: string) =>
    row[`s${String(fields.indexOf(fieldId))}`];
  for (const c of candidates) {
    if (stateOf(c.stateFieldId) !== c.fromStateId) continue;
    const waiting = await waitingSlipNames(
      client,
      storage,
      lineStockMachines(catalog, c.take, c.binding),
      c.binding,
      recordId,
      company,
    );
    if (waiting.length)
      notices.push(
        customerDecisionHeldBySlip(
          c.label,
          c.choice,
          c.binding.noun,
          waiting[0]!,
        ),
      );
  }
  return notices;
}
export const customerDecisionHeldBySlip = (
  link: string,
  choice: 'approve' | 'decline',
  noun: string,
  slip: string,
) =>
  `${link}: the customer cannot ${choice} while ${noun} slip ${slip} is waiting, and a customer who tries is refused. Take or discard the slip, then the customer can decide.`;

/** An arrival's own read: its receipt, and what of it went back or came again. */
export type SupplyRead = Extract<
  NonNullable<ReturnType<typeof stockSettlementRead>>,
  { readonly direction: 'supply' }
>;

/**
 * PART-FOR-JOB-1: what came on the order line `orderLine` (an SQL ID) in its
 * company and is still here for it: what its receipts brought, less what went
 * back to the supplier (SUPPLIER-CREDIT-1), plus what of that was taken in
 * again. Each counts once its own document is posted.
 */
export function cameOnOrderLineSql(
  storage: LineStockStorage,
  read: SupplyRead,
  orderLine: string,
  company: string,
  /** Binds one value and gives its place in the statement. */
  bind: (value: string) => string,
): string {
  const received = storage.entity(read.lineEntityId);
  /** The posted lines `l` of one document type that name `of`. */
  const sum = (
    lineEntityId: string,
    headerEntityId: string,
    parent: string,
    quantity: string,
    stateField: string,
    posted: string,
    of: (line: StorageEntity) => string,
  ) => {
    const line = storage.entity(lineEntityId);
    const header = storage.entity(headerEntityId);
    return `(SELECT coalesce(sum(l.${storage.column(line, quantity)}), 0)
          FROM ${storage.table(line)} l
          JOIN ${storage.table(header)} h
            ON h.${storage.id(header)} = l.${storage.relation(line, parent)}
           AND h.${storage.company(header)} = l.${storage.company(line)}
         WHERE ${of(line)}
           AND l.${storage.company(line)} = ${company}
           AND l.${storage.archived(line)} IS NULL
           AND h.${storage.column(header, stateField)} = ${bind(posted)})`;
  };
  const receipts = `SELECT r.${storage.id(received)} FROM ${storage.table(received)} r
           WHERE r.${storage.relation(received, read.lineOriginRelationId)} = ${orderLine}
             AND r.${storage.company(received)} = ${company}`;
  const { sentBack, takenBack } = read;
  const sent = sentBack && storage.entity(sentBack.lineEntityId);
  const moved = (own: NonNullable<typeof sentBack>, originals: string) =>
    sum(
      own.lineEntityId,
      own.entityId,
      own.parentRelationId,
      own.quantityFieldId,
      own.stateFieldId,
      own.postedState,
      (line) =>
        `l.${storage.relation(line, own.originalLineRelationId)} IN (${originals})`,
    );
  return `(${sum(
    read.lineEntityId,
    read.slipEntityId,
    read.lineParentRelationId,
    read.lineQuantityFieldId,
    read.slipStateFieldId,
    read.takenState,
    (line) =>
      `l.${storage.relation(line, read.lineOriginRelationId)} = ${orderLine}`,
  )}${sentBack ? ` - ${moved(sentBack, receipts)}` : ''}${
    sent && takenBack
      ? ` + ${moved(
          takenBack,
          `SELECT s.${storage.id(sent)} FROM ${storage.table(sent)} s
            WHERE s.${storage.relation(sent, sentBack.originalLineRelationId)} IN (${receipts})
              AND s.${storage.company(sent)} = ${company}`,
        )}`
      : ''
  })`;
}
